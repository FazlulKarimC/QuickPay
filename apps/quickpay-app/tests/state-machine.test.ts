import { describe, expect, it } from 'vitest';
import { canTransition, resolveTestOutcome } from '../app/lib/state-machine';

describe('payment state machine', () => {
    it('permits valid lifecycle transitions', () => {
        expect(canTransition('created', 'processing')).toBe(true);
        expect(canTransition('created', 'canceled')).toBe(true);
        expect(canTransition('processing', 'succeeded')).toBe(true);
        expect(canTransition('processing', 'failed')).toBe(true);
        expect(canTransition('succeeded', 'refunded')).toBe(true);
    });

    it('blocks illegal transitions and terminal mutations', () => {
        expect(canTransition('created', 'succeeded')).toBe(false);
        expect(canTransition('created', 'refunded')).toBe(false);
        expect(canTransition('failed', 'succeeded')).toBe(false);
        expect(canTransition('failed', 'processing')).toBe(false);
        expect(canTransition('canceled', 'processing')).toBe(false);
        expect(canTransition('refunded', 'succeeded')).toBe(false);
        expect(canTransition('succeeded', 'canceled')).toBe(false);
    });

    it('resolves deterministic test outcomes for card and upi inputs', () => {
        expect(resolveTestOutcome('card', '4242 4242 4242 4242')).toBe('succeed');
        expect(resolveTestOutcome('card', '4000 0000 0000 0002')).toBe('insufficient_funds');
        expect(resolveTestOutcome('card', '4000 0000 0000 0341')).toBe('card_declined');
        expect(resolveTestOutcome('card', '4000 0000 0000 9999')).toBe('bank_timeout');

        expect(resolveTestOutcome('upi', 'success@upi')).toBe('succeed');
        expect(resolveTestOutcome('upi', 'insufficient@upi')).toBe('insufficient_funds');
        expect(resolveTestOutcome('upi', 'decline@upi')).toBe('card_declined');
        expect(resolveTestOutcome('upi', 'timeout@upi')).toBe('bank_timeout');

        expect(resolveTestOutcome('card', '4242 4242 4242 4242', 'card_declined')).toBe('card_declined');
    });
});
