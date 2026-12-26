import { redirect } from 'next/navigation';
import { getMerchantSession } from '@/app/lib/session-auth';
import { listPaymentIntents } from '@/app/lib/services/payment';
import { PaymentsWorkbench } from '@/components/console/PaymentsWorkbench';

export const dynamic = 'force-dynamic';

export default async function ConsolePaymentsPage({
    searchParams,
}: {
    searchParams: Promise<{ selected?: string; new?: string }>;
}) {
    const merchant = await getMerchantSession();
    if (!merchant) {
        redirect('/login');
    }

    const [result, params] = await Promise.all([
        listPaymentIntents(merchant.id, { limit: 50 }),
        searchParams,
    ]);

    return (
        <PaymentsWorkbench
            initialPayments={result.data}
            initialSelectedId={params.selected}
            initialOpenNew={params.new === '1'}
        />
    );
}
