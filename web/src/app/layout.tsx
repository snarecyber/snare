import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Chakra_Petch, IBM_Plex_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const display = Chakra_Petch({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-display', display: 'swap' });
const sans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-sans', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? 'http://localhost:3800'),
  title: { default: 'Snare · The internet is full of thieves. We built them a home.', template: '%s · Snare' },
  description: 'Decoy servers that look easy to break into. Every password, command and theft attempt is recorded, explained by AI, and published live.',
  openGraph: { type: 'website', siteName: 'Snare', url: '/' },
  twitter: { card: 'summary_large_image', site: '@snarecyber', creator: '@snarecyber' },
};
export const viewport: Viewport = { themeColor: '#0b0c0e' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}><body>{children}</body></html>;
}
