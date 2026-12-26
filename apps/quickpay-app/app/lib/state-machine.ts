/**
 * Payment Intent State Machine & Deterministic Test Outcome Resolver
 */

export type PaymentStatusType =
    | 'created'
    | 'processing'
    | 'succeeded'
    | 'failed'
    | 'canceled'
    | 'refunded';

export type PaymentMethodType = 'card' | 'upi' | 'netbanking';

export type TestOutcome =
    | 'succeed'
    | 'insufficient_funds'
    | 'card_declined'
    | 'bank_timeout';

/**
 * Allowed state transitions for PaymentIntent lifecycle.
 */
export const ALLOWED_TRANSITIONS: Record<PaymentStatusType, readonly PaymentStatusType[]> = {
    created: ['processing', 'canceled'],
    processing: ['succeeded', 'failed'],
    succeeded: ['refunded'],
    failed: [],
    canceled: [],
    refunded: [],
};

/**
 * Returns true if transitioning from `from` to `to` is valid.
 */
export function canTransition(from: PaymentStatusType, to: PaymentStatusType): boolean {
    return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Deterministic failure reasons returned by the simulated bank processor.
 */
export const FAILURE_MESSAGES: Record<Exclude<TestOutcome, 'succeed'>, string> = {
    insufficient_funds: 'Insufficient funds in customer account',
    card_declined: 'Card declined by issuing bank',
    bank_timeout: 'Upstream bank gateway timed out',
};

/**
 * Resolve deterministic test outcome from explicit selection or Stripe-style test inputs.
 */
export function resolveTestOutcome(
    method: PaymentMethodType,
    instrumentInput?: string | null,
    explicitOutcome?: TestOutcome | null
): TestOutcome {
    if (explicitOutcome) {
        return explicitOutcome;
    }

    const raw = (instrumentInput || '').trim().toLowerCase();
    if (!raw) {
        return 'succeed';
    }

    if (method === 'card') {
        const digits = raw.replace(/\D/g, '');
        if (digits.endsWith('0002')) return 'insufficient_funds';
        if (digits.endsWith('0341') || digits.endsWith('0069')) return 'card_declined';
        if (digits.endsWith('9999')) return 'bank_timeout';
        return 'succeed';
    }

    if (method === 'upi') {
        if (raw.includes('insufficient') || raw.includes('lowbal')) return 'insufficient_funds';
        if (raw.includes('decline') || raw.includes('fail')) return 'card_declined';
        if (raw.includes('timeout')) return 'bank_timeout';
        return 'succeed';
    }

    if (method === 'netbanking') {
        if (raw.includes('insufficient')) return 'insufficient_funds';
        if (raw.includes('decline') || raw.includes('fail')) return 'card_declined';
        if (raw.includes('timeout')) return 'bank_timeout';
        return 'succeed';
    }

    return 'succeed';
}

/**
 * Mask a customer instrument reference safely for display and logs.
 */
export function formatCustomerRef(
    method: PaymentMethodType,
    instrument?: string | null
): string {
    const raw = (instrument || '').trim();
    if (!raw) {
        if (method === 'card') return '4242 •••• 4242';
        if (method === 'upi') return 'success@upi';
        return 'HDFC-TEST-OK';
    }
    if (method === 'card') {
        const digits = raw.replace(/\D/g, '');
        if (digits.length >= 8) {
            return `${digits.slice(0, 4)} •••• ${digits.slice(-4)}`;
        }
        return raw.slice(0, 24);
    }
    return raw.slice(0, 32);
}
