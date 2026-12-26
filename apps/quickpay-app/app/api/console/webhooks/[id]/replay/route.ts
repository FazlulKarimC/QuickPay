import { ApiError, Errors } from '../../../../../lib/api-error';
import { requireMerchantSession } from '../../../../../lib/session-auth';
import { replayWebhookDelivery } from '../../../../../lib/services/webhooks';

export async function POST(
    _request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const merchant = await requireMerchantSession();
        const { id } = await params;
        const delivery = await replayWebhookDelivery(id, merchant.id);
        return Response.json(delivery);
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Replay Webhook] Error:', error);
        return Errors.internal().toResponse();
    }
}
