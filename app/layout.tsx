import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { PanelProvider } from '@/components/PanelProvider';
import { AppShell } from '@/components/AppShell';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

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
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 text-slate-900 font-[family-name:var(--font-sans)] antialiased selection:bg-indigo-100 selection:text-indigo-900"
      >
        <PanelProvider>
          <AppShell>{children}</AppShell>
        </PanelProvider>
      </body>
    </html>
  );
}
