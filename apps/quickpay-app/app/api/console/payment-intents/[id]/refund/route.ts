import { ApiError, Errors } from '../../../../../lib/api-error';
import { requireMerchantSession } from '../../../../../lib/session-auth';
import { refundPayment } from '../../../../../lib/services/payment';

export async function POST(
    _request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const merchant = await requireMerchantSession();
        const { id } = await params;
        const updated = await refundPayment(id, merchant.id, 'console');
        return Response.json(updated);
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Refund PI] Error:', error);
        return Errors.internal().toResponse();
    }
}
