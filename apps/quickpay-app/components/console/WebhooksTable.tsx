'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronRight, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatShortDate, formatShortId } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface WebhookRowDTO {
    id: string;
    paymentIntentId: string;
    eventType: string;
    targetUrl: string;
    signature: string;
    requestPayload: unknown;
    responseStatus: number | null;
    responseBody: string | null;
    latencyMs: number | null;
    attempt: number;
    delivered: boolean;
    createdAt: string;
}

export function WebhooksTable({
    initialDeliveries,
}: {
    initialDeliveries: WebhookRowDTO[];
}) {
    const prefersReducedMotion = useReducedMotion();
    const [deliveries, setDeliveries] = useState<WebhookRowDTO[]>(initialDeliveries);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [replayingId, setReplayingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleReplay = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setReplayingId(id);
        setError(null);
        try {
            const res = await fetch(`/api/console/webhooks/${id}/replay`, {
                method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data?.error?.message || 'Replay failed');
                return;
            }
            setDeliveries((prev) => [data as WebhookRowDTO, ...prev]);
            setExpandedId(data.id);
        } catch {
            setError('Network error replaying webhook');
        } finally {
            setReplayingId(null);
        }
    };

    return (
        <div className="flex flex-col">
            <header className="flex h-12 items-center justify-between border-b border-[#2A2F34] px-4 lg:px-6">
                <div className="flex items-center gap-3">
                    <h1 className="text-[14px] font-medium text-[#ECEEF0]">Webhook Deliveries</h1>
                    <span className="font-mono text-[11px] text-[#9BA3AB] tabular-nums">
                        {deliveries.length} logged
                    </span>
                </div>
                <Button variant="secondary" size="sm" asChild>
                    <Link href="/console/developers">Configure Endpoint</Link>
                </Button>
            </header>

            {error && (
                <div className="border-b border-[#F2A93B]/40 bg-[#F2A93B]/10 px-6 py-2 font-mono text-[12px] text-[#F2A93B]">
                    {error}
                </div>
            )}

            <div className="flex-1 overflow-x-auto">
                {deliveries.length === 0 ? (
                    <div className="px-6 py-14 text-center text-[13px] text-[#9BA3AB]">
                        No webhook deliveries recorded yet.
                    </div>
                ) : (
                    <table className="w-full table-auto border-collapse text-[13px]">
                        <thead>
                            <tr className="border-b border-[#2A2F34] text-left font-mono text-[11px] text-[#9BA3AB]">
                                <th className="py-2 pl-4 lg:pl-6 pr-2 font-normal w-6" />
                                <th className="py-2 px-2.5 font-normal">Event</th>
                                <th className="py-2 px-2.5 font-normal">Payment</th>
                                <th className="py-2 px-2.5 font-normal">HTTP</th>
                                <th className="py-2 px-2.5 font-normal">Try</th>
                                <th className="hidden lg:table-cell py-2 px-2.5 font-normal">Latency</th>
                                <th className="hidden xl:table-cell py-2 px-2.5 font-normal">Time</th>
                                <th className="py-2 pl-2.5 pr-4 lg:pr-6 font-normal text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {deliveries.map((wh) => {
                                const isOpen = expandedId === wh.id;
                                return (
                                    <Fragment key={wh.id}>
                                        <tr
                                            onClick={() => setExpandedId(isOpen ? null : wh.id)}
                                            className={cn(
                                                'cursor-pointer border-b border-[#2A2F34]/70 qp-transition',
                                                isOpen ? 'bg-[#171A1D]' : 'hover:bg-[#171A1D]'
                                            )}
                                        >
                                            <td className="py-2.5 pl-4 lg:pl-6 pr-2 text-[#9BA3AB]">
                                                <ChevronRight
                                                    className={cn(
                                                        'h-3.5 w-3.5 qp-transition',
                                                        isOpen && 'rotate-90 text-[#E0915F]'
                                                    )}
                                                />
                                            </td>
                                            <td className="py-2.5 px-2.5 font-mono text-[12px] text-[#ECEEF0] whitespace-nowrap">
                                                {wh.eventType}
                                            </td>
                                            <td
                                                className="py-2.5 px-2.5 font-mono text-[12px] whitespace-nowrap"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <Link
                                                    href={`/console/payments?selected=${wh.paymentIntentId}`}
                                                    title={wh.paymentIntentId}
                                                    className="text-[#9BA3AB] hover:text-[#E0915F] qp-transition"
                                                >
                                                    {formatShortId(wh.paymentIntentId)}
                                                </Link>
                                            </td>
                                            <td className="py-2.5 px-2.5 font-mono text-[12px] tabular-nums whitespace-nowrap">
                                                <span
                                                    className={cn(
                                                        'rounded-[4px] border px-1.5 py-[1px]',
                                                        wh.delivered
                                                            ? 'border-[#E0915F]/40 bg-[#9A4D24]/20 text-[#ECEEF0]'
                                                            : 'border-[#F2A93B]/40 bg-[#F2A93B]/10 text-[#F2A93B]'
                                                    )}
                                                >
                                                    {wh.responseStatus ?? 'ERR'}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-2.5 font-mono text-[12px] text-[#9BA3AB] tabular-nums whitespace-nowrap">
                                                #{wh.attempt}
                                            </td>
                                            <td className="hidden lg:table-cell py-2.5 px-2.5 font-mono text-[12px] text-[#9BA3AB] tabular-nums whitespace-nowrap">
                                                {wh.latencyMs ?? 0}ms
                                            </td>
                                            <td className="hidden xl:table-cell py-2.5 px-2.5 font-mono text-[11px] text-[#9BA3AB] tabular-nums whitespace-nowrap">
                                                {formatShortDate(wh.createdAt)}
                                            </td>
                                            <td className="py-2.5 pl-2.5 pr-4 lg:pr-6 text-right whitespace-nowrap">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-6 px-2 text-[11px]"
                                                    disabled={replayingId !== null}
                                                    onClick={(e) => handleReplay(wh.id, e)}
                                                >
                                                    <RotateCw
                                                        className={cn(
                                                            'h-3 w-3',
                                                            replayingId === wh.id && 'animate-spin'
                                                        )}
                                                    />
                                                    {replayingId === wh.id ? 'Sending…' : 'Replay'}
                                                </Button>
                                            </td>
                                        </tr>

                                        <AnimatePresence initial={false}>
                                            {isOpen && (
                                                <tr>
                                                    <td
                                                        colSpan={8}
                                                        className="border-b border-[#2A2F34] bg-[#101214] p-0"
                                                    >
                                                        <motion.div
                                                            initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                                                            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                                                            className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-[#2A2F34] px-4 lg:px-6 py-4 gap-4 min-w-0 max-w-full"
                                                        >
                                                            <div className="space-y-2 min-w-0 max-w-full">
                                                                <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                                                    Signed Request
                                                                </div>
                                                                <div className="font-mono text-[11px] text-[#9BA3AB] break-all">
                                                                    <span className="text-[#ECEEF0]">POST</span> {wh.targetUrl}
                                                                </div>
                                                                <div className="font-mono text-[11px] text-[#E0915F] break-all">
                                                                    X-QuickPay-Signature: {wh.signature}
                                                                </div>
                                                                <pre className="mt-2 max-h-56 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words rounded-[4px] border border-[#2A2F34] bg-[#171A1D] p-3 font-mono text-[11px] text-[#ECEEF0]">
                                                                    {JSON.stringify(wh.requestPayload, null, 2)}
                                                                </pre>
                                                            </div>

                                                            <div className="pt-4 xl:pt-0 xl:pl-4 space-y-2 min-w-0 max-w-full">
                                                                <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                                                    Endpoint Response
                                                                </div>
                                                                <div className="font-mono text-[11px] text-[#9BA3AB]">
                                                                    Status: <span className="text-[#ECEEF0]">{wh.responseStatus ?? 'Network error'}</span>
                                                                    {' · '}Latency: <span className="text-[#ECEEF0]">{wh.latencyMs ?? 0}ms</span>
                                                                </div>
                                                                <pre className="max-h-56 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words rounded-[4px] border border-[#2A2F34] bg-[#171A1D] p-3 font-mono text-[11px] text-[#ECEEF0]">
                                                                    {wh.responseBody || '—'}
                                                                </pre>
                                                            </div>
                                                        </motion.div>
                                                    </td>
                                                </tr>
                                            )}
                                        </AnimatePresence>
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
