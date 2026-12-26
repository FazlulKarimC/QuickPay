import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

export async function proxy(request: NextRequest) {
    const path = request.nextUrl.pathname;

    if (path === '/merchant/login') {
        return NextResponse.redirect(new URL('/login', request.url));
    }
    if (path.startsWith('/merchant')) {
        return NextResponse.redirect(new URL('/console', request.url));
    }
    if (path.startsWith('/user')) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    if (path.startsWith('/console')) {
        const secret =
            process.env.NEXTAUTH_SECRET ||
            (process.env.NODE_ENV !== 'production' ? 'dev_quickpay_nextauth_secret' : undefined);
        const token = await getToken({ req: request as never, secret });
        if (!token || token.role !== 'merchant') {
            return NextResponse.redirect(new URL('/login', request.url));
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: ['/console/:path*', '/merchant/:path*', '/user/:path*'],
};
