'use client';

import { useState } from 'react';
import { Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface DevelopersViewProps {
    merchantEmail: string;
    initialApiKeyPrefix: string;
    initialWebhookUrl: string;
    webhookSecret: string;
    defaultSinkUrl: string;
}

export function DevelopersView({
    merchantEmail,
    initialApiKeyPrefix,
    initialWebhookUrl,
    webhookSecret,
    defaultSinkUrl,
}: DevelopersViewProps) {
    const [prefix, setPrefix] = useState(initialApiKeyPrefix);
    const [newRawKey, setNewRawKey] = useState<string | null>(null);
    const [rotating, setRotating] = useState(false);

    const [webhookUrl, setWebhookUrl] = useState(initialWebhookUrl);
    const [savingWebhook, setSavingWebhook] = useState(false);
    const [webhookMsg, setWebhookMsg] = useState<string | null>(null);
    const [webhookErr, setWebhookErr] = useState<string | null>(null);

    const [revealSecret, setRevealSecret] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    const copy = async (field: string, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(field);
            setTimeout(() => setCopiedField(null), 1500);
        } catch {
            // Clipboard unavailable
        }
    };

    const handleRotateKey = async () => {
        setRotating(true);
        try {
            const res = await fetch('/api/console/settings/rotate-key', {
                method: 'POST',
            });
            const data = await res.json();
            if (res.ok) {
                setPrefix(data.apiKeyPrefix);
                setNewRawKey(data.apiKey);
            }
        } finally {
            setRotating(false);
        }
    };

    const handleSaveWebhook = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingWebhook(true);
        setWebhookMsg(null);
        setWebhookErr(null);
        try {
            const res = await fetch('/api/console/settings/webhook', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ webhookUrl: webhookUrl.trim() || null }),
            });
            const data = await res.json();
            if (!res.ok) {
                setWebhookErr(
                    data?.error?.details?.webhookUrl?.[0] ||
                        data?.error?.message ||
                        'Failed to save webhook URL'
                );
            } else {
                setWebhookUrl(data.webhookUrl ?? '');
                setWebhookMsg('Webhook endpoint saved.');
            }
        } catch {
            setWebhookErr('Network error saving webhook URL.');
        } finally {
            setSavingWebhook(false);
        }
    };

    const apiKeyForSnippet =
        newRawKey ||
        (merchantEmail === 'demo@quickpay.dev'
            ? 'qp_test_demo_key_quickpay_2026'
            : `${prefix}...`);

    const curlCreate = `curl -X POST http://localhost:3000/api/payment-intents \\
  -H "X-API-Key: ${apiKeyForSnippet}" \\
  -H "Idempotency-Key: idem_demo_00000001" \\
  -H "Content-Type: application/json" \\
  -d '{"amount":50000,"currency":"INR","description":"Order #1024"}'`;

    const curlReconcile = `curl http://localhost:3000/api/reconcile \\
  -H "X-API-Key: ${apiKeyForSnippet}"`;

    return (
        <div className="flex flex-col">
            <header className="flex h-12 items-center justify-between border-b border-[#2A2F34] px-6">
                <h1 className="text-[14px] font-medium text-[#ECEEF0]">Developers</h1>
                <span className="font-mono text-[11px] text-[#9BA3AB]">
                    API keys stored as SHA-256 hashes
                </span>
            </header>

            <div className="divide-y divide-[#2A2F34] max-w-4xl">
                {/* API Key Section */}
                <section className="px-6 py-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-[14px] font-medium text-[#ECEEF0]">Secret API Key</h2>
                            <p className="text-[12px] text-[#9BA3AB] mt-0.5">
                                Passed via <code className="font-mono text-[#ECEEF0]">X-API-Key</code> header. Raw keys are only shown once at creation or rotation.
                            </p>
                        </div>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={handleRotateKey}
                            disabled={rotating}
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${rotating ? 'animate-spin' : ''}`} />
                            {rotating ? 'Rotating…' : 'Rotate Key'}
                        </Button>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-[4px] border border-[#2A2F34] bg-[#171A1D] px-3 py-2.5 font-mono text-[12px]">
                        <span className="text-[#ECEEF0]">
                            {prefix}••••••••••••••••••••••••
                        </span>
                        <span className="text-[11px] text-[#9BA3AB]">SHA-256 hashed</span>
                    </div>

                    {merchantEmail === 'demo@quickpay.dev' && !newRawKey && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#2A2F34] bg-[#171A1D]/60 px-3 py-2 font-mono text-[11px] text-[#9BA3AB]">
                            <span>
                                Seeded demo key: <code className="text-[#ECEEF0]">qp_test_demo_key_quickpay_2026</code>
                            </span>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() => copy('demo-key', 'qp_test_demo_key_quickpay_2026')}
                            >
                                {copiedField === 'demo-key' ? (
                                    <>
                                        <Check className="h-3 w-3 text-[#E0915F]" />
                                        Copied
                                    </>
                                ) : (
                                    <>
                                        <Copy className="h-3 w-3" />
                                        Copy
                                    </>
                                )}
                            </Button>
                        </div>
                    )}

                    {newRawKey && (
                        <div className="rounded-[4px] border border-[#F2A93B]/40 bg-[#F2A93B]/8 p-3 space-y-2">
                            <div className="font-mono text-[11px] text-[#F2A93B]">
                                Copy this rotated key now — it will not be shown again.
                            </div>
                            <div className="flex items-center justify-between gap-2 rounded-[4px] border border-[#2A2F34] bg-[#101214] px-3 py-2 font-mono text-[12px]">
                                <span className="text-[#ECEEF0] break-all">{newRawKey}</span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-[11px] shrink-0"
                                    onClick={() => copy('rotated-key', newRawKey)}
                                >
                                    {copiedField === 'rotated-key' ? (
                                        <>
                                            <Check className="h-3 w-3 text-[#E0915F]" />
                                            Copied
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="h-3 w-3" />
                                            Copy
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}
                </section>

                {/* Webhook Config Section */}
                <section className="px-6 py-6 space-y-4">
                    <div>
                        <h2 className="text-[14px] font-medium text-[#ECEEF0]">Outbound Webhook Endpoint</h2>
                        <p className="text-[12px] text-[#9BA3AB] mt-0.5">
                            Receives signed <code className="font-mono text-[#ECEEF0]">payment.succeeded</code>,{' '}
                            <code className="font-mono text-[#ECEEF0]">payment.failed</code>,{' '}
                            <code className="font-mono text-[#ECEEF0]">payment.canceled</code>, and{' '}
                            <code className="font-mono text-[#ECEEF0]">payment.refunded</code> events.
                        </p>
                    </div>

                    <form onSubmit={handleSaveWebhook} className="space-y-2">
                        <div className="flex flex-wrap gap-2">
                            <Input
                                value={webhookUrl}
                                onChange={(e) => setWebhookUrl(e.target.value)}
                                placeholder={defaultSinkUrl}
                                className="flex-1 min-w-[260px] font-mono text-[12px]"
                            />
                            <Button type="submit" variant="primary" disabled={savingWebhook}>
                                {savingWebhook ? 'Saving…' : 'Save URL'}
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setWebhookUrl(defaultSinkUrl)}
                            >
                                Use Built-in Sink
                            </Button>
                        </div>
                        {webhookMsg && (
                            <p className="font-mono text-[11px] text-[#E0915F]">{webhookMsg}</p>
                        )}
                        {webhookErr && (
                            <p className="font-mono text-[11px] text-[#F2A93B]">{webhookErr}</p>
                        )}
                    </form>

                    <div className="space-y-1.5 pt-2">
                        <div className="text-[12px] text-[#9BA3AB]">Signing Secret</div>
                        <div className="flex items-center justify-between gap-2 rounded-[4px] border border-[#2A2F34] bg-[#171A1D] px-3 py-2 font-mono text-[12px]">
                            <span className="text-[#ECEEF0] break-all">
                                {revealSecret
                                    ? webhookSecret
                                    : `${webhookSecret.slice(0, 10)}••••••••••••••••••••`}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setRevealSecret((v) => !v)}
                                    title={revealSecret ? 'Hide secret' : 'Reveal secret'}
                                >
                                    {revealSecret ? (
                                        <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                        <Eye className="h-3.5 w-3.5" />
                                    )}
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => copy('whsec', webhookSecret)}
                                    title="Copy signing secret"
                                >
                                    {copiedField === 'whsec' ? (
                                        <Check className="h-3.5 w-3.5 text-[#E0915F]" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                    )}
                                </Button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Quick API Reference */}
                <section className="px-6 py-6 space-y-4">
                    <h2 className="text-[14px] font-medium text-[#ECEEF0]">Quick API Examples</h2>

                    <div className="rounded-[4px] border border-[#2A2F34] bg-[#171A1D] overflow-hidden">
                        <div className="flex items-center justify-between border-b border-[#2A2F34] px-3 py-1.5 font-mono text-[11px] text-[#9BA3AB]">
                            <span>Create PaymentIntent (with Idempotency-Key)</span>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() => copy('curl-create', curlCreate)}
                            >
                                {copiedField === 'curl-create' ? 'Copied' : 'Copy'}
                            </Button>
                        </div>
                        <pre className="p-3 overflow-x-auto font-mono text-[12px] text-[#ECEEF0]">
                            <code>{curlCreate}</code>
                        </pre>
                    </div>

                    <div className="rounded-[4px] border border-[#2A2F34] bg-[#171A1D] overflow-hidden">
                        <div className="flex items-center justify-between border-b border-[#2A2F34] px-3 py-1.5 font-mono text-[11px] text-[#9BA3AB]">
                            <span>Reconcile Double-Entry Ledger</span>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() => copy('curl-rec', curlReconcile)}
                            >
                                {copiedField === 'curl-rec' ? 'Copied' : 'Copy'}
                            </Button>
                        </div>
                        <pre className="p-3 overflow-x-auto font-mono text-[12px] text-[#ECEEF0]">
                            <code>{curlReconcile}</code>
                        </pre>
                    </div>
                </section>
            </div>
        </div>
    );
}
