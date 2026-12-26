import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
    ({ className, type, ...props }, ref) => {
        return (
            <input
                type={type}
                ref={ref}
                className={cn(
                    'flex h-8 w-full rounded-[4px] border border-[#2A2F34] bg-[#101214] px-2.5 py-1 text-[13px] text-[#ECEEF0] placeholder:text-[#9BA3AB]/60 qp-transition focus-visible:outline-none focus-visible:border-[#E0915F] disabled:cursor-not-allowed disabled:opacity-50',
                    className
                )}
                {...props}
            />
        );
    }
);
Input.displayName = 'Input';

export { Input };
