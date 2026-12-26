import { DefaultSession, DefaultUser } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: 'merchant';
    } & DefaultSession['user'];
  }

  interface User extends DefaultUser {
    role?: 'merchant';
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    userId?: string;
    role?: 'merchant';
  }
}
