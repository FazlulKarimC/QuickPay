'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, Building2, CreditCard, Smartphone } from 'lucide-react';
import type { PublicCheckoutIntent } from '@/app/lib/services/payment';
import type { PaymentMethodType, TestOutcome } from '@/app/lib/state-machine';
import { TransactionFlowDiagram } from '@/components/TransactionFlowDiagram';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyAmount } from '@/components/ui/money-amount';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { formatTimestamp } from '@/lib/format';
import { cn } from '@/lib/utils';

const PRESETS: Array<{
    outcome: TestOutcome;
    label: string;
    card: string;
    upi: string;
    bank: string;
}> = [
    {
        outcome: 'succeed',
        label: 'Succeed',
        card: '4242 4242 4242 4242',
        upi: 'success@upi',
        bank: 'HDFC-TEST-OK',
    },
    {
        outcome: 'insufficient_funds',
        label: 'Insufficient funds',
        card: '4000 0000 0000 0002',
        upi: 'insufficient@upi',
        bank: 'HDFC-INSUFFICIENT',
    },
    {
        outcome: 'card_declined',
        label: 'Declined',
        card: '4000 0000 0000 0341',
        upi: 'decline@upi',
        bank: 'HDFC-DECLINED',
    },
    {
        outcome: 'bank_timeout',
        label: 'Timeout',
        card: '4000 0000 0000 9999',
        upi: 'timeout@upi',
        bank: 'HDFC-TIMEOUT',
    },
];

export function CheckoutClient({
    initialIntent,
    clientSecret,
}: {
    initialIntent: PublicCheckoutIntent;
    clientSecret: string;
}) {
    const [intent, setIntent] = useState<PublicCheckoutIntent>(initialIntent);
    const [method, setMethod] = useState<PaymentMethodType>('card');
    const [preset, setPreset] = useState<TestOutcome>('succeed');
    const [instrument, setInstrument] = useState('4242 4242 4242 4242');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const stopPolling = () => {
        if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
        }
    };

    useEffect(() => {
        if (intent.status !== 'processing') {
            stopPolling();
            return;
        }

        const poll = async () => {
            try {
                const res = await fetch(
                    `/api/checkout/${intent.id}?secret=${encodeURIComponent(clientSecret)}`
                );
                if (!res.ok) return;
                const data = (await res.json()) as PublicCheckoutIntent;
                setIntent(data);
                if (data.status !== 'processing') {
                    stopPolling();
                }
            } catch {
                // Retry on next interval
            }
        };

        pollTimerRef.current = setInterval(poll, 350);
        return () => stopPolling();
    }, [intent.id, intent.status, clientSecret]);

    const applyPreset = (outcome: TestOutcome, nextMethod: PaymentMethodType = method) => {
        setPreset(outcome);
        const found = PRESETS.find((p) => p.outcome === outcome) ?? PRESETS[0]!;
        if (nextMethod === 'card') setInstrument(found.card);
        if (nextMethod === 'upi') setInstrument(found.upi);
        if (nextMethod === 'netbanking') setInstrument(found.bank);
    };

    const handleMethodChange = (nextMethod: PaymentMethodType) => {
        setMethod(nextMethod);
        applyPreset(preset, nextMethod);
    };

    const handleConfirm = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSubmitting(true);

        try {
            const res = await fetch(`/api/checkout/${intent.id}/confirm`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    clientSecret,
                    paymentMethod: method,
                    testOutcome: preset,
                    instrument,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data?.error?.message || 'Payment confirmation failed');
                return;
            }
            setIntent((prev) => ({
                ...prev,
                status: data.status,
                paymentMethod: data.paymentMethod,
                customerRef: data.customerRef,
                failureReason: data.failureReason,
            }));
        } catch {
            setError('Network error confirming payment');
        } finally {
            setSubmitting(false);
        }
    };

    const isTerminal =
        intent.status === 'succeeded' ||
        intent.status === 'failed' ||
        intent.status === 'canceled' ||
        intent.status === 'refunded';

    return (
        <div className="min-h-screen bg-[#101214] text-[#ECEEF0] flex flex-col">
            {/* Minimal top bar */}
            <header className="border-b border-[#2A2F34] px-4 sm:px-6 h-12 flex items-center justify-between">
                <Link
                    href="/console/payments"
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#9BA3AB] hover:text-[#ECEEF0] qp-transition"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Console</span>
                </Link>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#9BA3AB]">
                    <span className="h-2 w-2 rounded-[2px] bg-[#E0915F]" />
                    <span>QuickPay Hosted Checkout</span>
                </div>
            </header>

            <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
                <div className="w-full max-w-[660px] space-y-4">
                    {/* Live Signature Flow Diagram */}
                    <TransactionFlowDiagram
                        status={intent.status}
                        layoutScopeId={`checkout-${intent.id}`}
                        compact
                    />

                    {/* Main Checkout Frame */}
                    <div className="rounded-[6px] border border-[#2A2F34] bg-[#171A1D] overflow-hidden">
                        {/* Payment Summary Header */}
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#2A2F34] px-5 py-4">
                            <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2">
                                    <span className="text-[13px] font-medium text-[#ECEEF0]">
                                        {intent.merchantName}
                                    </span>
                                    <StatusIndicator status={intent.status} />
                                </div>
                                <div className="font-mono text-[11px] text-[#9BA3AB]">
                                    {intent.id}
                                </div>
                                {intent.description && (
                                    <p className="text-[13px] text-[#9BA3AB]">
                                        {intent.description}
                                    </p>
                                )}
                            </div>
                            <div className="text-right">
                                <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                    Total ({intent.currency})
                                </div>
                                <div className="text-[24px] font-medium mt-0.5">
                                    <MoneyAmount amount={intent.amount} />
                                </div>
                            </div>
                        </div>

                        {/* Body based on status */}
                        {intent.status === 'created' && (
                            <form onSubmit={handleConfirm} className="p-5 space-y-5">
                                {/* Deterministic test outcome selector */}
                                <div className="space-y-2">
                                    <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                        Test Outcome Scenario
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                        {PRESETS.map((p) => (
                                            <button
                                                key={p.outcome}
                                                type="button"
                                                onClick={() => applyPreset(p.outcome)}
                                                className={cn(
                                                    'rounded-[4px] border px-2 py-1.5 text-[11px] font-mono qp-transition text-left truncate',
                                                    preset === p.outcome
                                                        ? 'border-[#E0915F] bg-[#9A4D24]/25 text-[#ECEEF0]'
                                                        : 'border-[#2A2F34] bg-[#101214] text-[#9BA3AB] hover:text-[#ECEEF0]'
                                                )}
                                            >
                                                {p.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Payment method tabs */}
                                <div className="space-y-3">
                                    <div className="grid grid-cols-3 border border-[#2A2F34] rounded-[4px] bg-[#101214] p-0.5">
                                        {(
                                            [
                                                { key: 'card', label: 'Card', icon: CreditCard },
                                                { key: 'upi', label: 'UPI', icon: Smartphone },
                                                { key: 'netbanking', label: 'Netbanking', icon: Building2 },
                                            ] as const
                                        ).map(({ key, label, icon: Icon }) => (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => handleMethodChange(key)}
                                                className={cn(
                                                    'flex items-center justify-center gap-1.5 rounded-[3px] py-1.5 text-[12px] font-medium qp-transition',
                                                    method === key
                                                        ? 'bg-[#171A1D] text-[#ECEEF0] border border-[#2A2F34]'
                                                        : 'text-[#9BA3AB] hover:text-[#ECEEF0] border border-transparent'
                                                )}
                                            >
                                                <Icon className="h-3.5 w-3.5" />
                                                <span>{label}</span>
                                            </button>
                                        ))}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="instrument"
                                            className="block font-mono text-[11px] text-[#9BA3AB]"
                                        >
                                            {method === 'card'
                                                ? 'Test Card Number'
                                                : method === 'upi'
                                                  ? 'Test UPI VPA'
                                                  : 'Bank Reference Code'}
                                        </label>
                                        <Input
                                            id="instrument"
                                            value={instrument}
                                            onChange={(e) => setInstrument(e.target.value)}
                                            className="font-mono"
                                            required
                                        />
                                    </div>
                                </div>

                                {error && (
                                    <div className="rounded-[4px] border border-[#F2A93B]/40 bg-[#F2A93B]/10 px-3 py-2 font-mono text-[12px] text-[#F2A93B]">
                                        {error}
                                    </div>
                                )}

                                <Button
                                    type="submit"
                                    variant="primary"
                                    size="lg"
                                    className="w-full"
                                    disabled={submitting}
                                >
                                    {submitting ? 'Submitting to Bank Simulator…' : 'Confirm & Pay'}
                                </Button>
                            </form>
                        )}

                        {intent.status === 'processing' && (
                            <div className="p-6 space-y-3 font-mono text-[12px]">
                                <div className="flex items-center gap-2 text-[#F2A93B]">
                                    <span className="h-2 w-2 rounded-full bg-[#F2A93B] animate-pulse" />
                                    <span>Awaiting signed HMAC-SHA256 webhook from bank simulator…</span>
                                </div>
                                <p className="text-[#9BA3AB]">
                                    Method: {intent.paymentMethod} · Reference: {intent.customerRef}
                                </p>
                            </div>
                        )}

                        {isTerminal && (
                            <div className="p-5 space-y-4">
                                <div className="space-y-1.5">
                                    <div className="text-[14px] font-medium text-[#ECEEF0]">
                                        {intent.status === 'succeeded' && 'Payment settled and posted to double-entry ledger'}
                                        {intent.status === 'failed' && 'Payment declined by bank simulator'}
                                        {intent.status === 'canceled' && 'Payment intent was canceled'}
                                        {intent.status === 'refunded' && 'Payment was refunded with reversing journal entries'}
                                    </div>
                                    {intent.failureReason && (
                                        <p className="font-mono text-[12px] text-[#F2A93B]">
                                            Reason: {intent.failureReason}
                                        </p>
                                    )}
                                </div>

                                <div className="rounded-[4px] border border-[#2A2F34] bg-[#101214] divide-y divide-[#2A2F34] font-mono text-[12px]">
                                    <div className="flex justify-between px-3 py-2">
                                        <span className="text-[#9BA3AB]">Payment ID</span>
                                        <span className="text-[#ECEEF0]">{intent.id}</span>
                                    </div>
                                    <div className="flex justify-between px-3 py-2">
                                        <span className="text-[#9BA3AB]">Method</span>
                                        <span className="text-[#ECEEF0]">{intent.paymentMethod || '—'}</span>
                                    </div>
                                    <div className="flex justify-between px-3 py-2">
                                        <span className="text-[#9BA3AB]">Bank Reference</span>
                                        <span className="text-[#ECEEF0]">{intent.bankReference || '—'}</span>
                                    </div>
                                    <div className="flex justify-between px-3 py-2">
                                        <span className="text-[#9BA3AB]">Processed At</span>
                                        <span className="text-[#ECEEF0] tabular-nums">
                                            {formatTimestamp(intent.processedAt)}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    <Button variant="primary" size="sm" asChild>
                                        <Link href={`/console/payments?selected=${intent.id}`}>
                                            Inspect Ledger & Webhook
                                        </Link>
                                    </Button>
                                    <Button variant="secondary" size="sm" asChild>
                                        <Link href="/console/payments?new=1">Create Another</Link>
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}
