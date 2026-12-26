'use client';

import { SessionProvider } from 'next-auth/react';
import { MotionConfig } from 'motion/react';

export const Providers = ({ children }: { children: React.ReactNode }) => {
    return (
        <SessionProvider>
            <MotionConfig reducedMotion="user">{children}</MotionConfig>
        </SessionProvider>
    );
};
