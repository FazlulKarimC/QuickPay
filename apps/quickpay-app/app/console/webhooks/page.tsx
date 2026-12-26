import { redirect } from 'next/navigation';
import db from '@repo/db/client';
import { getMerchantSession } from '@/app/lib/session-auth';
import { WebhooksTable } from '@/components/console/WebhooksTable';

export const dynamic = 'force-dynamic';

export default async function ConsoleWebhooksPage() {
    const merchant = await getMerchantSession();
    if (!merchant) {
        redirect('/login');
    }

    const rows = await db.webhookDelivery.findMany({
        where: { merchantId: merchant.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
    });

    return (
        <WebhooksTable
            initialDeliveries={rows.map((w) => ({
                id: w.id,
                paymentIntentId: w.paymentIntentId,
                eventType: w.eventType,
                targetUrl: w.targetUrl,
                signature: w.signature,
                requestPayload: w.requestPayload,
                responseStatus: w.responseStatus,
                responseBody: w.responseBody,
                latencyMs: w.latencyMs,
                attempt: w.attempt,
                delivered: w.delivered,
                createdAt: w.createdAt.toISOString(),
            }))}
        />
    );
}
