import { withApiAuth } from '../../lib/api-auth';
import { reconcileMerchantLedger } from '../../lib/services/ledger';

export const GET = withApiAuth(async (_request, { merchant }) => {
    const report = await reconcileMerchantLedger(merchant.id);
    return Response.json(report);
});
