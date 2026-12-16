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
import {
  calculateReferralCommission,
  DEFAULT_REFERRAL_CATEGORIES,
  mapPaymentTypeToReferralCategory,
  roundCurrencyNaira,
  type ReferralCategoryToggles,
  type ReferralEarningRecord,
} from './referralEngine';

function createInMemoryPaystackDb(seed?: {
  verifiedUsers?: string[];
  profiles?: Record<
    string,
    { credits: number; email: string; is_activated?: boolean; referred_by_user_id?: string | null }
  >;
  wallets?: Record<string, number>;
  referralPercentage?: number;
  referralEnabled?: boolean;
  referralCategories?: Partial<ReferralCategoryToggles>;
}) {
  const verifiedUsers = new Set(seed?.verifiedUsers || []);
  const profiles = new Map<
    string,
    {
      user_id: string;
      credits: number;
      email: string;
      is_activated: boolean;
      referred_by_user_id: string | null;
    }
  >();
  for (const [uid, p] of Object.entries(seed?.profiles || {})) {
    profiles.set(uid, {
      user_id: uid,
      credits: p.credits,
      email: p.email,
      is_activated: Boolean(p.is_activated),
      referred_by_user_id: p.referred_by_user_id ?? null,
    });
  }
  const taskWallets = new Map<string, number>(Object.entries(seed?.wallets || {}));
  const processedPayments = new Map<string, PaystackSettlementResult>();
  const premiumGrants: Array<{ userId: string; tier: number }> = [];

  const referralConfig = {
    enabled: seed?.referralEnabled ?? true,
    percentage: seed?.referralPercentage ?? 5,
    categories: { ...DEFAULT_REFERRAL_CATEGORIES, ...(seed?.referralCategories || {}) },
  };

  const referralAccounts = new Map<
    string,
    { available_balance: number; total_earned: number; total_reversed: number }
  >();
  const referralEarnings: ReferralEarningRecord[] = [];

  function awardCommission(input: {
    reference: string;
    payingUserId: string;
    paymentType: string;
    amountNaira: number;
    gatewayFeeNaira: number;
  }) {
    if (!referralConfig.enabled || referralConfig.percentage <= 0) {
      return { awarded: false, reason: 'referral_commissions_disabled' };
    }
    const category = mapPaymentTypeToReferralCategory(input.paymentType);
    if (!category) {
      return { awarded: false, reason: 'non_qualifying_transaction' };
    }
    if (!referralConfig.categories[category]) {
      return { awarded: false, reason: 'category_disabled', payment_category: category };
    }

    const payer = profiles.get(input.payingUserId);
    const referrerId = payer?.referred_by_user_id || null;
    if (!referrerId || referrerId === input.payingUserId || !profiles.has(referrerId)) {
      return { awarded: false, reason: 'no_direct_referrer' };
    }

    const alreadyAwarded = referralEarnings.find(
      (r) => r.payment_reference === input.reference && r.entry_type === 'commission'
    );
    if (alreadyAwarded) {
      return { awarded: false, already_processed: true, earning_id: alreadyAwarded.id };
    }

    const calc = calculateReferralCommission({
      grossAmountNaira: input.amountNaira,
      gatewayFeeNaira: input.gatewayFeeNaira,
      commissionPercentage: referralConfig.percentage,
    });
    if (calc.netAmountNaira <= 0 || calc.commissionAmountNaira <= 0) {
      return { awarded: false, reason: 'zero_net_or_commission' };
    }

    const earning: ReferralEarningRecord = {
      id: `re_${referralEarnings.length + 1}`,
      referrer_id: referrerId,
      referred_user_id: input.payingUserId,
      payment_reference: input.reference,
      payment_category: category,
      payment_type: input.paymentType,
      gross_amount: calc.grossAmountNaira,
      gateway_fee: calc.gatewayFeeNaira,
      net_amount: calc.netAmountNaira,
      commission_percentage: calc.commissionPercentage,
      commission_amount: calc.commissionAmountNaira,
      status: 'completed',
      entry_type: 'commission',
      created_at: new Date().toISOString(),
    };
    referralEarnings.push(earning);

    const prevAcct = referralAccounts.get(referrerId) || {
      available_balance: 0,
      total_earned: 0,
      total_reversed: 0,
    };
    referralAccounts.set(referrerId, {
      available_balance: roundCurrencyNaira(prevAcct.available_balance + calc.commissionAmountNaira),
      total_earned: roundCurrencyNaira(prevAcct.total_earned + calc.commissionAmountNaira),
      total_reversed: prevAcct.total_reversed,
    });

    return {
      awarded: true,
      earning_id: earning.id,
      referrer_id: referrerId,
      commission_amount: calc.commissionAmountNaira,
      net_amount: calc.netAmountNaira,
      gateway_fee: calc.gatewayFeeNaira,
      payment_category: category,
    };
  }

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

      const gatewayFeeNaira = roundCurrencyNaira(
        Math.min(input.amountNaira, Math.max(0, Number(input.gatewayFeeNaira ?? 0)))
      );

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
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(input.amountNaira - gatewayFeeNaira),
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
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(input.amountNaira - gatewayFeeNaira),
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
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(input.amountNaira - gatewayFeeNaira),
          new_credits: profile.credits,
          wallet_balance: verified ? (taskWallets.get(input.userId) ?? 0) : null,
          is_activated: profile.is_activated,
          is_verified_business: verified,
        };
      } else if (
        ['ad_extension', 'ad_purchase', 'banner_ad_purchase', 'campaign_funding'].includes(
          effectiveType
        )
      ) {
        result = {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: effectiveType,
          amount_naira: input.amountNaira,
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(input.amountNaira - gatewayFeeNaira),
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
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(input.amountNaira - gatewayFeeNaira),
          credits_added: added,
          new_credits: profile.credits,
          wallet_balance: verified ? (taskWallets.get(input.userId) ?? 0) : null,
          is_activated: profile.is_activated,
          is_verified_business: verified,
        };
      }

      result.referral_commission = awardCommission({
        reference: input.reference,
        payingUserId: input.userId,
        paymentType: result.payment_type,
        amountNaira: input.amountNaira,
        gatewayFeeNaira,
      });

      processedPayments.set(input.reference, result);
      return result;
    },
    async reverseReferralCommission(input) {
      const orig = referralEarnings.find(
        (r) => r.payment_reference === input.paymentReference && r.entry_type === 'commission'
      );
      if (!orig) return { success: true, reversed: false, reason: 'no_commission_for_reference' };
      if (orig.status === 'reversed') {
        return { success: true, reversed: false, already_reversed: true };
      }

      const amt = roundCurrencyNaira(Math.max(0, Number(orig.commission_amount || 0)));
      orig.status = 'reversed';
      orig.reversal_reason = input.reason;

      referralEarnings.push({
        id: `re_${referralEarnings.length + 1}`,
        referrer_id: orig.referrer_id,
        referred_user_id: orig.referred_user_id,
        payment_reference: orig.payment_reference,
        payment_category: orig.payment_category,
        payment_type: orig.payment_type,
        gross_amount: orig.gross_amount,
        gateway_fee: orig.gateway_fee,
        net_amount: orig.net_amount,
        commission_percentage: orig.commission_percentage,
        commission_amount: -amt,
        status: 'reversed',
        entry_type: 'reversal_adjustment',
        parent_earning_id: orig.id,
        reversal_reason: input.reason,
        created_at: new Date().toISOString(),
      });

      const prevAcct = referralAccounts.get(orig.referrer_id);
      if (prevAcct) {
        referralAccounts.set(orig.referrer_id, {
          available_balance: roundCurrencyNaira(Math.max(0, prevAcct.available_balance - amt)),
          total_earned: prevAcct.total_earned,
          total_reversed: roundCurrencyNaira(prevAcct.total_reversed + amt),
        });
      }
      return { success: true, reversed: true, reversed_amount: amt };
    },
    async completeWithdrawal() {
      return { ok: true };
    },
  };

  return {
    db,
    profiles,
    taskWallets,
    processedPayments,
    premiumGrants,
    referralAccounts,
    referralEarnings,
    referralConfig,
    awardCommission,
  };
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

describe('One-Level Transaction-Based Referral Commission Scenarios', () => {
  const secret = 'sk_test_ggd_secret_123456';

  it('Scenario 1: Referred user funds wallet (₦1,000 gross, ₦25 fee -> ₦975 net) -> direct referrer earns on net receipt', async () => {
    const { db, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      verifiedUsers: ['referred-B'],
      profiles: {
        'referrer-A': { credits: 0, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 5,
    });

    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_ref_sc1_wallet',
        status: 'success',
        currency: 'NGN',
        amount: 100000, // ₦1,000
        fees: 2500, // ₦25 Paystack fee -> ₦975 net receipt
        customer: { email: 'b@ggd.test' },
        metadata: { type: 'task_wallet_funding', user_id: 'referred-B', paystack_fee_naira: 0 },
      },
    });

    const res = await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: signPaystackBody(rawWebhook, secret),
      paystackSecret: secret,
      db,
    });

    expect(res.status).toBe(200);
    // 5% of ₦975 = ₦48.75 (NOT ₦50 on ₦1,000)
    expect(res.body.gateway_fee_naira).toBe(25);
    expect(res.body.net_amount_naira).toBe(975);
    expect(res.body.referral_commission.awarded).toBe(true);
    expect(res.body.referral_commission.commission_amount).toBe(48.75);
    expect(referralAccounts.get('referrer-A')!.available_balance).toBe(48.75);
    expect(referralAccounts.get('referrer-A')!.total_earned).toBe(48.75);
    expect(referralEarnings).toHaveLength(1);
    expect(referralEarnings[0].gross_amount).toBe(1000);
    expect(referralEarnings[0].gateway_fee).toBe(25);
    expect(referralEarnings[0].net_amount).toBe(975);
  });

  it('Scenario 2 & 3: Daily task earnings, signup/login bonuses, promo credits, and internal transfers NEVER earn referral commission', () => {
    const { awardCommission, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      profiles: {
        'referrer-A': { credits: 10, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 10,
      referralCategories: {
        naira_wallet_funding: true,
        advertising_purchases: true,
        account_activation: true,
        subscriptions_plans: true,
        other_paid_services: true,
      },
    });

    for (const nonQualifyingType of [
      'daily_task',
      'task_reward',
      'signup_bonus',
      'login_bonus',
      'promo_credit',
      'internal_transfer',
      'manual_credit',
      'referral_commission',
    ]) {
      const out = awardCommission({
        reference: `nonqual_${nonQualifyingType}`,
        payingUserId: 'referred-B',
        paymentType: nonQualifyingType,
        amountNaira: 5000,
        gatewayFeeNaira: 50,
      });
      expect(out.awarded).toBe(false);
      expect(out.reason).toBe('non_qualifying_transaction');
    }

    expect(referralEarnings).toHaveLength(0);
    expect(referralAccounts.size).toBe(0);
  });

  it('Scenario 4: Advertising purchase earns commission only when enabled by admin and respects global/category toggles', async () => {
    const enabledDb = createInMemoryPaystackDb({
      profiles: {
        'referrer-A': { credits: 0, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 4,
      referralCategories: { advertising_purchases: true },
    });

    const adWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_ad_purchase_01',
        status: 'success',
        currency: 'NGN',
        amount: 500000, // ₦5,000
        fees: 10000, // ₦100 fee -> ₦4,900 net
        customer: { email: 'b@ggd.test' },
        metadata: { type: 'ad_purchase', user_id: 'referred-B' },
      },
    });

    const resOn = await processPaystackWebhookServer({
      rawBody: adWebhook,
      signature: signPaystackBody(adWebhook, secret),
      paystackSecret: secret,
      db: enabledDb.db,
    });
    expect(resOn.body.referral_commission.awarded).toBe(true);
    expect(resOn.body.referral_commission.commission_amount).toBe(196); // 4% of 4,900

    // Now test with advertising_purchases disabled by admin
    const disabledCatDb = createInMemoryPaystackDb({
      profiles: {
        'referrer-A': { credits: 0, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 4,
      referralCategories: { advertising_purchases: false },
    });

    const resOff = await processPaystackWebhookServer({
      rawBody: adWebhook,
      signature: signPaystackBody(adWebhook, secret),
      paystackSecret: secret,
      db: disabledCatDb.db,
    });
    expect(resOff.body.referral_commission.awarded).toBe(false);
    expect(resOff.body.referral_commission.reason).toBe('category_disabled');
    expect(disabledCatDb.referralEarnings).toHaveLength(0);
  });

  it('Scenario 5: Failed or non-success payments NEVER generate commissions', async () => {
    const { db, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      profiles: {
        'referrer-A': { credits: 0, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 5,
    });

    const failedVerify = await verifyPaystackPaymentServer({
      callerUserId: 'referred-B',
      reference: 'ggd_failed_pay_1',
      paystackSecret: secret,
      db,
      fetchFn: vi.fn(async () => ({
        json: async () => ({
          status: true,
          data: { status: 'failed', currency: 'NGN', amount: 200000 },
        }),
      })) as any,
    });

    expect(failedVerify.body.success).toBe(false);
    expect(referralEarnings).toHaveLength(0);
    expect(referralAccounts.size).toBe(0);

    const failedWebhookBody = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_failed_pay_2',
        status: 'failed',
        currency: 'NGN',
        amount: 200000,
        customer: { email: 'b@ggd.test' },
        metadata: { type: 'user_activation', user_id: 'referred-B' },
      },
    });
    const failedWebhook = await processPaystackWebhookServer({
      rawBody: failedWebhookBody,
      signature: signPaystackBody(failedWebhookBody, secret),
      paystackSecret: secret,
      db,
    });
    expect(failedWebhook.body.ignored).toBe(true);
    expect(referralEarnings).toHaveLength(0);
  });

  it('Scenario 6: Refund webhook reverses commission, adds immutable adjustment, deducts balance, and stays idempotent', async () => {
    const { db, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      profiles: {
        'referrer-A': { credits: 0, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 5,
    });

    const payWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_refund_ref_01',
        status: 'success',
        currency: 'NGN',
        amount: 200000, // ₦2,000
        fees: 5000, // ₦50 fee -> ₦1,950 net -> ₦97.50 commission
        customer: { email: 'b@ggd.test' },
        metadata: { type: 'user_activation', user_id: 'referred-B' },
      },
    });
    await processPaystackWebhookServer({
      rawBody: payWebhook,
      signature: signPaystackBody(payWebhook, secret),
      paystackSecret: secret,
      db,
    });

    expect(referralAccounts.get('referrer-A')!.available_balance).toBe(97.5);

    const refundWebhook = JSON.stringify({
      event: 'refund.processed',
      data: {
        transaction_reference: 'ggd_refund_ref_01',
        customer_note: 'Customer requested refund',
      },
    });
    const refundRes = await processPaystackWebhookServer({
      rawBody: refundWebhook,
      signature: signPaystackBody(refundWebhook, secret),
      paystackSecret: secret,
      db,
    });

    expect(refundRes.status).toBe(200);
    expect(refundRes.body.reversal.reversed).toBe(true);
    expect(refundRes.body.reversal.reversed_amount).toBe(97.5);
    expect(referralAccounts.get('referrer-A')!.available_balance).toBe(0);
    expect(referralAccounts.get('referrer-A')!.total_reversed).toBe(97.5);
    expect(referralEarnings).toHaveLength(2);
    expect(referralEarnings[0].status).toBe('reversed');
    expect(referralEarnings[1].entry_type).toBe('reversal_adjustment');
    expect(referralEarnings[1].commission_amount).toBe(-97.5);

    // Duplicate refund webhook must not reverse twice
    const replayRefund = await processPaystackWebhookServer({
      rawBody: refundWebhook,
      signature: signPaystackBody(refundWebhook, secret),
      paystackSecret: secret,
      db,
    });
    expect(replayRefund.body.reversal.already_reversed).toBe(true);
    expect(referralAccounts.get('referrer-A')!.total_reversed).toBe(97.5);
  });

  it('Scenario 7: Duplicate Paystack webhooks + subsequent browser verify award only ONE commission', async () => {
    const { db, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      profiles: {
        'referrer-A': { credits: 0, email: 'a@ggd.test' },
        'referred-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'referrer-A' },
      },
      referralPercentage: 5,
    });

    const reference = 'ggd_dup_commission_01';
    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference,
        status: 'success',
        currency: 'NGN',
        amount: 100000, // ₦1,000
        fees: 2500, // ₦25 fee
        customer: { email: 'b@ggd.test' },
        metadata: { type: 'user_activation', user_id: 'referred-B' },
      },
    });
    const sig = signPaystackBody(rawWebhook, secret);

    await processPaystackWebhookServer({ rawBody: rawWebhook, signature: sig, paystackSecret: secret, db });
    await processPaystackWebhookServer({ rawBody: rawWebhook, signature: sig, paystackSecret: secret, db });
    await verifyPaystackPaymentServer({
      callerUserId: 'referred-B',
      reference,
      paystackSecret: secret,
      db,
      fetchFn: vi.fn(async () => ({
        json: async () => ({
          status: true,
          data: {
            status: 'success',
            currency: 'NGN',
            amount: 100000,
            fees: 2500,
            customer: { email: 'b@ggd.test' },
            metadata: { type: 'user_activation', user_id: 'referred-B' },
          },
        }),
      })) as any,
    });

    expect(referralEarnings).toHaveLength(1);
    expect(referralAccounts.get('referrer-A')!.available_balance).toBe(48.75);
  });

  it('Scenario 8: Multi-level chain A -> B -> C where C pays awards ONLY direct referrer B (A receives 0)', async () => {
    const { db, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      profiles: {
        'user-A': { credits: 0, email: 'a@ggd.test', referred_by_user_id: null },
        'user-B': { credits: 0, email: 'b@ggd.test', referred_by_user_id: 'user-A' },
        'user-C': { credits: 0, email: 'c@ggd.test', referred_by_user_id: 'user-B' },
      },
      referralPercentage: 5,
    });

    const rawWebhook = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: 'ggd_multilevel_c_pays',
        status: 'success',
        currency: 'NGN',
        amount: 200000, // ₦2,000
        fees: 0,
        customer: { email: 'c@ggd.test' },
        metadata: { type: 'premium_upgrade', user_id: 'user-C', tier: 1 },
      },
    });

    await processPaystackWebhookServer({
      rawBody: rawWebhook,
      signature: signPaystackBody(rawWebhook, secret),
      paystackSecret: secret,
      db,
    });

    expect(referralEarnings).toHaveLength(1);
    expect(referralEarnings[0].referrer_id).toBe('user-B');
    expect(referralAccounts.get('user-B')!.available_balance).toBe(100);
    expect(referralAccounts.has('user-A')).toBe(false);
  });

  it('Scenario 9: Paying user with no direct referrer (or self-referral) generates NO commission', async () => {
    const { db, referralAccounts, referralEarnings } = createInMemoryPaystackDb({
      profiles: {
        'solo-user': { credits: 0, email: 'solo@ggd.test', referred_by_user_id: null },
        'self-user': { credits: 0, email: 'self@ggd.test', referred_by_user_id: 'self-user' },
      },
      referralPercentage: 5,
    });

    for (const uid of ['solo-user', 'self-user']) {
      const rawWebhook = JSON.stringify({
        event: 'charge.success',
        data: {
          reference: `ggd_noref_${uid}`,
          status: 'success',
          currency: 'NGN',
          amount: 100000,
          fees: 0,
          customer: { email: `${uid}@ggd.test` },
          metadata: { type: 'user_activation', user_id: uid },
        },
      });
      const res = await processPaystackWebhookServer({
        rawBody: rawWebhook,
        signature: signPaystackBody(rawWebhook, secret),
        paystackSecret: secret,
        db,
      });
      expect(res.body.referral_commission.awarded).toBe(false);
      expect(res.body.referral_commission.reason).toBe('no_direct_referrer');
    }

    expect(referralEarnings).toHaveLength(0);
    expect(referralAccounts.size).toBe(0);
  });
});
