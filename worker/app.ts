import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  applyMarkupPercent,
  calculateDiscountedOrderCharge,
  calculatePartialRefund,
  convertBdtToUsd,
  getUserTierInfo,
  isSafeExternalUrl,
  isSafeOrderLink,
  maskApiKey,
  parseMassOrderLines,
  roundMoney,
  validateOrderQuantity,
} from '@/lib/smm-math';
import { syncPendingOrdersWithProviders } from '@/worker/cron';
import { fetchProviderBalance, fetchProviderServices, forwardOrderToProvider } from '@/worker/provider-client';
import {
  generateApiKey,
  generateId,
  getRuntimeSecret,
  hashPassword,
  signSessionToken,
  timingSafeEqual,
  verifyPassword,
  verifySessionToken,
} from '@/worker/security';
import {
  checkTakaPulsePaymentStatus,
  createTakaPulsePayment,
  normalizeBaseUrl,
  resolveTakaPulseConfig,
  TAKAPULSE_SETTING_KEYS,
} from '@/worker/takapulse';
import type {
  AnnouncementRow,
  AuthUser,
  CancelStatus,
  CategoryRow,
  DepositMethod,
  DepositRow,
  HonoAppEnv,
  OrderRow,
  OrderStatus,
  ProviderRow,
  RefillStatus,
  ServiceRow,
  TransactionRow,
} from '@/worker/types';

type AppContext = Context<HonoAppEnv>;

const app = new Hono<HonoAppEnv>().basePath('/api');

const DEFAULT_DEMO_USER_ID = 'usr_demo_reseller';

function setNoStore(c: AppContext): void {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, private');
}

async function getWalletConfig(c: AppContext) {
  const rate = Number(c.env.USD_TO_BDT_RATE || '120') || 120;
  const gateway = await resolveTakaPulseConfig(c.env);
  return {
    usdToBdtRate: rate,
    gatewayName: 'TakaPulse',
    gatewayConfigured: gateway.configured,
  };
}

async function resolveSessionUser(c: AppContext, allowDemoFallback = true): Promise<AuthUser | null> {
  const authHeader = c.req.header('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const secret = getRuntimeSecret(c.env.APP_SECRET);
    const payload = await verifySessionToken(token, secret);
    if (payload) {
      const user = await c.env.DB.prepare(
        'SELECT id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at FROM users WHERE id = ?'
      )
        .bind(payload.sub)
        .first<AuthUser>();
      if (user && user.status === 'active') {
        return user;
      }
    }
  }

  if (!allowDemoFallback) return null;

  const demoUser = await c.env.DB.prepare(
    'SELECT id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at FROM users WHERE id = ?'
  )
    .bind(DEFAULT_DEMO_USER_ID)
    .first<AuthUser>();
  return demoUser ?? null;
}

async function requireAdmin(c: AppContext): Promise<AuthUser | null> {
  const user = await resolveSessionUser(c, false);
  if (!user || user.role !== 'admin') return null;
  return user;
}

// ============================================================================
// Global Middleware: No-store header on dynamic panel/admin/v2 endpoints
// ============================================================================
app.use('*', async (c: AppContext, next) => {
  setNoStore(c);
  await next();
});

// ============================================================================
// 1. AUTH & SESSION ROUTES (In-memory Bearer tokens + first-run Admin Claim)
// ============================================================================
app.get('/panel/auth/admin-status', async (c: AppContext) => {
  const hasEnvPasscode = Boolean(c.env.ADMIN_PASSCODE && c.env.ADMIN_PASSCODE.trim().length > 0);
  const countRow = await c.env.DB.prepare("SELECT count(*) as count FROM users WHERE role = 'admin'").first<{ count: number }>();
  const adminClaimed = Number(countRow?.count ?? 0) > 0;
  return c.json({
    mode: hasEnvPasscode ? 'env_passcode' : adminClaimed ? 'password_login' : 'first_run_claim',
    adminClaimed: hasEnvPasscode || adminClaimed,
  });
});

const ClaimAdminSchema = z.object({
  email: z.string().email().max(120),
  name: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
});

app.post('/panel/auth/claim-admin', async (c: AppContext) => {
  if (c.env.ADMIN_PASSCODE && c.env.ADMIN_PASSCODE.trim().length > 0) {
    return c.json({ error: 'Admin passcode is managed via environment configuration.' }, 403);
  }
  const countRow = await c.env.DB.prepare("SELECT count(*) as count FROM users WHERE role = 'admin'").first<{ count: number }>();
  if (Number(countRow?.count ?? 0) > 0) {
    return c.json({ error: 'Admin workspace is already claimed. Sign in with your admin credentials.' }, 409);
  }
  const parsed = ClaimAdminSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Enter a valid email, name, and password (at least 8 characters).' }, 400);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (existing) {
    return c.json({ error: 'That email is already registered as a customer account. Use a dedicated admin email.' }, 409);
  }

  const adminId = generateId('adm');
  const passwordHash = await hashPassword(parsed.data.password);
  const apiKey = generateApiKey();

  await c.env.DB.prepare(
    'INSERT INTO users (id, email, name, password_hash, role, balance_usd, api_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(adminId, email, parsed.data.name.trim(), passwordHash, 'admin', 0, apiKey)
    .run();

  const token = await signSessionToken(
    { sub: adminId, email, role: 'admin' },
    getRuntimeSecret(c.env.APP_SECRET)
  );

  return c.json({
    token,
    admin: {
      id: adminId,
      email,
      name: parsed.data.name.trim(),
      role: 'admin',
    },
  });
});

const AdminLoginSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(1).max(128),
});

app.post('/panel/auth/admin-login', async (c: AppContext) => {
  const parsed = AdminLoginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Password is required.' }, 400);
  }

  const envPasscode = c.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && envPasscode.length > 0) {
    const enc = new TextEncoder();
    const a = enc.encode(parsed.data.password);
    const b = enc.encode(envPasscode);
    if (a.length !== b.length) {
      return c.json({ error: 'Invalid admin passcode.' }, 401);
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    if (diff !== 0) {
      return c.json({ error: 'Invalid admin passcode.' }, 401);
    }

    let adminRow = await c.env.DB.prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1").first<{
      id: string;
      email: string;
      name: string;
    }>();
    if (!adminRow) {
      const adminId = generateId('adm');
      const email = 'admin@boostgrid.store';
      const hash = await hashPassword(envPasscode);
      await c.env.DB.prepare(
        'INSERT INTO users (id, email, name, password_hash, role, balance_usd, api_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(adminId, email, 'Panel Administrator', hash, 'admin', 0, generateApiKey())
        .run();
      adminRow = { id: adminId, email, name: 'Panel Administrator' };
    }
    const token = await signSessionToken(
      { sub: adminRow.id, email: adminRow.email, role: 'admin' },
      getRuntimeSecret(c.env.APP_SECRET)
    );
    return c.json({ token, admin: { id: adminRow.id, email: adminRow.email, name: adminRow.name, role: 'admin' } });
  }

  const email = parsed.data.email?.trim().toLowerCase();
  const adminUser = email
    ? await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<{
        id: string;
        email: string;
        name: string;
        role: string;
        password_hash: string;
      }>()
    : await c.env.DB.prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1").first<{
        id: string;
        email: string;
        name: string;
        role: string;
        password_hash: string;
      }>();

  if (!adminUser || adminUser.role !== 'admin') {
    return c.json({ error: 'Invalid admin credentials.' }, 401);
  }
  const ok = await verifyPassword(parsed.data.password, adminUser.password_hash);
  if (!ok) {
    return c.json({ error: 'Invalid admin credentials.' }, 401);
  }

  const token = await signSessionToken(
    { sub: adminUser.id, email: adminUser.email, role: 'admin' },
    getRuntimeSecret(c.env.APP_SECRET)
  );
  return c.json({
    token,
    admin: { id: adminUser.id, email: adminUser.email, name: adminUser.name, role: 'admin' },
  });
});

app.post('/panel/auth/rotate-key', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  const newKey = generateApiKey();
  await c.env.DB.prepare('UPDATE users SET api_key = ?, updated_at = ? WHERE id = ?')
    .bind(newKey, new Date().toISOString(), user.id)
    .run();
  return c.json({ api_key: newKey });
});

// ============================================================================
// 2. USER PANEL BOOTSTRAP (Batched D1 Read via env.DB.batch([...]))
// ============================================================================
app.get('/panel/bootstrap', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'No active account found.' }, 404);

  const [catRes, svcRes, orderRes, depRes, txRes, annRes] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC'),
    c.env.DB.prepare(
      `SELECT s.*, c.name as category_name, c.platform
       FROM services s
       JOIN categories c ON c.id = s.category_id
       WHERE s.is_active = 1
       ORDER BY s.id ASC`
    ),
    c.env.DB.prepare(
      `SELECT o.*, s.name as service_name, s.refill_supported, s.cancel_supported, c.platform
       FROM orders o
       JOIN services s ON s.id = o.service_id
       JOIN categories c ON c.id = s.category_id
       WHERE o.user_id = ?
       ORDER BY o.id DESC
       LIMIT 20`
    ).bind(user.id),
    c.env.DB.prepare('SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(user.id),
    c.env.DB.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(user.id),
    c.env.DB.prepare('SELECT * FROM announcements WHERE is_active = 1 ORDER BY created_at DESC'),
  ]);

  const walletConfig = await getWalletConfig(c);

  return c.json({
    user,
    tierInfo: getUserTierInfo(user.total_spent_usd),
    walletConfig,
    categories: (catRes.results ?? []) as CategoryRow[],
    services: (svcRes.results ?? []) as ServiceRow[],
    recentOrders: (orderRes.results ?? []) as OrderRow[],
    deposits: (depRes.results ?? []) as DepositRow[],
    transactions: (txRes.results ?? []) as TransactionRow[],
    announcements: (annRes.results ?? []) as AnnouncementRow[],
  });
});

// ============================================================================
// 3. ORDERS: LIST, PLACE ORDER (Atomic Batch + 3s Provider Forward), REFILL
// ============================================================================
app.get('/panel/orders', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const statusFilter = c.req.query('status');
  const validStatuses: OrderStatus[] = ['Pending', 'In Progress', 'Completed', 'Partial', 'Canceled'];

  const stmt =
    statusFilter && validStatuses.includes(statusFilter as OrderStatus)
      ? c.env.DB.prepare(
          `SELECT o.*, s.name as service_name, s.refill_supported, s.cancel_supported, c.platform
           FROM orders o
           JOIN services s ON s.id = o.service_id
           JOIN categories c ON c.id = s.category_id
           WHERE o.user_id = ? AND o.status = ?
           ORDER BY o.id DESC
           LIMIT 100`
        ).bind(user.id, statusFilter)
      : c.env.DB.prepare(
          `SELECT o.*, s.name as service_name, s.refill_supported, s.cancel_supported, c.platform
           FROM orders o
           JOIN services s ON s.id = o.service_id
           JOIN categories c ON c.id = s.category_id
           WHERE o.user_id = ?
           ORDER BY o.id DESC
           LIMIT 100`
        ).bind(user.id);

  const res = await stmt.all<OrderRow>();
  return c.json({
    orders: res.results ?? [],
    userBalanceUsd: user.balance_usd,
  });
});

const CreateOrderSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  link: z.string().trim().min(3).max(500),
  quantity: z.coerce.number().int().positive(),
  dripFeed: z.boolean().optional().default(false),
  dripRuns: z.coerce.number().int().min(1).max(100).optional().default(1),
  dripIntervalMinutes: z.coerce.number().int().min(0).max(1440).optional().default(0),
});

async function placeOrderCore(
  c: AppContext,
  user: AuthUser,
  input: {
    serviceId: number;
    link: string;
    quantity: number;
    dripFeed?: boolean;
    dripRuns?: number;
    dripIntervalMinutes?: number;
  }
): Promise<
  | {
      ok: true;
      orderId: number;
      chargeUsd: number;
      discountUsd: number;
      balanceAfterUsd: number;
      providerOrderId: string | null;
    }
  | { ok: false; status: 400 | 402 | 404; error: string }
> {
  if (!isSafeOrderLink(input.link)) {
    return { ok: false, status: 400, error: 'Enter a valid http(s) social link or @username.' };
  }

  const service = await c.env.DB.prepare(
    'SELECT s.*, c.name as category_name, c.platform FROM services s JOIN categories c ON c.id = s.category_id WHERE s.id = ? AND s.is_active = 1'
  )
    .bind(input.serviceId)
    .first<ServiceRow>();

  if (!service) {
    return { ok: false, status: 404, error: 'Selected service is unavailable.' };
  }

  const isDrip = Boolean(input.dripFeed);
  const runs = isDrip ? Math.max(2, Math.min(100, Number(input.dripRuns ?? 2))) : 1;
  const intervalMinutes = isDrip ? Math.max(5, Math.min(1440, Number(input.dripIntervalMinutes ?? 30))) : 0;

  if (isDrip && service.dripfeed_supported !== 1) {
    return { ok: false, status: 400, error: 'Drip-Feed delivery is not enabled for this service.' };
  }

  const perRunError = validateOrderQuantity(input.quantity, service.min_qty, service.max_qty);
  if (perRunError) {
    return { ok: false, status: 400, error: perRunError };
  }

  const totalQuantity = input.quantity * runs;
  if (totalQuantity > service.max_qty) {
    return {
      ok: false,
      status: 400,
      error: `Total Drip-Feed quantity (${totalQuantity.toLocaleString()}) exceeds maximum limit (${service.max_qty.toLocaleString()}).`,
    };
  }

  // Server-authoritative VIP tier discount calculation
  const tier = getUserTierInfo(user.total_spent_usd);
  const pricing = calculateDiscountedOrderCharge(service.rate_per_1000, totalQuantity, tier.discountPercent);
  const chargeUsd = pricing.finalChargeUsd;

  if (chargeUsd <= 0) {
    return { ok: false, status: 400, error: 'Calculated order charge must be greater than zero.' };
  }
  if (user.balance_usd < chargeUsd) {
    return {
      ok: false,
      status: 402,
      error: `Insufficient balance ($${user.balance_usd.toFixed(2)} available, $${chargeUsd.toFixed(2)} required). Top up via Add Funds.`,
    };
  }

  // Forward to external provider if linked (strict 3-second AbortSignal.timeout(3000))
  let providerOrderId: string | null = null;
  let providerSyncError: string | null = null;
  let initialStatus: OrderStatus = 'Pending';

  if (service.provider_id && service.provider_service_id) {
    const provider = await c.env.DB.prepare('SELECT * FROM providers WHERE id = ?')
      .bind(service.provider_id)
      .first<ProviderRow>();
    if (provider && provider.is_active === 1) {
      const forwardRes = await forwardOrderToProvider({
        apiUrl: provider.api_url,
        apiKey: provider.api_key,
        providerServiceId: service.provider_service_id,
        link: input.link,
        quantity: totalQuantity,
      });
      if (forwardRes.ok && forwardRes.providerOrderId) {
        providerOrderId = forwardRes.providerOrderId;
        initialStatus = 'In Progress';
      } else {
        providerSyncError = forwardRes.error || 'Queued locally after provider timeout';
      }
    }
  }

  const debitRes = await c.env.DB.prepare(
    'UPDATE users SET balance_usd = balance_usd - ?, total_spent_usd = total_spent_usd + ? WHERE id = ? AND balance_usd >= ?'
  )
    .bind(chargeUsd, chargeUsd, user.id, chargeUsd)
    .run();

  if (debitRes.meta.changes === 0) {
    return { ok: false, status: 402, error: 'Insufficient wallet balance.' };
  }

  const balanceAfterUsd = roundMoney(user.balance_usd - chargeUsd, 4);
  const insertRes = await c.env.DB.prepare(
    `INSERT INTO orders (user_id, service_id, provider_id, provider_order_id, link, quantity, charge_usd, start_count, remains, status, is_drip_feed, drip_runs, drip_interval_minutes, provider_sync_error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      user.id,
      service.id,
      service.provider_id,
      providerOrderId,
      input.link,
      totalQuantity,
      chargeUsd,
      0,
      totalQuantity,
      initialStatus,
      isDrip ? 1 : 0,
      runs,
      intervalMinutes,
      providerSyncError
    )
    .run();

  const orderId = Number(insertRes.meta.last_row_id);

  await c.env.DB.prepare(
    'INSERT INTO transactions (id, user_id, type, amount_usd, balance_after_usd, reference_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      generateId('tx'),
      user.id,
      'order',
      -chargeUsd,
      balanceAfterUsd,
      String(orderId),
      `Order #${orderId} · ${service.name} (${totalQuantity.toLocaleString()}${isDrip ? `, Drip ${runs}x/${intervalMinutes}m` : ''})`
    )
    .run();

  return {
    ok: true,
    orderId,
    chargeUsd,
    discountUsd: pricing.discountUsd,
    balanceAfterUsd,
    providerOrderId,
  };
}

app.post('/panel/orders', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const parsed = CreateOrderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Please enter a valid service, target link, and quantity.' }, 400);
  }

  const result = await placeOrderCore(c, user, parsed.data);
  if (!result.ok) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json(
    {
      orderId: result.orderId,
      chargeUsd: result.chargeUsd,
      discountUsd: result.discountUsd,
      balanceAfterUsd: result.balanceAfterUsd,
      providerOrderId: result.providerOrderId,
    },
    201
  );
});

const MassOrderSchema = z.object({
  linesText: z.string().trim().min(5).max(16000),
});

app.post('/panel/orders/mass', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const parsed = MassOrderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Paste at least one order line formatted as: service_id | link | quantity' }, 400);
  }

  const svcRes = await c.env.DB.prepare(
    'SELECT s.*, c.name as category_name, c.platform FROM services s JOIN categories c ON c.id = s.category_id WHERE s.is_active = 1 ORDER BY s.id ASC'
  ).all<ServiceRow>();

  const tier = getUserTierInfo(user.total_spent_usd);
  const summary = parseMassOrderLines(parsed.data.linesText, svcRes.results ?? [], tier.discountPercent);

  if (summary.validLines.length === 0) {
    return c.json({ error: summary.errorLines[0]?.error || 'No valid order lines found.' }, 400);
  }
  if (summary.validLines.length > 50) {
    return c.json({ error: 'Submit up to 50 orders per mass batch.' }, 400);
  }
  if (summary.errorLines.length > 0) {
    return c.json(
      {
        error: `Line ${summary.errorLines[0].lineNumber}: ${summary.errorLines[0].error}`,
      },
      400
    );
  }
  if (user.balance_usd < summary.totalChargeUsd) {
    return c.json(
      {
        error: `Insufficient balance ($${user.balance_usd.toFixed(2)} available, $${summary.totalChargeUsd.toFixed(2)} required for ${summary.validLines.length} orders).`,
      },
      402
    );
  }

  const createdIds: number[] = [];
  let runningUser: AuthUser = { ...user };
  let totalCharged = 0;

  for (const line of summary.validLines) {
    if (!line.serviceId || !line.link || !line.quantity) continue;
    const res = await placeOrderCore(c, runningUser, {
      serviceId: line.serviceId,
      link: line.link,
      quantity: line.quantity,
    });
    if (!res.ok) {
      return c.json(
        {
          error: `Batch stopped at line ${line.lineNumber}: ${res.error}`,
          createdIds,
        },
        res.status
      );
    }
    createdIds.push(res.orderId);
    totalCharged = roundMoney(totalCharged + res.chargeUsd, 4);
    runningUser = {
      ...runningUser,
      balance_usd: res.balanceAfterUsd,
      total_spent_usd: roundMoney(runningUser.total_spent_usd + res.chargeUsd, 4),
    };
  }

  return c.json(
    {
      createdCount: createdIds.length,
      orderIds: createdIds,
      totalChargeUsd: totalCharged,
      balanceAfterUsd: runningUser.balance_usd,
    },
    201
  );
});

app.post('/panel/orders/:id/refill', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const orderId = Number(c.req.param('id'));
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return c.json({ error: 'Invalid order ID.' }, 400);
  }

  const order = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .bind(orderId, user.id)
    .first<OrderRow>();
  if (!order) return c.json({ error: 'Order not found.' }, 404);
  if (order.status !== 'Completed' && order.status !== 'Partial') {
    return c.json({ error: 'Refill can only be requested for Completed or Partial orders.' }, 400);
  }
  if (order.refill_supported === 0) {
    return c.json({ error: 'This service does not include refill protection.' }, 400);
  }

  await c.env.DB.prepare('UPDATE orders SET refill_status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind('Requested', new Date().toISOString(), orderId, user.id)
    .run();

  return c.json({ ok: true, orderId, refill_status: 'Requested' });
});

app.post('/panel/orders/:id/cancel', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const orderId = Number(c.req.param('id'));
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return c.json({ error: 'Invalid order ID.' }, 400);
  }

  const order = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .bind(orderId, user.id)
    .first<OrderRow>();
  if (!order) return c.json({ error: 'Order not found.' }, 404);
  if (order.status !== 'Pending' && order.status !== 'In Progress') {
    return c.json({ error: 'Only Pending or In Progress orders can be canceled.' }, 400);
  }
  if (order.cancel_status !== 'None') {
    return c.json({ error: `Cancel request is already ${order.cancel_status.toLowerCase()}.` }, 409);
  }

  await c.env.DB.prepare('UPDATE orders SET cancel_status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind('Requested', new Date().toISOString(), orderId, user.id)
    .run();

  return c.json({ ok: true, orderId, cancel_status: 'Requested' });
});

// ============================================================================
// 4. CENTRAL TAKAPULSE PAYMENT GATEWAY (bKash / Nagad / Rocket Hosted Checkout)
// ============================================================================
const CreatePaymentSchema = z.object({
  amountBdt: z.coerce.number().min(50).max(250000),
  preferredMethod: z.enum(['all', 'bKash', 'Nagad', 'Rocket']).default('all'),
});

app.get('/panel/deposits', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  const [depRes, txRes] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').bind(user.id),
    c.env.DB.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').bind(user.id),
  ]);
  const walletConfig = await getWalletConfig(c);
  return c.json({
    walletConfig,
    balanceUsd: user.balance_usd,
    deposits: (depRes.results ?? []) as DepositRow[],
    transactions: (txRes.results ?? []) as TransactionRow[],
  });
});

async function settleGatewayDeposit(
  c: AppContext,
  deposit: DepositRow,
  params: {
    status: 'Approved' | 'Rejected' | 'Expired';
    method?: string;
    trxId?: string;
    senderNumber?: string;
    note: string;
    reviewer: string;
  }
): Promise<{ credited: boolean; balanceAfterUsd?: number }> {
  if (deposit.status !== 'Pending') {
    return { credited: false };
  }
  const now = new Date().toISOString();
  const resolvedMethod = (params.method || deposit.method || 'bKash / Nagad / Rocket') as DepositMethod;

  if (params.status === 'Approved') {
    const userRow = await c.env.DB.prepare(
      'SELECT id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at FROM users WHERE id = ?'
    )
      .bind(deposit.user_id)
      .first<AuthUser>();
    const newBalance = roundMoney((userRow?.balance_usd ?? 0) + deposit.amount_usd, 4);

    await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE deposits SET status = ?, method = ?, trx_id = ?, sender_number = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?'
      ).bind(
        'Approved',
        resolvedMethod,
        params.trxId || deposit.trx_id || '',
        params.senderNumber || deposit.sender_number || '',
        params.note,
        params.reviewer,
        now,
        deposit.id
      ),
      c.env.DB.prepare('UPDATE users SET balance_usd = balance_usd + ?, updated_at = ? WHERE id = ?').bind(
        deposit.amount_usd,
        now,
        deposit.user_id
      ),
      c.env.DB.prepare(
        'INSERT INTO transactions (id, user_id, type, amount_usd, balance_after_usd, reference_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        generateId('tx'),
        deposit.user_id,
        'deposit',
        deposit.amount_usd,
        newBalance,
        deposit.id,
        `TakaPulse ${resolvedMethod} deposit (${params.trxId || deposit.gateway_invoice_id || deposit.id}) · ৳${deposit.amount_bdt}`
      ),
    ]);
    return { credited: true, balanceAfterUsd: newBalance };
  }

  await c.env.DB.prepare(
    'UPDATE deposits SET status = ?, method = ?, trx_id = ?, sender_number = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?'
  )
    .bind(
      params.status,
      resolvedMethod,
      params.trxId || deposit.trx_id || '',
      params.senderNumber || deposit.sender_number || '',
      params.note,
      params.reviewer,
      now,
      deposit.id
    )
    .run();

  return { credited: false };
}

app.post('/panel/payments/create', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const parsed = CreatePaymentSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Enter a valid deposit amount between ৳50 and ৳250,000.' }, 400);
  }

  const resolvedCfg = await resolveTakaPulseConfig(c.env);
  if (resolvedCfg.disabledByAdmin) {
    return c.json({ error: 'TakaPulse payment gateway is currently disabled in Admin Settings.' }, 400);
  }

  const { usdToBdtRate } = await getWalletConfig(c);
  const amountBdt = Math.round(parsed.data.amountBdt);
  const amountUsd = convertBdtToUsd(amountBdt, usdToBdtRate);
  const depositId = generateId('dep');
  const displayMethod: DepositMethod =
    parsed.data.preferredMethod === 'all' ? 'bKash / Nagad / Rocket' : parsed.data.preferredMethod;

  const reqUrl = new URL(c.req.url);
  const origin = reqUrl.origin;

  // Create initial Pending invoice record in D1
  await c.env.DB.prepare(
    `INSERT INTO deposits (id, user_id, gateway, gateway_invoice_id, checkout_url, method, amount_bdt, amount_usd, exchange_rate, status, admin_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      depositId,
      user.id,
      'TakaPulse',
      `TP-${depositId.slice(-8).toUpperCase()}`,
      '',
      displayMethod,
      amountBdt,
      amountUsd,
      usdToBdtRate,
      'Pending',
      'Initiating TakaPulse checkout session'
    )
    .run();

  const gatewayRes = await createTakaPulsePayment(c.env, {
    orderId: depositId,
    amountBdt,
    amountUsd,
    customerName: user.name,
    customerEmail: user.email,
    preferredMethod: parsed.data.preferredMethod,
    redirectUrl: `${origin}/add-funds?invoice=${encodeURIComponent(depositId)}`,
    cancelUrl: `${origin}/add-funds?invoice=${encodeURIComponent(depositId)}&canceled=1`,
    webhookUrl: `${origin}/api/webhooks/takapulse`,
  });

  if (gatewayRes.ok && gatewayRes.checkoutUrl) {
    const invoiceId = gatewayRes.invoiceId || depositId;
    await c.env.DB.prepare(
      'UPDATE deposits SET gateway_invoice_id = ?, checkout_url = ?, admin_note = ? WHERE id = ?'
    )
      .bind(invoiceId, gatewayRes.checkoutUrl, 'Redirected to TakaPulse hosted checkout', depositId)
      .run();

    return c.json(
      {
        depositId,
        invoiceId,
        checkoutUrl: gatewayRes.checkoutUrl,
        amountBdt,
        amountUsd,
        status: 'Pending',
        gatewayConfigured: true,
      },
      201
    );
  }

  const note = gatewayRes.configured
    ? `Checkout notice: ${gatewayRes.error || 'TakaPulse checkout is temporarily unavailable'}`
    : 'Pending checkout activation';

  await c.env.DB.prepare(
    'UPDATE deposits SET gateway_invoice_id = ?, checkout_url = ?, admin_note = ? WHERE id = ?'
  )
    .bind(`TP-${depositId.slice(-8).toUpperCase()}`, '', note, depositId)
    .run();

  return c.json(
    {
      depositId,
      invoiceId: `TP-${depositId.slice(-8).toUpperCase()}`,
      checkoutUrl: null,
      amountBdt,
      amountUsd,
      status: 'Pending',
      gatewayConfigured: gatewayRes.configured,
      message: gatewayRes.configured
        ? gatewayRes.error || 'TakaPulse checkout is temporarily unavailable. Please retry or check status below.'
        : 'Your payment invoice has been created. Instant checkout is being finalized—please check status below once ready.',
    },
    201
  );
});

app.get('/panel/payments/status/:id', async (c: AppContext) => {
  const user = await resolveSessionUser(c, true);
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const id = c.req.param('id').trim();
  const deposit = await c.env.DB.prepare('SELECT * FROM deposits WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .first<DepositRow>();
  if (!deposit) return c.json({ error: 'Payment invoice not found.' }, 404);

  if (deposit.status === 'Pending' && deposit.gateway_invoice_id) {
    const statusRes = await checkTakaPulsePaymentStatus(c.env, deposit.gateway_invoice_id);
    if (statusRes.ok && statusRes.status && statusRes.status !== 'Pending') {
      await settleGatewayDeposit(c, deposit, {
        status: statusRes.status,
        method: statusRes.method,
        trxId: statusRes.trxId,
        senderNumber: statusRes.senderNumber,
        note: `Confirmed by TakaPulse Gateway (${statusRes.status})`,
        reviewer: 'TakaPulse',
      });
      const updated = await c.env.DB.prepare('SELECT * FROM deposits WHERE id = ? AND user_id = ?')
        .bind(id, user.id)
        .first<DepositRow>();
      return c.json({
        deposit: updated ?? deposit,
        gatewayChecked: true,
      });
    }
    return c.json({
      deposit,
      gatewayChecked: statusRes.configured,
      gatewayMessage: statusRes.configured
        ? statusRes.error || 'Payment is still awaiting confirmation on TakaPulse.'
        : 'Your invoice is saved and awaiting payment confirmation.',
    });
  }

  return c.json({ deposit, gatewayChecked: true });
});

async function handleTakaPulseWebhook(c: AppContext) {
  const cfg = await resolveTakaPulseConfig(c.env);
  if (!cfg.configured) {
    return c.json({ error: 'Payment gateway not configured.' }, 503);
  }

  const incomingKey = (
    c.req.header('X-API-Key') ||
    c.req.header('x-api-key') ||
    c.req.header('X-Brand-Key') ||
    c.req.header('x-brand-key') ||
    ''
  ).trim();
  const enc = new TextEncoder();
  if (!incomingKey || !timingSafeEqual(enc.encode(incomingKey), enc.encode(cfg.apiKey))) {
    return c.json({ error: 'Unauthorized gateway callback.' }, 401);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const orderId = String(body.order_id || '').trim();
  const invoiceId = String(body.invoice_id || body.payment_id || '').trim();
  const rawStatus = String(body.status || '').toLowerCase();

  let deposit: DepositRow | null = null;
  if (orderId) {
    deposit = await c.env.DB.prepare('SELECT * FROM deposits WHERE id = ?').bind(orderId).first<DepositRow>();
  }
  if (!deposit && invoiceId) {
    deposit = await c.env.DB.prepare('SELECT * FROM deposits WHERE gateway_invoice_id = ?')
      .bind(invoiceId)
      .first<DepositRow>();
  }
  if (!deposit) {
    return c.json({ error: 'Invoice not found.' }, 404);
  }

  const mappedStatus: 'Approved' | 'Rejected' | 'Expired' | null =
    rawStatus === 'paid' || rawStatus === 'completed' || rawStatus === 'success' || rawStatus === 'approved'
      ? 'Approved'
      : rawStatus === 'expired'
        ? 'Expired'
        : rawStatus === 'failed' || rawStatus === 'canceled' || rawStatus === 'rejected'
          ? 'Rejected'
          : null;

  if (!mappedStatus) {
    return c.json({ ok: true, status: deposit.status });
  }

  await settleGatewayDeposit(c, deposit, {
    status: mappedStatus,
    method: body.payment_method ? String(body.payment_method) : body.method ? String(body.method) : undefined,
    trxId: body.trx_id ? String(body.trx_id) : body.transaction_id ? String(body.transaction_id) : undefined,
    senderNumber: body.sender_number ? String(body.sender_number) : undefined,
    note: `Webhook confirmed via TakaPulse (${mappedStatus})`,
    reviewer: 'TakaPulse Webhook',
  });

  return c.json({ ok: true, depositId: deposit.id, status: mappedStatus });
}

app.post('/webhooks/takapulse', handleTakaPulseWebhook);
app.post('/payments/takapulse/webhook', handleTakaPulseWebhook);

// ============================================================================
// 5. STANDARD SMM PANEL V2 RESELLER API (/api/v2)
// ============================================================================
async function parseSmmV2Payload(c: AppContext): Promise<Record<string, string>> {
  const contentType = c.req.header('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  }
  if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
    const form = await c.req.parseBody();
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(form)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }
  const url = new URL(c.req.url);
  const out: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

app.post('/v2', async (c: AppContext) => {
  const body = await parseSmmV2Payload(c);
  const apiKey = (body.key || '').trim();
  const action = (body.action || '').trim().toLowerCase();

  if (!apiKey) {
    return c.json({ error: 'API key is required' }, 401);
  }

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE api_key = ?')
    .bind(apiKey)
    .first<AuthUser>();
  if (!user || user.status !== 'active') {
    return c.json({ error: 'Invalid API key' }, 401);
  }

  if (action === 'services') {
    const res = await c.env.DB.prepare(
      `SELECT s.*, c.name as category_name, c.platform
       FROM services s
       JOIN categories c ON c.id = s.category_id
       WHERE s.is_active = 1
       ORDER BY s.id ASC`
    ).all<ServiceRow>();

    return c.json(
      (res.results ?? []).map((s) => ({
        service: s.id,
        name: s.name,
        type: s.service_type,
        category: s.category_name ?? 'General',
        rate: s.rate_per_1000.toFixed(4),
        min: String(s.min_qty),
        max: String(s.max_qty),
        refill: Boolean(s.refill_supported),
        cancel: Boolean(s.cancel_supported),
      }))
    );
  }

  if (action === 'balance') {
    return c.json({
      balance: user.balance_usd.toFixed(4),
      currency: 'USD',
    });
  }

  if (action === 'add') {
    const serviceId = Number(body.service);
    const quantity = Number(body.quantity);
    const link = (body.link || '').trim();
    if (!Number.isInteger(serviceId) || !Number.isInteger(quantity) || !link) {
      return c.json({ error: 'Parameters service, link, and quantity are required' }, 400);
    }
    const result = await placeOrderCore(c, user, { serviceId, link, quantity });
    if (!result.ok) {
      return c.json({ error: result.error }, result.status);
    }
    return c.json({ order: result.orderId });
  }

  if (action === 'status') {
    if (body.orders) {
      const ids = body.orders
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, 50);
      const map: Record<string, unknown> = {};
      for (const id of ids) {
        const ord = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<OrderRow>();
        map[String(id)] = ord
          ? {
              charge: ord.charge_usd.toFixed(4),
              start_count: String(ord.start_count),
              status: ord.status,
              remains: String(ord.remains),
              currency: 'USD',
            }
          : { error: 'Incorrect order ID' };
      }
      return c.json(map);
    }

    const orderId = Number(body.order);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return c.json({ error: 'Incorrect order ID' }, 400);
    }
    const ord = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .bind(orderId, user.id)
      .first<OrderRow>();
    if (!ord) return c.json({ error: 'Incorrect order ID' }, 404);
    return c.json({
      charge: ord.charge_usd.toFixed(4),
      start_count: String(ord.start_count),
      status: ord.status,
      remains: String(ord.remains),
      currency: 'USD',
    });
  }

  return c.json({ error: 'Unsupported action. Use services, add, status, or balance.' }, 400);
});

// ============================================================================
// 6. ADMIN CONTROL WORKSPACE (/api/admin/* — strictly requires Admin role)
// ============================================================================
app.get('/admin/overview', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const [statsRes, userStatsRes, pendingDepRes, provRes, ordersRes, depositsRes, servicesRes, annRes] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT count(*) as total_orders,
              sum(case when status in ('Pending', 'In Progress') then 1 else 0 end) as pending_orders,
              sum(case when refill_status in ('Requested', 'Refilling') then 1 else 0 end) as refill_requests,
              sum(case when cancel_status = 'Requested' then 1 else 0 end) as cancel_requests,
              coalesce(sum(charge_usd - refunded_usd), 0) as total_revenue_usd
       FROM orders`
    ),
    c.env.DB.prepare('SELECT count(*) as total_users, coalesce(sum(balance_usd), 0) as total_user_balance FROM users'),
    c.env.DB.prepare("SELECT count(*) as pending_deposits FROM deposits WHERE status = 'Pending'"),
    c.env.DB.prepare('SELECT * FROM providers ORDER BY created_at DESC'),
    c.env.DB.prepare(
      `SELECT o.*, s.name as service_name, s.refill_supported, s.cancel_supported, c.platform, u.email as user_email, u.name as user_name
       FROM orders o
       JOIN services s ON s.id = o.service_id
       JOIN categories c ON c.id = s.category_id
       JOIN users u ON u.id = o.user_id
       ORDER BY o.id DESC
       LIMIT 100`
    ),
    c.env.DB.prepare(
      `SELECT d.*, u.email as user_email, u.name as user_name
       FROM deposits d
       JOIN users u ON u.id = d.user_id
       ORDER BY d.created_at DESC
       LIMIT 60`
    ),
    c.env.DB.prepare(
      `SELECT s.*, c.name as category_name, c.platform
       FROM services s
       JOIN categories c ON c.id = s.category_id
       WHERE s.is_active = 1
       ORDER BY s.id ASC`
    ),
    c.env.DB.prepare('SELECT * FROM announcements WHERE is_active = 1 ORDER BY created_at DESC'),
  ]);

  const orderStats = (statsRes.results?.[0] as Record<string, number>) || {};
  const userStats = (userStatsRes.results?.[0] as Record<string, number>) || {};
  const depStats = (pendingDepRes.results?.[0] as Record<string, number>) || {};

  const providers = ((provRes.results ?? []) as ProviderRow[]).map((p) => ({
    ...p,
    api_key: maskApiKey(p.api_key),
  }));

  return c.json({
    admin: { id: admin.id, email: admin.email, name: admin.name },
    metrics: {
      totalOrders: Number(orderStats.total_orders ?? 0),
      pendingOrders: Number(orderStats.pending_orders ?? 0),
      refillRequests: Number(orderStats.refill_requests ?? 0),
      cancelRequests: Number(orderStats.cancel_requests ?? 0),
      totalRevenueUsd: Number(orderStats.total_revenue_usd ?? 0),
      totalUsers: Number(userStats.total_users ?? 0),
      totalUserBalanceUsd: Number(userStats.total_user_balance ?? 0),
      pendingDeposits: Number(depStats.pending_deposits ?? 0),
    },
    providers,
    orders: (ordersRes.results ?? []) as OrderRow[],
    deposits: (depositsRes.results ?? []) as DepositRow[],
    announcements: (annRes.results ?? []) as AnnouncementRow[],
    servicesCount: (servicesRes.results ?? []).length,
  });
});

const CreateProviderSchema = z.object({
  name: z.string().trim().min(2).max(80),
  apiUrl: z.string().trim().url().max(240),
  apiKey: z.string().trim().min(6).max(160),
  markupPercent: z.coerce.number().min(0).max(500).default(25),
});

app.post('/admin/providers', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const parsed = CreateProviderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Enter a valid provider name, API URL, API key, and markup %.' }, 400);
  }

  if (!isSafeExternalUrl(parsed.data.apiUrl)) {
    return c.json({ error: 'Provider URL must be a public http(s) endpoint.' }, 400);
  }

  let balance = 0;
  let currency = 'USD';
  try {
    const bal = await fetchProviderBalance(parsed.data.apiUrl, parsed.data.apiKey);
    balance = bal.balance;
    currency = bal.currency;
  } catch {
    // Allow saving provider even if remote balance check timed out (3s limit)
  }

  const id = generateId('prov');
  await c.env.DB.prepare(
    'INSERT INTO providers (id, name, api_url, api_key, markup_percent, currency, balance) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(id, parsed.data.name, parsed.data.apiUrl, parsed.data.apiKey, parsed.data.markupPercent, currency, balance)
    .run();

  return c.json({ id, balance, currency }, 201);
});

const UpdateProviderSchema = z.object({
  markupPercent: z.coerce.number().min(0).max(500),
  isActive: z.boolean(),
});

app.patch('/admin/providers/:id', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const id = c.req.param('id');
  const parsed = UpdateProviderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Invalid provider update payload.' }, 400);

  await c.env.DB.prepare('UPDATE providers SET markup_percent = ?, is_active = ?, updated_at = ? WHERE id = ?')
    .bind(parsed.data.markupPercent, parsed.data.isActive ? 1 : 0, new Date().toISOString(), id)
    .run();
  return c.json({ ok: true });
});

app.post('/admin/providers/:id/import', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const id = c.req.param('id');
  const provider = await c.env.DB.prepare('SELECT * FROM providers WHERE id = ?').bind(id).first<ProviderRow>();
  if (!provider) return c.json({ error: 'Provider not found.' }, 404);

  try {
    const [bal, upstreamServices] = await Promise.all([
      fetchProviderBalance(provider.api_url, provider.api_key).catch(() => ({
        balance: provider.balance,
        currency: provider.currency,
      })),
      fetchProviderServices(provider.api_url, provider.api_key),
    ]);

    const now = new Date().toISOString();
    await c.env.DB.prepare('UPDATE providers SET balance = ?, last_synced_at = ?, updated_at = ? WHERE id = ?')
      .bind(bal.balance, now, now, provider.id)
      .run();

    const importedCount = Math.min(upstreamServices.length, 12);
    for (let i = 0; i < importedCount; i++) {
      const item = upstreamServices[i];
      const lowerCat = item.category.toLowerCase();
      let categoryId = 'cat_ig_likes';
      if (lowerCat.includes('instagram') && lowerCat.includes('follower')) categoryId = 'cat_ig_followers';
      else if (lowerCat.includes('tiktok')) categoryId = 'cat_tt_growth';
      else if (lowerCat.includes('youtube')) categoryId = 'cat_yt_monetize';
      else if (lowerCat.includes('facebook')) categoryId = 'cat_fb_page';
      else if (lowerCat.includes('telegram')) categoryId = 'cat_tg_members';

      const retailRate = applyMarkupPercent(item.rate, provider.markup_percent);
      await c.env.DB.prepare(
        `INSERT INTO services (category_id, provider_id, provider_service_id, name, service_type, rate_per_1000, provider_rate_per_1000, min_qty, max_qty, avg_time, refill_supported, cancel_supported, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          categoryId,
          provider.id,
          item.service,
          item.name,
          item.type,
          retailRate,
          item.rate,
          item.min,
          item.max,
          '15 mins',
          item.refill ? 1 : 0,
          item.cancel ? 1 : 0,
          item.description || `Synced from ${provider.name} (+${provider.markup_percent}% markup).`
        )
        .run();
    }

    return c.json({
      ok: true,
      importedCount,
      balance: bal.balance,
      markupPercent: provider.markup_percent,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Failed to import services within 3-second timeout.' },
      502
    );
  }
});

app.delete('/admin/providers/:id', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);
  await c.env.DB.prepare('DELETE FROM providers WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ ok: true });
});

const AdminOrderUpdateSchema = z.object({
  status: z.enum(['Pending', 'In Progress', 'Completed', 'Partial', 'Canceled']),
  startCount: z.coerce.number().int().min(0).optional(),
  remains: z.coerce.number().int().min(0).optional(),
  refillStatus: z.enum(['None', 'Requested', 'Refilling', 'Completed', 'Rejected']).optional(),
  cancelStatus: z.enum(['None', 'Requested', 'Approved', 'Rejected']).optional(),
  action: z.enum(['update', 'full_refund', 'partial_refund', 'approve_cancel', 'reject_cancel']).default('update'),
});

app.patch('/admin/orders/:id', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const orderId = Number(c.req.param('id'));
  const order = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first<OrderRow>();
  if (!order) return c.json({ error: 'Order not found.' }, 404);

  const parsed = AdminOrderUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Invalid order update payload.' }, 400);

  const now = new Date().toISOString();
  const nextStart = parsed.data.startCount ?? order.start_count;
  let nextRemains = parsed.data.remains ?? order.remains;
  let nextStatus: OrderStatus = parsed.data.status;
  const nextRefill: RefillStatus = parsed.data.refillStatus ?? order.refill_status;
  let nextCancel: CancelStatus = parsed.data.cancelStatus ?? order.cancel_status;

  let additionalRefund = 0;
  if (parsed.data.action === 'full_refund' || parsed.data.action === 'approve_cancel') {
    nextStatus = 'Canceled';
    nextRemains = order.quantity;
    if (parsed.data.action === 'approve_cancel') nextCancel = 'Approved';
    additionalRefund = Math.max(0, roundMoney(order.charge_usd - order.refunded_usd, 4));
  } else if (parsed.data.action === 'reject_cancel') {
    nextCancel = 'Rejected';
  } else if (parsed.data.action === 'partial_refund') {
    nextStatus = 'Partial';
    const effectiveRemains = Math.max(1, Math.min(nextRemains || Math.round(order.quantity * 0.25), order.quantity));
    nextRemains = effectiveRemains;
    const targetRefund = calculatePartialRefund(order.charge_usd, order.quantity, effectiveRemains);
    additionalRefund = Math.max(0, roundMoney(targetRefund - order.refunded_usd, 4));
  } else if (nextStatus === 'Completed') {
    nextRemains = 0;
  }

  const nextRefundedTotal = roundMoney(order.refunded_usd + additionalRefund, 4);

  if (additionalRefund > 0) {
    const userRow = await c.env.DB.prepare(
      'SELECT id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at FROM users WHERE id = ?'
    )
      .bind(order.user_id)
      .first<AuthUser>();
    const newBalance = roundMoney((userRow?.balance_usd ?? 0) + additionalRefund, 4);

    await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE orders SET status = ?, start_count = ?, remains = ?, refill_status = ?, cancel_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? WHERE id = ?'
      ).bind(nextStatus, nextStart, nextRemains, nextRefill, nextCancel, nextRefundedTotal, null, now, order.id),
      c.env.DB.prepare('UPDATE users SET balance_usd = balance_usd + ?, updated_at = ? WHERE id = ?').bind(
        additionalRefund,
        now,
        order.user_id
      ),
      c.env.DB.prepare(
        'INSERT INTO transactions (id, user_id, type, amount_usd, balance_after_usd, reference_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        generateId('tx'),
        order.user_id,
        parsed.data.action === 'partial_refund' ? 'partial_refund' : 'refund',
        additionalRefund,
        newBalance,
        String(order.id),
        `Admin ${parsed.data.action === 'partial_refund' ? 'partial refund' : 'cancel & refund'} for order #${order.id}`
      ),
    ]);
  } else {
    await c.env.DB.prepare(
      'UPDATE orders SET status = ?, start_count = ?, remains = ?, refill_status = ?, cancel_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? WHERE id = ?'
    )
      .bind(
        nextStatus,
        nextStart,
        nextRemains,
        nextRefill,
        nextCancel,
        nextRefundedTotal,
        order.provider_sync_error,
        now,
        order.id
      )
      .run();
  }

  return c.json({
    ok: true,
    orderId: order.id,
    status: nextStatus,
    cancelStatus: nextCancel,
    refundedUsd: additionalRefund,
  });
});

const CreateAnnouncementSchema = z.object({
  title: z.string().trim().min(4).max(120),
  message: z.string().trim().min(6).max(320),
  category: z.enum(['Fast Running', 'Price Drop', 'Notice', 'New Service']).default('Notice'),
  serviceId: z.coerce.number().int().positive().optional().nullable(),
});

app.post('/admin/announcements', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const parsed = CreateAnnouncementSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Enter a valid title, category, and message.' }, 400);

  const id = generateId('ann');
  await c.env.DB.prepare(
    'INSERT INTO announcements (id, title, message, category, service_id) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(id, parsed.data.title, parsed.data.message, parsed.data.category, parsed.data.serviceId ?? null)
    .run();

  return c.json({ ok: true, id }, 201);
});

app.delete('/admin/announcements/:id', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);
  await c.env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ ok: true });
});

const ReviewDepositSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  note: z.string().trim().max(200).optional(),
});

app.patch('/admin/deposits/:id', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const id = c.req.param('id');
  const deposit = await c.env.DB.prepare('SELECT * FROM deposits WHERE id = ?').bind(id).first<DepositRow>();
  if (!deposit) return c.json({ error: 'Deposit record not found.' }, 404);
  if (deposit.status !== 'Pending') {
    return c.json({ error: `Deposit has already been ${deposit.status.toLowerCase()}.` }, 409);
  }

  const parsed = ReviewDepositSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Invalid deposit review decision.' }, 400);

  const now = new Date().toISOString();
  const adminNote =
    parsed.data.note || (parsed.data.decision === 'Approved' ? 'Verified and credited by admin' : 'Transaction ID not found');

  if (parsed.data.decision === 'Approved') {
    const userRow = await c.env.DB.prepare(
      'SELECT id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at FROM users WHERE id = ?'
    )
      .bind(deposit.user_id)
      .first<AuthUser>();
    const newBalance = roundMoney((userRow?.balance_usd ?? 0) + deposit.amount_usd, 4);

    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE deposits SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?').bind(
        'Approved',
        adminNote,
        admin.email,
        now,
        deposit.id
      ),
      c.env.DB.prepare('UPDATE users SET balance_usd = balance_usd + ?, updated_at = ? WHERE id = ?').bind(
        deposit.amount_usd,
        now,
        deposit.user_id
      ),
      c.env.DB.prepare(
        'INSERT INTO transactions (id, user_id, type, amount_usd, balance_after_usd, reference_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        generateId('tx'),
        deposit.user_id,
        'deposit',
        deposit.amount_usd,
        newBalance,
        deposit.id,
        `${deposit.method} deposit ${deposit.trx_id} approved (৳${deposit.amount_bdt})`
      ),
    ]);
  } else {
    await c.env.DB.prepare('UPDATE deposits SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?')
      .bind('Rejected', adminNote, admin.email, now, deposit.id)
      .run();
  }

  return c.json({ ok: true, id: deposit.id, status: parsed.data.decision });
});

app.post('/admin/cron-sync', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const summary = await syncPendingOrdersWithProviders(c.env);
  return c.json(summary);
});

const PaymentSettingsSchema = z.object({
  takapulse_enabled: z.union([z.boolean(), z.enum(['0', '1'])]),
  takapulse_base_url: z.string().trim().max(300).default(''),
  takapulse_brand_key: z.string().trim().max(300).optional().default(''),
});

app.get('/admin/payment-settings', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const cfg = await resolveTakaPulseConfig(c.env);
  return c.json({
    takapulse_enabled: cfg.enabled ? '1' : '0',
    takapulse_base_url: cfg.url,
    has_brand_key: cfg.hasBrandKey,
  });
});

app.post('/admin/payment-settings', async (c: AppContext) => {
  const admin = await requireAdmin(c);
  if (!admin) return c.json({ error: 'Admin authorization required.' }, 401);

  const parsed = PaymentSettingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Invalid payment gateway settings payload.' }, 400);
  }

  const enabledStr: '1' | '0' =
    parsed.data.takapulse_enabled === true || parsed.data.takapulse_enabled === '1' ? '1' : '0';
  const normalizedUrl = normalizeBaseUrl(parsed.data.takapulse_base_url);
  const newBrandKey = parsed.data.takapulse_brand_key.trim();

  if (normalizedUrl.length > 0 && !isSafeExternalUrl(normalizedUrl)) {
    return c.json({ error: 'App Base URL must be a valid public https:// or http:// URL.' }, 400);
  }

  const existingCfg = await resolveTakaPulseConfig(c.env);
  const effectiveHasKey = Boolean(newBrandKey || existingCfg.hasBrandKey);

  if (enabledStr === '1') {
    if (!normalizedUrl) {
      return c.json({ error: 'App Base URL is required when TakaPulse is enabled.' }, 400);
    }
    if (!effectiveHasKey) {
      return c.json({ error: 'Brand Key is required when enabling TakaPulse.' }, 400);
    }
  }

  const now = new Date().toISOString();
  const upsertSql =
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at';

  const statements = [
    c.env.DB.prepare(upsertSql).bind(TAKAPULSE_SETTING_KEYS.enabled, enabledStr, now),
    c.env.DB.prepare(upsertSql).bind(TAKAPULSE_SETTING_KEYS.baseUrl, normalizedUrl, now),
  ];

  if (newBrandKey.length > 0) {
    statements.push(
      c.env.DB.prepare(upsertSql).bind(TAKAPULSE_SETTING_KEYS.brandKey, newBrandKey, now)
    );
  }

  await c.env.DB.batch(statements);

  return c.json({
    ok: true,
    takapulse_enabled: enabledStr,
    takapulse_base_url: normalizedUrl,
    has_brand_key: effectiveHasKey,
  });
});

export { app };
