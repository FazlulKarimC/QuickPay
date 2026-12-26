'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
    Check,
    Copy,
    ExternalLink,
    Plus,
    RefreshCw,
    RotateCcw,
    X,
} from 'lucide-react';
import type {
    PaymentIntentDetailResponse,
    PaymentIntentResponse,
} from '@/app/lib/services/payment';
import { TransactionFlowDiagram } from '@/components/TransactionFlowDiagram';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyAmount } from '@/components/ui/money-amount';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { formatShortDate, formatShortId, formatTimestamp } from '@/lib/format';
import { cn } from '@/lib/utils';

const FILTER_TABS = [
    'all',
    'created',
    'processing',
    'succeeded',
    'failed',
    'refunded',
    'canceled',
] as const;

type FilterTab = (typeof FILTER_TABS)[number];

interface PaymentsWorkbenchProps {
    initialPayments: PaymentIntentResponse[];
    initialSelectedId?: string;
    initialOpenNew?: boolean;
}

export function PaymentsWorkbench({
    initialPayments,
    initialSelectedId,
    initialOpenNew = false,
}: PaymentsWorkbenchProps) {
    const router = useRouter();
    const prefersReducedMotion = useReducedMotion();

    const [payments, setPayments] = useState<PaymentIntentResponse[]>(initialPayments);
    const [filter, setFilter] = useState<FilterTab>('all');
    const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
    const [detail, setDetail] = useState<PaymentIntentDetailResponse | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState(false);

    // Create Payment drawer/panel
    const [showCreate, setShowCreate] = useState(initialOpenNew);
    const [newAmountInr, setNewAmountInr] = useState('1000');
    const [newDesc, setNewDesc] = useState('');
    const [createLoading, setCreateLoading] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);

    const loadDetail = useCallback(async (id: string) => {
        setDetailLoading(true);
        setActionError(null);
        try {
            const res = await fetch(`/api/console/payment-intents/${id}`);
            if (!res.ok) {
                throw new Error('Could not load payment detail');
            }
            const data = (await res.json()) as PaymentIntentDetailResponse;
            setDetail(data);
            setPayments((prev) =>
                prev.map((p) => (p.id === data.id ? { ...p, ...data } : p))
            );
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Failed to load details');
        } finally {
            setDetailLoading(false);
        }
    }, []);

    useEffect(() => {
        if (selectedId) {
            loadDetail(selectedId);
        } else {
            setDetail(null);
        }
    }, [selectedId, loadDetail]);

    const filtered =
        filter === 'all' ? payments : payments.filter((p) => p.status === filter);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreateError(null);
        const amountRupees = Number(newAmountInr);
        if (!Number.isFinite(amountRupees) || amountRupees < 1) {
            setCreateError('Minimum amount is ₹1.00');
            return;
        }
        const amountPaise = Math.round(amountRupees * 100);

        setCreateLoading(true);
        try {
            const res = await fetch('/api/console/payment-intents', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: amountPaise,
                    currency: 'INR',
                    description: newDesc.trim() || undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setCreateError(data?.error?.message || 'Failed to create payment intent');
                return;
            }
            setPayments((prev) => [data as PaymentIntentResponse, ...prev]);
            setShowCreate(false);
            setNewDesc('');
            setSelectedId(data.id);
            router.refresh();
        } catch {
            setCreateError('Network error creating payment intent');
        } finally {
            setCreateLoading(false);
        }
    };

    const handleRefund = async (id: string) => {
        setActionLoading('refund');
        setActionError(null);
        try {
            const res = await fetch(`/api/console/payment-intents/${id}/refund`, {
                method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
                setActionError(data?.error?.message || 'Refund failed');
                return;
            }
            await loadDetail(id);
            router.refresh();
        } catch {
            setActionError('Network error issuing refund');
        } finally {
            setActionLoading(null);
        }
    };

    const handleCancel = async (id: string) => {
        setActionLoading('cancel');
        setActionError(null);
        try {
            const res = await fetch(`/api/console/payment-intents/${id}/cancel`, {
                method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
                setActionError(data?.error?.message || 'Cancel failed');
                return;
            }
            await loadDetail(id);
            router.refresh();
        } catch {
            setActionError('Network error canceling payment');
        } finally {
            setActionLoading(null);
        }
    };

    const handleReplayWebhook = async (deliveryId: string, paymentIntentId: string) => {
        setActionLoading(`replay-${deliveryId}`);
        setActionError(null);
        try {
            const res = await fetch(`/api/console/webhooks/${deliveryId}/replay`, {
                method: 'POST',
            });
            if (!res.ok) {
                const data = await res.json();
                setActionError(data?.error?.message || 'Replay failed');
                return;
            }
            await loadDetail(paymentIntentId);
        } catch {
            setActionError('Network error replaying webhook');
        } finally {
            setActionLoading(null);
        }
    };

    const copyText = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedId(true);
            setTimeout(() => setCopiedId(false), 1400);
        } catch {
            // Clipboard unavailable
        }
    };

    return (
        <div className="relative flex flex-col min-h-screen">
            {/* Top Bar */}
            <header className="flex h-12 items-center justify-between border-b border-[#2A2F34] px-4 lg:px-6">
                <div className="flex items-center gap-3">
                    <h1 className="text-[14px] font-medium text-[#ECEEF0]">Payments</h1>
                    <span className="font-mono text-[11px] text-[#9BA3AB] tabular-nums">
                        {filtered.length} shown
                    </span>
                </div>
                <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setShowCreate((v) => !v)}
                >
                    <Plus className="h-3.5 w-3.5" />
                    New Payment
                </Button>
            </header>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1 border-b border-[#2A2F34] px-4 lg:px-6 overflow-x-auto">
                {FILTER_TABS.map((tab) => {
                    const count =
                        tab === 'all'
                            ? payments.length
                            : payments.filter((p) => p.status === tab).length;
                    const active = filter === tab;
                    return (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setFilter(tab)}
                            className={cn(
                                'relative flex items-center gap-1.5 px-2.5 py-2.5 text-[12px] capitalize qp-transition whitespace-nowrap',
                                active
                                    ? 'text-[#ECEEF0] font-medium'
                                    : 'text-[#9BA3AB] hover:text-[#ECEEF0]'
                            )}
                        >
                            <span>{tab}</span>
                            <span className="font-mono text-[10px] text-[#9BA3AB] tabular-nums">
                                {count}
                            </span>
                            {active && (
                                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E0915F]" />
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Expandable New Payment Form */}
            <AnimatePresence initial={false}>
                {showCreate && (
                    <motion.div
                        key="create-panel"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                        className="border-b border-[#2A2F34] bg-[#171A1D] px-6 py-4"
                    >
                        <form
                            onSubmit={handleCreate}
                            className="flex flex-wrap items-end gap-3"
                        >
                            <div className="w-36 space-y-1">
                                <label
                                    htmlFor="new-amount"
                                    className="block font-mono text-[11px] text-[#9BA3AB]"
                                >
                                    Amount (INR)
                                </label>
                                <Input
                                    id="new-amount"
                                    type="number"
                                    step="0.01"
                                    min="1"
                                    value={newAmountInr}
                                    onChange={(e) => setNewAmountInr(e.target.value)}
                                    className="font-mono tabular-nums"
                                    required
                                />
                            </div>
                            <div className="flex-1 min-w-[200px] space-y-1">
                                <label
                                    htmlFor="new-desc"
                                    className="block font-mono text-[11px] text-[#9BA3AB]"
                                >
                                    Description
                                </label>
                                <Input
                                    id="new-desc"
                                    value={newDesc}
                                    onChange={(e) => setNewDesc(e.target.value)}
                                    placeholder="e.g., Pro Plan Renewal (#ORD-4090)"
                                />
                            </div>
                            <Button
                                type="submit"
                                variant="primary"
                                disabled={createLoading}
                            >
                                {createLoading ? 'Creating…' : 'Create Intent'}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setShowCreate(false)}
                            >
                                Cancel
                            </Button>
                        </form>
                        {createError && (
                            <p className="mt-2 font-mono text-[11px] text-[#F2A93B]">
                                {createError}
                            </p>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Payments Table */}
            <div className="flex-1 overflow-x-auto">
                {filtered.length === 0 ? (
                    <div className="px-6 py-14 text-center text-[13px] text-[#9BA3AB]">
                        No payment intents match status <code className="font-mono text-[#ECEEF0]">{filter}</code>.
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead>
                            <tr className="border-b border-[#2A2F34] text-left font-mono text-[11px] text-[#9BA3AB]">
                                <th className="py-2 pl-4 lg:pl-6 pr-2.5 font-normal">ID</th>
                                <th className="py-2 px-2.5 font-normal">Description</th>
                                <th className="hidden lg:table-cell py-2 px-2.5 font-normal">Method</th>
                                <th className="py-2 px-2.5 font-normal">Status</th>
                                <th className="hidden xl:table-cell py-2 px-2.5 font-normal">Bank Ref</th>
                                <th className="hidden md:table-cell py-2 px-2.5 font-normal">Created</th>
                                <th className="py-2 pl-2.5 pr-4 lg:pr-6 font-normal text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((tx) => {
                                const isSelected = selectedId === tx.id;
                                return (
                                    <tr
                                        key={tx.id}
                                        onClick={() => setSelectedId(tx.id)}
                                        className={cn(
                                            'cursor-pointer border-b border-[#2A2F34]/70 qp-transition',
                                            isSelected
                                                ? 'bg-[#9A4D24]/18'
                                                : 'hover:bg-[#171A1D]'
                                        )}
                                    >
                                        <td
                                            title={tx.id}
                                            className="py-2.5 pl-4 lg:pl-6 pr-2.5 font-mono text-[12px] text-[#ECEEF0] whitespace-nowrap"
                                        >
                                            {formatShortId(tx.id)}
                                        </td>
                                        <td className="py-2.5 px-2.5 text-[#9BA3AB] max-w-[140px] lg:max-w-[200px] xl:max-w-[260px] truncate">
                                            {tx.description || '—'}
                                        </td>
                                        <td className="hidden lg:table-cell py-2.5 px-2.5 font-mono text-[12px] text-[#9BA3AB] whitespace-nowrap">
                                            {tx.paymentMethod || '—'}
                                        </td>
                                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                                            <StatusIndicator status={tx.status} />
                                        </td>
                                        <td className="hidden xl:table-cell py-2.5 px-2.5 font-mono text-[11px] text-[#9BA3AB] whitespace-nowrap">
                                            {tx.bankReference || '—'}
                                        </td>
                                        <td className="hidden md:table-cell py-2.5 px-2.5 font-mono text-[11px] text-[#9BA3AB] tabular-nums whitespace-nowrap">
                                            {formatShortDate(tx.createdAt)}
                                        </td>
                                        <td className="py-2.5 pl-2.5 pr-4 lg:pr-6 text-right whitespace-nowrap">
                                            <MoneyAmount amount={tx.amount} />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Right Inspector Drawer */}
            <AnimatePresence>
                {selectedId && (
                    <>
                        <motion.div
                            key="drawer-backdrop"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                            onClick={() => setSelectedId(null)}
                            className="fixed inset-0 z-40 bg-black/45"
                        />
                        <motion.aside
                            key="drawer-panel"
                            initial={prefersReducedMotion ? false : { opacity: 0, x: 8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 8 }}
                            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
                            className="fixed inset-y-0 right-0 z-50 w-full max-w-[600px] overflow-y-auto border-l border-[#2A2F34] bg-[#101214]"
                        >
                            {/* Drawer header */}
                            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#2A2F34] bg-[#171A1D] px-5 py-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="font-mono text-[13px] font-medium text-[#ECEEF0] truncate">
                                        {selectedId}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => copyText(selectedId)}
                                        className="text-[#9BA3AB] hover:text-[#ECEEF0] qp-transition"
                                        title="Copy PaymentIntent ID"
                                    >
                                        {copiedId ? (
                                            <Check className="h-3.5 w-3.5 text-[#E0915F]" />
                                        ) : (
                                            <Copy className="h-3.5 w-3.5" />
                                        )}
                                    </button>
                                    {detail && <StatusIndicator status={detail.status} />}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedId(null)}
                                    className="rounded-[4px] p-1 text-[#9BA3AB] hover:bg-[#1D2125] hover:text-[#ECEEF0] qp-transition"
                                    aria-label="Close inspector"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            {detailLoading && !detail ? (
                                <div className="p-6 font-mono text-[12px] text-[#9BA3AB]">
                                    Loading transaction detail…
                                </div>
                            ) : detail ? (
                                <div className="divide-y divide-[#2A2F34]">
                                    {/* Amount & Actions */}
                                    <div className="p-5 space-y-4">
                                        <div className="flex items-baseline justify-between gap-4">
                                            <div>
                                                <div className="text-[11px] font-mono uppercase tracking-wider text-[#9BA3AB]">
                                                    Amount ({detail.currency})
                                                </div>
                                                <div className="mt-1 text-[26px] font-medium">
                                                    <MoneyAmount amount={detail.amount} />
                                                </div>
                                                {detail.description && (
                                                    <p className="mt-1 text-[13px] text-[#9BA3AB]">
                                                        {detail.description}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="text-right font-mono text-[11px] text-[#9BA3AB] space-y-1">
                                                <div>fee: <MoneyAmount amount={detail.feeAmount} /></div>
                                                <div>method: {detail.paymentMethod || '—'}</div>
                                                <div>ref: {detail.bankReference || '—'}</div>
                                            </div>
                                        </div>

                                        {detail.failureReason && (
                                            <div className="rounded-[4px] border border-[#F2A93B]/35 bg-[#F2A93B]/8 px-3 py-2 font-mono text-[12px] text-[#F2A93B]">
                                                {detail.failureReason}
                                            </div>
                                        )}

                                        {actionError && (
                                            <div className="rounded-[4px] border border-[#F2A93B]/45 bg-[#F2A93B]/12 px-3 py-2 font-mono text-[12px] text-[#F2A93B]">
                                                {actionError}
                                            </div>
                                        )}

                                        <div className="flex flex-wrap items-center gap-2">
                                            {detail.status === 'created' && (
                                                <>
                                                    <Button variant="primary" size="sm" asChild>
                                                        <Link href={`/checkout/${detail.id}?secret=${detail.clientSecret}`}>
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                            Open Checkout
                                                        </Link>
                                                    </Button>
                                                    <Button
                                                        variant="destructive"
                                                        size="sm"
                                                        disabled={actionLoading !== null}
                                                        onClick={() => handleCancel(detail.id)}
                                                    >
                                                        {actionLoading === 'cancel' ? 'Canceling…' : 'Cancel Intent'}
                                                    </Button>
                                                </>
                                            )}
                                            {detail.status === 'succeeded' && (
                                                <Button
                                                    variant="secondary"
                                                    size="sm"
                                                    disabled={actionLoading !== null}
                                                    onClick={() => handleRefund(detail.id)}
                                                >
                                                    <RotateCcw className="h-3.5 w-3.5" />
                                                    {actionLoading === 'refund' ? 'Refunding…' : 'Issue Full Refund'}
                                                </Button>
                                            )}
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => loadDetail(detail.id)}
                                                disabled={detailLoading}
                                            >
                                                <RefreshCw className="h-3.5 w-3.5" />
                                                Refresh
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Signature Flow Diagram */}
                                    <div className="p-5 space-y-2.5">
                                        <h2 className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                            Money Movement Flow
                                        </h2>
                                        <TransactionFlowDiagram
                                            status={detail.status}
                                            layoutScopeId={`drawer-${detail.id}`}
                                            compact
                                        />
                                    </div>

                                    {/* Double-Entry Ledger Journals */}
                                    <div className="p-5 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h2 className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                                Ledger Postings
                                            </h2>
                                            <span className="font-mono text-[11px] text-[#9BA3AB]">
                                                {detail.journals.length} journal{detail.journals.length === 1 ? '' : 's'}
                                            </span>
                                        </div>

                                        {detail.journals.length === 0 ? (
                                            <p className="font-mono text-[12px] text-[#9BA3AB]">
                                                No ledger entries posted for this payment intent.
                                            </p>
                                        ) : (
                                            <div className="space-y-3">
                                                {detail.journals.map((j) => {
                                                    const isRefund = j.type === 'payment_refund';
                                                    return (
                                                        <div
                                                            key={j.id}
                                                            className="rounded-[4px] border border-[#2A2F34] bg-[#171A1D]"
                                                        >
                                                            <div className="flex items-center justify-between border-b border-[#2A2F34] px-3 py-1.5 font-mono text-[11px]">
                                                                <span className="text-[#ECEEF0]">{j.id}</span>
                                                                <span className="text-[#9BA3AB]">{j.type}</span>
                                                            </div>
                                                            <table className="w-full text-[12px]">
                                                                <tbody>
                                                                    {j.entries.map((entry) => {
                                                                        const isOut = isRefund
                                                                            ? entry.accountType === 'asset'
                                                                                ? entry.direction === 'credit'
                                                                                : entry.direction === 'debit'
                                                                            : false;
                                                                        return (
                                                                            <tr
                                                                                key={entry.id}
                                                                                className="border-b border-[#2A2F34]/60 last:border-0"
                                                                            >
                                                                                <td className="px-3 py-1.5 font-mono text-[#ECEEF0]">
                                                                                    {entry.accountCode}
                                                                                </td>
                                                                                <td className="px-3 py-1.5 font-mono text-[11px] uppercase text-[#9BA3AB]">
                                                                                    {entry.direction}
                                                                                </td>
                                                                                <td className="px-3 py-1.5 text-right">
                                                                                    <MoneyAmount
                                                                                        amount={entry.amount}
                                                                                        sign={isOut ? 'out' : 'in'}
                                                                                    />
                                                                                </td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Lifecycle Event Log */}
                                    <div className="p-5 space-y-2.5">
                                        <h2 className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                            Event Timeline
                                        </h2>
                                        <div className="border-l border-[#2A2F34] pl-3 space-y-2.5">
                                            {detail.events.map((evt) => (
                                                <div key={evt.id} className="space-y-0.5">
                                                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                                                        <span className="text-[#ECEEF0]">{evt.type}</span>
                                                        <span className="text-[#9BA3AB] tabular-nums">
                                                            {formatTimestamp(evt.createdAt)}
                                                        </span>
                                                    </div>
                                                    <div className="text-[12px] text-[#9BA3AB]">
                                                        <span className="font-mono text-[10px] text-[#E0915F] mr-1.5">
                                                            [{evt.actor}]
                                                        </span>
                                                        {evt.detail}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Outbound Webhook Deliveries */}
                                    <div className="p-5 space-y-2.5">
                                        <h2 className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                            Webhook Deliveries
                                        </h2>
                                        {detail.webhookDeliveries.length === 0 ? (
                                            <p className="font-mono text-[12px] text-[#9BA3AB]">
                                                No outbound webhooks dispatched yet.
                                            </p>
                                        ) : (
                                            <div className="space-y-2">
                                                {detail.webhookDeliveries.map((wh) => (
                                                    <div
                                                        key={wh.id}
                                                        className="flex items-center justify-between gap-3 rounded-[4px] border border-[#2A2F34] bg-[#171A1D] px-3 py-2 font-mono text-[11px]"
                                                    >
                                                        <div className="min-w-0 space-y-0.5">
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-[#ECEEF0]">{wh.eventType}</span>
                                                                <span
                                                                    className={
                                                                        wh.delivered
                                                                            ? 'text-[#E0915F]'
                                                                            : 'text-[#F2A93B]'
                                                                    }
                                                                >
                                                                    HTTP {wh.responseStatus ?? 'ERR'}
                                                                </span>
                                                                <span className="text-[#9BA3AB]">
                                                                    #{wh.attempt} · {wh.latencyMs ?? 0}ms
                                                                </span>
                                                            </div>
                                                            <div className="truncate text-[#9BA3AB]">
                                                                {wh.signature.slice(0, 38)}…
                                                            </div>
                                                        </div>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-6 px-2 text-[11px] shrink-0"
                                                            disabled={actionLoading !== null}
                                                            onClick={() => handleReplayWebhook(wh.id, detail.id)}
                                                        >
                                                            {actionLoading === `replay-${wh.id}` ? 'Sending…' : 'Replay'}
                                                        </Button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ) : null}
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>
        </div>
    );
}
