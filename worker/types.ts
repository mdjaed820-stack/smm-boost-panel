export type OrderStatus = 'Pending' | 'In Progress' | 'Completed' | 'Partial' | 'Canceled';
export type RefillStatus = 'None' | 'Requested' | 'Refilling' | 'Completed' | 'Rejected';
export type CancelStatus = 'None' | 'Requested' | 'Approved' | 'Rejected';
export type DepositMethod = 'bKash / Nagad / Rocket' | 'bKash' | 'Nagad' | 'Rocket';
export type DepositStatus = 'Pending' | 'Approved' | 'Rejected' | 'Expired';
export type UserRole = 'user' | 'admin';
export type UserTierName = 'Member' | 'Reseller' | 'VIP';
export type AnnouncementCategory = 'Fast Running' | 'Price Drop' | 'Notice' | 'New Service';

export interface D1Meta {
  changes: number;
  last_row_id: number;
  duration?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1Result<T>[]>;
}

export interface R2BucketLike {
  get(key: string): Promise<unknown | null>;
  put(key: string, value: string | ArrayBuffer | ReadableStream): Promise<unknown>;
}

export interface WorkerBindings {
  DB: D1DatabaseLike;
  R2?: R2BucketLike;
  ADMIN_PASSCODE?: string;
  APP_SECRET?: string;
  PAYMENT_GATEWAY_URL?: string;
  PAYMENT_GATEWAY_API_KEY?: string;
  USD_TO_BDT_RATE?: string;
  DEPLOYMENT_ID?: string;
  R2_MEDIA_PREFIX?: string;
  MASTER_R2_BUCKET?: string;
  R2_PREFIX?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  balance_usd: number;
  total_spent_usd: number;
  api_key: string;
  status: 'active' | 'suspended';
  created_at: string;
}

export type HonoAppEnv = {
  Bindings: WorkerBindings;
  Variables: {
    user?: AuthUser;
  };
};

export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  platform: string;
  sort_order: number;
  is_active: number;
  created_at: string;
}

export interface ServiceRow {
  id: number;
  category_id: string;
  category_name?: string;
  platform?: string;
  provider_id: string | null;
  provider_service_id: string | null;
  name: string;
  service_type: string;
  rate_per_1000: number;
  provider_rate_per_1000: number;
  min_qty: number;
  max_qty: number;
  avg_time: string;
  refill_supported: number;
  cancel_supported: number;
  dripfeed_supported: number;
  description: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface ProviderRow {
  id: string;
  name: string;
  api_url: string;
  api_key: string;
  markup_percent: number;
  currency: string;
  balance: number;
  is_active: number;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderRow {
  id: number;
  user_id: string;
  user_email?: string;
  user_name?: string;
  service_id: number;
  service_name?: string;
  platform?: string;
  provider_id: string | null;
  provider_order_id: string | null;
  link: string;
  quantity: number;
  charge_usd: number;
  start_count: number;
  remains: number;
  status: OrderStatus;
  refill_status: RefillStatus;
  cancel_status: CancelStatus;
  refill_supported?: number;
  cancel_supported?: number;
  is_drip_feed: number;
  drip_runs: number;
  drip_interval_minutes: number;
  refunded_usd: number;
  provider_sync_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface DepositRow {
  id: string;
  user_id: string;
  user_email?: string;
  user_name?: string;
  gateway: string;
  gateway_invoice_id: string | null;
  checkout_url: string;
  method: DepositMethod;
  sender_number: string;
  trx_id: string;
  amount_bdt: number;
  amount_usd: number;
  exchange_rate: number;
  status: DepositStatus;
  admin_note: string;
  reviewed_by: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface TransactionRow {
  id: string;
  user_id: string;
  type: 'deposit' | 'order' | 'refund' | 'partial_refund' | 'adjustment';
  amount_usd: number;
  balance_after_usd: number;
  reference_id: string | null;
  note: string;
  created_at: string;
}

export interface TicketRow {
  id: string;
  user_id: string;
  order_id: number | null;
  subject: string;
  category: 'Order' | 'Refill' | 'Payment' | 'API' | 'Other';
  message: string;
  admin_reply: string;
  status: 'Open' | 'Answered' | 'Closed';
  created_at: string;
  updated_at: string;
}

export interface AnnouncementRow {
  id: string;
  title: string;
  message: string;
  category: AnnouncementCategory;
  service_id: number | null;
  is_active: number;
  created_at: string;
}

export interface ScheduledControllerLike {
  cron: string;
  scheduledTime: number;
  noRetry(): void;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
  props: Record<string, unknown>;
}
