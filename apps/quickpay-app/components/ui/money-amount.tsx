import { cn } from '@/lib/utils';
import { formatInrPaise } from '@/lib/format';

interface MoneyAmountProps {
    /** Integer amount in paise (1 INR = 100 paise) */
    amount: number;
    /**
     * When set, explicitly represents money movement using ONLY #3FB97A (+ prefix)
     * or #F0605D (- prefix). Leave unset for neutral totals/balances.
     */
    sign?: 'in' | 'out';
    className?: string;
}

export function MoneyAmount({ amount, sign, className }: MoneyAmountProps) {
    const formatted = formatInrPaise(amount);

    if (sign === 'in') {
        return (
            <span
                className={cn(
                    'font-mono tabular-nums text-[#3FB97A] whitespace-nowrap',
                    className
                )}
            >
                +{formatted}
            </span>
        );
    }

    if (sign === 'out') {
        return (
            <span
                className={cn(
                    'font-mono tabular-nums text-[#F0605D] whitespace-nowrap',
                    className
                )}
            >
                -{formatted}
            </span>
        );
    }

    return (
        <span
            className={cn(
                'font-mono tabular-nums text-[#ECEEF0] whitespace-nowrap',
                className
            )}
        >
            {formatted}
        </span>
    );
}
