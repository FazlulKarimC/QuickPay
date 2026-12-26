import { redirect } from 'next/navigation';
import db from '@repo/db/client';
import { getMerchantSession } from '@/app/lib/session-auth';
import { reconcileMerchantLedger } from '@/app/lib/services/ledger';
import { LedgerView } from '@/components/console/LedgerView';

export const dynamic = 'force-dynamic';

export default async function ConsoleLedgerPage() {
    const merchant = await getMerchantSession();
    if (!merchant) {
        redirect('/login');
    }

    const [report, entries] = await Promise.all([
        reconcileMerchantLedger(merchant.id),
        db.ledgerEntry.findMany({
            where: {
                journal: { merchantId: merchant.id },
            },
            orderBy: [{ createdAt: 'desc' }, { journalId: 'desc' }],
            take: 100,
            include: {
                journal: true,
                account: true,
            },
        }),
    ]);

    const rows = entries.map((e) => ({
        id: e.id,
        journalId: e.journalId,
        journalType: e.journal.type,
        paymentIntentId: e.journal.paymentIntentId,
        accountCode: e.account.code,
        accountType: e.account.type,
        direction: e.direction,
        amount: e.amount,
        createdAt: e.createdAt.toISOString(),
    }));

    return <LedgerView initialReport={report} entries={rows} />;
}
