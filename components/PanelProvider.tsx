'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AnnouncementRow,
  AuthUser,
  CategoryRow,
  DepositRow,
  OrderRow,
  ServiceRow,
  TransactionRow,
} from '@/worker/types';
import type { UserTierInfo } from '@/lib/smm-math';
import { ToastProvider } from '@/components/ToastProvider';

export interface WalletConfig {
  usdToBdtRate: number;
  gatewayName: string;
  gatewayConfigured: boolean;
}

export interface PanelBootstrapData {
  user: AuthUser;
  tierInfo: UserTierInfo;
  walletConfig: WalletConfig;
  categories: CategoryRow[];
  services: ServiceRow[];
  recentOrders: OrderRow[];
  deposits: DepositRow[];
  transactions: TransactionRow[];
  announcements: AnnouncementRow[];
}

interface PanelContextValue {
  data: PanelBootstrapData | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  adminToken: string | null;
  setAdminToken: (token: string | null) => void;
  updatesOpen: boolean;
  setUpdatesOpen: (open: boolean) => void;
}

const PanelContext = createContext<PanelContextValue | null>(null);

export function PanelProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<PanelBootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Admin Bearer token is held strictly in React memory (never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [updatesOpen, setUpdatesOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/panel/bootstrap', { cache: 'no-store' });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Could not load panel catalog.');
      }
      const json = (await res.json()) as PanelBootstrapData;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach panel service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <PanelContext.Provider
      value={{
        data,
        loading,
        error,
        refresh,
        adminToken,
        setAdminToken,
        updatesOpen,
        setUpdatesOpen,
      }}
    >
      <ToastProvider>{children}</ToastProvider>
    </PanelContext.Provider>
  );
}

export function usePanel(): PanelContextValue {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error('usePanel must be used within PanelProvider');
  return ctx;
}
