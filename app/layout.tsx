import type { Metadata } from 'next';
import './globals.css';
import { PanelProvider } from '@/components/PanelProvider';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'BoostGrid SMM Panel — Social Media Growth & Reseller Store',
  description:
    'Fast, mobile-first Social Media Marketing boost store with bKash, Nagad, and Rocket deposits, Reseller v2 API, and Admin provider control.',
  openGraph: {
    title: 'BoostGrid SMM Panel — Social Media Growth & Reseller Store',
    description:
      'Fast, mobile-first Social Media Marketing boost store with bKash, Nagad, and Rocket deposits, Reseller v2 API, and Admin provider control.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BoostGrid SMM Panel',
    description:
      'Fast, mobile-first Social Media Marketing boost store with bKash, Nagad, and Rocket deposits, Reseller v2 API, and Admin provider control.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#09090b] text-zinc-100 font-[family-name:var(--font-sans)] antialiased selection:bg-indigo-500/30 selection:text-indigo-200"
      >
        <PanelProvider>
          <AppShell>{children}</AppShell>
        </PanelProvider>
      </body>
    </html>
  );
}
