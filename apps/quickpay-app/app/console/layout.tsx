import { redirect } from 'next/navigation';
import { getMerchantSession } from '@/app/lib/session-auth';
import { ConsoleSidebar } from '@/components/console/ConsoleSidebar';

export const dynamic = 'force-dynamic';

export default async function ConsoleLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const merchant = await getMerchantSession();
    if (!merchant) {
        redirect('/login');
    }

    return (
        <div className="min-h-screen bg-[#101214] text-[#ECEEF0]">
            <ConsoleSidebar merchantName={merchant.name} merchantEmail={merchant.email} />
            <main className="pl-[200px] lg:pl-[220px] min-h-screen min-w-0">{children}</main>
        </div>
    );
}
