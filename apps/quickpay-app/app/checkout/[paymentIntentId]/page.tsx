import { notFound } from 'next/navigation';
import db from '@repo/db/client';
import { CheckoutClient } from '@/components/checkout/CheckoutClient';

export const dynamic = 'force-dynamic';

export default async function CheckoutPage({
    params,
    searchParams,
}: {
    params: Promise<{ paymentIntentId: string }>;
    searchParams: Promise<{ secret?: string }>;
}) {
    const [{ paymentIntentId }, query] = await Promise.all([params, searchParams]);

    const pi = await db.paymentIntent.findUnique({
        where: { id: paymentIntentId },
        include: {
            merchant: { select: { name: true } },
            events: { orderBy: { createdAt: 'asc' } },
        },
    });

    if (!pi) {
        notFound();
    }

    if (query.secret && query.secret !== pi.clientSecret) {
        notFound();
    }

    return (
        <CheckoutClient
            clientSecret={pi.clientSecret}
            initialIntent={{
                id: pi.id,
                amount: pi.amount,
                currency: pi.currency,
                status: pi.status,
                paymentMethod: pi.paymentMethod,
                customerRef: pi.customerRef,
                description: pi.description,
                failureReason: pi.failureReason,
                bankReference: pi.bankReference,
                createdAt: pi.createdAt.toISOString(),
                confirmedAt: pi.confirmedAt?.toISOString() ?? null,
                processedAt: pi.processedAt?.toISOString() ?? null,
                merchantName: pi.merchant.name,
                events: pi.events.map((e) => ({
                    id: e.id,
                    type: e.type,
                    actor: e.actor,
                    detail: e.detail,
                    createdAt: e.createdAt.toISOString(),
                })),
            }}
        />
    );
}
