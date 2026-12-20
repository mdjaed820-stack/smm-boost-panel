'use client';

import React, { useState } from 'react';
import { Play, RefreshCw, Zap } from 'lucide-react';
import { usePanel } from '@/components/PanelProvider';
import { useToast } from '@/components/ToastProvider';
import {
  CARD_INTERACTIVE,
  CARD_SURFACE,
  CopyButton,
  LivePulseDot,
  MicroBadge,
  ScrollReveal,
} from '@/components/MotionPrimitives';

type ApiAction = 'services' | 'balance' | 'status' | 'add';

const ENDPOINTS: Array<{
  action: ApiAction;
  title: string;
  description: string;
  params: Array<{ name: string; value: string; note: string }>;
  sampleResponse: string;
}> = [
  {
    action: 'services',
    title: 'List Available Services',
    description: 'Returns all active services with live pricing per 1,000, min/max limits, and refill flags.',
    params: [
      { name: 'key', value: 'YOUR_API_KEY', note: 'Account reseller API key' },
      { name: 'action', value: 'services', note: 'Action identifier' },
    ],
    sampleResponse: `[
  {
    "service": 101,
    "name": "Instagram Real-Look Followers [30 Days Refill]",
    "type": "Default",
    "category": "Instagram Followers — High Retention",
    "rate": "1.4500",
    "min": "100",
    "max": "100000",
    "refill": true,
    "cancel": true
  }
]`,
  },
  {
    action: 'add',
    title: 'Place New Order',
    description: 'Validates your balance, submits the order for instant fulfillment, and returns the order ID.',
    params: [
      { name: 'key', value: 'YOUR_API_KEY', note: 'Account reseller API key' },
      { name: 'action', value: 'add', note: 'Action identifier' },
      { name: 'service', value: '101', note: 'Service ID from services list' },
      { name: 'link', value: 'https://instagram.com/example', note: 'Target profile or post URL' },
      { name: 'quantity', value: '1000', note: 'Quantity within min–max range' },
    ],
    sampleResponse: `{
  "order": 10483
}`,
  },
  {
    action: 'status',
    title: 'Check Order Status',
    description: 'Fetch live charge, start count, delivery status, and remains for a single order or comma-separated `orders`.',
    params: [
      { name: 'key', value: 'YOUR_API_KEY', note: 'Account reseller API key' },
      { name: 'action', value: 'status', note: 'Action identifier' },
      { name: 'order', value: '10482', note: 'Order ID (or use `orders=10481,10482`)' },
    ],
    sampleResponse: `{
  "charge": "3.6250",
  "start_count": "4820",
  "status": "In Progress",
  "remains": "640",
  "currency": "USD"
}`,
  },
  {
    action: 'balance',
    title: 'Check Wallet Balance',
    description: 'Returns your real-time USD reseller wallet balance.',
    params: [
      { name: 'key', value: 'YOUR_API_KEY', note: 'Account reseller API key' },
      { name: 'action', value: 'balance', note: 'Action identifier' },
    ],
    sampleResponse: `{
  "balance": "24.8500",
  "currency": "USD"
}`,
  },
];

export function ApiDocsView() {
  const { data, refresh } = usePanel();
  const { showToast } = useToast();
  const [rotating, setRotating] = useState(false);

  // Live API Tester state
  const [testAction, setTestAction] = useState<ApiAction>('balance');
  const [testOrderId, setTestOrderId] = useState('10482');
  const [testServiceId, setTestServiceId] = useState('104');
  const [testLink, setTestLink] = useState('https://instagram.com/boostgrid.demo');
  const [testQty, setTestQty] = useState('500');
  const [testing, setTesting] = useState(false);
  const [testOutput, setTestOutput] = useState<string | null>(null);

  const apiKey = data?.user.api_key ?? 'Loading...';
  const endpointUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/v2` : 'https://your-panel-domain.com/api/v2';

  const handleRotateKey = async () => {
    setRotating(true);
    try {
      const res = await fetch('/api/panel/auth/rotate-key', { method: 'POST' });
      if (res.ok) {
        await refresh();
        showToast('New reseller API key generated', 'success');
      } else {
        showToast('Could not rotate API key', 'error');
      }
    } finally {
      setRotating(false);
    }
  };

  const handleRunTest = async () => {
    if (!data?.user.api_key) return;
    setTesting(true);
    setTestOutput(null);
    try {
      const form = new URLSearchParams();
      form.set('key', data.user.api_key);
      form.set('action', testAction);
      if (testAction === 'status') {
        form.set('order', testOrderId.trim());
      } else if (testAction === 'add') {
        form.set('service', testServiceId.trim());
        form.set('link', testLink.trim());
        form.set('quantity', testQty.trim());
      }
      const res = await fetch('/api/v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        cache: 'no-store',
      });
      const json = await res.json();
      setTestOutput(JSON.stringify(json, null, 2));
      if (res.ok) {
        showToast(`API action=${testAction} succeeded`, 'success');
        if (testAction === 'add') await refresh();
      } else {
        showToast(json.error || 'API returned an error', 'error');
      }
    } catch {
      setTestOutput(JSON.stringify({ error: 'Failed to reach /api/v2' }, null, 2));
      showToast('Failed to reach /api/v2', 'error');
    } finally {
      setTesting(false);
    }
  };

  const curlSnippet = `curl -X POST "${endpointUrl}" \\
  -H "Content-Type: application/x-www-form-urlencoded" \\
  -d "key=${apiKey}&action=${testAction}${
    testAction === 'status'
      ? `&order=${testOrderId}`
      : testAction === 'add'
        ? `&service=${testServiceId}&link=${encodeURIComponent(testLink)}&quantity=${testQty}`
        : ''
  }"`;

  return (
    <div className="space-y-6 min-w-0">
      {/* Header & Reseller Credentials */}
      <ScrollReveal>
        <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-5`}>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <MicroBadge tone="instant">
                <Zap className="w-3 h-3" aria-hidden="true" />
                <span>SMM v2 Compatible</span>
              </MicroBadge>
              <LivePulseDot label="Endpoint Online" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 font-[family-name:var(--font-display)]">
              Reseller SMM v2 API
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              Drop-in standard SMM Panel v2 compatibility for child panels, Telegram bots, and reseller automation. All endpoints accept <span className="font-[family-name:var(--font-mono)] text-slate-800">POST</span> form-encoded or JSON payloads.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200/80">
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-slate-500">API Endpoint (POST)</div>
                <div className="text-xs sm:text-sm font-bold text-slate-950 font-[family-name:var(--font-mono)] truncate mt-0.5">
                  {endpointUrl}
                </div>
              </div>
              <CopyButton
                value={endpointUrl}
                label="API endpoint URL copied"
                buttonText="Copy"
                ariaLabel="Copy API endpoint URL"
              />
            </div>

            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-slate-500">Your Reseller API Key</div>
                <div className="text-xs sm:text-sm font-bold text-indigo-800 font-[family-name:var(--font-mono)] truncate mt-0.5">
                  {apiKey}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <CopyButton
                  value={apiKey}
                  label="Reseller API key copied"
                  buttonText="Copy"
                  ariaLabel="Copy API key"
                />
                <button
                  type="button"
                  disabled={rotating}
                  onClick={() => void handleRotateKey()}
                  aria-label="Rotate API key"
                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 active:scale-[0.98] text-xs font-semibold text-slate-700 inline-flex items-center gap-1 transition-all"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Rotate</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Interactive Live API Tester */}
      <ScrollReveal delayMs={45}>
        <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-4`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
            <div>
              <h2 className="text-lg font-bold text-slate-950 font-[family-name:var(--font-display)]">
                Live Endpoint Console
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Execute real SMM v2 requests against <span className="font-[family-name:var(--font-mono)]">/api/v2</span> using your active key.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
              {(['balance', 'services', 'status', 'add'] as ApiAction[]).map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => {
                    setTestAction(act);
                    setTestOutput(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg font-[family-name:var(--font-mono)] active:scale-[0.98] transition-all ${
                    testAction === act ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          {testAction === 'status' && (
            <div className="max-w-xs">
              <label htmlFor="api-test-order" className="block text-xs font-semibold text-slate-600 mb-1">
                Order ID
              </label>
              <input
                id="api-test-order"
                type="text"
                value={testOrderId}
                onChange={(e) => setTestOrderId(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-[family-name:var(--font-mono)]"
              />
            </div>
          )}

          {testAction === 'add' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="api-test-svc" className="block text-xs font-semibold text-slate-600 mb-1">
                  Service ID
                </label>
                <input
                  id="api-test-svc"
                  type="number"
                  value={testServiceId}
                  onChange={(e) => setTestServiceId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-[family-name:var(--font-mono)]"
                />
              </div>
              <div>
                <label htmlFor="api-test-link" className="block text-xs font-semibold text-slate-600 mb-1">
                  Target Link
                </label>
                <input
                  id="api-test-link"
                  type="text"
                  value={testLink}
                  onChange={(e) => setTestLink(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label htmlFor="api-test-qty" className="block text-xs font-semibold text-slate-600 mb-1">
                  Quantity
                </label>
                <input
                  id="api-test-qty"
                  type="number"
                  value={testQty}
                  onChange={(e) => setTestQty(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-[family-name:var(--font-mono)]"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">cURL Request</span>
                <CopyButton
                  value={curlSnippet}
                  label="cURL snippet copied"
                  buttonText="Copy cURL"
                />
              </div>
              <pre className="p-4 rounded-2xl bg-slate-900 text-slate-100 text-xs font-[family-name:var(--font-mono)] overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleRunTest()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm shadow-indigo-600/20 transition-all"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{testing ? 'Sending Request...' : `Send POST action=${testAction}`}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              <span className="block text-xs font-semibold text-slate-700">Live JSON Response</span>
              <pre className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-800 text-xs font-[family-name:var(--font-mono)] overflow-auto max-h-56 leading-relaxed">
                {testOutput ?? 'Click "Send POST" to execute a live request against your panel API.'}
              </pre>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Endpoint Reference Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {ENDPOINTS.map((ep, idx) => (
          <ScrollReveal key={ep.action} delayMs={(idx % 2) * 55}>
            <div className={`${CARD_INTERACTIVE} p-5 sm:p-6 space-y-4 h-full flex flex-col justify-between`}>
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-950 font-[family-name:var(--font-display)]">
                    {ep.title}
                  </h3>
                  <MicroBadge tone="instant">
                    <span className="font-[family-name:var(--font-mono)]">action={ep.action}</span>
                  </MicroBadge>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{ep.description}</p>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-3 font-medium">Parameter</th>
                        <th className="py-1.5 pr-3 font-medium">Example</th>
                        <th className="py-1.5 font-medium">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ep.params.map((p) => (
                        <tr key={p.name}>
                          <td className="py-2 pr-3 font-[family-name:var(--font-mono)] font-semibold text-slate-900">
                            {p.name}
                          </td>
                          <td className="py-2 pr-3 font-[family-name:var(--font-mono)] text-indigo-700">
                            {p.value}
                          </td>
                          <td className="py-2 text-slate-600">{p.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 mb-1.5">Example Response</div>
                <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-[family-name:var(--font-mono)] overflow-x-auto leading-relaxed">
                  {ep.sampleResponse}
                </pre>
              </div>
            </div>
          </ScrollReveal>
        ))}
      </section>
    </div>
  );
}
