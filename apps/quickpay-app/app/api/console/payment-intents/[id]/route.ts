import { ApiError, Errors } from '../../../../lib/api-error';
import { requireMerchantSession } from '../../../../lib/session-auth';
import { getPaymentIntentDetail } from '../../../../lib/services/payment';

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const merchant = await requireMerchantSession();
        const { id } = await params;
        const detail = await getPaymentIntentDetail(id, merchant.id);
        return Response.json(detail);
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Get PI] Error:', error);
        return Errors.internal().toResponse();
    }
}
