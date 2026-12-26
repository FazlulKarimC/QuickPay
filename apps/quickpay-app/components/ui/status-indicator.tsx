import { cn } from '@/lib/utils';

type StatusValue =
    | 'created'
    | 'processing'
    | 'succeeded'
    | 'failed'
    | 'canceled'
    | 'refunded';

/**
 * Strictly adheres to the color rules:
 * - Amber (#F2A93B): pending states (created, processing)
 * - Copper (#E0915F / #9A4D24): succeeded / settled
 * - Muted slate (#9BA3AB): failed, canceled, refunded
 * NEVER uses green/red for status indicators (those are reserved for money movement with +/-).
 */
const STATUS_STYLES: Record<StatusValue, { label: string; dot: string; text: string; border: string }> = {
    created: {
        label: 'created',
        dot: 'bg-[#F2A93B]',
        text: 'text-[#F2A93B]',
        border: 'border-[#F2A93B]/35 bg-[#F2A93B]/8',
    },
    processing: {
        label: 'processing',
        dot: 'bg-[#F2A93B]',
        text: 'text-[#F2A93B]',
        border: 'border-[#F2A93B]/45 bg-[#F2A93B]/12',
    },
    succeeded: {
        label: 'succeeded',
        dot: 'bg-[#E0915F]',
        text: 'text-[#ECEEF0]',
        border: 'border-[#E0915F]/45 bg-[#9A4D24]/22',
    },
    failed: {
        label: 'failed',
        dot: 'bg-[#9BA3AB]',
        text: 'text-[#9BA3AB]',
        border: 'border-[#2A2F34] bg-[#171A1D]',
    },
    canceled: {
        label: 'canceled',
        dot: 'bg-[#9BA3AB]/70',
        text: 'text-[#9BA3AB]',
        border: 'border-[#2A2F34] bg-[#171A1D]',
    },
    refunded: {
        label: 'refunded',
        dot: 'bg-[#9BA3AB]',
        text: 'text-[#ECEEF0]',
        border: 'border-[#2A2F34] bg-[#1D2125]',
    },
};

export function StatusIndicator({
    status,
    className,
}: {
    status: string;
    className?: string;
}) {
    const key = (status in STATUS_STYLES ? status : 'created') as StatusValue;
    const style = STATUS_STYLES[key];

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-[4px] border px-1.5 py-[2px] font-mono text-[11px] leading-tight tracking-tight',
                style.border,
                style.text,
                className
            )}
        >
            <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', style.dot)} />
            <span>{style.label}</span>
        </span>
    );
}
