import { app } from '@/worker/app';
import { syncPendingOrdersWithProviders } from '@/worker/cron';
import type { ExecutionContextLike, ScheduledControllerLike, WorkerBindings } from '@/worker/types';

/**
 * Cloudflare Workers entrypoint (wrangler.template.toml -> main = "worker/index.ts")
 * Serves Hono HTTP routes and Scheduled Cron Sync for pending SMM provider orders.
 */
const workerExport = {
  async fetch(request: Request, env: WorkerBindings, ctx: ExecutionContextLike): Promise<Response> {
    return app.fetch(request, env, ctx);
  },

  async scheduled(_controller: ScheduledControllerLike, env: WorkerBindings, ctx: ExecutionContextLike): Promise<void> {
    ctx.waitUntil(syncPendingOrdersWithProviders(env));
  },
};

export default workerExport;
