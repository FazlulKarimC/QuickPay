'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import type { ReconciliationReport } from '@/app/lib/services/ledger';
import { Button } from '@/components/ui/button';
import { MoneyAmount } from '@/components/ui/money-amount';
import { formatShortDate, formatShortId } from '@/lib/format';

interface LedgerRow {
    id: string;
    journalId: string;
    journalType: string;
    paymentIntentId: string;
    accountCode: string;
    accountType: string;
    direction: 'debit' | 'credit';
    amount: number;
    createdAt: string;
}

export function LedgerView({
    initialReport,
    entries,
}: {
    initialReport: ReconciliationReport;
    entries: LedgerRow[];
}) {
    const [report, setReport] = useState<ReconciliationReport>(initialReport);
    const [verifying, setVerifying] = useState(false);

    const handleVerify = async () => {
        setVerifying(true);
        try {
            const res = await fetch('/api/console/reconcile');
            if (res.ok) {
                const fresh = (await res.json()) as ReconciliationReport;
                setReport(fresh);
            }
        } finally {
            setVerifying(false);
        }
    };

    return (
        <div className="flex flex-col">
            <header className="flex h-12 items-center justify-between border-b border-[#2A2F34] px-4 lg:px-6">
                <div className="flex items-center gap-3">
                    <h1 className="text-[14px] font-medium text-[#ECEEF0]">Double-Entry Ledger</h1>
                    <span className="font-mono text-[11px] text-[#9BA3AB]">
                        {report.checkedJournals} journals · {entries.length} entries
                    </span>
                </div>
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleVerify}
                    disabled={verifying}
                >
                    <RefreshCw className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`} />
                    {verifying ? 'Verifying…' : 'Verify Zero-Sum Invariant'}
                </Button>
            </header>

            {/* Accounts Strip */}
            <section className="grid grid-cols-1 md:grid-cols-3 border-b border-[#2A2F34] divide-y md:divide-y-0 md:divide-x divide-[#2A2F34]">
                {report.accounts.map((acc) => (
                    <div key={acc.code} className="px-4 lg:px-6 py-4 space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                            <span className="font-mono text-[11px] text-[#9BA3AB] truncate" title={acc.code}>
                                {acc.code}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-[#9BA3AB] rounded-[4px] border border-[#2A2F34] px-1.5 py-[1px]">
                                {acc.type}
                            </span>
                        </div>
                        <div className="text-[20px] font-medium">
                            <MoneyAmount amount={acc.computedBalance} />
                        </div>
                        <div className="font-mono text-[11px] text-[#9BA3AB]">
                            {acc.name} · {acc.inSync ? 'cache in sync' : 'drift detected'}
                        </div>
                    </div>
                ))}
            </section>

            {/* Reconciliation Status Bar */}
            <section className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2A2F34] bg-[#171A1D]/60 px-4 lg:px-6 py-2.5 font-mono text-[11px]">
                <div className="flex flex-wrap items-center gap-4">
                    <span className="flex items-center gap-1.5 text-[#ECEEF0]">
                        <span
                            className={`h-2 w-2 rounded-full ${
                                report.balanced ? 'bg-[#E0915F]' : 'bg-[#F2A93B]'
                            }`}
                        />
                        {report.balanced ? 'INVARIANT BALANCED' : 'DISCREPANCY DETECTED'}
                    </span>
                    <span className="text-[#9BA3AB] tabular-nums">
                        DR: <MoneyAmount amount={report.totalDebits} className="text-[11px]" />
                    </span>
                    <span className="text-[#9BA3AB] tabular-nums">
                        CR: <MoneyAmount amount={report.totalCredits} className="text-[11px]" />
                    </span>
                    <span className="text-[#9BA3AB] tabular-nums">
                        Assets = Liab + Rev:{' '}
                        <span className="text-[#ECEEF0]">
                            {report.accountingEquation.balanced ? 'true' : 'false'}
                        </span>
                    </span>
                </div>
                <span className="text-[#9BA3AB] tabular-nums">
                    checked {formatShortDate(report.checkedAt)}
                </span>
            </section>

            {/* Discrepancy alerts */}
            {report.discrepancies.length > 0 && (
                <div className="border-b border-[#F2A93B]/40 bg-[#F2A93B]/10 px-6 py-3 font-mono text-[12px] text-[#F2A93B] space-y-1">
                    {report.discrepancies.map((d, idx) => (
                        <div key={idx}>• {d}</div>
                    ))}
                </div>
            )}

            {/* Append-only Journal Entries Table */}
            <div className="flex-1 overflow-x-auto">
                {entries.length === 0 ? (
                    <div className="px-6 py-14 text-center text-[13px] text-[#9BA3AB]">
                        No ledger entries posted yet.
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead>
                            <tr className="border-b border-[#2A2F34] text-left font-mono text-[11px] text-[#9BA3AB]">
                                <th className="py-2 pl-4 lg:pl-6 pr-2.5 font-normal">Journal</th>
                                <th className="py-2 px-2.5 font-normal">Payment</th>
                                <th className="hidden xl:table-cell py-2 px-2.5 font-normal">Type</th>
                                <th className="py-2 px-2.5 font-normal">Account</th>
                                <th className="py-2 px-2.5 font-normal">Side</th>
                                <th className="hidden lg:table-cell py-2 px-2.5 font-normal">Posted</th>
                                <th className="py-2 pl-2.5 pr-4 lg:pr-6 font-normal text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {entries.map((entry) => {
                                const isReversal = entry.journalType === 'payment_refund';
                                const isOut = isReversal
                                    ? entry.accountType === 'asset'
                                        ? entry.direction === 'credit'
                                        : entry.direction === 'debit'
                                    : false;

                                return (
                                    <tr
                                        key={entry.id}
                                        className="border-b border-[#2A2F34]/70 hover:bg-[#171A1D] qp-transition"
                                    >
                                        <td
                                            title={entry.journalId}
                                            className="py-2 pl-4 lg:pl-6 pr-2.5 font-mono text-[12px] text-[#ECEEF0] whitespace-nowrap"
                                        >
                                            {formatShortId(entry.journalId)}
                                        </td>
                                        <td className="py-2 px-2.5 font-mono text-[12px] whitespace-nowrap">
                                            <Link
                                                href={`/console/payments?selected=${entry.paymentIntentId}`}
                                                title={entry.paymentIntentId}
                                                className="text-[#9BA3AB] hover:text-[#E0915F] qp-transition"
                                            >
                                                {formatShortId(entry.paymentIntentId)}
                                            </Link>
                                        </td>
                                        <td className="hidden xl:table-cell py-2 px-2.5 font-mono text-[11px] text-[#9BA3AB] whitespace-nowrap">
                                            {entry.journalType}
                                        </td>
                                        <td className="py-2 px-2.5 font-mono text-[11px] lg:text-[12px] text-[#ECEEF0] whitespace-nowrap">
                                            {entry.accountCode}
                                        </td>
                                        <td className="py-2 px-2.5 font-mono text-[11px] uppercase text-[#9BA3AB] whitespace-nowrap">
                                            {entry.direction}
                                        </td>
                                        <td className="hidden lg:table-cell py-2 px-2.5 font-mono text-[11px] text-[#9BA3AB] tabular-nums whitespace-nowrap">
                                            {formatShortDate(entry.createdAt)}
                                        </td>
                                        <td className="py-2 pl-2.5 pr-4 lg:pr-6 text-right whitespace-nowrap">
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
                )}
            </div>
        </div>
    );
}
