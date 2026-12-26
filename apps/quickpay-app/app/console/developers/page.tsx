import { redirect } from 'next/navigation';
import { getMerchantSession } from '@/app/lib/session-auth';
import { DevelopersView } from '@/components/console/DevelopersView';

export const dynamic = 'force-dynamic';

export default async function ConsoleDevelopersPage() {
    const merchant = await getMerchantSession();
    if (!merchant) {
        redirect('/login');
    }

    const baseUrl = (process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/$/, '');

    return (
        <DevelopersView
            merchantEmail={merchant.email}
            initialApiKeyPrefix={merchant.apiKeyPrefix}
            initialWebhookUrl={merchant.webhookUrl ?? ''}
            webhookSecret={merchant.webhookSecret}
            defaultSinkUrl={`${baseUrl}/api/sandbox/webhook-sink`}
        />
    );
}
