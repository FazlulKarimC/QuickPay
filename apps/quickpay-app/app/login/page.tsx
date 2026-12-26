'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { signIn, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function LoginPage() {
    const router = useRouter();
    const { status } = useSession();
    const [mode, setMode] = useState<'login' | 'register'>('login');
    const [name, setName] = useState('');
    const [email, setEmail] = useState('demo@quickpay.dev');
    const [password, setPassword] = useState('password123');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (status === 'authenticated') {
            router.replace('/console');
        }
    }, [status, router]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            if (mode === 'register') {
                const res = await fetch('/api/auth/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, email, password }),
                });
                const data = await res.json();
                if (!res.ok) {
                    setError(data?.error?.message || 'Could not create account');
                    setLoading(false);
                    return;
                }
            }

            const signInRes = await signIn('merchant-credentials', {
                email,
                password,
                redirect: false,
            });

            if (signInRes?.error) {
                setError('Invalid email or password');
            } else if (signInRes?.ok) {
                router.push('/console');
            }
        } catch {
            setError('Request failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleDemoSignIn = async () => {
        setError('');
        setLoading(true);
        try {
            const res = await signIn('merchant-credentials', {
                email: 'demo@quickpay.dev',
                password: 'password123',
                redirect: false,
            });
            if (res?.ok) {
                router.push('/console');
            } else {
                setError('Demo account unavailable. Run database seed.');
            }
        } catch {
            setError('Unable to reach auth service.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#101214] text-[#ECEEF0] flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-[380px] space-y-5">
                <Link href="/" className="inline-flex items-center gap-2 font-semibold text-[14px] tracking-tight">
                    <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#E0915F]" />
                    <span>QuickPay</span>
                    <span className="font-mono text-[11px] font-normal text-[#9BA3AB]">/ console</span>
                </Link>

                <div className="rounded-[6px] border border-[#2A2F34] bg-[#171A1D]">
                    {/* Mode Switcher */}
                    <div className="grid grid-cols-2 border-b border-[#2A2F34] text-[12px] font-medium">
                        <button
                            type="button"
                            onClick={() => {
                                setMode('login');
                                setError('');
                            }}
                            className={`py-2.5 border-b-2 qp-transition ${
                                mode === 'login'
                                    ? 'border-[#E0915F] text-[#ECEEF0]'
                                    : 'border-transparent text-[#9BA3AB] hover:text-[#ECEEF0]'
                            }`}
                        >
                            Sign in
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMode('register');
                                setError('');
                                if (email === 'demo@quickpay.dev') {
                                    setEmail('');
                                    setPassword('');
                                }
                            }}
                            className={`py-2.5 border-b-2 qp-transition ${
                                mode === 'register'
                                    ? 'border-[#E0915F] text-[#ECEEF0]'
                                    : 'border-transparent text-[#9BA3AB] hover:text-[#ECEEF0]'
                            }`}
                        >
                            Create merchant
                        </button>
                    </div>

                    <form onSubmit={handleSubmit} className="p-5 space-y-4">
                        {mode === 'register' && (
                            <div className="space-y-1.5">
                                <label htmlFor="name" className="block text-[12px] text-[#9BA3AB]">
                                    Merchant name
                                </label>
                                <Input
                                    id="name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="QuickPay Demo Store"
                                    required
                                />
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <label htmlFor="email" className="block text-[12px] text-[#9BA3AB]">
                                Email
                            </label>
                            <Input
                                id="email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="merchant@domain.dev"
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="password" className="block text-[12px] text-[#9BA3AB]">
                                Password
                            </label>
                            <Input
                                id="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Minimum 8 characters"
                                required
                            />
                        </div>

                        {error && (
                            <div className="rounded-[4px] border border-[#F2A93B]/40 bg-[#F2A93B]/10 px-3 py-2 text-[12px] text-[#F2A93B]">
                                {error}
                            </div>
                        )}

                        <Button
                            type="submit"
                            variant="primary"
                            className="w-full"
                            disabled={loading}
                        >
                            {loading
                                ? 'Authenticating…'
                                : mode === 'login'
                                  ? 'Sign in'
                                  : 'Create account'}
                            <ArrowRight className="w-3.5 h-3.5" />
                        </Button>

                        <div className="relative pt-2">
                            <div className="border-t border-[#2A2F34]" />
                            <Button
                                type="button"
                                variant="secondary"
                                className="w-full mt-3 font-mono text-[12px]"
                                onClick={handleDemoSignIn}
                                disabled={loading}
                            >
                                Continue as demo@quickpay.dev
                            </Button>
                        </div>
                    </form>
                </div>

                <p className="text-center font-mono text-[11px] text-[#9BA3AB]">
                    API keys are stored as SHA-256 hashes; passwords use bcrypt.
                </p>
            </div>
        </div>
    );
}
