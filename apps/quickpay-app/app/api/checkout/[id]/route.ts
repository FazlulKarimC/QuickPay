import { NextRequest, NextResponse } from 'next/server';
import { ApiError, Errors } from '../../../lib/api-error';
import { getPublicCheckoutIntent } from '../../../lib/services/payment';

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const secret = request.nextUrl.searchParams.get('secret');
        if (!secret) {
            throw Errors.unauthorized('Missing clientSecret query parameter');
        }
        const intent = await getPublicCheckoutIntent(id, secret);
        return NextResponse.json(intent);
    } catch (error) {
        if (error instanceof ApiError) {
            return error.toResponse();
        }
        console.error('[Checkout GET] Error:', error);
        return Errors.internal().toResponse();
    }
}
