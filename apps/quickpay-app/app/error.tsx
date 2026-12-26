'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

function isDatabaseConnectivityError(error: Error): boolean {
    const text = `${error.name} ${error.message}`.toLowerCase();
    return (
        text.includes('prismaclientinitializationerror') ||
        text.includes("can't reach database server") ||
        text.includes('connection') ||
        text.includes('econnrefused') ||
        text.includes('etimedout') ||
        text.includes('p1001') ||
        text.includes('p1002') ||
        text.includes('p1008')
    );
}

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('QuickPay runtime error:', error);
    }, [error]);

    const isDbError = isDatabaseConnectivityError(error);

    return (
        <div className="min-h-screen bg-[#101214] text-[#ECEEF0] flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-[6px] border border-[#2A2F34] bg-[#171A1D] p-6 space-y-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#F2A93B]">
                    {isDbError ? 'Service Unavailable' : 'Runtime Error'}
                </div>
                <h1 className="text-[18px] font-medium">
                    {isDbError ? 'Unable to reach database' : 'Something went wrong'}
                </h1>
                <p className="text-[13px] text-[#9BA3AB] leading-relaxed">
                    {isDbError
                        ? 'The PostgreSQL database could not be reached in time. If Neon was waking from idle, retrying usually succeeds right away.'
                        : 'An unexpected error occurred while rendering this view. Retry the request or return to the console.'}
                </p>
                {error.digest && (
                    <div className="font-mono text-[11px] text-[#9BA3AB] pt-0.5">
                        ref: {error.digest}
                    </div>
                )}
                <div className="flex gap-2 pt-1">
                    <Button variant="primary" size="sm" onClick={() => reset()}>
                        Retry
                    </Button>
                    <Button variant="secondary" size="sm" asChild>
                        <Link href="/console">Console</Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
