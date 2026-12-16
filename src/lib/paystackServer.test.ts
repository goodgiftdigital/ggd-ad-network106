import crypto from 'crypto';
import { describe, it, expect, vi } from 'vitest';
import {
  buildPaystackCallbackUrl,
  initPaystackCheckoutServer,
  processPaystackWebhookServer,
  verifyPaystackPaymentServer,
  verifyPaystackSignatureHmac,
  type PaystackDbAdapter,
  type PaystackProfileRecord,
  type PaystackSettlementResult,
} from './paystackServer';

function createInMemoryPaystackDb(seed?: {
  verifiedUsers?: string[];
  profiles?: Record<string, { credits: number; email: string; is_activated?: boolean }>;
  wallets?: Record<string, number>;
}) {
  const verifiedUsers = new Set(seed?.verifiedUsers || []);
  const profiles = new Map<string, { user_id: string; credits: number; email: string; is_activated: boolean }>();
  for (const [uid, p] of Object.entries(seed?.profiles || {})) {
    profiles.set(uid, {
      user_id: uid,
      credits: p.credits,
      email: p.email,
      is_activated: Boolean(p.is_activated),
    });
  }
  const taskWallets = new Map<string, number>(Object.entries(seed?.wallets || {}));
  const processedPayments = new Map<string, PaystackSettlementResult>();
  const premiumGrants: Array<{ userId: string; tier: number }> = [];

  const db: PaystackDbAdapter = {
    async isVerifiedBusiness(userId: string): Promise<boolean> {
      return verifiedUsers.has(userId);
    },
    async findProfile(userId?: string | null, email?: string | null): Promise<PaystackProfileRecord | null> {
      if (userId && profiles.has(userId)) {
        const p = profiles.get(userId)!;
        return { user_id: p.user_id, credits: p.credits, is_activated: p.is_activated };
      }
      if (email) {
        for (const p of profiles.values()) {
          if (p.email.toLowerCase() === email.trim().toLowerCase()) {
            return { user_id: p.user_id, credits: p.credits, is_activated: p.is_activated };
          }
        }
      }
      return null;
    },
    async settlePayment(input): Promise<PaystackSettlementResult> {
      const verified = verifiedUsers.has(input.userId);
      const profile = profiles.get(input.userId);
      if (!profile) {
        return {
          success: false,
          reference: input.reference,
          payment_type: input.paymentType,
          amount_naira: input.amountNaira,
          error: 'User not found',
        };
      }

      const existing = processedPayments.get(input.reference);
      if (existing) {
        return {
          ...existing,
          already_processed: true,
          credits_added: 0,
          new_credits: profile.credits,
          wallet_balance: verified ? (taskWallets.get(input.userId) ?? 0) : null,
          is_verified_business: verified,
        };
      }

      const effectiveType =
        input.paymentType === 'task_wallet_funding' && !verified
          ? 'credit_purchase'
          : input.paymentType;

      let result: PaystackSettlementResult;

      if (effectiveType === 'task_wallet_funding') {
        const nextBalance = (taskWallets.get(input.userId) || 0) + input.amountNaira;
        taskWallets.set(input.userId, nextBalance);
        result = {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: 'task_wallet_funding',
          amount_naira: input.amountNaira,
          new_credits: profile.credits,
          wallet_balance: nextBalance,
          is_activated: profile.is_activated,
          is_verified_business: true,
        };
      } else if (effectiveType === 'user_activation') {
        const bonus = 200;
        profile.is_activated = true;
        profile.credits += bonus;
        result = {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: 'user_activation',
          amount_naira: input.amountNaira,
          activated: true,
          is_activated: true,
          bonus_credits: bonus,
          credits_added: bonus,
          new_credits: profile.credits,
          wallet_balance: verified ? (taskWallets.get(input.userId) ?? 0) : null,
          is_verified_business: verified,
        };
      } else if (effectiveType === 'premium_upgrade' || effectiveType === 'vendor_upgrade') {
        const tier = Math.max(1, Number(input.metadata?.tier || 1));
        premiumGrants.push({ userId: input.userId, tier });
        result = {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: effectiveType,
          amount_naira: input.amountNaira,
          new_credits: profile.credits,
          wallet_balance: verified ? (taskWallets.get(input.userId) ?? 0) : null,
          is_activated: profile.is_activated,
          is_verified_business: verified,
        };
      } else {
        const rate = 0.48;
        const added = Math.max(1, Math.floor(input.amountNaira / rate));
        profile.credits += added;
        result = {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: 'credit_purchase',
          amount_naira: input.amountNaira,
          credits_added: added,
          new_credits: profile.credits,
          wallet_balance: verified ? (taskWallets.get(input.userId) ?? 0) : null,
          is_activated: profile.is_activated,
          is_verified_business: verified,
        };
      }

      processedPayments.set(input.reference, result);
      return result;
    },
    async completeWithdrawal() {
      return { ok: true };
    },
  };

  return { db, profiles, taskWallets, processedPayments, premiumGrants };
}

function signPaystackBody(body: string, secret: string): string {
  return crypto.createHmac('sha512', secret).update(body).digest('hex');
}

describe('Paystack Server Verification, Webhook Idempotency & Wallet Visibility', () => {
  const secret = 'sk_test_ggd_secret_123456';

  it('validates Paystack HMAC-SHA512 signatures using constant-time verification', () => {
    const rawBody = JSON.stringify({ event: 'charge.success', data: { reference: 'ref_1' } });
    const sig = signPaystackBody(rawBody, secret);

    expect(verifyPaystackSignatureHmac(rawBody, sig, secret)).toBe(true);
    expect(verifyPaystackSignatureHmac(rawBody, sig.toUpperCase(), secret)).toBe(true);
    expect(verifyPaystackSignatureHmac(`${rawBody} `, sig, secret)).toBe(false);
    expect(verifyPaystackSignatureHmac(rawBody, 'not-hex', secret)).toBe(false);
    expect(verifyPaystackSignatureHmac(rawBody, sig, 'wrong-secret')).toBe(false);
    expect(verifyPaystackSignatureHmac(rawBody, null, secret)).toBe(false);
  });

  it('builds safe redirect callback URLs preserving wallet tab parameters', () => {
    const url = buildPaystackCallbackUrl('https://app.ggd.test', 'credit_purchase');
    expect(url).toContain('tab=wallet');
    expect(url).toContain('paystack_type=credit_purchase');
  });

  it('allows ordinary user to init credit_purchase but blocks task_wallet_funding with 403', async () => {
    const { db } = createInMemoryPaystackDb({
      verifiedUsers: ['biz-1'],
      profiles: {
        'user-1': { credits: 100, email: 'user@ggd.test' },
        'biz-1': { credits: 500, email: 'biz@ggd.test' },
      },
    });

    const mockFetch = vi.fn(async () => ({
      json: async () => ({
        status: true,
        data: {
          authorization_url: 'https://checkout.paystack.com/auth123',
          access_code: 'ac_123',
        },
      }),
    })) as any;

    const denied = await initPaystackCheckoutServer({
      userId: 'user-1',
      email: 'user@ggd.test',
      amount: 5000,
      type: 'task_wallet_funding',
      paystackSecret: secret,
      db,
      fetchFn: mockFetch,
    });
    expect(denied.status).toBe(403);
    expect(mockFetch).not.toHaveBeenCalled();

    const allowedCredit = await initPaystackCheckoutServer({
      userId: 'user-1',
      email: 'user@ggd.test',
      amount: 2400,
      type: 'credit_purchase',
      paystackSecret: secret,
      db,
      fetchFn: mockFetch,
    });
    expect(allowedCredit.status).toBe(200);
    expect(allowedCredit.body.authorization_url).toBe('https://checkout.paystack.com/auth123');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const allowedBiz = await initPaystackCheckoutServer({
      userId: 'biz-1',
      email: 'biz@ggd.test',
      amount: 10000,
      type: 'task_wallet_funding',
      paystackSecret: secret,
      db,
      fetchFn: mockFetch,
    });
    expect(allowedBiz.status).toBe(200);
  });

  it('credits ordinary user GGG Credits automatically via charge.success webhook even when browser closed and stays idempotent on replay + verify', async () => {
    const { db, profiles, taskWallets } = createInMemoryPaystackDb({
      profiles: {
        'user-1': { credits: 100, email: 'user@ggd.test' },
      },
    });

    const reference = 'ggd_credit_purchase_1001';
    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference,
        status: 'success',
        currency: 'NGN',
        amount: 240000, // ₦2,400 -> 5,000 credits @ 0.48
        customer: { email: 'user@ggd.test' },
        metadata: { type: 'credit_purchase', user_id: 'user-1' },
      },
    });
    const sig = signPaystackBody(rawWebhook, secret);

    const firstWebhook = await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: sig,
      paystackSecret: secret,
      db,
    });
    expect(firstWebhook.status).toBe(200);
    expect(firstWebhook.body.success).toBe(true);
    expect(firstWebhook.body.already_processed).toBe(false);
    expect(firstWebhook.body.credits_added).toBe(5000);
    expect(profiles.get('user-1')!.credits).toBe(5100);
    expect(taskWallets.has('user-1')).toBe(false);

    // Duplicate webhook delivery must NOT double-credit
    const replayWebhook = await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: sig,
      paystackSecret: secret,
      db,
    });
    expect(replayWebhook.status).toBe(200);
    expect(replayWebhook.body.already_processed).toBe(true);
    expect(replayWebhook.body.credits_added).toBe(0);
    expect(profiles.get('user-1')!.credits).toBe(5100);

    // Subsequent client verification when user reopens browser returns credited balance cleanly without double-crediting
    const mockVerifyFetch = vi.fn(async () => ({
      json: async () => ({
        status: true,
        data: {
          status: 'success',
          currency: 'NGN',
          amount: 240000,
          customer: { email: 'user@ggd.test' },
          metadata: { type: 'credit_purchase', user_id: 'user-1' },
        },
      }),
    })) as any;

    const verifyRes = await verifyPaystackPaymentServer({
      callerUserId: 'user-1',
      reference,
      paystackSecret: secret,
      db,
      fetchFn: mockVerifyFetch,
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.already_processed).toBe(true);
    expect(verifyRes.body.new_credits).toBe(5100);
    expect(verifyRes.body.wallet_balance).toBeNull();
    expect(profiles.get('user-1')!.credits).toBe(5100);
  });

  it('credits verified business Syndicate Naira Wallet on charge.success webhook and verifies idempotently', async () => {
    const { db, profiles, taskWallets } = createInMemoryPaystackDb({
      verifiedUsers: ['biz-1'],
      profiles: {
        'biz-1': { credits: 250, email: 'biz@ggd.test' },
      },
      wallets: { 'biz-1': 5000 },
    });

    const reference = 'ggd_task_wallet_funding_2002';
    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference,
        status: 'success',
        currency: 'NGN',
        amount: 1500000, // ₦15,000
        customer: { email: 'biz@ggd.test' },
        metadata: { type: 'task_wallet_funding', user_id: 'biz-1' },
      },
    });
    const sig = signPaystackBody(rawWebhook, secret);

    const webhookRes = await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: sig,
      paystackSecret: secret,
      db,
    });

    expect(webhookRes.status).toBe(200);
    expect(webhookRes.body.payment_type).toBe('task_wallet_funding');
    expect(webhookRes.body.wallet_balance).toBe(20000);
    expect(taskWallets.get('biz-1')).toBe(20000);
    expect(profiles.get('biz-1')!.credits).toBe(250);

    // Client verify call sees authoritative updated wallet balance and never double-credits
    const mockVerifyFetch = vi.fn(async () => ({
      json: async () => ({
        status: true,
        data: {
          status: 'success',
          currency: 'NGN',
          amount: 1500000,
          customer: { email: 'biz@ggd.test' },
          metadata: { type: 'task_wallet_funding', user_id: 'biz-1' },
        },
      }),
    })) as any;

    const clientVerify = await verifyPaystackPaymentServer({
      callerUserId: 'biz-1',
      reference,
      paystackSecret: secret,
      db,
      fetchFn: mockVerifyFetch,
    });
    expect(clientVerify.status).toBe(200);
    expect(clientVerify.body.already_processed).toBe(true);
    expect(clientVerify.body.wallet_balance).toBe(20000);
    expect(taskWallets.get('biz-1')).toBe(20000);
  });

  it('never creates or exposes task_wallets if task_wallet_funding arrives for an unverified user, converting safely to GGG Credits', async () => {
    const { db, profiles, taskWallets } = createInMemoryPaystackDb({
      profiles: {
        'user-1': { credits: 50, email: 'user@ggd.test' },
      },
    });

    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_task_wallet_funding_unverified_99',
        status: 'success',
        currency: 'NGN',
        amount: 240000, // ₦2,400 -> converted to 5,000 credits
        customer: { email: 'user@ggd.test' },
        metadata: { type: 'task_wallet_funding', user_id: 'user-1' },
      },
    });

    const res = await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: signPaystackBody(rawWebhook, secret),
      paystackSecret: secret,
      db,
    });

    expect(res.status).toBe(200);
    expect(res.body.payment_type).toBe('credit_purchase');
    expect(res.body.is_verified_business).toBe(false);
    expect(res.body.wallet_balance).toBeNull();
    expect(taskWallets.has('user-1')).toBe(false);
    expect(profiles.get('user-1')!.credits).toBe(5050);
  });

  it('enforces ownership check during server-side verify so users cannot claim another user reference', async () => {
    const { db, profiles } = createInMemoryPaystackDb({
      profiles: {
        'user-1': { credits: 100, email: 'owner@ggd.test' },
        'attacker-2': { credits: 0, email: 'attacker@ggd.test' },
      },
    });

    const mockVerifyFetch = vi.fn(async () => ({
      json: async () => ({
        status: true,
        data: {
          status: 'success',
          currency: 'NGN',
          amount: 100000,
          customer: { email: 'owner@ggd.test' },
          metadata: { type: 'credit_purchase', user_id: 'user-1' },
        },
      }),
    })) as any;

    const res = await verifyPaystackPaymentServer({
      callerUserId: 'attacker-2',
      reference: 'ggd_ref_owned_by_1',
      paystackSecret: secret,
      db,
      fetchFn: mockVerifyFetch,
    });

    expect(res.status).toBe(403);
    expect(profiles.get('attacker-2')!.credits).toBe(0);
    expect(profiles.get('user-1')!.credits).toBe(100);
  });

  it('rejects malformed or invalid webhook signatures before settling', async () => {
    const { db, profiles } = createInMemoryPaystackDb({
      profiles: {
        'user-1': { credits: 100, email: 'user@ggd.test' },
      },
    });

    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_spoofed_1',
        status: 'success',
        currency: 'NGN',
        amount: 500000,
        customer: { email: 'user@ggd.test' },
        metadata: { type: 'credit_purchase', user_id: 'user-1' },
      },
    });

    const res = await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: 'deadbeef'.repeat(16),
      paystackSecret: secret,
      db,
    });

    expect(res.status).toBe(401);
    expect(profiles.get('user-1')!.credits).toBe(100);
  });
});
