import { getLocalD1Database } from '@/lib/local-d1';
import { app } from '@/worker/app';
import type { WorkerBindings } from '@/worker/types';

export const dynamic = 'force-dynamic';

function buildRuntimeBindings(): WorkerBindings {
  return {
    DB: getLocalD1Database(),
    ADMIN_PASSCODE: process.env.ADMIN_PASSCODE,
    APP_SECRET: process.env.APP_SECRET,
    PAYMENT_GATEWAY_URL: process.env.PAYMENT_GATEWAY_URL || 'https://pay.takapulse.com',
    PAYMENT_GATEWAY_API_KEY: process.env.PAYMENT_GATEWAY_API_KEY || '',
    USD_TO_BDT_RATE: process.env.USD_TO_BDT_RATE || '120',
  };
}

async function handleRequest(request: Request): Promise<Response> {
  return app.fetch(request, buildRuntimeBindings());
}

export const GET = handleRequest;
export const POST = handleRequest;
export const PUT = handleRequest;
export const PATCH = handleRequest;
export const DELETE = handleRequest;
export const OPTIONS = handleRequest;
