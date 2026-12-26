import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
    return (
        <div className="min-h-screen bg-[#101214] text-[#ECEEF0] flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-[6px] border border-[#2A2F34] bg-[#171A1D] p-6 space-y-4">
                <div className="font-mono text-[11px] text-[#F2A93B]">HTTP 404</div>
                <h1 className="text-[18px] font-medium">Resource not found</h1>
                <p className="text-[13px] text-[#9BA3AB]">
                    The requested route or PaymentIntent does not exist in this sandbox.
                </p>
                <div className="flex gap-2 pt-1">
                    <Button variant="primary" size="sm" asChild>
                        <Link href="/console">Open Console</Link>
                    </Button>
                    <Button variant="secondary" size="sm" asChild>
                        <Link href="/">Home</Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
