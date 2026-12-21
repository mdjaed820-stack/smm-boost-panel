import type {
  AnnouncementRow,
  CategoryRow,
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1Result,
  DepositRow,
  OrderRow,
  ProviderRow,
  ServiceRow,
  TicketRow,
  TransactionRow,
  UserRole,
} from '@/worker/types';
import { roundMoney } from '@/lib/smm-math';

interface StoredUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  balance_usd: number;
  total_spent_usd: number;
  api_key: string;
  status: 'active' | 'suspended';
  created_at: string;
  updated_at: string;
}

interface StoredSettingRow {
  key: string;
  value: string;
  updated_at: string;
}

interface LocalStore {
  users: StoredUserRow[];
  categories: CategoryRow[];
  providers: ProviderRow[];
  services: ServiceRow[];
  orders: OrderRow[];
  deposits: DepositRow[];
  transactions: TransactionRow[];
  tickets: TicketRow[];
  announcements: AnnouncementRow[];
  settings: StoredSettingRow[];
  nextServiceId: number;
  nextOrderId: number;
}

const GLOBAL_STORE_KEY = '__BOOSTGRID_LOCAL_D1_STORE__';

function nowIso(offsetMinutes = 0): string {
  return new Date(Date.now() - offsetMinutes * 60 * 1000).toISOString();
}

function createInitialStore(): LocalStore {
  const created = nowIso(1440);
  const categories: CategoryRow[] = [
    { id: 'cat_ig_followers', slug: 'instagram-followers', name: 'Instagram Followers — High Retention', platform: 'Instagram', sort_order: 1, is_active: 1, created_at: created },
    { id: 'cat_ig_likes', slug: 'instagram-likes-views', name: 'Instagram Likes, Reels & Views', platform: 'Instagram', sort_order: 2, is_active: 1, created_at: created },
    { id: 'cat_tt_growth', slug: 'tiktok-growth', name: 'TikTok Followers, Views & Likes', platform: 'TikTok', sort_order: 3, is_active: 1, created_at: created },
    { id: 'cat_yt_monetize', slug: 'youtube-growth', name: 'YouTube Views, Subscribers & Watchtime', platform: 'YouTube', sort_order: 4, is_active: 1, created_at: created },
    { id: 'cat_fb_page', slug: 'facebook-page', name: 'Facebook Page Followers & Post Reach', platform: 'Facebook', sort_order: 5, is_active: 1, created_at: created },
    { id: 'cat_tg_members', slug: 'telegram-channel', name: 'Telegram Channel Members & Views', platform: 'Telegram', sort_order: 6, is_active: 1, created_at: created },
  ];

  const providers: ProviderRow[] = [
    {
      id: 'prov_peaksmm',
      name: 'PeakSMM Wholesale',
      api_url: 'https://peaksmm.example.com/api/v2',
      api_key: 'pk_upstream_demo_9941f8c2a1b4',
      markup_percent: 32,
      currency: 'USD',
      balance: 482.65,
      is_active: 1,
      last_synced_at: nowIso(8),
      created_at: created,
      updated_at: nowIso(8),
    },
    {
      id: 'prov_dhakaboost',
      name: 'DhakaDirect Fulfillment',
      api_url: 'https://api.dhakadirect.example.com/v2',
      api_key: 'dd_upstream_demo_7721e4d9c0a8',
      markup_percent: 25,
      currency: 'USD',
      balance: 215.4,
      is_active: 1,
      last_synced_at: nowIso(14),
      created_at: created,
      updated_at: nowIso(14),
    },
  ];

  const services: ServiceRow[] = [
    {
      id: 101,
      category_id: 'cat_ig_followers',
      provider_id: 'prov_peaksmm',
      provider_service_id: '4101',
      name: 'Instagram Real-Look Followers [30 Days Refill · Instant]',
      service_type: 'Default',
      rate_per_1000: 1.45,
      provider_rate_per_1000: 1.05,
      min_qty: 100,
      max_qty: 100000,
      avg_time: '12 mins',
      refill_supported: 1,
      cancel_supported: 1,
      dripfeed_supported: 1,
      description: 'High-retention global profiles with bio and posts. Public account required before ordering. 30-day refill guarantee included.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 102,
      category_id: 'cat_ig_followers',
      provider_id: 'prov_peaksmm',
      provider_service_id: '4109',
      name: 'Instagram Organic Quality Followers [365 Days Refill]',
      service_type: 'Default',
      rate_per_1000: 2.8,
      provider_rate_per_1000: 2.1,
      min_qty: 50,
      max_qty: 50000,
      avg_time: '24 mins',
      refill_supported: 1,
      cancel_supported: 0,
      dripfeed_supported: 1,
      description: 'Gradual drip-style delivery from aged accounts. Minimal drop rate (<2%) with full 365-day refill protection.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 103,
      category_id: 'cat_ig_likes',
      provider_id: 'prov_peaksmm',
      provider_service_id: '4204',
      name: 'Instagram Instant Likes [Non-Drop · Reels & Posts]',
      service_type: 'Default',
      rate_per_1000: 0.42,
      provider_rate_per_1000: 0.28,
      min_qty: 50,
      max_qty: 50000,
      avg_time: '4 mins',
      refill_supported: 1,
      cancel_supported: 1,
      dripfeed_supported: 1,
      description: 'Fast likes for posts, carousels, and Reels. Starts within 2-5 minutes. Supports up to 20k/hour speed.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 104,
      category_id: 'cat_ig_likes',
      provider_id: 'prov_peaksmm',
      provider_service_id: '4211',
      name: 'Instagram Reels Views [Ultra-Fast · Reach Boost]',
      service_type: 'Default',
      rate_per_1000: 0.14,
      provider_rate_per_1000: 0.08,
      min_qty: 500,
      max_qty: 5000000,
      avg_time: '3 mins',
      refill_supported: 0,
      cancel_supported: 0,
      dripfeed_supported: 1,
      description: 'Instant Reels video views with reach impressions. Ideal for boosting viral momentum on fresh uploads.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 201,
      category_id: 'cat_tt_growth',
      provider_id: 'prov_peaksmm',
      provider_service_id: '5102',
      name: 'TikTok Followers [Non-Drop · 30 Days Refill]',
      service_type: 'Default',
      rate_per_1000: 2.15,
      provider_rate_per_1000: 1.6,
      min_qty: 100,
      max_qty: 100000,
      avg_time: '18 mins',
      refill_supported: 1,
      cancel_supported: 1,
      dripfeed_supported: 1,
      description: 'Stable TikTok followers delivered smoothly. Enter full profile URL or @username. Account must be public.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 202,
      category_id: 'cat_tt_growth',
      provider_id: 'prov_peaksmm',
      provider_service_id: '5108',
      name: 'TikTok Video Views [Instant · Max 10M]',
      service_type: 'Default',
      rate_per_1000: 0.09,
      provider_rate_per_1000: 0.05,
      min_qty: 1000,
      max_qty: 10000000,
      avg_time: '2 mins',
      refill_supported: 0,
      cancel_supported: 0,
      dripfeed_supported: 1,
      description: 'High-speed TikTok video views with near-instant start. Great for campaign launches and creator boosts.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 203,
      category_id: 'cat_tt_growth',
      provider_id: 'prov_peaksmm',
      provider_service_id: '5114',
      name: 'TikTok Likes [High Speed · Refill]',
      service_type: 'Default',
      rate_per_1000: 0.58,
      provider_rate_per_1000: 0.39,
      min_qty: 100,
      max_qty: 200000,
      avg_time: '7 mins',
      refill_supported: 1,
      cancel_supported: 1,
      dripfeed_supported: 1,
      description: 'Smooth TikTok post likes with automatic start verification and 15-day refill coverage.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 301,
      category_id: 'cat_yt_monetize',
      provider_id: 'prov_peaksmm',
      provider_service_id: '6201',
      name: 'YouTube High-Retention Views [Non-Drop · Lifetime Refill]',
      service_type: 'Default',
      rate_per_1000: 2.4,
      provider_rate_per_1000: 1.85,
      min_qty: 500,
      max_qty: 1000000,
      avg_time: '35 mins',
      refill_supported: 1,
      cancel_supported: 0,
      dripfeed_supported: 1,
      description: '2-5 minute average watch retention from external & suggested traffic sources. Safe for active channels.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 302,
      category_id: 'cat_yt_monetize',
      provider_id: 'prov_peaksmm',
      provider_service_id: '6209',
      name: 'YouTube Subscribers [Real Active · 30 Days Refill]',
      service_type: 'Default',
      rate_per_1000: 8.9,
      provider_rate_per_1000: 6.8,
      min_qty: 100,
      max_qty: 25000,
      avg_time: '1 hr 15 mins',
      refill_supported: 1,
      cancel_supported: 0,
      dripfeed_supported: 0,
      description: 'Natural daily delivery speed (150-300/day) to protect channel standing. Subscriber count must be visible.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 401,
      category_id: 'cat_fb_page',
      provider_id: 'prov_dhakaboost',
      provider_service_id: '7101',
      name: 'Facebook Page Followers + Likes [Bangladesh & Global Mix]',
      service_type: 'Default',
      rate_per_1000: 1.95,
      provider_rate_per_1000: 1.4,
      min_qty: 100,
      max_qty: 100000,
      avg_time: '22 mins',
      refill_supported: 1,
      cancel_supported: 1,
      dripfeed_supported: 1,
      description: 'Works for Classic and New Page Experience profiles. Includes 30-day refill and steady completion.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 402,
      category_id: 'cat_fb_page',
      provider_id: 'prov_dhakaboost',
      provider_service_id: '7106',
      name: 'Facebook Post Reactions [Mix Like & Love · Fast]',
      service_type: 'Default',
      rate_per_1000: 0.85,
      provider_rate_per_1000: 0.6,
      min_qty: 50,
      max_qty: 50000,
      avg_time: '9 mins',
      refill_supported: 0,
      cancel_supported: 1,
      dripfeed_supported: 0,
      description: 'Public posts, photos, and videos supported. Natural blend of Like and Love reactions.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 501,
      category_id: 'cat_tg_members',
      provider_id: 'prov_dhakaboost',
      provider_service_id: '8102',
      name: 'Telegram Channel Members [Non-Drop · 60 Days Refill]',
      service_type: 'Default',
      rate_per_1000: 1.65,
      provider_rate_per_1000: 1.18,
      min_qty: 100,
      max_qty: 200000,
      avg_time: '11 mins',
      refill_supported: 1,
      cancel_supported: 0,
      dripfeed_supported: 1,
      description: 'Public channels and groups supported. Zero drop guarantee for 60 days with instant start.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
    {
      id: 502,
      category_id: 'cat_tg_members',
      provider_id: 'prov_dhakaboost',
      provider_service_id: '8105',
      name: 'Telegram Post Views [Last 1 Post · Instant]',
      service_type: 'Default',
      rate_per_1000: 0.12,
      provider_rate_per_1000: 0.07,
      min_qty: 500,
      max_qty: 1000000,
      avg_time: '2 mins',
      refill_supported: 0,
      cancel_supported: 0,
      dripfeed_supported: 0,
      description: 'Instant channel post views to lift engagement ratios immediately after publishing.',
      is_active: 1,
      created_at: created,
      updated_at: created,
    },
  ];

  const users: StoredUserRow[] = [
    {
      id: 'usr_demo_reseller',
      email: 'arafat@boostgrid.store',
      name: 'Arafat Rahman',
      password_hash: '',
      role: 'user',
      balance_usd: 24.85,
      total_spent_usd: 64.5,
      api_key: 'bg_live_8f42c91a3b7e401d9e2c5a61f0b84e12',
      status: 'active',
      created_at: created,
      updated_at: nowIso(15),
    },
  ];

  const orders: OrderRow[] = [
    {
      id: 10482,
      user_id: 'usr_demo_reseller',
      service_id: 101,
      provider_id: 'prov_peaksmm',
      provider_order_id: 'PK-884120',
      link: 'https://instagram.com/dhakacraft.studio',
      quantity: 2500,
      charge_usd: 3.4438,
      start_count: 4820,
      remains: 640,
      status: 'In Progress',
      refill_status: 'None',
      cancel_status: 'None',
      is_drip_feed: 1,
      drip_runs: 5,
      drip_interval_minutes: 30,
      refunded_usd: 0,
      provider_sync_error: null,
      created_at: nowIso(19),
      updated_at: nowIso(4),
    },
    {
      id: 10481,
      user_id: 'usr_demo_reseller',
      service_id: 101,
      provider_id: 'prov_peaksmm',
      provider_order_id: 'PK-883904',
      link: 'https://instagram.com/urbanwear.bd',
      quantity: 2000,
      charge_usd: 2.755,
      start_count: 1140,
      remains: 0,
      status: 'Completed',
      refill_status: 'None',
      cancel_status: 'None',
      is_drip_feed: 0,
      drip_runs: 1,
      drip_interval_minutes: 0,
      refunded_usd: 0,
      provider_sync_error: null,
      created_at: nowIso(95),
      updated_at: nowIso(52),
    },
    {
      id: 10480,
      user_id: 'usr_demo_reseller',
      service_id: 401,
      provider_id: 'prov_dhakaboost',
      provider_order_id: 'DD-51903',
      link: 'https://facebook.com/chayabazaar.bd',
      quantity: 1500,
      charge_usd: 2.7788,
      start_count: 910,
      remains: 1500,
      status: 'Pending',
      refill_status: 'None',
      cancel_status: 'None',
      is_drip_feed: 0,
      drip_runs: 1,
      drip_interval_minutes: 0,
      refunded_usd: 0,
      provider_sync_error: null,
      created_at: nowIso(12),
      updated_at: nowIso(12),
    },
    {
      id: 10479,
      user_id: 'usr_demo_reseller',
      service_id: 301,
      provider_id: 'prov_peaksmm',
      provider_order_id: 'PK-882411',
      link: 'https://youtube.com/watch?v=9xK2mQpL8n0',
      quantity: 2000,
      charge_usd: 4.56,
      start_count: 340,
      remains: 420,
      status: 'Partial',
      refill_status: 'Requested',
      cancel_status: 'None',
      is_drip_feed: 0,
      drip_runs: 1,
      drip_interval_minutes: 0,
      refunded_usd: 0.9576,
      provider_sync_error: null,
      created_at: nowIso(340),
      updated_at: nowIso(210),
    },
    {
      id: 10478,
      user_id: 'usr_demo_reseller',
      service_id: 103,
      provider_id: 'prov_peaksmm',
      provider_order_id: null,
      link: 'https://instagram.com/p/C9mK2x_private_post/',
      quantity: 1000,
      charge_usd: 0.399,
      start_count: 0,
      remains: 1000,
      status: 'Canceled',
      refill_status: 'None',
      cancel_status: 'Approved',
      is_drip_feed: 0,
      drip_runs: 1,
      drip_interval_minutes: 0,
      refunded_usd: 0.399,
      provider_sync_error: 'Target profile was private at dispatch time',
      created_at: nowIso(720),
      updated_at: nowIso(695),
    },
  ];

  const deposits: DepositRow[] = [
    {
      id: 'dep_tp_9182',
      user_id: 'usr_demo_reseller',
      gateway: 'TakaPulse',
      gateway_invoice_id: 'TP-INV-908412',
      checkout_url: '',
      method: 'bKash',
      sender_number: '01715-884210',
      trx_id: 'BK98X4M2Q1',
      amount_bdt: 2400,
      amount_usd: 20,
      exchange_rate: 120,
      status: 'Approved',
      admin_note: 'Verified automatically by TakaPulse Gateway',
      reviewed_by: 'TakaPulse',
      created_at: nowIso(420),
      reviewed_at: nowIso(418),
    },
    {
      id: 'dep_tp_9189',
      user_id: 'usr_demo_reseller',
      gateway: 'TakaPulse',
      gateway_invoice_id: 'TP-INV-908590',
      checkout_url: '',
      method: 'Nagad',
      sender_number: '01814-331904',
      trx_id: '',
      amount_bdt: 1200,
      amount_usd: 10,
      exchange_rate: 120,
      status: 'Pending',
      admin_note: 'Awaiting TakaPulse payment confirmation',
      reviewed_by: null,
      created_at: nowIso(26),
      reviewed_at: null,
    },
  ];

  const transactions: TransactionRow[] = [
    {
      id: 'tx_seed_01',
      user_id: 'usr_demo_reseller',
      type: 'deposit',
      amount_usd: 20,
      balance_after_usd: 35.87,
      reference_id: 'dep_bkash_9182',
      note: 'bKash deposit BK98X4M2Q1 (৳2,400)',
      created_at: nowIso(418),
    },
    {
      id: 'tx_seed_02',
      user_id: 'usr_demo_reseller',
      type: 'order',
      amount_usd: -3.625,
      balance_after_usd: 24.85,
      reference_id: '10482',
      note: 'Order #10482 · Instagram Real-Look Followers (2,500)',
      created_at: nowIso(19),
    },
  ];

  const announcements: AnnouncementRow[] = [
    {
      id: 'ann_reels_drop',
      title: 'Instagram Reels Views Price Drop — $0.14 / 1K',
      message: 'Service #104 rate reduced by 22% with instant start under 3 minutes and full Drip-Feed support.',
      category: 'Price Drop',
      service_id: 104,
      is_active: 1,
      created_at: nowIso(45),
    },
    {
      id: 'ann_tt_fast',
      title: 'TikTok Followers & Views Running at Peak Speed',
      message: 'Services #201 and #202 are delivering smoothly with under 5-minute average start times today.',
      category: 'Fast Running',
      service_id: 201,
      is_active: 1,
      created_at: nowIso(180),
    },
    {
      id: 'ann_yt_delay',
      title: 'YouTube Subscribers Gradual Queue Notice',
      message: 'Service #302 is delivering steadily at 150–300/day to keep channels safe; expect up to 90 minutes before start.',
      category: 'Notice',
      service_id: 302,
      is_active: 1,
      created_at: nowIso(360),
    },
  ];

  return {
    users,
    categories,
    providers,
    services,
    orders,
    deposits,
    transactions,
    tickets: [],
    announcements,
    settings: [],
    nextServiceId: 600,
    nextOrderId: 10483,
  };
}

function getStore(): LocalStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = createInitialStore();
  }
  return g[GLOBAL_STORE_KEY] as LocalStore;
}

/**
 * Local Cloudflare D1-compatible runtime adapter for Next.js preview.
 * Supports every parameterized SQL query used by worker/app.ts & worker/cron.ts,
 * including `env.DB.batch([...])`, with zero runtime DDL.
 */
export function getLocalD1Database(): D1DatabaseLike {
  const executeQuery = async (sql: string, params: unknown[]): Promise<D1Result<Record<string, unknown>>> => {
    const store = getStore();
    const normalized = sql.replace(/\s+/g, ' ').trim();
    const lower = normalized.toLowerCase();

    // --- USERS ---
    if (lower.startsWith('select * from users where id = ?')) {
      const user = store.users.find((u) => u.id === params[0]);
      return { results: user ? [{ ...user }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select * from users where email = ?')) {
      const email = String(params[0]).toLowerCase();
      const user = store.users.find((u) => u.email.toLowerCase() === email);
      return { results: user ? [{ ...user }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select * from users where api_key = ?')) {
      const user = store.users.find((u) => u.api_key === params[0]);
      return { results: user ? [{ ...user }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith("select count(*) as count from users where role = 'admin'")) {
      const count = store.users.filter((u) => u.role === 'admin').length;
      return { results: [{ count }], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith("select * from users where role = 'admin' limit 1")) {
      const admin = store.users.find((u) => u.role === 'admin');
      return { results: admin ? [{ ...admin }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at from users where id = ?')) {
      const user = store.users.find((u) => u.id === params[0]);
      if (!user) return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
      const { password_hash: _ph, updated_at: _ua, ...safe } = user;
      return { results: [safe], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select count(*) as total_users, coalesce(sum(balance_usd), 0) as total_user_balance')) {
      const totalUsers = store.users.length;
      const totalBalance = roundMoney(store.users.reduce((acc, u) => acc + u.balance_usd, 0), 2);
      return { results: [{ total_users: totalUsers, total_user_balance: totalBalance }], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert into users')) {
      const [id, email, name, password_hash, role, balance_usd, api_key] = params;
      const now = nowIso();
      store.users.push({
        id: String(id),
        email: String(email).toLowerCase(),
        name: String(name),
        password_hash: String(password_hash),
        role: (role as UserRole) || 'user',
        balance_usd: Number(balance_usd ?? 0),
        total_spent_usd: 0,
        api_key: String(api_key),
        status: 'active',
        created_at: now,
        updated_at: now,
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }
    if (lower.startsWith('update users set balance_usd = balance_usd - ?, total_spent_usd = total_spent_usd + ?')) {
      const [charge1, charge2, userId, minBalance] = params;
      const user = store.users.find((u) => u.id === userId);
      if (!user || user.balance_usd < Number(minBalance)) {
        return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
      }
      user.balance_usd = roundMoney(user.balance_usd - Number(charge1), 4);
      user.total_spent_usd = roundMoney(user.total_spent_usd + Number(charge2), 4);
      user.updated_at = nowIso();
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }
    if (lower.startsWith('update users set balance_usd = balance_usd + ?, updated_at = ? where id = ?')) {
      const [credit, updatedAt, userId] = params;
      const user = store.users.find((u) => u.id === userId);
      if (!user) return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
      user.balance_usd = roundMoney(user.balance_usd + Number(credit), 4);
      user.updated_at = String(updatedAt);
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }
    if (lower.startsWith('update users set api_key = ?, updated_at = ? where id = ?')) {
      const [apiKey, updatedAt, userId] = params;
      const user = store.users.find((u) => u.id === userId);
      if (user) {
        user.api_key = String(apiKey);
        user.updated_at = String(updatedAt);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    // --- CATEGORIES ---
    if (lower.startsWith('select * from categories where is_active = 1 order by sort_order asc')) {
      const rows = store.categories
        .filter((c) => c.is_active === 1)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((c) => ({ ...c }));
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert or ignore into categories')) {
      const [id, slug, name, platform, sort_order] = params;
      if (!store.categories.some((c) => c.id === id || c.slug === slug)) {
        store.categories.push({
          id: String(id),
          slug: String(slug),
          name: String(name),
          platform: String(platform),
          sort_order: Number(sort_order ?? 10),
          is_active: 1,
          created_at: nowIso(),
        });
      }
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }

    // --- SERVICES ---
    if (lower.includes('from services s join categories c on c.id = s.category_id where s.is_active = 1')) {
      const rows = store.services
        .filter((s) => s.is_active === 1)
        .map((s) => {
          const cat = store.categories.find((c) => c.id === s.category_id);
          return {
            ...s,
            category_name: cat?.name ?? 'General',
            platform: cat?.platform ?? 'Social',
          };
        })
        .sort((a, b) => a.id - b.id);
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select s.*, c.name as category_name, c.platform from services s join categories c on c.id = s.category_id where s.id = ?')) {
      const s = store.services.find((svc) => svc.id === Number(params[0]) && svc.is_active === 1);
      if (!s) return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
      const cat = store.categories.find((c) => c.id === s.category_id);
      return {
        results: [{ ...s, category_name: cat?.name ?? 'General', platform: cat?.platform ?? 'Social' }],
        success: true,
        meta: { changes: 0, last_row_id: 0 },
      };
    }
    if (lower.startsWith('insert into services')) {
      const [
        category_id,
        provider_id,
        provider_service_id,
        name,
        service_type,
        rate_per_1000,
        provider_rate_per_1000,
        min_qty,
        max_qty,
        avg_time,
        refill_supported,
        cancel_supported,
        description,
      ] = params;
      const newId = store.nextServiceId++;
      const now = nowIso();
      store.services.push({
        id: newId,
        category_id: String(category_id),
        provider_id: provider_id ? String(provider_id) : null,
        provider_service_id: provider_service_id ? String(provider_service_id) : null,
        name: String(name),
        service_type: String(service_type ?? 'Default'),
        rate_per_1000: Number(rate_per_1000),
        provider_rate_per_1000: Number(provider_rate_per_1000 ?? 0),
        min_qty: Number(min_qty ?? 100),
        max_qty: Number(max_qty ?? 100000),
        avg_time: String(avg_time ?? '15 mins'),
        refill_supported: Number(refill_supported ?? 0),
        cancel_supported: Number(cancel_supported ?? 0),
        dripfeed_supported: 1,
        description: String(description ?? ''),
        is_active: 1,
        created_at: now,
        updated_at: now,
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: newId } };
    }

    // --- PROVIDERS ---
    if (lower.startsWith('select * from providers order by created_at desc')) {
      const rows = [...store.providers]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((p) => ({ ...p }));
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select * from providers where id = ?')) {
      const p = store.providers.find((prov) => prov.id === params[0]);
      return { results: p ? [{ ...p }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert into providers')) {
      const [id, name, api_url, api_key, markup_percent, currency, balance] = params;
      const now = nowIso();
      store.providers.push({
        id: String(id),
        name: String(name),
        api_url: String(api_url),
        api_key: String(api_key),
        markup_percent: Number(markup_percent ?? 25),
        currency: String(currency ?? 'USD'),
        balance: Number(balance ?? 0),
        is_active: 1,
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }
    if (lower.startsWith('update providers set markup_percent = ?, is_active = ?, updated_at = ? where id = ?')) {
      const [markup, active, updatedAt, id] = params;
      const p = store.providers.find((prov) => prov.id === id);
      if (p) {
        p.markup_percent = Number(markup);
        p.is_active = Number(active);
        p.updated_at = String(updatedAt);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('update providers set balance = ?, last_synced_at = ?, updated_at = ? where id = ?')) {
      const [balance, syncedAt, updatedAt, id] = params;
      const p = store.providers.find((prov) => prov.id === id);
      if (p) {
        p.balance = Number(balance);
        p.last_synced_at = String(syncedAt);
        p.updated_at = String(updatedAt);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('delete from providers where id = ?')) {
      const idx = store.providers.findIndex((p) => p.id === params[0]);
      if (idx >= 0) {
        store.providers.splice(idx, 1);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    // --- ORDERS ---
    const enrichOrder = (o: OrderRow) => {
      const svc = store.services.find((s) => s.id === o.service_id);
      const cat = svc ? store.categories.find((c) => c.id === svc.category_id) : undefined;
      const usr = store.users.find((u) => u.id === o.user_id);
      return {
        ...o,
        service_name: svc?.name ?? `Service #${o.service_id}`,
        platform: cat?.platform ?? 'Social',
        refill_supported: svc?.refill_supported ?? 0,
        cancel_supported: svc?.cancel_supported ?? 0,
        user_email: usr?.email ?? 'unknown',
        user_name: usr?.name ?? 'Customer',
      };
    };

    if (lower.includes('from orders o join services s on s.id = o.service_id') && lower.includes('where o.user_id = ?')) {
      let rows = store.orders.filter((o) => o.user_id === params[0]);
      if (lower.includes('and o.status = ?')) {
        rows = rows.filter((o) => o.status === params[1]);
      }
      rows = [...rows].sort((a, b) => b.id - a.id);
      if (lower.includes('limit 20')) {
        rows = rows.slice(0, 20);
      } else if (lower.includes('limit 100')) {
        rows = rows.slice(0, 100);
      }
      return { results: rows.map(enrichOrder), success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.includes('from orders o join services s on s.id = o.service_id') && lower.includes('join users u on u.id = o.user_id')) {
      const rows = [...store.orders].sort((a, b) => b.id - a.id).slice(0, 100).map(enrichOrder);
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith('select * from orders where id = ? and user_id = ?')) {
      const o = store.orders.find((ord) => ord.id === Number(params[0]) && ord.user_id === params[1]);
      return { results: o ? [enrichOrder(o)] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith('select * from orders where id = ?')) {
      const o = store.orders.find((ord) => ord.id === Number(params[0]));
      return { results: o ? [enrichOrder(o)] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith("select o.*, p.api_url, p.api_key from orders o join providers p on p.id = o.provider_id where o.status in ('pending', 'in progress')")) {
      const rows = store.orders
        .filter((o) => (o.status === 'Pending' || o.status === 'In Progress') && o.provider_id && o.provider_order_id)
        .map((o) => {
          const prov = store.providers.find((p) => p.id === o.provider_id);
          return prov ? { ...o, api_url: prov.api_url, api_key: prov.api_key } : null;
        })
        .filter(Boolean) as Record<string, unknown>[];
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith('select count(*) as total_orders')) {
      const total_orders = store.orders.length;
      const pending_orders = store.orders.filter((o) => o.status === 'Pending' || o.status === 'In Progress').length;
      const refill_requests = store.orders.filter((o) => o.refill_status === 'Requested' || o.refill_status === 'Refilling').length;
      const cancel_requests = store.orders.filter((o) => o.cancel_status === 'Requested').length;
      const total_revenue_usd = roundMoney(
        store.orders.reduce((sum, o) => sum + Math.max(0, o.charge_usd - o.refunded_usd), 0),
        2
      );
      return {
        results: [{ total_orders, pending_orders, refill_requests, cancel_requests, total_revenue_usd }],
        success: true,
        meta: { changes: 0, last_row_id: 0 },
      };
    }

    if (lower.startsWith('insert into orders')) {
      const [
        user_id,
        service_id,
        provider_id,
        provider_order_id,
        link,
        quantity,
        charge_usd,
        start_count,
        remains,
        status,
        is_drip_feed,
        drip_runs,
        drip_interval_minutes,
        provider_sync_error,
      ] = params;
      const newId = store.nextOrderId++;
      const now = nowIso();
      store.orders.push({
        id: newId,
        user_id: String(user_id),
        service_id: Number(service_id),
        provider_id: provider_id ? String(provider_id) : null,
        provider_order_id: provider_order_id ? String(provider_order_id) : null,
        link: String(link),
        quantity: Number(quantity),
        charge_usd: Number(charge_usd),
        start_count: Number(start_count ?? 0),
        remains: Number(remains ?? quantity),
        status: (status as OrderRow['status']) || 'Pending',
        refill_status: 'None',
        cancel_status: 'None',
        is_drip_feed: Number(is_drip_feed ?? 0),
        drip_runs: Number(drip_runs ?? 1),
        drip_interval_minutes: Number(drip_interval_minutes ?? 0),
        refunded_usd: 0,
        provider_sync_error: provider_sync_error ? String(provider_sync_error) : null,
        created_at: now,
        updated_at: now,
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: newId } };
    }

    if (lower.startsWith('update orders set status = ?, start_count = ?, remains = ?, refill_status = ?, cancel_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? where id = ?')) {
      const [status, start_count, remains, refill_status, cancel_status, refunded_usd, provider_sync_error, updated_at, id] = params;
      const o = store.orders.find((ord) => ord.id === Number(id));
      if (o) {
        o.status = status as OrderRow['status'];
        o.start_count = Number(start_count);
        o.remains = Number(remains);
        o.refill_status = refill_status as OrderRow['refill_status'];
        o.cancel_status = cancel_status as OrderRow['cancel_status'];
        o.refunded_usd = Number(refunded_usd);
        o.provider_sync_error = provider_sync_error ? String(provider_sync_error) : null;
        o.updated_at = String(updated_at);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith('update orders set status = ?, start_count = ?, remains = ?, refill_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? where id = ?')) {
      const [status, start_count, remains, refill_status, refunded_usd, provider_sync_error, updated_at, id] = params;
      const o = store.orders.find((ord) => ord.id === Number(id));
      if (o) {
        o.status = status as OrderRow['status'];
        o.start_count = Number(start_count);
        o.remains = Number(remains);
        o.refill_status = refill_status as OrderRow['refill_status'];
        o.refunded_usd = Number(refunded_usd);
        o.provider_sync_error = provider_sync_error ? String(provider_sync_error) : null;
        o.updated_at = String(updated_at);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith('update orders set refill_status = ?, updated_at = ? where id = ? and user_id = ?')) {
      const [refill_status, updated_at, id, userId] = params;
      const o = store.orders.find((ord) => ord.id === Number(id) && ord.user_id === userId);
      if (o) {
        o.refill_status = refill_status as OrderRow['refill_status'];
        o.updated_at = String(updated_at);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    if (lower.startsWith('update orders set cancel_status = ?, updated_at = ? where id = ? and user_id = ?')) {
      const [cancel_status, updated_at, id, userId] = params;
      const o = store.orders.find((ord) => ord.id === Number(id) && ord.user_id === userId);
      if (o) {
        o.cancel_status = cancel_status as OrderRow['cancel_status'];
        o.updated_at = String(updated_at);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    // --- DEPOSITS ---
    if (lower.startsWith('select * from deposits where user_id = ? order by created_at desc')) {
      const rows = store.deposits
        .filter((d) => d.user_id === params[0])
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 30)
        .map((d) => ({ ...d }));
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.includes('from deposits d join users u on u.id = d.user_id order by d.created_at desc')) {
      const rows = [...store.deposits]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 60)
        .map((d) => {
          const u = store.users.find((usr) => usr.id === d.user_id);
          return { ...d, user_email: u?.email ?? 'unknown', user_name: u?.name ?? 'Customer' };
        });
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select * from deposits where gateway_invoice_id = ?')) {
      const d = store.deposits.find((dep) => dep.gateway_invoice_id === String(params[0]));
      return { results: d ? [{ ...d }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select * from deposits where id = ? and user_id = ?')) {
      const d = store.deposits.find((dep) => dep.id === params[0] && dep.user_id === params[1]);
      return { results: d ? [{ ...d }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select * from deposits where id = ?')) {
      const d = store.deposits.find((dep) => dep.id === params[0]);
      return { results: d ? [{ ...d }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith("select count(*) as pending_deposits from deposits where status = 'pending'")) {
      const pending_deposits = store.deposits.filter((d) => d.status === 'Pending').length;
      return { results: [{ pending_deposits }], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert into deposits')) {
      const [id, user_id, gateway, gateway_invoice_id, checkout_url, method, amount_bdt, amount_usd, exchange_rate, status, admin_note] = params;
      const now = nowIso();
      store.deposits.push({
        id: String(id),
        user_id: String(user_id),
        gateway: String(gateway ?? 'TakaPulse'),
        gateway_invoice_id: gateway_invoice_id ? String(gateway_invoice_id) : null,
        checkout_url: String(checkout_url ?? ''),
        method: (method as DepositRow['method']) || 'bKash / Nagad / Rocket',
        sender_number: '',
        trx_id: '',
        amount_bdt: Number(amount_bdt),
        amount_usd: Number(amount_usd),
        exchange_rate: Number(exchange_rate),
        status: (status as DepositRow['status']) || 'Pending',
        admin_note: String(admin_note ?? ''),
        reviewed_by: null,
        created_at: now,
        reviewed_at: null,
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }
    if (lower.startsWith('update deposits set gateway_invoice_id = ?, checkout_url = ?, admin_note = ? where id = ?')) {
      const [invoiceId, checkoutUrl, adminNote, id] = params;
      const d = store.deposits.find((dep) => dep.id === id);
      if (d) {
        d.gateway_invoice_id = invoiceId ? String(invoiceId) : d.gateway_invoice_id;
        d.checkout_url = String(checkoutUrl ?? '');
        d.admin_note = String(adminNote ?? '');
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('update deposits set status = ?, method = ?, trx_id = ?, sender_number = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ? where id = ?')) {
      const [status, method, trx_id, sender_number, admin_note, reviewed_by, reviewed_at, id] = params;
      const d = store.deposits.find((dep) => dep.id === id);
      if (d) {
        d.status = status as DepositRow['status'];
        if (method) d.method = method as DepositRow['method'];
        if (trx_id) d.trx_id = String(trx_id);
        if (sender_number) d.sender_number = String(sender_number);
        d.admin_note = String(admin_note ?? '');
        d.reviewed_by = String(reviewed_by ?? '');
        d.reviewed_at = String(reviewed_at ?? nowIso());
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('update deposits set status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ? where id = ?')) {
      const [status, admin_note, reviewed_by, reviewed_at, id] = params;
      const d = store.deposits.find((dep) => dep.id === id);
      if (d) {
        d.status = status as DepositRow['status'];
        d.admin_note = String(admin_note ?? '');
        d.reviewed_by = String(reviewed_by ?? '');
        d.reviewed_at = String(reviewed_at ?? nowIso());
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    // --- TRANSACTIONS ---
    if (lower.startsWith('select * from transactions where user_id = ? order by created_at desc')) {
      const rows = store.transactions
        .filter((t) => t.user_id === params[0])
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 30)
        .map((t) => ({ ...t }));
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert into transactions')) {
      const [id, user_id, type, amount_usd, balance_after_usd, reference_id, note] = params;
      store.transactions.push({
        id: String(id),
        user_id: String(user_id),
        type: type as TransactionRow['type'],
        amount_usd: Number(amount_usd),
        balance_after_usd: Number(balance_after_usd),
        reference_id: reference_id ? String(reference_id) : null,
        note: String(note ?? ''),
        created_at: nowIso(),
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }

    // --- ANNOUNCEMENTS ---
    if (lower.startsWith('select * from announcements where is_active = 1 order by created_at desc')) {
      const rows = store.announcements
        .filter((a) => a.is_active === 1)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((a) => ({ ...a }));
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert into announcements')) {
      const [id, title, message, category, service_id] = params;
      store.announcements.unshift({
        id: String(id),
        title: String(title),
        message: String(message),
        category: category as AnnouncementRow['category'],
        service_id: service_id ? Number(service_id) : null,
        is_active: 1,
        created_at: nowIso(),
      });
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }
    if (lower.startsWith('delete from announcements where id = ?')) {
      const idx = store.announcements.findIndex((a) => a.id === params[0]);
      if (idx >= 0) {
        store.announcements.splice(idx, 1);
        return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
      }
      return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }

    // --- SETTINGS ---
    if (lower.startsWith('select key, value from settings where key in')) {
      const keys = new Set(params.map((p) => String(p)));
      const rows = (store.settings || [])
        .filter((s) => keys.has(s.key))
        .map((s) => ({ key: s.key, value: s.value }));
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('select value from settings where key = ?')) {
      const row = (store.settings || []).find((s) => s.key === String(params[0]));
      return { results: row ? [{ value: row.value }] : [], success: true, meta: { changes: 0, last_row_id: 0 } };
    }
    if (lower.startsWith('insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update')) {
      const [key, value, updated_at] = params;
      if (!store.settings) store.settings = [];
      const keyStr = String(key);
      const valStr = String(value ?? '');
      const updatedStr = String(updated_at ?? nowIso());
      const existing = store.settings.find((s) => s.key === keyStr);
      if (existing) {
        existing.value = valStr;
        existing.updated_at = updatedStr;
      } else {
        store.settings.push({ key: keyStr, value: valStr, updated_at: updatedStr });
      }
      return { results: [], success: true, meta: { changes: 1, last_row_id: 0 } };
    }

    // Fallback (should not happen for defined queries)
    return { results: [], success: true, meta: { changes: 0, last_row_id: 0 } };
  };

  const makeStatement = (sql: string, bound: unknown[] = []): D1PreparedStatementLike & { _exec: () => Promise<D1Result<Record<string, unknown>>> } => ({
    bind(...values: unknown[]) {
      return makeStatement(sql, values);
    },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const res = await executeQuery(sql, bound);
      const row = res.results[0];
      if (!row) return null;
      if (colName) return (row[colName] as T) ?? null;
      return row as T;
    },
    async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      const res = await executeQuery(sql, bound);
      return res as unknown as D1Result<T>;
    },
    async run(): Promise<D1Result> {
      return executeQuery(sql, bound);
    },
    _exec() {
      return executeQuery(sql, bound);
    },
  });

  return {
    prepare(query: string) {
      return makeStatement(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const stmt of statements) {
        const res = await stmt.all<T>();
        results.push(res);
      }
      return results;
    },
  };
}
