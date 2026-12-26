'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type FlowStatus =
    | 'created'
    | 'processing'
    | 'succeeded'
    | 'failed'
    | 'canceled'
    | 'refunded';

interface FlowStep {
    index: string;
    key: string;
    label: string;
    detail: string;
    state: 'completed' | 'active' | 'pending' | 'halted';
}

interface TransactionFlowDiagramProps {
    status: FlowStatus;
    layoutScopeId?: string;
    compact?: boolean;
    className?: string;
}

function buildSteps(status: FlowStatus): { steps: FlowStep[]; activeIndex: number } {
    switch (status) {
        case 'created':
            return {
                activeIndex: 0,
                steps: [
                    { index: '01', key: 'created', label: 'Created', detail: 'Persisted', state: 'active' },
                    { index: '02', key: 'processing', label: 'Processing', detail: 'Bank sim', state: 'pending' },
                    { index: '03', key: 'webhook', label: 'Webhook', detail: 'HMAC-SHA256', state: 'pending' },
                    { index: '04', key: 'ledger', label: 'Ledger', detail: 'DR / CR', state: 'pending' },
                    { index: '05', key: 'terminal', label: 'Settled', detail: 'Payable', state: 'pending' },
                ],
            };
        case 'processing':
            return {
                activeIndex: 1,
                steps: [
                    { index: '01', key: 'created', label: 'Created', detail: 'Persisted', state: 'completed' },
                    { index: '02', key: 'processing', label: 'Processing', detail: 'Bank sim', state: 'active' },
                    { index: '03', key: 'webhook', label: 'Webhook', detail: 'Awaiting', state: 'pending' },
                    { index: '04', key: 'ledger', label: 'Ledger', detail: 'Pending', state: 'pending' },
                    { index: '05', key: 'terminal', label: 'Settled', detail: 'Payable', state: 'pending' },
                ],
            };
        case 'succeeded':
            return {
                activeIndex: 4,
                steps: [
                    { index: '01', key: 'created', label: 'Created', detail: 'Persisted', state: 'completed' },
                    { index: '02', key: 'processing', label: 'Processing', detail: 'Confirmed', state: 'completed' },
                    { index: '03', key: 'webhook', label: 'Webhook', detail: 'Verified', state: 'completed' },
                    { index: '04', key: 'ledger', label: 'Ledger', detail: 'Balanced', state: 'completed' },
                    { index: '05', key: 'terminal', label: 'Settled', detail: 'Payable', state: 'active' },
                ],
            };
        case 'refunded':
            return {
                activeIndex: 4,
                steps: [
                    { index: '01', key: 'created', label: 'Created', detail: 'Persisted', state: 'completed' },
                    { index: '02', key: 'processing', label: 'Processing', detail: 'Confirmed', state: 'completed' },
                    { index: '03', key: 'webhook', label: 'Webhook', detail: 'Verified', state: 'completed' },
                    { index: '04', key: 'ledger', label: 'Ledger', detail: 'Reversed', state: 'completed' },
                    { index: '05', key: 'terminal', label: 'Refunded', detail: 'Net zero', state: 'active' },
                ],
            };
        case 'failed':
            return {
                activeIndex: 2,
                steps: [
                    { index: '01', key: 'created', label: 'Created', detail: 'Persisted', state: 'completed' },
                    { index: '02', key: 'processing', label: 'Processing', detail: 'Confirmed', state: 'completed' },
                    { index: '03', key: 'webhook', label: 'Failed', detail: 'Declined', state: 'active' },
                    { index: '04', key: 'ledger', label: 'Ledger', detail: 'Skipped', state: 'halted' },
                    { index: '05', key: 'terminal', label: 'Settled', detail: 'Skipped', state: 'halted' },
                ],
            };
        case 'canceled':
            return {
                activeIndex: 1,
                steps: [
                    { index: '01', key: 'created', label: 'Created', detail: 'Persisted', state: 'completed' },
                    { index: '02', key: 'processing', label: 'Canceled', detail: 'Pre-auth', state: 'active' },
                    { index: '03', key: 'webhook', label: 'Webhook', detail: 'Skipped', state: 'halted' },
                    { index: '04', key: 'ledger', label: 'Ledger', detail: 'Skipped', state: 'halted' },
                    { index: '05', key: 'terminal', label: 'Settled', detail: 'Skipped', state: 'halted' },
                ],
            };
    }
}

/**
 * Signature money-movement diagram.
 * One showcase animation: a single continuous X-axis marker glides cleanly across
 * the 5-step track bar (no FLIP/layoutId vertical drift on container resize).
 */
export function TransactionFlowDiagram({
    status,
    compact = false,
    className,
}: TransactionFlowDiagramProps) {
    const prefersReducedMotion = useReducedMotion();
    const { steps, activeIndex } = buildSteps(status);
    const isPendingStatus = status === 'created' || status === 'processing';
    const progressPct = (activeIndex / steps.length) * 100;

    return (
        <div
            className={cn(
                'w-full rounded-[6px] border border-[#2A2F34] bg-[#171A1D]',
                compact ? 'p-3' : 'p-4',
                className
            )}
            role="region"
            aria-label={`Transaction flow status: ${status}`}
        >
            {/* Desktop/Tablet continuous horizontal track with single X-translated marker */}
            <div className="relative hidden sm:block h-[2px] w-full bg-[#2A2F34] mb-3 overflow-visible">
                {/* Completed trail up to active segment */}
                <motion.div
                    initial={false}
                    animate={{ width: `${progressPct}%` }}
                    transition={
                        prefersReducedMotion
                            ? { duration: 0 }
                            : { duration: 0.24, ease: [0.2, 0, 0, 1] }
                    }
                    className="absolute inset-y-0 left-0 bg-[#9A4D24]"
                />

                {/* Active gliding segment marker */}
                <motion.div
                    initial={false}
                    animate={{ x: `${activeIndex * 100}%` }}
                    transition={
                        prefersReducedMotion
                            ? { duration: 0 }
                            : { duration: 0.24, ease: [0.2, 0, 0, 1] }
                    }
                    className={cn(
                        'absolute top-0 left-0 h-[2px] w-1/5',
                        isPendingStatus ? 'bg-[#F2A93B]' : 'bg-[#E0915F]'
                    )}
                >
                    <span
                        className={cn(
                            'absolute -right-[3px] -top-[3px] h-2 w-2 rounded-full border border-[#101214]',
                            isPendingStatus ? 'bg-[#F2A93B]' : 'bg-[#E0915F]'
                        )}
                    />
                </motion.div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-5 sm:gap-0">
                {steps.map((step, idx) => {
                    const isActive = idx === activeIndex;
                    const isCompleted = step.state === 'completed';
                    const isHalted = step.state === 'halted';

                    return (
                        <div
                            key={step.key}
                            className={cn(
                                'relative flex flex-col justify-start min-w-0 pl-2.5 sm:pl-0 border-l-2 sm:border-l-0',
                                isActive
                                    ? isPendingStatus
                                        ? 'border-[#F2A93B]'
                                        : 'border-[#E0915F]'
                                    : isCompleted
                                      ? 'border-[#9A4D24]'
                                      : 'border-[#2A2F34]',
                                idx > 0 && 'sm:border-l sm:border-[#2A2F34] sm:pl-2.5',
                                idx < steps.length - 1 && 'sm:pr-2',
                                compact ? 'py-1' : 'py-1.5 sm:py-1'
                            )}
                        >
                            <div className="flex items-baseline gap-1.5 min-w-0">
                                <span
                                    className={cn(
                                        'font-mono text-[10px] tabular-nums shrink-0',
                                        isActive
                                            ? isPendingStatus
                                                ? 'text-[#F2A93B]'
                                                : 'text-[#E0915F]'
                                            : isCompleted
                                              ? 'text-[#9BA3AB]'
                                              : 'text-[#9BA3AB]/50'
                                    )}
                                >
                                    {step.index}
                                </span>
                                <span
                                    className={cn(
                                        'font-medium leading-tight whitespace-nowrap',
                                        compact ? 'text-[11px]' : 'text-[12px]',
                                        isActive
                                            ? 'text-[#ECEEF0]'
                                            : isCompleted
                                              ? 'text-[#ECEEF0]/80'
                                              : isHalted
                                                ? 'text-[#9BA3AB]/45 line-through decoration-[#2A2F34]'
                                                : 'text-[#9BA3AB]'
                                    )}
                                >
                                    {step.label}
                                </span>
                            </div>

                            <p
                                className={cn(
                                    'mt-0.5 font-mono text-[10px] leading-snug',
                                    isActive
                                        ? 'text-[#9BA3AB]'
                                        : isHalted
                                          ? 'text-[#9BA3AB]/40'
                                          : 'text-[#9BA3AB]/70'
                                )}
                            >
                                {step.detail}
                            </p>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
