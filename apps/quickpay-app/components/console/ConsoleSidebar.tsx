'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
    Activity,
    ArrowLeftRight,
    BookOpen,
    Code2,
    LogOut,
    Webhook,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
    { href: '/console', label: 'Overview', icon: Activity, exact: true },
    { href: '/console/payments', label: 'Payments', icon: ArrowLeftRight },
    { href: '/console/ledger', label: 'Ledger', icon: BookOpen },
    { href: '/console/webhooks', label: 'Webhooks', icon: Webhook },
    { href: '/console/developers', label: 'Developers', icon: Code2 },
];

export function ConsoleSidebar({
    merchantName,
    merchantEmail,
}: {
    merchantName: string;
    merchantEmail: string;
}) {
    const pathname = usePathname();
    const router = useRouter();

    const handleSignOut = async () => {
        await signOut({ redirect: false });
        router.push('/');
    };

    return (
        <aside className="fixed inset-y-0 left-0 z-30 flex w-[200px] lg:w-[220px] flex-col border-r border-[#2A2F34] bg-[#171A1D]">
            {/* Brand */}
            <div className="flex h-12 items-center justify-between border-b border-[#2A2F34] px-4">
                <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold tracking-tight text-[#ECEEF0]">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E0915F]" />
                    <span>QuickPay</span>
                </Link>
                <span className="rounded-[4px] border border-[#2A2F34] bg-[#101214] px-1.5 py-0.5 font-mono text-[10px] text-[#9BA3AB]">
                    TEST
                </span>
            </div>

            {/* Navigation */}
            <nav className="flex-1 px-2.5 py-3 space-y-0.5" aria-label="Console navigation">
                {NAV_ITEMS.map((item) => {
                    const isActive = item.exact
                        ? pathname === item.href
                        : pathname === item.href || pathname?.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                                'relative flex items-center gap-2.5 rounded-[4px] px-2.5 py-1.5 text-[13px] font-medium qp-transition',
                                isActive
                                    ? 'bg-[#9A4D24]/22 text-[#ECEEF0]'
                                    : 'text-[#9BA3AB] hover:bg-[#1D2125] hover:text-[#ECEEF0]'
                            )}
                        >
                            {isActive && (
                                <span
                                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#E0915F]"
                                    aria-hidden="true"
                                />
                            )}
                            <Icon
                                className={cn(
                                    'h-3.5 w-3.5 shrink-0',
                                    isActive ? 'text-[#E0915F]' : 'text-[#9BA3AB]'
                                )}
                            />
                            <span>{item.label}</span>
                        </Link>
                    );
                })}
            </nav>

            {/* Footer / Merchant identity */}
            <div className="border-t border-[#2A2F34] p-3 space-y-2">
                <div className="min-w-0 px-1">
                    <div className="truncate text-[12px] font-medium text-[#ECEEF0]">
                        {merchantName}
                    </div>
                    <div className="truncate font-mono text-[11px] text-[#9BA3AB]">
                        {merchantEmail}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-[12px] text-[#9BA3AB] hover:bg-[#1D2125] hover:text-[#ECEEF0] qp-transition"
                >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                </button>
            </div>
        </aside>
    );
}
