'use client';

import { useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, Terminal } from 'lucide-react';
import { LiveFlowShowcase } from '@/components/landing/LiveFlowShowcase';
import { Button } from '@/components/ui/button';

const CURL_EXAMPLE = `curl -X POST http://localhost:3000/api/payment-intents \\
  -H "X-API-Key: qp_test_demo_key_quickpay_2026" \\
  -H "Idempotency-Key: order_4081_attempt_01" \\
  -H "Content-Type: application/json" \\
  -d '{"amount":150000,"currency":"INR","description":"Hardware Security Key"}'`;

const GUARANTEES = [
    {
        code: '01',
        title: 'Double-Entry Ledger',
        detail: 'Every settled payment posts balanced DR/CR entries (2% fee split) inside one Postgres transaction. /api/reconcile proves zero-sum invariants.',
    },
    {
        code: '02',
        title: 'Atomic State Machine',
        detail: 'Strict updateMany transitions prevent double-settlement, concurrent refund races, and invalid jumps between created, processing, succeeded, and refunded.',
    },
    {
        code: '03',
        title: 'HMAC-SHA256 Webhooks',
        detail: 'Both inbound bank callbacks and outbound merchant deliveries are signed (t=...,v1=...), verified with timingSafeEqual, deduplicated, and replayable.',
    },
    {
        code: '04',
        title: 'Idempotency Keys',
        detail: 'Scoped per (merchant, key, endpoint) with canonical JSON payload hashing. Exact retries replay cached responses; mismatched payloads return 409.',
    },
];

export default function LandingPage() {
    const router = useRouter();
    const [demoLoading, setDemoLoading] = useState(false);
    const [copied, setCopied] = useState(false);

    const openDemoSandbox = async () => {
        setDemoLoading(true);
        try {
            const res = await signIn('merchant-credentials', {
                email: 'demo@quickpay.dev',
                password: 'password123',
                redirect: false,
            });
            if (res?.ok) {
                router.push('/console');
            } else {
                router.push('/login');
            }
        } catch {
            router.push('/login');
        } finally {
            setDemoLoading(false);
        }
    };

    const copyCurl = async () => {
        try {
            await navigator.clipboard.writeText(CURL_EXAMPLE);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard unavailable
        }
    };

    return (
        <div className="min-h-screen bg-[#101214] text-[#ECEEF0] flex flex-col">
            {/* Top Bar */}
            <header className="sticky top-0 z-30 border-b border-[#2A2F34] bg-[#101214]/95 backdrop-blur-sm">
                <div className="mx-auto flex h-12 max-w-6xl items-center justify-between px-4 sm:px-6">
                    <div className="flex items-center gap-3">
                        <Link href="/" className="flex items-center gap-2 font-semibold text-[14px] tracking-tight">
                            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#E0915F]" />
                            <span>QuickPay</span>
                        </Link>
                        <span className="hidden sm:inline font-mono text-[11px] text-[#9BA3AB] border-l border-[#2A2F34] pl-3">
                            gateway / ledger sandbox
                        </span>
                    </div>

                    <nav className="flex items-center gap-2">
                        <Link
                            href="/checkout/pi_seed_05e5b9a5"
                            className="hidden sm:inline-flex px-2.5 py-1 text-[13px] text-[#9BA3AB] hover:text-[#ECEEF0] qp-transition"
                        >
                            Checkout Demo
                        </Link>
                        <Link
                            href="/login"
                            className="px-2.5 py-1 text-[13px] text-[#9BA3AB] hover:text-[#ECEEF0] qp-transition"
                        >
                            Sign in
                        </Link>
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={openDemoSandbox}
                            disabled={demoLoading}
                        >
                            {demoLoading ? 'Opening…' : 'Open Demo Sandbox'}
                        </Button>
                    </nav>
                </div>
            </header>

            <main className="flex-1">
                {/* Hero */}
                <section className="border-b border-[#2A2F34]">
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 md:py-16">
                        <div className="max-w-3xl space-y-5">
                            <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#2A2F34] bg-[#171A1D] px-2.5 py-1 font-mono text-[11px] text-[#9BA3AB]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#E0915F]" />
                                Next.js 16 · Prisma · PostgreSQL · Double-Entry Ledger
                            </div>

                            <h1 className="text-[32px] md:text-[42px] font-semibold leading-[1.12] tracking-[-0.02em] text-[#ECEEF0]">
                                Payment gateway internals, built to verify correctness.
                            </h1>

                            <p className="text-[15px] leading-[1.6] text-[#9BA3AB] max-w-2xl">
                                A compact engineering sandbox implementing atomic PaymentIntent transitions,
                                HMAC-SHA256 webhook verification, idempotency hashing, and an append-only
                                double-entry ledger with live reconciliation.
                            </p>

                            <div className="flex flex-wrap items-center gap-3 pt-1">
                                <Button
                                    variant="primary"
                                    size="lg"
                                    onClick={openDemoSandbox}
                                    disabled={demoLoading}
                                >
                                    {demoLoading ? 'Signing in…' : 'Launch Demo Console'}
                                    <ArrowRight className="w-4 h-4" />
                                </Button>
                                <Button variant="secondary" size="lg" asChild>
                                    <Link href="/checkout/pi_seed_05e5b9a5">
                                        Try Hosted Checkout
                                    </Link>
                                </Button>
                                <span className="font-mono text-[11px] text-[#9BA3AB]">
                                    demo@quickpay.dev / password123
                                </span>
                            </div>
                        </div>

                        {/* Interactive Signature Flow Showcase */}
                        <div className="mt-10">
                            <LiveFlowShowcase />
                        </div>
                    </div>
                </section>

                {/* Guarantees Grid separated by 1px rules */}
                <section className="border-b border-[#2A2F34]">
                    <div className="mx-auto max-w-6xl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#2A2F34]">
                        {GUARANTEES.map((item) => (
                            <div key={item.code} className="p-6 space-y-2">
                                <span className="font-mono text-[11px] text-[#E0915F]">{item.code}</span>
                                <h2 className="text-[14px] font-medium text-[#ECEEF0]">{item.title}</h2>
                                <p className="text-[13px] leading-[1.55] text-[#9BA3AB]">{item.detail}</p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* API Snippet */}
                <section className="mx-auto max-w-6xl px-4 sm:px-6 py-12">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <div className="lg:col-span-4 space-y-2">
                            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                <Terminal className="w-3.5 h-3.5" />
                                Quickstart API
                            </div>
                            <h2 className="text-[18px] font-medium text-[#ECEEF0]">
                                Test idempotency and webhooks directly
                            </h2>
                            <p className="text-[13px] leading-[1.55] text-[#9BA3AB]">
                                Replay the exact same <code className="font-mono text-[#ECEEF0]">Idempotency-Key</code>{' '}
                                to inspect <code className="font-mono text-[#ECEEF0]">Idempotency-Replayed: true</code>,
                                or change the amount to trigger <code className="font-mono text-[#ECEEF0]">409 Conflict</code>.
                            </p>
                        </div>

                        <div className="lg:col-span-8 rounded-[6px] border border-[#2A2F34] bg-[#171A1D] overflow-hidden">
                            <div className="flex items-center justify-between border-b border-[#2A2F34] px-3 py-2">
                                <span className="font-mono text-[11px] text-[#9BA3AB]">POST /api/payment-intents</span>
                                <Button variant="ghost" size="sm" onClick={copyCurl} className="h-6 px-2 text-[11px]">
                                    {copied ? (
                                        <>
                                            <Check className="w-3 h-3 text-[#E0915F]" />
                                            Copied
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-3 h-3" />
                                            Copy
                                        </>
                                    )}
                                </Button>
                            </div>
                            <pre className="p-4 overflow-x-auto font-mono text-[12px] leading-[1.6] text-[#ECEEF0]">
                                <code>{CURL_EXAMPLE}</code>
                            </pre>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-[#2A2F34] py-6">
                <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-[12px] text-[#9BA3AB]">
                    <span className="font-mono">QuickPay Sandbox · Educational payment system</span>
                    <div className="flex items-center gap-4 font-mono">
                        <a href="/api/health" className="hover:text-[#ECEEF0] qp-transition">
                            /api/health
                        </a>
                        <a
                            href="https://github.com/FazlulKarimC/QuickPay"
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-[#ECEEF0] qp-transition"
                        >
                            github
                        </a>
                    </div>
                </div>
            </footer>
        </div>
    );
}
