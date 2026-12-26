import db from '@repo/db/client';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcrypt';
import type { AuthOptions } from 'next-auth';

function getNextAuthSecret(): string {
    const secret = process.env.NEXTAUTH_SECRET;
    if (secret) return secret;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('NEXTAUTH_SECRET must be set in production');
    }
    return 'dev_quickpay_nextauth_secret';
}

export const authOptions: AuthOptions = {
    providers: [
        CredentialsProvider({
            id: 'merchant-credentials',
            name: 'Merchant Login',
            credentials: {
                email: { label: 'Email', type: 'email', required: true },
                password: { label: 'Password', type: 'password', required: true },
            },
            async authorize(credentials) {
                const email = credentials?.email?.trim().toLowerCase();
                const password = credentials?.password;

                if (!email || !password) {
                    return null;
                }

                const merchant = await db.merchant.findUnique({
                    where: { email },
                });

                if (!merchant) {
                    return null;
                }

                const valid = await bcrypt.compare(password, merchant.password);
                if (!valid) {
                    return null;
                }

                return {
                    id: merchant.id.toString(),
                    name: merchant.name,
                    email: merchant.email,
                    role: 'merchant',
                };
            },
        }),
    ],

    callbacks: {
        async jwt({ token, user }) {
            if (user) {
                token.userId = user.id;
                token.role = 'merchant';
            }
            return token;
        },

        async session({ session, token }) {
            if (session.user) {
                session.user.id = (token.userId ?? token.sub) as string;
                session.user.role = 'merchant';
            }
            return session;
        },
    },

    pages: {
        signIn: '/login',
    },

    secret: getNextAuthSecret(),
};
