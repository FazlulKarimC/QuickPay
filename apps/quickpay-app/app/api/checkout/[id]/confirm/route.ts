import { NextRequest, NextResponse } from 'next/server';
import db from '@repo/db/client';
import { ApiError, Errors } from '../../../../lib/api-error';
import { confirmPayment } from '../../../../lib/services/payment';
import {
    CheckoutConfirmSchema,
    formatZodErrors,
    parseBody,
} from '../../../../lib/validations/payment';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const parsed = await parseBody(request, CheckoutConfirmSchema);
        if (!parsed.success) {
            throw Errors.validationError(formatZodErrors(parsed.errors));
        }

        const intent = await db.paymentIntent.findUnique({ where: { id } });
        if (!intent) {
            throw Errors.notFound('Payment intent');
        }

        if (intent.clientSecret !== parsed.data.clientSecret) {
            throw Errors.unauthorized('Invalid clientSecret');
        }

        const origin = new URL(request.url).origin;
        const updated = await confirmPayment(
            id,
            intent.merchantId,
            {
                paymentMethod: parsed.data.paymentMethod,
                testOutcome: parsed.data.testOutcome,
                instrument: parsed.data.instrument,
                customerRef: parsed.data.customerRef,
            },
            'checkout',
            origin
        );

        return NextResponse.json({
            id: updated.id,
            status: updated.status,
            paymentMethod: updated.paymentMethod,
            customerRef: updated.customerRef,
            failureReason: updated.failureReason,
        });
    } catch (error) {
        if (error instanceof ApiError) {
            return error.toResponse();
        }
        console.error('[Checkout Confirm] Error:', error);
        return Errors.internal().toResponse();
    }
}
