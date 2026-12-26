import { describe, expect, it } from 'vitest';
import {
    computeAccountBalanceDelta,
    computePlatformFee,
    validateBalancedEntries,
} from '../app/lib/services/ledger';

describe('double-entry ledger invariants', () => {
    it('computes 2% fee in integer paise', () => {
        expect(computePlatformFee(50000)).toBe(1000);
        expect(computePlatformFee(249900)).toBe(4998);
        expect(computePlatformFee(100)).toBe(2);
    });

    it('accepts balanced settlement and refund journals', () => {
        const settlement = validateBalancedEntries([
            { accountCode: 'customer_clearing', direction: 'debit', amount: 50000 },
            { accountCode: 'merchant_payable', direction: 'credit', amount: 49000 },
            { accountCode: 'platform_fee_revenue', direction: 'credit', amount: 1000 },
        ]);
        expect(settlement.valid).toBe(true);
        expect(settlement.totalDebits).toBe(50000);
        expect(settlement.totalCredits).toBe(50000);

        const refund = validateBalancedEntries([
            { accountCode: 'customer_clearing', direction: 'credit', amount: 50000 },
            { accountCode: 'merchant_payable', direction: 'debit', amount: 49000 },
            { accountCode: 'platform_fee_revenue', direction: 'debit', amount: 1000 },
        ]);
        expect(refund.valid).toBe(true);
    });

    it('rejects imbalanced, empty, non-integer, and non-positive entries', () => {
        expect(validateBalancedEntries([]).valid).toBe(false);
        expect(
            validateBalancedEntries([
                { accountCode: 'customer_clearing', direction: 'debit', amount: 50000 },
            ]).valid
        ).toBe(false);
        expect(
            validateBalancedEntries([
                { accountCode: 'customer_clearing', direction: 'debit', amount: 50000 },
                { accountCode: 'merchant_payable', direction: 'credit', amount: 49999 },
            ]).valid
        ).toBe(false);
        expect(
            validateBalancedEntries([
                { accountCode: 'customer_clearing', direction: 'debit', amount: -100 },
                { accountCode: 'merchant_payable', direction: 'credit', amount: -100 },
            ]).valid
        ).toBe(false);
        expect(
            validateBalancedEntries([
                { accountCode: 'customer_clearing', direction: 'debit', amount: 100.5 },
                { accountCode: 'merchant_payable', direction: 'credit', amount: 100.5 },
            ]).valid
        ).toBe(false);
    });

    it('nets all accounts to zero after settlement followed by full refund', () => {
        const amount = 120000;
        const fee = computePlatformFee(amount);
        const net = amount - fee;

        const clearing =
            computeAccountBalanceDelta('asset', 'debit', amount) +
            computeAccountBalanceDelta('asset', 'credit', amount);
        const payable =
            computeAccountBalanceDelta('liability', 'credit', net) +
            computeAccountBalanceDelta('liability', 'debit', net);
        const revenue =
            computeAccountBalanceDelta('revenue', 'credit', fee) +
            computeAccountBalanceDelta('revenue', 'debit', fee);

        expect(clearing).toBe(0);
        expect(payable).toBe(0);
        expect(revenue).toBe(0);
    });
});
