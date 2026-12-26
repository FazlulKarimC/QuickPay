import { ApiError, Errors } from '../../../lib/api-error';
import { requireMerchantSession } from '../../../lib/session-auth';
import { reconcileMerchantLedger } from '../../../lib/services/ledger';

export async function GET() {
    try {
        const merchant = await requireMerchantSession();
        const report = await reconcileMerchantLedger(merchant.id);
        return Response.json(report);
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Reconcile] Error:', error);
        return Errors.internal().toResponse();
    }
}
