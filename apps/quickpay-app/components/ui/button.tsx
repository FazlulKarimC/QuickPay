import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] text-[13px] font-medium qp-transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E0915F] disabled:pointer-events-none disabled:opacity-45 active:translate-y-[1px]',
    {
        variants: {
            variant: {
                primary:
                    'bg-[#9A4D24] text-[#ECEEF0] border border-[#E0915F]/40 hover:bg-[#B05A2C] hover:border-[#E0915F]/65',
                secondary:
                    'bg-[#171A1D] text-[#ECEEF0] border border-[#2A2F34] hover:bg-[#1D2125] hover:border-[#3A4148]',
                ghost:
                    'bg-transparent text-[#9BA3AB] border border-transparent hover:text-[#ECEEF0] hover:bg-[#171A1D]',
                outline:
                    'bg-transparent text-[#ECEEF0] border border-[#2A2F34] hover:border-[#E0915F]/70 hover:bg-[#9A4D24]/20',
                destructive:
                    'bg-[#171A1D] text-[#ECEEF0] border border-[#2A2F34] hover:border-[#F2A93B]/70 hover:text-[#F2A93B]',
                default:
                    'bg-[#9A4D24] text-[#ECEEF0] border border-[#E0915F]/40 hover:bg-[#B05A2C] hover:border-[#E0915F]/65',
            },
            size: {
                sm: 'h-7 px-2.5 text-[12px]',
                md: 'h-8 px-3 text-[13px]',
                lg: 'h-9 px-4 text-[13px]',
                icon: 'h-7 w-7',
                default: 'h-8 px-3 text-[13px]',
            },
        },
        defaultVariants: {
            variant: 'secondary',
            size: 'md',
        },
    }
);

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
        VariantProps<typeof buttonVariants> {
    asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, asChild = false, ...props }, ref) => {
        const Comp = asChild ? Slot : 'button';
        return (
            <Comp
                ref={ref}
                className={cn(buttonVariants({ variant, size, className }))}
                {...props}
            />
        );
    }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
