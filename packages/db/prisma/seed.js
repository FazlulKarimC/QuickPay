const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const path = require('path');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '../../../.env');
dotenv.config({ path: envPath });

// Fix for NeonDB channel_binding issue if present
if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes('channel_binding=require')) {
  process.env.DATABASE_URL = process.env.DATABASE_URL.replace('&channel_binding=require', '');
}

const prisma = new PrismaClient();

const DEMO_API_KEY = 'qp_test_demo_key_quickpay_2026';
const DEMO_WEBHOOK_SECRET = 'whsec_demo_quickpay_sandbox_2026';
const BASE_URL = (process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/$/, '');

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function signWebhook(secret, timestampSec, payloadObj) {
  const raw = JSON.stringify(payloadObj);
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${timestampSec}.${raw}`)
    .digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

function minutesAgo(mins) {
  return new Date(Date.now() - mins * 60 * 1000);
}

async function main() {
  console.log('Connecting to database...');
  await prisma.$connect();

  console.log('Clearing existing records...');
  await prisma.rateLimitEntry.deleteMany();
  await prisma.inboundWebhookEvent.deleteMany();
  await prisma.webhookDelivery.deleteMany();
  await prisma.idempotencyKey.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.ledgerJournal.deleteMany();
  await prisma.ledgerAccount.deleteMany();
  await prisma.paymentEvent.deleteMany();
  await prisma.paymentIntent.deleteMany();
  await prisma.merchant.deleteMany();

  console.log('Seeding demo merchant...');
  const passwordHash = await bcrypt.hash('password123', 10);
  const webhookUrl = `${BASE_URL}/api/sandbox/webhook-sink`;

  const merchant = await prisma.merchant.create({
    data: {
      email: 'demo@quickpay.dev',
      password: passwordHash,
      name: 'QuickPay Demo Merchant',
      apiKeyPrefix: DEMO_API_KEY.slice(0, 12),
      apiKeyHash: sha256(DEMO_API_KEY),
      webhookUrl,
      webhookSecret: DEMO_WEBHOOK_SECRET,
    },
  });

  console.log('Creating double-entry ledger accounts...');
  const clearingAccount = await prisma.ledgerAccount.create({
    data: {
      merchantId: merchant.id,
      code: 'customer_clearing',
      name: 'Customer Clearing',
      type: 'asset',
      currency: 'INR',
      balance: 0,
    },
  });

  const payableAccount = await prisma.ledgerAccount.create({
    data: {
      merchantId: merchant.id,
      code: 'merchant_payable',
      name: 'Merchant Payable',
      type: 'liability',
      currency: 'INR',
      balance: 0,
    },
  });

  const feeAccount = await prisma.ledgerAccount.create({
    data: {
      merchantId: merchant.id,
      code: 'platform_fee_revenue',
      name: 'Platform Fee Revenue',
      type: 'revenue',
      currency: 'INR',
      balance: 0,
    },
  });

  let clearingBalance = 0;
  let payableBalance = 0;
  let feeBalance = 0;

  async function seedSettlement({ id, amount, method, description, customerRef, bankRef, minsAgo }) {
    const fee = Math.round(amount * 0.02);
    const net = amount - fee;
    const createdAt = minutesAgo(minsAgo);
    const confirmedAt = new Date(createdAt.getTime() + 4000);
    const processedAt = new Date(createdAt.getTime() + 5200);
    const eventId = `evt_seed_${id.slice(-8)}`;

    await prisma.paymentIntent.create({
      data: {
        id,
        merchantId: merchant.id,
        amount,
        feeAmount: fee,
        currency: 'INR',
        status: 'succeeded',
        clientSecret: `pi_secret_seed_${id.slice(-8)}`,
        paymentMethod: method,
        testOutcome: 'succeed',
        customerRef,
        description,
        bankReference: bankRef,
        metadata: { orderId: `ORD-${id.slice(-4).toUpperCase()}`, environment: 'sandbox' },
        createdAt,
        confirmedAt,
        processedAt,
      },
    });

    await prisma.paymentEvent.createMany({
      data: [
        {
          paymentIntentId: id,
          type: 'intent.created',
          actor: 'merchant_api',
          detail: `Created for INR ${(amount / 100).toFixed(2)}`,
          createdAt,
        },
        {
          paymentIntentId: id,
          type: 'intent.confirmed',
          actor: 'checkout',
          detail: `Confirmed via ${method}`,
          createdAt: confirmedAt,
        },
        {
          paymentIntentId: id,
          type: 'bank.callback_verified',
          actor: 'bank_simulator',
          detail: `HMAC-SHA256 verified (${bankRef})`,
          createdAt: processedAt,
        },
        {
          paymentIntentId: id,
          type: 'ledger.posted',
          actor: 'system',
          detail: `Settlement journal posted (fee: INR ${(fee / 100).toFixed(2)})`,
          createdAt: new Date(processedAt.getTime() + 100),
        },
        {
          paymentIntentId: id,
          type: 'intent.succeeded',
          actor: 'system',
          detail: 'Payment settled',
          createdAt: new Date(processedAt.getTime() + 150),
        },
      ],
    });

    await prisma.inboundWebhookEvent.create({
      data: {
        eventId,
        paymentIntentId: id,
        status: 'succeeded',
        receivedAt: processedAt,
      },
    });

    await prisma.ledgerJournal.create({
      data: {
        id: `jnl_settle_${id.slice(-8)}`,
        merchantId: merchant.id,
        paymentIntentId: id,
        type: 'payment_settlement',
        description: `Settlement for ${id}`,
        createdAt: processedAt,
        entries: {
          create: [
            { accountId: clearingAccount.id, direction: 'debit', amount, createdAt: processedAt },
            { accountId: payableAccount.id, direction: 'credit', amount: net, createdAt: processedAt },
            { accountId: feeAccount.id, direction: 'credit', amount: fee, createdAt: processedAt },
          ],
        },
      },
    });

    clearingBalance += amount;
    payableBalance += net;
    feeBalance += fee;

    const payload = {
      id: `evt_out_${id.slice(-8)}`,
      type: 'payment.succeeded',
      merchantId: merchant.id,
      createdAt: processedAt.toISOString(),
      data: {
        id,
        amount,
        feeAmount: fee,
        currency: 'INR',
        status: 'succeeded',
        paymentMethod: method,
        bankReference: bankRef,
      },
    };
    const ts = Math.floor(processedAt.getTime() / 1000);
    const sig = signWebhook(DEMO_WEBHOOK_SECRET, ts, payload);

    await prisma.webhookDelivery.create({
      data: {
        merchantId: merchant.id,
        paymentIntentId: id,
        eventType: 'payment.succeeded',
        targetUrl: webhookUrl,
        signature: sig,
        requestPayload: payload,
        responseStatus: 200,
        responseBody: JSON.stringify({ verified: true }),
        latencyMs: 38,
        attempt: 1,
        delivered: true,
        createdAt: new Date(processedAt.getTime() + 250),
      },
    });

    return { fee, net, createdAt, processedAt };
  }

  console.log('Seeding payment intents, journals, events, and webhook deliveries...');

  // 1. Succeeded - Pro Annual Plan
  await seedSettlement({
    id: 'pi_seed_01a9f2c1',
    amount: 249900, // ₹2,499.00
    method: 'card',
    description: 'Cloud Pro — Annual',
    customerRef: '4242 •••• 4242',
    bankRef: 'BNK-7F2A91C0',
    minsAgo: 185,
  });

  // 2. Succeeded - API Usage Pack
  await seedSettlement({
    id: 'pi_seed_02b8e4d2',
    amount: 85000, // ₹850.00
    method: 'upi',
    description: 'API Compute Credits (10k)',
    customerRef: 'success@upi',
    bankRef: 'BNK-9C4D18E3',
    minsAgo: 95,
  });

  // 3. Refunded - Enterprise Seat (settled then reversed)
  const r3 = await seedSettlement({
    id: 'pi_seed_03c7d6e3',
    amount: 120000, // ₹1,200.00
    method: 'netbanking',
    description: 'Extra Team Seat — Duplicate',
    customerRef: 'HDFC-TEST-OK',
    bankRef: 'BNK-3E6B22F9',
    minsAgo: 62,
  });

  const refundedAt = new Date(r3.processedAt.getTime() + 8 * 60 * 1000);
  await prisma.paymentIntent.update({
    where: { id: 'pi_seed_03c7d6e3' },
    data: { status: 'refunded', refundedAt },
  });

  await prisma.ledgerJournal.create({
    data: {
      id: 'jnl_refund_03c7d6e3',
      merchantId: merchant.id,
      paymentIntentId: 'pi_seed_03c7d6e3',
      type: 'payment_refund',
      description: 'Refund reversal for pi_seed_03c7d6e3',
      createdAt: refundedAt,
      entries: {
        create: [
          { accountId: clearingAccount.id, direction: 'credit', amount: 120000, createdAt: refundedAt },
          { accountId: payableAccount.id, direction: 'debit', amount: r3.net, createdAt: refundedAt },
          { accountId: feeAccount.id, direction: 'debit', amount: r3.fee, createdAt: refundedAt },
        ],
      },
    },
  });

  clearingBalance -= 120000;
  payableBalance -= r3.net;
  feeBalance -= r3.fee;

  await prisma.paymentEvent.createMany({
    data: [
      {
        paymentIntentId: 'pi_seed_03c7d6e3',
        type: 'ledger.posted',
        actor: 'console',
        detail: 'Reversal journal posted (full refund)',
        createdAt: refundedAt,
      },
      {
        paymentIntentId: 'pi_seed_03c7d6e3',
        type: 'intent.refunded',
        actor: 'console',
        detail: 'Refund completed',
        createdAt: new Date(refundedAt.getTime() + 50),
      },
    ],
  });

  const refundPayload = {
    id: 'evt_out_refund_03c7d6e3',
    type: 'payment.refunded',
    merchantId: merchant.id,
    createdAt: refundedAt.toISOString(),
    data: {
      id: 'pi_seed_03c7d6e3',
      amount: 120000,
      feeAmount: r3.fee,
      currency: 'INR',
      status: 'refunded',
      paymentMethod: 'netbanking',
      bankReference: 'BNK-3E6B22F9',
    },
  };
  await prisma.webhookDelivery.create({
    data: {
      merchantId: merchant.id,
      paymentIntentId: 'pi_seed_03c7d6e3',
      eventType: 'payment.refunded',
      targetUrl: webhookUrl,
      signature: signWebhook(DEMO_WEBHOOK_SECRET, Math.floor(refundedAt.getTime() / 1000), refundPayload),
      requestPayload: refundPayload,
      responseStatus: 200,
      responseBody: JSON.stringify({ verified: true }),
      latencyMs: 44,
      attempt: 1,
      delivered: true,
      createdAt: new Date(refundedAt.getTime() + 180),
    },
  });

  // 4. Failed - Insufficient funds
  const fCreated = minutesAgo(34);
  const fConfirmed = new Date(fCreated.getTime() + 2500);
  const fProcessed = new Date(fCreated.getTime() + 3400);
  await prisma.paymentIntent.create({
    data: {
      id: 'pi_seed_04d6c8f4',
      merchantId: merchant.id,
      amount: 49900, // ₹499.00
      feeAmount: 0,
      currency: 'INR',
      status: 'failed',
      clientSecret: 'pi_secret_seed_04d6c8f4',
      paymentMethod: 'card',
      testOutcome: 'insufficient_funds',
      customerRef: '4000 •••• 0002',
      description: 'Monthly Starter Plan',
      failureReason: 'Insufficient funds in customer account',
      metadata: { orderId: 'ORD-8F4A', environment: 'sandbox' },
      createdAt: fCreated,
      confirmedAt: fConfirmed,
      processedAt: fProcessed,
    },
  });

  await prisma.paymentEvent.createMany({
    data: [
      {
        paymentIntentId: 'pi_seed_04d6c8f4',
        type: 'intent.created',
        actor: 'merchant_api',
        detail: 'Created for INR 499.00',
        createdAt: fCreated,
      },
      {
        paymentIntentId: 'pi_seed_04d6c8f4',
        type: 'intent.confirmed',
        actor: 'checkout',
        detail: 'Confirmed via card',
        createdAt: fConfirmed,
      },
      {
        paymentIntentId: 'pi_seed_04d6c8f4',
        type: 'bank.callback_verified',
        actor: 'bank_simulator',
        detail: 'Declined: Insufficient funds in customer account',
        createdAt: fProcessed,
      },
      {
        paymentIntentId: 'pi_seed_04d6c8f4',
        type: 'intent.failed',
        actor: 'system',
        detail: 'No ledger entries posted',
        createdAt: new Date(fProcessed.getTime() + 50),
      },
    ],
  });

  await prisma.inboundWebhookEvent.create({
    data: {
      eventId: 'evt_seed_04d6c8f4',
      paymentIntentId: 'pi_seed_04d6c8f4',
      status: 'failed',
      receivedAt: fProcessed,
    },
  });

  const failPayload = {
    id: 'evt_out_04d6c8f4',
    type: 'payment.failed',
    merchantId: merchant.id,
    createdAt: fProcessed.toISOString(),
    data: {
      id: 'pi_seed_04d6c8f4',
      amount: 49900,
      feeAmount: 0,
      currency: 'INR',
      status: 'failed',
      paymentMethod: 'card',
      failureReason: 'Insufficient funds in customer account',
    },
  };
  await prisma.webhookDelivery.create({
    data: {
      merchantId: merchant.id,
      paymentIntentId: 'pi_seed_04d6c8f4',
      eventType: 'payment.failed',
      targetUrl: webhookUrl,
      signature: signWebhook(DEMO_WEBHOOK_SECRET, Math.floor(fProcessed.getTime() / 1000), failPayload),
      requestPayload: failPayload,
      responseStatus: 200,
      responseBody: JSON.stringify({ verified: true }),
      latencyMs: 31,
      attempt: 1,
      delivered: true,
      createdAt: new Date(fProcessed.getTime() + 140),
    },
  });

  // 5. Created - Ready for hosted checkout demo
  const cCreated = minutesAgo(8);
  await prisma.paymentIntent.create({
    data: {
      id: 'pi_seed_05e5b9a5',
      merchantId: merchant.id,
      amount: 150000, // ₹1,500.00
      feeAmount: 0,
      currency: 'INR',
      status: 'created',
      clientSecret: 'pi_secret_seed_05e5b9a5',
      description: 'Hardware Security Key (Order #4081)',
      metadata: { orderId: 'ORD-4081', environment: 'sandbox' },
      createdAt: cCreated,
    },
  });

  await prisma.paymentEvent.create({
    data: {
      paymentIntentId: 'pi_seed_05e5b9a5',
      type: 'intent.created',
      actor: 'merchant_api',
      detail: 'Created for INR 1,500.00 — awaiting checkout confirmation',
      createdAt: cCreated,
    },
  });

  // Persist final ledger account balances
  await prisma.ledgerAccount.update({
    where: { id: clearingAccount.id },
    data: { balance: clearingBalance },
  });
  await prisma.ledgerAccount.update({
    where: { id: payableAccount.id },
    data: { balance: payableBalance },
  });
  await prisma.ledgerAccount.update({
    where: { id: feeAccount.id },
    data: { balance: feeBalance },
  });

  console.log('Seed completed.');
  console.log(`  Merchant: demo@quickpay.dev / password123`);
  console.log(`  API Key : ${DEMO_API_KEY}`);
  console.log(`  Clearing (asset)    : ${clearingBalance} paise`);
  console.log(`  Payable (liability) : ${payableBalance} paise`);
  console.log(`  Fee (revenue)       : ${feeBalance} paise`);
  console.log(`  Invariant check     : ${clearingBalance === payableBalance + feeBalance ? 'BALANCED' : 'IMBALANCED'}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error('Seed failed:', e);
    await prisma.$disconnect();
    process.exit(1);
  });
