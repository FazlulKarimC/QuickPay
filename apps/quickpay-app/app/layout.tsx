import type { Metadata } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from '../provider';

const plexSans = IBM_Plex_Sans({
    subsets: ['latin'],
    weight: ['400', '500', '600'],
    variable: '--font-plex-sans',
    display: 'swap',
});

const plexMono = IBM_Plex_Mono({
    subsets: ['latin'],
    weight: ['400', '500'],
    variable: '--font-plex-mono',
    display: 'swap',
});

export const metadata: Metadata = {
    title: 'QuickPay — Payment Gateway & Double-Entry Ledger Sandbox',
    description:
        'Educational payment gateway with atomic PaymentIntent state transitions, HMAC-SHA256 webhooks, idempotency keys, and a verifiable double-entry ledger.',
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" className={`${plexSans.variable} ${plexMono.variable} dark`}>
            <body className="font-sans bg-[#101214] text-[#ECEEF0] antialiased selection:bg-[#9A4D24]/50 selection:text-[#ECEEF0]">
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}
