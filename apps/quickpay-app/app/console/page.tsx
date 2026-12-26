import Link from 'next/link';
import { redirect } from 'next/navigation';
import db from '@repo/db/client';
import { ArrowRight } from 'lucide-react';
import { getMerchantSession } from '@/app/lib/session-auth';
import { reconcileMerchantLedger } from '@/app/lib/services/ledger';
import { TransactionFlowDiagram } from '@/components/TransactionFlowDiagram';
import { MoneyAmount } from '@/components/ui/money-amount';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { Button } from '@/components/ui/button';
import { formatShortDate, formatShortId } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ConsoleOverviewPage() {
    const merchant = await getMerchantSession();
    if (!merchant) {
        redirect('/login');
    }

    const [report, grossAgg, recentPayments, countByStatus] = await Promise.all([
        reconcileMerchantLedger(merchant.id),
        db.paymentIntent.aggregate({
            where: { merchantId: merchant.id, status: 'succeeded' },
            _sum: { amount: true, feeAmount: true },
        }),
        db.paymentIntent.findMany({
            where: { merchantId: merchant.id },
            orderBy: { createdAt: 'desc' },
            take: 8,
        }),
        db.paymentIntent.groupBy({
            by: ['status'],
            where: { merchantId: merchant.id },
            _count: { _all: true },
        }),
    ]);

    const payableAccount = report.accounts.find((a) => a.code === 'merchant_payable');
    const feeAccount = report.accounts.find((a) => a.code === 'platform_fee_revenue');
    const latest = recentPayments[0] ?? null;

    const totalCount = countByStatus.reduce((sum, g) => sum + g._count._all, 0);
    const pendingCount = countByStatus
        .filter((g) => g.status === 'created' || g.status === 'processing')
        .reduce((sum, g) => sum + g._count._all, 0);

    return (
        <div className="flex flex-col">
            {/* Header Bar */}
            <header className="flex h-12 items-center justify-between border-b border-[#2A2F34] px-4 lg:px-6">
                <div className="flex items-center gap-3">
                    <h1 className="text-[14px] font-medium text-[#ECEEF0]">Overview</h1>
                    <span className="font-mono text-[11px] text-[#9BA3AB]">
                        {totalCount} intents · {pendingCount} pending
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="secondary" size="sm" asChild>
                        <Link href="/console/ledger">Verify Ledger</Link>
                    </Button>
                    <Button variant="primary" size="sm" asChild>
                        <Link href="/console/payments?new=1">New Payment</Link>
                    </Button>
                </div>
            </header>

            {/* Metric Strip separated by 1px rules */}
            <section className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#2A2F34] divide-y lg:divide-y-0 divide-x divide-[#2A2F34]">
                <div className="px-4 lg:px-6 py-4 space-y-1 min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#9BA3AB]">
                        Merchant Payable
                    </div>
                    <div className="text-[20px] font-medium">
                        <MoneyAmount amount={payableAccount?.computedBalance ?? 0} />
                    </div>
                    <div className="text-[11px] text-[#9BA3AB]">Net balance after 2% fee & refunds</div>
                </div>

                <div className="px-4 lg:px-6 py-4 space-y-1 min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#9BA3AB]">
                        Active Gross Settled
                    </div>
                    <div className="text-[20px] font-medium">
                        <MoneyAmount amount={grossAgg._sum.amount ?? 0} />
                    </div>
                    <div className="text-[11px] text-[#9BA3AB]">Currently in succeeded state</div>
                </div>

                <div className="px-4 lg:px-6 py-4 space-y-1 min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#9BA3AB]">
                        Platform Fees
                    </div>
                    <div className="text-[20px] font-medium">
                        <MoneyAmount amount={feeAccount?.computedBalance ?? 0} />
                    </div>
                    <div className="text-[11px] text-[#9BA3AB]">200 bps fee revenue account</div>
                </div>

                <div className="px-4 lg:px-6 py-4 space-y-1 min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#9BA3AB]">
                        Ledger Invariant
                    </div>
                    <div className="flex items-center gap-2 pt-0.5">
                        <span
                            className={`h-2 w-2 rounded-full ${
                                report.balanced ? 'bg-[#E0915F]' : 'bg-[#F2A93B]'
                            }`}
                        />
                        <span className="font-mono text-[15px] font-medium text-[#ECEEF0]">
                            {report.balanced ? 'BALANCED' : 'DRIFT'}
                        </span>
                    </div>
                    <div className="font-mono text-[11px] text-[#9BA3AB] tabular-nums">
                        {report.checkedJournals} journals · {report.discrepancies.length} errors
                    </div>
                </div>
            </section>

            {/* Signature Flow Diagram for latest payment */}
            {latest && (
                <section className="border-b border-[#2A2F34] px-4 lg:px-6 py-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                                Latest Transaction
                            </span>
                            <span className="font-mono text-[12px] text-[#ECEEF0]">{latest.id}</span>
                            <StatusIndicator status={latest.status} />
                        </div>
                        <Link
                            href={`/console/payments?selected=${latest.id}`}
                            className="inline-flex items-center gap-1 text-[12px] text-[#E0915F] hover:text-[#EAAB82] qp-transition"
                        >
                            Inspect
                            <ArrowRight className="h-3 w-3" />
                        </Link>
                    </div>
                    <TransactionFlowDiagram
                        status={latest.status}
                        layoutScopeId="overview-latest"
                    />
                </section>
            )}

            {/* Recent Payments Compact Table */}
            <section className="flex-1">
                <div className="flex items-center justify-between border-b border-[#2A2F34] px-4 lg:px-6 py-2.5 bg-[#171A1D]/50">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3AB]">
                        Recent Payments
                    </span>
                    <Link
                        href="/console/payments"
                        className="text-[12px] text-[#9BA3AB] hover:text-[#ECEEF0] qp-transition"
                    >
                        View all
                    </Link>
                </div>

                {recentPayments.length === 0 ? (
                    <div className="px-6 py-12 text-center text-[13px] text-[#9BA3AB]">
                        No payments yet. Create your first PaymentIntent to inspect the flow.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[13px]">
                            <thead>
                                <tr className="border-b border-[#2A2F34] text-left font-mono text-[11px] text-[#9BA3AB]">
                                    <th className="py-2 pl-4 lg:pl-6 pr-2.5 font-normal">ID</th>
                                    <th className="py-2 px-2.5 font-normal">Description</th>
                                    <th className="hidden xl:table-cell py-2 px-2.5 font-normal">Method</th>
                                    <th className="py-2 px-2.5 font-normal">Status</th>
                                    <th className="hidden lg:table-cell py-2 px-2.5 font-normal">Created</th>
                                    <th className="py-2 pl-2.5 pr-4 lg:pr-6 font-normal text-right">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentPayments.map((tx) => (
                                    <tr
                                        key={tx.id}
                                        className="border-b border-[#2A2F34]/70 hover:bg-[#171A1D] qp-transition"
                                    >
                                        <td className="py-2.5 pl-4 lg:pl-6 pr-2.5 font-mono text-[12px] whitespace-nowrap">
                                            <Link
                                                href={`/console/payments?selected=${tx.id}`}
                                                title={tx.id}
                                                className="text-[#ECEEF0] hover:text-[#E0915F] qp-transition"
                                            >
                                                {formatShortId(tx.id)}
                                            </Link>
                                        </td>
                                        <td className="py-2.5 px-2.5 text-[#9BA3AB] max-w-[160px] xl:max-w-[240px] truncate">
                                            {tx.description || '—'}
                                        </td>
                                        <td className="hidden xl:table-cell py-2.5 px-2.5 font-mono text-[12px] text-[#9BA3AB]">
                                            {tx.paymentMethod || '—'}
                                        </td>
                                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                                            <StatusIndicator status={tx.status} />
                                        </td>
                                        <td className="hidden lg:table-cell py-2.5 px-2.5 font-mono text-[12px] text-[#9BA3AB] tabular-nums whitespace-nowrap">
                                            {formatShortDate(tx.createdAt)}
                                        </td>
                                        <td className="py-2.5 pl-2.5 pr-4 lg:pr-6 text-right whitespace-nowrap">
                                            <MoneyAmount amount={tx.amount} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
