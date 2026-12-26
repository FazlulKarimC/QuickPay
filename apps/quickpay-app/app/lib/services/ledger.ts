/**
 * Double-Entry Ledger Service
 * Enforces strict debit === credit balance invariants across every journal posting.
 */

import db from '@repo/db/client';
import type { EntryDirection, JournalType, LedgerAccountType } from '@repo/db/client';
import { generateJournalId } from '../crypto';

type TransactionClient = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export const PLATFORM_FEE_BPS = 200; // 2.00%

export const LEDGER_ACCOUNT_DEFS: ReadonlyArray<{
    code: 'customer_clearing' | 'merchant_payable' | 'platform_fee_revenue';
    name: string;
    type: LedgerAccountType;
}> = [
    { code: 'customer_clearing', name: 'Customer Clearing', type: 'asset' },
    { code: 'merchant_payable', name: 'Merchant Payable', type: 'liability' },
    { code: 'platform_fee_revenue', name: 'Platform Fee Revenue', type: 'revenue' },
];

export interface JournalEntryDraft {
    accountCode: string;
    direction: EntryDirection;
    amount: number;
}

/**
 * Compute platform fee in integer paise (2.00% rounded to nearest paisa).
 */
export function computePlatformFee(amountPaise: number): number {
    return Math.round((amountPaise * PLATFORM_FEE_BPS) / 10000);
}

/**
 * Pure validator ensuring every double-entry journal is non-empty,
 * contains only strictly positive integer amounts, and satisfies SUM(debits) === SUM(credits).
 */
export function validateBalancedEntries(entries: ReadonlyArray<JournalEntryDraft>): {
    valid: boolean;
    totalDebits: number;
    totalCredits: number;
    reason?: string;
} {
    if (entries.length < 2) {
        return {
            valid: false,
            totalDebits: 0,
            totalCredits: 0,
            reason: 'A double-entry journal requires at least 2 entries',
        };
    }

    let totalDebits = 0;
    let totalCredits = 0;

    for (const entry of entries) {
        if (!Number.isInteger(entry.amount) || entry.amount <= 0) {
            return {
                valid: false,
                totalDebits,
                totalCredits,
                reason: `Entry amount must be a positive integer (got ${entry.amount})`,
            };
        }
        if (entry.direction === 'debit') {
            totalDebits += entry.amount;
        } else {
            totalCredits += entry.amount;
        }
    }

    if (totalDebits !== totalCredits) {
        return {
            valid: false,
            totalDebits,
            totalCredits,
            reason: `Journal is imbalanced: debits (${totalDebits}) !== credits (${totalCredits})`,
        };
    }

    return { valid: true, totalDebits, totalCredits };
}

/**
 * Compute the signed delta to apply to an account's normal-side balance.
 * - Asset & Expense accounts increase with debits and decrease with credits.
 * - Liability & Revenue accounts increase with credits and decrease with debits.
 */
export function computeAccountBalanceDelta(
    accountType: LedgerAccountType,
    direction: EntryDirection,
    amount: number
): number {
    const isDebitNormal = accountType === 'asset' || accountType === 'expense';
    if (isDebitNormal) {
        return direction === 'debit' ? amount : -amount;
    }
    return direction === 'credit' ? amount : -amount;
}

/**
 * Ensure all 3 core ledger accounts exist for a merchant.
 */
export async function ensureMerchantAccounts(tx: TransactionClient, merchantId: number) {
    const accountMap = new Map<string, { id: string; code: string; name: string; type: LedgerAccountType; balance: number }>();

    for (const def of LEDGER_ACCOUNT_DEFS) {
        const account = await tx.ledgerAccount.upsert({
            where: {
                merchantId_code: {
                    merchantId,
                    code: def.code,
                },
            },
            update: {},
            create: {
                merchantId,
                code: def.code,
                name: def.name,
                type: def.type,
                currency: 'INR',
                balance: 0,
            },
        });
        accountMap.set(def.code, account);
    }

    return accountMap;
}

/**
 * Atomically validate and post a balanced double-entry journal inside an existing transaction.
 */
export async function postJournal(
    tx: TransactionClient,
    input: {
        merchantId: number;
        paymentIntentId: string;
        type: JournalType;
        description: string;
        entries: ReadonlyArray<JournalEntryDraft>;
    }
) {
    const check = validateBalancedEntries(input.entries);
    if (!check.valid) {
        throw new Error(`Ledger invariant violation: ${check.reason}`);
    }

    const accounts = await ensureMerchantAccounts(tx, input.merchantId);

    // Ensure every referenced account exists
    for (const entry of input.entries) {
        if (!accounts.has(entry.accountCode)) {
            throw new Error(`Unknown ledger account code: ${entry.accountCode}`);
        }
    }

    const journal = await tx.ledgerJournal.create({
        data: {
            id: generateJournalId(input.type === 'payment_refund' ? 'jnl_ref' : 'jnl_set'),
            merchantId: input.merchantId,
            paymentIntentId: input.paymentIntentId,
            type: input.type,
            description: input.description,
            entries: {
                create: input.entries.map((entry) => ({
                    accountId: accounts.get(entry.accountCode)!.id,
                    direction: entry.direction,
                    amount: entry.amount,
                })),
            },
        },
        include: {
            entries: {
                include: {
                    account: true,
                },
            },
        },
    });

    for (const entry of input.entries) {
        const account = accounts.get(entry.accountCode)!;
        const delta = computeAccountBalanceDelta(account.type, entry.direction, entry.amount);
        await tx.ledgerAccount.update({
            where: { id: account.id },
            data: { balance: { increment: delta } },
        });
    }

    return journal;
}

/**
 * Post settlement journal entries when a payment succeeds:
 *   DR customer_clearing      +amount (asset)
 *   CR merchant_payable       +net    (liability)
 *   CR platform_fee_revenue   +fee    (revenue)
 */
export async function postPaymentSettlement(
    tx: TransactionClient,
    paymentIntent: { id: string; merchantId: number; amount: number; feeAmount: number }
) {
    const fee = paymentIntent.feeAmount > 0 ? paymentIntent.feeAmount : computePlatformFee(paymentIntent.amount);
    const net = paymentIntent.amount - fee;

    return postJournal(tx, {
        merchantId: paymentIntent.merchantId,
        paymentIntentId: paymentIntent.id,
        type: 'payment_settlement',
        description: `Settlement for ${paymentIntent.id}`,
        entries: [
            { accountCode: 'customer_clearing', direction: 'debit', amount: paymentIntent.amount },
            { accountCode: 'merchant_payable', direction: 'credit', amount: net },
            { accountCode: 'platform_fee_revenue', direction: 'credit', amount: fee },
        ],
    });
}

/**
 * Post reversing journal entries when a settled payment is refunded:
 *   CR customer_clearing      -amount (asset)
 *   DR merchant_payable       -net    (liability)
 *   DR platform_fee_revenue   -fee    (revenue)
 */
export async function postPaymentRefund(
    tx: TransactionClient,
    paymentIntent: { id: string; merchantId: number; amount: number; feeAmount: number }
) {
    const fee = paymentIntent.feeAmount > 0 ? paymentIntent.feeAmount : computePlatformFee(paymentIntent.amount);
    const net = paymentIntent.amount - fee;

    return postJournal(tx, {
        merchantId: paymentIntent.merchantId,
        paymentIntentId: paymentIntent.id,
        type: 'payment_refund',
        description: `Refund reversal for ${paymentIntent.id}`,
        entries: [
            { accountCode: 'customer_clearing', direction: 'credit', amount: paymentIntent.amount },
            { accountCode: 'merchant_payable', direction: 'debit', amount: net },
            { accountCode: 'platform_fee_revenue', direction: 'debit', amount: fee },
        ],
    });
}

export interface ReconciliationReport {
    balanced: boolean;
    checkedAt: string;
    checkedJournals: number;
    totalDebits: number;
    totalCredits: number;
    accountingEquation: {
        assets: number;
        liabilitiesPlusRevenue: number;
        balanced: boolean;
    };
    accounts: Array<{
        code: string;
        name: string;
        type: LedgerAccountType;
        cachedBalance: number;
        computedBalance: number;
        inSync: boolean;
    }>;
    discrepancies: string[];
}

/**
 * Verify all double-entry invariants for a merchant:
 * 1. Every journal satisfies SUM(debits) === SUM(credits)
 * 2. Every account's cached balance matches recomputed entries
 * 3. Global accounting equation: Assets === Liabilities + Revenue
 */
export async function reconcileMerchantLedger(merchantId: number): Promise<ReconciliationReport> {
    const [accounts, journals] = await Promise.all([
        db.ledgerAccount.findMany({
            where: { merchantId },
            orderBy: { code: 'asc' },
        }),
        db.ledgerJournal.findMany({
            where: { merchantId },
            include: { entries: true },
        }),
    ]);

    const discrepancies: string[] = [];
    const computedByAccount = new Map<string, number>();
    const accountTypeById = new Map<string, LedgerAccountType>();

    for (const acc of accounts) {
        computedByAccount.set(acc.id, 0);
        accountTypeById.set(acc.id, acc.type);
    }

    let totalDebits = 0;
    let totalCredits = 0;

    for (const journal of journals) {
        let jDebits = 0;
        let jCredits = 0;

        for (const entry of journal.entries) {
            if (entry.direction === 'debit') {
                jDebits += entry.amount;
                totalDebits += entry.amount;
            } else {
                jCredits += entry.amount;
                totalCredits += entry.amount;
            }

            const accType = accountTypeById.get(entry.accountId);
            if (!accType) {
                discrepancies.push(`Entry ${entry.id} references unknown account ${entry.accountId}`);
                continue;
            }

            const delta = computeAccountBalanceDelta(accType, entry.direction, entry.amount);
            computedByAccount.set(entry.accountId, (computedByAccount.get(entry.accountId) ?? 0) + delta);
        }

        if (jDebits !== jCredits) {
            discrepancies.push(
                `Journal ${journal.id} imbalanced: debits=${jDebits}, credits=${jCredits}`
            );
        }
    }

    let assets = 0;
    let liabilitiesPlusRevenue = 0;

    const accountReport = accounts.map((acc) => {
        const computedBalance = computedByAccount.get(acc.id) ?? 0;
        const inSync = acc.balance === computedBalance;
        if (!inSync) {
            discrepancies.push(
                `Account ${acc.code} cached balance (${acc.balance}) !== computed (${computedBalance})`
            );
        }
        if (acc.type === 'asset') {
            assets += computedBalance;
        } else if (acc.type === 'liability' || acc.type === 'revenue') {
            liabilitiesPlusRevenue += computedBalance;
        }
        return {
            code: acc.code,
            name: acc.name,
            type: acc.type,
            cachedBalance: acc.balance,
            computedBalance,
            inSync,
        };
    });

    const equationBalanced = assets === liabilitiesPlusRevenue;
    if (!equationBalanced) {
        discrepancies.push(
            `Accounting equation mismatch: assets (${assets}) !== liabilities+revenue (${liabilitiesPlusRevenue})`
        );
    }

    return {
        balanced: discrepancies.length === 0 && totalDebits === totalCredits && equationBalanced,
        checkedAt: new Date().toISOString(),
        checkedJournals: journals.length,
        totalDebits,
        totalCredits,
        accountingEquation: {
            assets,
            liabilitiesPlusRevenue,
            balanced: equationBalanced,
        },
        accounts: accountReport,
        discrepancies,
    };
}
