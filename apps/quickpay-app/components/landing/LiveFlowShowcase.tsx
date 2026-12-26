'use client';

import { useState } from 'react';
import { TransactionFlowDiagram, type FlowStatus } from '@/components/TransactionFlowDiagram';
import { Button } from '@/components/ui/button';
import { MoneyAmount } from '@/components/ui/money-amount';
import { StatusIndicator } from '@/components/ui/status-indicator';

const SAMPLE_AMOUNT = 50000; // ₹500.00
const SAMPLE_FEE = 1000; // ₹10.00 (2%)
const SAMPLE_NET = 49000; // ₹490.00

interface PreviewEntry {
    account: string;
    type: 'asset' | 'liability' | 'revenue';
    direction: 'debit' | 'credit';
    amount: number;
    sign: 'in' | 'out';
}

function getPreviewEntries(status: FlowStatus): PreviewEntry[] {
    if (status === 'succeeded') {
        return [
            { account: 'customer_clearing', type: 'asset', direction: 'debit', amount: SAMPLE_AMOUNT, sign: 'in' },
            { account: 'merchant_payable', type: 'liability', direction: 'credit', amount: SAMPLE_NET, sign: 'in' },
            { account: 'platform_fee_revenue', type: 'revenue', direction: 'credit', amount: SAMPLE_FEE, sign: 'in' },
        ];
    }
    if (status === 'refunded') {
        return [
            { account: 'customer_clearing', type: 'asset', direction: 'credit', amount: SAMPLE_AMOUNT, sign: 'out' },
            { account: 'merchant_payable', type: 'liability', direction: 'debit', amount: SAMPLE_NET, sign: 'out' },
            { account: 'platform_fee_revenue', type: 'revenue', direction: 'debit', amount: SAMPLE_FEE, sign: 'out' },
        ];
    }
    return [];
}

export function LiveFlowShowcase() {
    const [status, setStatus] = useState<FlowStatus>('succeeded');
    const entries = getPreviewEntries(status);

    const states: Array<{ key: FlowStatus; label: string }> = [
        { key: 'created', label: '01 Create' },
        { key: 'processing', label: '02 Confirm' },
        { key: 'succeeded', label: '03 Settle' },
        { key: 'failed', label: 'Fail' },
        { key: 'refunded', label: 'Refund' },
    ];

    return (
        <div className="rounded-[6px] border border-[#2A2F34] bg-[#101214]">
            {/* Header bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A2F34] px-4 py-2.5 bg-[#171A1D] rounded-t-[6px]">
                <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[12px] text-[#9BA3AB]">pi_demo_9f2a4c1e</span>
                    <StatusIndicator status={status} />
                    <span className="text-[12px] text-[#9BA3AB] hidden sm:inline">
                        Simulate lifecycle transition
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                    {states.map((s) => (
                        <Button
                            key={s.key}
                            size="sm"
                            variant={status === s.key ? 'primary' : 'ghost'}
                            onClick={() => setStatus(s.key)}
                            className="h-6 px-2 text-[11px] font-mono"
                        >
                            {s.label}
                        </Button>
                    ))}
                </div>
            </div>

            {/* Signature Diagram */}
            <div className="p-4 border-b border-[#2A2F34]">
                <TransactionFlowDiagram
                    status={status}
                    layoutScopeId="landing-showcase"
                    className="border-0 bg-transparent p-0"
                />
            </div>

            {/* Compact Ledger Preview */}
            <div className="px-4 py-3">
                <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                        Double-Entry Journal Preview
                    </span>
                    <span className="font-mono text-[11px] text-[#9BA3AB] tabular-nums">
                        {entries.length > 0
                            ? `DR ${SAMPLE_AMOUNT / 100}.00 === CR ${SAMPLE_AMOUNT / 100}.00`
                            : '0 entries posted'}
                    </span>
                </div>

                {entries.length > 0 ? (
                    <table className="w-full text-[12px] border-collapse">
                        <thead>
                            <tr className="border-b border-[#2A2F34] text-left text-[11px] text-[#9BA3AB] font-normal">
                                <th className="py-1.5 font-normal">Account</th>
                                <th className="py-1.5 font-normal">Type</th>
                                <th className="py-1.5 font-normal">Side</th>
                                <th className="py-1.5 font-normal text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {entries.map((entry) => (
                                <tr
                                    key={`${status}-${entry.account}`}
                                    className="border-b border-[#2A2F34]/60 last:border-0"
                                >
                                    <td className="py-1.5 font-mono text-[#ECEEF0]">{entry.account}</td>
                                    <td className="py-1.5 font-mono text-[#9BA3AB]">{entry.type}</td>
                                    <td className="py-1.5 font-mono uppercase text-[11px] text-[#9BA3AB]">
                                        {entry.direction}
                                    </td>
                                    <td className="py-1.5 text-right">
                                        <MoneyAmount amount={entry.amount} sign={entry.sign} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <div className="py-3 text-[12px] font-mono text-[#9BA3AB]">
                        {status === 'failed'
                            ? 'Bank returned decline — state moved to failed without mutating the ledger.'
                            : 'No ledger entries exist until the signed bank webhook verifies settlement.'}
                    </div>
                )}
            </div>
        </div>
    );
}
