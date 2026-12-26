/**
 * Merchant Session Auth Helpers for Console Server Components & API Routes
 * Strictly enforces tenant isolation using the authenticated session's merchant ID.
 */

import { getServerSession } from 'next-auth';
import db from '@repo/db/client';
import type { Merchant } from '@repo/db/client';
import { authOptions } from './auth';
import { Errors } from './api-error';

export async function getMerchantSession(): Promise<Merchant | null> {
    const session = await getServerSession(authOptions);
    const idStr = session?.user?.id;
    if (!idStr || !/^\d+$/.test(idStr)) {
        return null;
    }
    const merchant = await db.merchant.findUnique({
        where: { id: Number(idStr) },
    });
    return merchant;
}

export async function requireMerchantSession(): Promise<Merchant> {
    const merchant = await getMerchantSession();
    if (!merchant) {
        throw Errors.unauthorized('Merchant session required');
    }
    return merchant;
}
