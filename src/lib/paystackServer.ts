import crypto from 'crypto';
import { isBusinessVerified } from './businessAccess';
import {
  calculateReferralCommission,
  extractPaystackGatewayFeeNaira,
  mapPaymentTypeToReferralCategory,
  parseReferralSettings,
  roundCurrencyNaira,
} from './referralEngine';

export type PaystackFetchFn = typeof fetch;

export interface PaystackProfileRecord {
  user_id: string;
  credits: number;
  is_activated?: boolean;
}

export interface PaystackSettlementResult {
  success: boolean;
  already_processed?: boolean;
  reference: string;
  payment_type: string;
  amount_naira: number;
  gateway_fee_naira?: number;
  net_amount_naira?: number;
  credits_added?: number;
  new_credits?: number;
  wallet_balance?: number | null;
  is_activated?: boolean;
  activated?: boolean;
  bonus_credits?: number;
  is_verified_business?: boolean;
  referral_commission?: Record<string, any>;
  error?: string;
}

export interface PaystackDbAdapter {
  isVerifiedBusiness(userId: string): Promise<boolean>;
  findProfile(userId?: string | null, email?: string | null): Promise<PaystackProfileRecord | null>;
  settlePayment(input: {
    reference: string;
    userId: string;
    amountNaira: number;
    gatewayFeeNaira?: number;
    paymentType: string;
    metadata: Record<string, any>;
    source: string;
  }): Promise<PaystackSettlementResult>;
  reverseReferralCommission?(input: {
    paymentReference: string;
    reason: string;
    source: string;
  }): Promise<Record<string, any>>;
  completeWithdrawal(input: {
    reference: string;
    transferCode: string | null;
    status: 'completed' | 'failed';
    reason: string | null;
  }): Promise<any>;
}

export function parsePaystackMetadata(rawMeta: unknown): Record<string, any> {
  if (!rawMeta) return {};
  if (typeof rawMeta === 'string') {
    try {
      const parsed = JSON.parse(rawMeta);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
    return rawMeta as Record<string, any>;
  }
  return {};
}

export function normalizePaystackType(rawType?: unknown, metadata?: Record<string, any>): string {
  const candidate = String(rawType || metadata?.type || 'credit_purchase')
    .trim()
    .toLowerCase();
  return candidate || 'credit_purchase';
}

export function verifyPaystackSignatureHmac(
  rawBody: string | Buffer,
  signature: string | null | undefined,
  secretKey: string
): boolean {
  if (!signature || !secretKey) return false;
  const cleanSig = String(signature).trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(cleanSig) || cleanSig.length % 2 !== 0) {
    return false;
  }

  try {
    const calculatedHex = crypto
      .createHmac('sha512', secretKey)
      .update(rawBody)
      .digest('hex')
      .toLowerCase();

    const sigBuf = Buffer.from(cleanSig, 'hex');
    const calcBuf = Buffer.from(calculatedHex, 'hex');
    if (sigBuf.length === 0 || sigBuf.length !== calcBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(sigBuf, calcBuf);
  } catch {
    return false;
  }
}

export function buildPaystackCallbackUrl(
  rawCallback?: unknown,
  paymentType?: string,
  originFallback = 'https://ggd-ad-network.lovable.app'
): string {
  const baseStr =
    typeof rawCallback === 'string' && rawCallback.trim().startsWith('http')
      ? rawCallback.trim()
      : originFallback;

  try {
    const url = new URL(baseStr);
    if (!url.searchParams.has('tab')) {
      if (paymentType === 'task_wallet_funding' || paymentType === 'credit_purchase') {
        url.searchParams.set('tab', 'wallet');
      } else if (paymentType === 'premium_upgrade' || paymentType === 'vendor_upgrade') {
        url.searchParams.set('tab', 'premium');
      } else if (paymentType === 'ad_extension') {
        url.searchParams.set('tab', 'campaigns');
      } else if (paymentType === 'co_owner_upgrade') {
        url.searchParams.set('tab', 'upgrade');
      }
    }
    if (paymentType && !url.searchParams.has('paystack_type')) {
      url.searchParams.set('paystack_type', paymentType);
    }
    return url.toString();
  } catch {
    return originFallback;
  }
}

export async function initPaystackCheckoutServer(params: {
  userId: string;
  email: string;
  amount: number;
  type?: unknown;
  metadata?: unknown;
  origin?: string;
  paystackSecret: string;
  db: PaystackDbAdapter;
  fetchFn?: PaystackFetchFn;
}): Promise<{
  status: number;
  body: Record<string, any>;
}> {
  const numericAmount = Number(params.amount);
  const targetEmail = String(params.email || '').trim();
  const metadata = parsePaystackMetadata(params.metadata);
  const safeType = normalizePaystackType(params.type, metadata);

  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !targetEmail) {
    return {
      status: 400,
      body: { error: 'Positive amount and valid email required' },
    };
  }

  // Enforce verified-business restriction on Syndicate Naira Wallet funding
  if (safeType === 'task_wallet_funding') {
    const isVerified = await params.db.isVerifiedBusiness(params.userId);
    if (!isVerified) {
      return {
        status: 403,
        body: {
          error:
            'Only verified businesses can fund the Syndicate Naira Wallet. Use GGG Credits Top Up instead.',
        },
      };
    }
  }

  const reference = `ggd_${safeType}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const callbackUrl = buildPaystackCallbackUrl(metadata.callback_url, safeType, params.origin);
  const fetcher = params.fetchFn || fetch;

  const paystackRes = await fetcher('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.paystackSecret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(numericAmount * 100),
      email: targetEmail,
      currency: 'NGN',
      reference,
      callback_url: callbackUrl,
      metadata: {
        ...metadata,
        type: safeType,
        user_id: params.userId,
        custom_fields: [
          { display_name: 'Payment Type', variable_name: 'type', value: safeType },
        ],
      },
    }),
  });

  const paystackData: any = await paystackRes.json();
  if (!paystackData?.status || !paystackData?.data?.authorization_url) {
    return {
      status: 400,
      body: { error: paystackData?.message || 'Paystack initialization failed' },
    };
  }

  return {
    status: 200,
    body: {
      authorization_url: paystackData.data.authorization_url,
      reference: paystackData.data.reference || reference,
      access_code: paystackData.data.access_code,
      type: safeType,
    },
  };
}

export async function verifyPaystackPaymentServer(params: {
  callerUserId: string;
  reference: string;
  paystackSecret: string;
  db: PaystackDbAdapter;
  fetchFn?: PaystackFetchFn;
}): Promise<{
  status: number;
  body: Record<string, any>;
}> {
  const cleanRef = String(params.reference || '').trim();
  if (!cleanRef) {
    return { status: 400, body: { success: false, error: 'Reference required' } };
  }

  const fetcher = params.fetchFn || fetch;
  const verifyRes = await fetcher(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanRef)}`,
    {
      headers: { Authorization: `Bearer ${params.paystackSecret}` },
    }
  );
  const verifyData: any = await verifyRes.json();

  if (!verifyData?.status || verifyData?.data?.status !== 'success') {
    return {
      status: 200,
      body: {
        success: false,
        status: verifyData?.data?.status || 'pending',
        message: 'Payment not verified yet',
      },
    };
  }

  const txData = verifyData.data;
  const metadata = parsePaystackMetadata(txData.metadata);
  const paymentType = normalizePaystackType(metadata.type, metadata);
  const currency = String(txData.currency || 'NGN').toUpperCase();
  const amountNaira = Number(txData.amount) / 100;
  const gatewayFeeNaira = Math.min(Math.max(0, amountNaira), extractPaystackGatewayFeeNaira(txData));
  const email = txData.customer?.email || null;

  if (currency !== 'NGN' || !Number.isFinite(amountNaira) || amountNaira <= 0) {
    return {
      status: 400,
      body: { success: false, message: 'Unsupported currency or invalid payment amount' },
    };
  }

  const profile = await params.db.findProfile(metadata.user_id, email);
  if (!profile) {
    return {
      status: 404,
      body: { success: false, message: 'User not found for payment' },
    };
  }

  if (profile.user_id !== params.callerUserId) {
    return {
      status: 403,
      body: { error: 'Forbidden: Reference belongs to a different account' },
    };
  }

  // Overwrite any client-provided fee with strictly verified Paystack server fee
  const safeMetadata = { ...metadata, paystack_fee_naira: gatewayFeeNaira };

  const settlement = await params.db.settlePayment({
    reference: cleanRef,
    userId: profile.user_id,
    amountNaira,
    gatewayFeeNaira,
    paymentType,
    metadata: safeMetadata,
    source: 'paystack_verify',
  });

  return {
    status: settlement.success ? 200 : 400,
    body: settlement,
  };
}

export async function processPaystackWebhookServer(params: {
  rawBody: string | Buffer;
  signature: string | null | undefined;
  paystackSecret: string;
  db: PaystackDbAdapter;
}): Promise<{
  status: number;
  body: Record<string, any>;
}> {
  if (!params.paystackSecret) {
    return { status: 500, body: { error: 'Webhook secret not configured' } };
  }

  const isValid = verifyPaystackSignatureHmac(params.rawBody, params.signature, params.paystackSecret);
  if (!isValid) {
    return { status: 401, body: { error: 'Invalid signature' } };
  }

  const textBody = Buffer.isBuffer(params.rawBody)
    ? params.rawBody.toString('utf8')
    : String(params.rawBody || '');

  let payload: any;
  try {
    payload = JSON.parse(textBody);
  } catch {
    return { status: 400, body: { error: 'Invalid JSON payload' } };
  }

  const event = String(payload?.event || '');
  const data = payload?.data || {};

  if (event === 'transfer.success') {
    const result = await params.db.completeWithdrawal({
      reference: String(data.reference || ''),
      transferCode: data.transfer_code || null,
      status: 'completed',
      reason: null,
    });
    return { status: 200, body: { status: 'ok', result } };
  }

  if (event === 'transfer.failed' || event === 'transfer.reversed') {
    const result = await params.db.completeWithdrawal({
      reference: String(data.reference || ''),
      transferCode: data.transfer_code || null,
      status: 'failed',
      reason: data.reason || data.complete_message || `Transfer marked as ${event}`,
    });
    return { status: 200, body: { status: 'ok', result } };
  }

  if (event === 'charge.success') {
    const reference = String(data.reference || '').trim();
    const txStatus = String(data.status || 'success').toLowerCase();
    const currency = String(data.currency || 'NGN').toUpperCase();
    const amountNaira = Number(data.amount) / 100;
    const gatewayFeeNaira = Math.min(Math.max(0, amountNaira), extractPaystackGatewayFeeNaira(data));
    const metadata = parsePaystackMetadata(data.metadata);
    const paymentType = normalizePaystackType(metadata.type, metadata);
    const email = data.customer?.email || null;

    if (
      !reference ||
      txStatus !== 'success' ||
      currency !== 'NGN' ||
      !Number.isFinite(amountNaira) ||
      amountNaira <= 0
    ) {
      return { status: 200, body: { received: true, ignored: true } };
    }

    const profile = await params.db.findProfile(metadata.user_id, email);
    if (!profile) {
      return { status: 200, body: { received: true, matched: false } };
    }

    const safeMetadata = { ...metadata, paystack_fee_naira: gatewayFeeNaira };

    const settlement = await params.db.settlePayment({
      reference,
      userId: profile.user_id,
      amountNaira,
      gatewayFeeNaira,
      paymentType,
      metadata: safeMetadata,
      source: 'paystack_webhook',
    });

    return { status: 200, body: { received: true, ...settlement } };
  }

  if (
    event === 'refund.processed' ||
    event === 'charge.refund' ||
    event === 'charge.refund.processed' ||
    event === 'charge.dispute.create'
  ) {
    const paymentReference = String(
      data.transaction_reference || data.reference || data.transaction?.reference || ''
    ).trim();
    if (paymentReference && typeof params.db.reverseReferralCommission === 'function') {
      const reversal = await params.db.reverseReferralCommission({
        paymentReference,
        reason: String(data.customer_note || data.merchant_note || data.reason || `Paystack ${event}`),
        source: `paystack_webhook:${event}`,
      });
      return { status: 200, body: { received: true, event, reversal } };
    }
    return { status: 200, body: { received: true, ignored: true } };
  }

  return { status: 200, body: { received: true } };
}

export function createSupabaseRestPaystackDb(
  supabaseUrl: string,
  serviceRoleKey: string
): PaystackDbAdapter {
  const restHeaders = (extra?: Record<string, string>) => ({
    'Content-Type': 'application/json',
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...(extra || {}),
  });

  async function readSingle(pathAndQuery: string): Promise<any | null> {
    try {
      const resp = await fetch(`${supabaseUrl}/rest/v1/${pathAndQuery}`, {
        headers: restHeaders(),
      });
      if (!resp.ok) return null;
      const rows = await resp.json();
      return Array.isArray(rows) ? rows[0] || null : rows || null;
    } catch {
      return null;
    }
  }

  async function isVerifiedBusiness(userId: string): Promise<boolean> {
    const [prof, bp, bv] = await Promise.all([
      readSingle(`profiles?user_id=eq.${encodeURIComponent(userId)}&select=is_verified,verification_status&limit=1`),
      readSingle(`business_profiles?user_id=eq.${encodeURIComponent(userId)}&select=is_verified,verification_status&limit=1`),
      readSingle(`business_verifications?user_id=eq.${encodeURIComponent(userId)}&select=verified_badge_granted,status&limit=1`),
    ]);

    return isBusinessVerified({
      profileIsVerified: prof?.is_verified,
      profileVerificationStatus: prof?.verification_status,
      businessProfileIsVerified: bp?.is_verified,
      businessProfileVerificationStatus: bp?.verification_status,
      verificationBadgeGranted: bv?.verified_badge_granted,
      verificationStatus: bv?.status,
    });
  }

  async function findProfile(
    userId?: string | null,
    email?: string | null
  ): Promise<PaystackProfileRecord | null> {
    if (userId) {
      const byId = await readSingle(
        `profiles?user_id=eq.${encodeURIComponent(userId)}&select=user_id,credits,is_activated&limit=1`
      );
      if (byId) return byId;
    }
    if (email) {
      const byEmail = await readSingle(
        `profiles?email=ilike.${encodeURIComponent(email.trim())}&select=user_id,credits,is_activated&limit=1`
      );
      if (byEmail) return byEmail;
    }
    return null;
  }

  async function getAppSetting(key: string): Promise<string | null> {
    const row = await readSingle(`app_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`);
    return row?.value ?? null;
  }

  async function insertNotification(payload: {
    user_id: string;
    title: string;
    message: string;
    type: string;
    nav_target?: string;
  }) {
    await fetch(`${supabaseUrl}/rest/v1/notifications`, {
      method: 'POST',
      headers: restHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  async function processReferralCommissionRest(input: {
    reference: string;
    userId: string;
    paymentType: string;
    amountNaira: number;
    gatewayFeeNaira: number;
    source: string;
  }): Promise<Record<string, any>> {
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/process_referral_commission`, {
      method: 'POST',
      headers: restHeaders(),
      body: JSON.stringify({
        p_payment_reference: input.reference,
        p_paying_user_id: input.userId,
        p_payment_type: input.paymentType,
        p_gross_amount_naira: input.amountNaira,
        p_gateway_fee_naira: input.gatewayFeeNaira,
        p_metadata: {},
        p_source: input.source,
      }),
    }).catch(() => null);

    if (rpcRes && rpcRes.ok) {
      const data = await rpcRes.json().catch(() => null);
      if (data && typeof data === 'object') return data;
    }

    const category = mapPaymentTypeToReferralCategory(input.paymentType);
    if (!category) return { awarded: false, reason: 'non_qualifying_transaction' };

    const existingComm = await readSingle(
      `referral_earnings?payment_reference=eq.${encodeURIComponent(input.reference)}&entry_type=eq.commission&select=id&limit=1`
    );
    if (existingComm) {
      return { awarded: false, already_processed: true, earning_id: existingComm.id };
    }

    const settingsRes = await fetch(
      `${supabaseUrl}/rest/v1/app_settings?key=in.(referral_commissions_enabled,referral_percentage,referral_qualifying_categories)&select=key,value`,
      { headers: restHeaders() }
    ).catch(() => null);
    const settingsRows = settingsRes && settingsRes.ok ? await settingsRes.json().catch(() => []) : [];
    const parsedSettings = parseReferralSettings(Array.isArray(settingsRows) ? settingsRows : []);

    if (!parsedSettings.enabled) {
      return { awarded: false, reason: 'referral_commissions_disabled' };
    }
    if (!parsedSettings.categories[category]) {
      return { awarded: false, reason: 'category_disabled', payment_category: category };
    }
    if (parsedSettings.percentage <= 0) {
      return { awarded: false, reason: 'zero_referral_percentage' };
    }

    const payer = await readSingle(
      `profiles?user_id=eq.${encodeURIComponent(input.userId)}&select=user_id,referred_by_user_id,referred_by&limit=1`
    );
    let referrerId: string | null = payer?.referred_by_user_id || null;
    if (!referrerId && payer?.referred_by) {
      const sponsor = await readSingle(
        `profiles?referral_code=ilike.${encodeURIComponent(String(payer.referred_by).trim())}&user_id=neq.${encodeURIComponent(input.userId)}&select=user_id&limit=1`
      );
      referrerId = sponsor?.user_id || null;
    }
    if (!referrerId || referrerId === input.userId) {
      return { awarded: false, reason: 'no_direct_referrer' };
    }

    const calc = calculateReferralCommission({
      grossAmountNaira: input.amountNaira,
      gatewayFeeNaira: input.gatewayFeeNaira,
      commissionPercentage: parsedSettings.percentage,
    });
    if (calc.netAmountNaira <= 0 || calc.commissionAmountNaira <= 0) {
      return { awarded: false, reason: 'zero_net_or_commission' };
    }

    const insRes = await fetch(`${supabaseUrl}/rest/v1/referral_earnings`, {
      method: 'POST',
      headers: restHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        referrer_id: referrerId,
        referred_user_id: input.userId,
        source: category,
        source_amount: calc.netAmountNaira,
        credits_earned: 0,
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
        metadata: { commission_source: input.source },
      }),
    });

    if (!insRes.ok) {
      const errTxt = await insRes.text().catch(() => '');
      if (insRes.status === 409 || errTxt.includes('23505')) {
        return { awarded: false, already_processed: true };
      }
      return { awarded: false, reason: errTxt || 'commission_insert_failed' };
    }

    const insertedRows = await insRes.json().catch(() => []);
    const earningId = Array.isArray(insertedRows) ? insertedRows[0]?.id : insertedRows?.id;

    const acct = await readSingle(
      `referral_accounts?user_id=eq.${encodeURIComponent(referrerId)}&select=available_balance,total_earned&limit=1`
    );
    if (acct) {
      await fetch(`${supabaseUrl}/rest/v1/referral_accounts?user_id=eq.${encodeURIComponent(referrerId)}`, {
        method: 'PATCH',
        headers: restHeaders(),
        body: JSON.stringify({
          available_balance: roundCurrencyNaira(Number(acct.available_balance || 0) + calc.commissionAmountNaira),
          total_earned: roundCurrencyNaira(Number(acct.total_earned || 0) + calc.commissionAmountNaira),
          updated_at: new Date().toISOString(),
        }),
      });
    } else {
      await fetch(`${supabaseUrl}/rest/v1/referral_accounts`, {
        method: 'POST',
        headers: restHeaders(),
        body: JSON.stringify({
          user_id: referrerId,
          available_balance: calc.commissionAmountNaira,
          pending_balance: 0,
          total_earned: calc.commissionAmountNaira,
          total_reversed: 0,
        }),
      });
    }

    await insertNotification({
      user_id: referrerId,
      title: '🤝 Referral Commission Earned!',
      message: `You earned ₦${calc.commissionAmountNaira.toLocaleString()} (${calc.commissionPercentage}% of ₦${calc.netAmountNaira.toLocaleString()} net receipt) from a direct referral payment.`,
      type: 'referral',
      nav_target: 'referrals',
    });

    return {
      awarded: true,
      earning_id: earningId,
      referrer_id: referrerId,
      commission_amount: calc.commissionAmountNaira,
      net_amount: calc.netAmountNaira,
      gateway_fee: calc.gatewayFeeNaira,
      payment_category: category,
    };
  }

  async function reverseReferralCommission(input: {
    paymentReference: string;
    reason: string;
    source: string;
  }): Promise<Record<string, any>> {
    const cleanRef = String(input.paymentReference || '').trim();
    if (!cleanRef) return { success: false, error: 'Payment reference required' };

    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/reverse_referral_commission`, {
      method: 'POST',
      headers: restHeaders(),
      body: JSON.stringify({
        p_payment_reference: cleanRef,
        p_reason: input.reason || 'Original payment refunded or reversed',
        p_source: input.source || 'paystack_refund',
      }),
    }).catch(() => null);

    if (rpcRes && rpcRes.ok) {
      const data = await rpcRes.json().catch(() => null);
      if (data && typeof data === 'object') return data;
    }

    const orig = await readSingle(
      `referral_earnings?payment_reference=eq.${encodeURIComponent(cleanRef)}&entry_type=eq.commission&select=*&limit=1`
    );
    if (!orig) return { success: true, reversed: false, reason: 'no_commission_for_reference' };
    if (orig.status === 'reversed') {
      return { success: true, reversed: false, already_reversed: true, payment_reference: cleanRef };
    }

    const amount = roundCurrencyNaira(Math.max(0, Number(orig.commission_amount || 0)));
    await fetch(`${supabaseUrl}/rest/v1/referral_earnings`, {
      method: 'POST',
      headers: restHeaders(),
      body: JSON.stringify({
        referrer_id: orig.referrer_id,
        referred_user_id: orig.referred_user_id,
        source: orig.source,
        source_amount: orig.source_amount,
        credits_earned: 0,
        payment_reference: cleanRef,
        payment_category: orig.payment_category,
        payment_type: orig.payment_type,
        gross_amount: orig.gross_amount,
        gateway_fee: orig.gateway_fee,
        net_amount: orig.net_amount,
        commission_percentage: orig.commission_percentage,
        commission_amount: -amount,
        status: 'reversed',
        entry_type: 'reversal_adjustment',
        parent_earning_id: orig.id,
        reversal_reason: input.reason,
        reversed_at: new Date().toISOString(),
        metadata: { reversal_source: input.source },
      }),
    });

    await fetch(`${supabaseUrl}/rest/v1/referral_earnings?id=eq.${encodeURIComponent(orig.id)}`, {
      method: 'PATCH',
      headers: restHeaders(),
      body: JSON.stringify({
        status: 'reversed',
        reversal_reason: input.reason,
        reversed_at: new Date().toISOString(),
      }),
    });

    const acct = await readSingle(
      `referral_accounts?user_id=eq.${encodeURIComponent(orig.referrer_id)}&select=available_balance,total_reversed&limit=1`
    );
    if (acct) {
      await fetch(`${supabaseUrl}/rest/v1/referral_accounts?user_id=eq.${encodeURIComponent(orig.referrer_id)}`, {
        method: 'PATCH',
        headers: restHeaders(),
        body: JSON.stringify({
          available_balance: roundCurrencyNaira(Math.max(0, Number(acct.available_balance || 0) - amount)),
          total_reversed: roundCurrencyNaira(Number(acct.total_reversed || 0) + amount),
          updated_at: new Date().toISOString(),
        }),
      });
    }

    return {
      success: true,
      reversed: true,
      payment_reference: cleanRef,
      reversed_amount: amount,
    };
  }

  async function settlePayment(input: {
    reference: string;
    userId: string;
    amountNaira: number;
    gatewayFeeNaira?: number;
    paymentType: string;
    metadata: Record<string, any>;
    source: string;
  }): Promise<PaystackSettlementResult> {
    const gatewayFeeNaira = roundCurrencyNaira(
      typeof input.gatewayFeeNaira === 'number' && Number.isFinite(input.gatewayFeeNaira) && input.gatewayFeeNaira >= 0
        ? Math.min(input.amountNaira, input.gatewayFeeNaira)
        : 0
    );
    const safeMetadata = { ...(input.metadata || {}) };
    delete safeMetadata.paystack_fee_naira;
    safeMetadata.paystack_fee_naira = gatewayFeeNaira;

    // 1. Try atomic Postgres RPC first
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/settle_paystack_payment`, {
      method: 'POST',
      headers: restHeaders(),
      body: JSON.stringify({
        p_reference: input.reference,
        p_user_id: input.userId,
        p_amount_naira: input.amountNaira,
        p_payment_type: input.paymentType,
        p_metadata: safeMetadata,
        p_source: input.source,
      }),
    });

    if (rpcRes.ok) {
      const data: any = await rpcRes.json().catch(() => null);
      if (data && typeof data === 'object') {
        return {
          success: Boolean(data.success),
          already_processed: Boolean(data.already_processed),
          reference: String(data.reference || input.reference),
          payment_type: String(data.payment_type || input.paymentType),
          amount_naira: Number(data.amount_naira ?? input.amountNaira),
          gateway_fee_naira:
            typeof data.gateway_fee_naira === 'number' ? data.gateway_fee_naira : gatewayFeeNaira,
          net_amount_naira:
            typeof data.net_amount_naira === 'number'
              ? data.net_amount_naira
              : roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
          credits_added: typeof data.credits_added === 'number' ? data.credits_added : undefined,
          new_credits: typeof data.new_credits === 'number' ? data.new_credits : undefined,
          wallet_balance:
            data.wallet_balance !== undefined && data.wallet_balance !== null
              ? Number(data.wallet_balance)
              : null,
          is_activated: Boolean(data.is_activated),
          activated: input.paymentType === 'user_activation' ? true : undefined,
          bonus_credits:
            input.paymentType === 'user_activation' && typeof data.credits_added === 'number'
              ? data.credits_added
              : undefined,
          is_verified_business: Boolean(data.is_verified_business),
          referral_commission: data.referral_commission || undefined,
          error: data.error,
        };
      }
    }

    const rpcErrText = await rpcRes.text().catch(() => '');
    const isMissingRpc =
      rpcRes.status === 404 ||
      rpcErrText.includes('PGRST202') ||
      rpcErrText.includes('42883') ||
      rpcErrText.toLowerCase().includes('does not exist') ||
      rpcErrText.toLowerCase().includes('could not find the function');

    if (!isMissingRpc) {
      throw new Error(`Atomic payment settlement failed: ${rpcErrText || rpcRes.status}`);
    }

    // 2. Fallback REST settlement with safe ledger claim + rollback on error
    const verifiedBusiness = await isVerifiedBusiness(input.userId);
    const profile = await findProfile(input.userId, null);
    if (!profile) {
      return {
        success: false,
        reference: input.reference,
        payment_type: input.paymentType,
        amount_naira: input.amountNaira,
        error: 'User not found for payment',
      };
    }

    const existing = await readSingle(
      `processed_payments?reference=eq.${encodeURIComponent(input.reference)}&select=id,payment_type,amount&limit=1`
    );
    if (existing) {
      let walletBalance: number | null = null;
      if (verifiedBusiness) {
        const w = await readSingle(
          `task_wallets?user_id=eq.${encodeURIComponent(input.userId)}&select=balance&limit=1`
        );
        walletBalance = w ? Number(w.balance || 0) : 0;
      }
      return {
        success: true,
        already_processed: true,
        reference: input.reference,
        payment_type: String(existing.payment_type || input.paymentType),
        amount_naira: Number(existing.amount || input.amountNaira),
        new_credits: Number(profile.credits || 0),
        credits_added: 0,
        wallet_balance: walletBalance,
        is_activated: Boolean(profile.is_activated),
        is_verified_business: verifiedBusiness,
      };
    }

    const effectiveType =
      input.paymentType === 'task_wallet_funding' && !verifiedBusiness
        ? 'credit_purchase'
        : input.paymentType;

    const claimRes = await fetch(`${supabaseUrl}/rest/v1/processed_payments`, {
      method: 'POST',
      headers: restHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        reference: input.reference,
        user_id: input.userId,
        amount: input.amountNaira,
        payment_type: effectiveType,
        metadata: {
          ...safeMetadata,
          settlement_source: input.source,
          ...(input.paymentType === 'task_wallet_funding' && !verifiedBusiness
            ? {
                original_type: 'task_wallet_funding',
                fallback_reason: 'unverified_business_converted_to_credits',
              }
            : {}),
        },
      }),
    });

    if (!claimRes.ok) {
      const claimErr = await claimRes.text().catch(() => '');
      if (claimRes.status === 409 || claimErr.includes('23505')) {
        let walletBalance: number | null = null;
        if (verifiedBusiness) {
          const w = await readSingle(
            `task_wallets?user_id=eq.${encodeURIComponent(input.userId)}&select=balance&limit=1`
          );
          walletBalance = w ? Number(w.balance || 0) : 0;
        }
        return {
          success: true,
          already_processed: true,
          reference: input.reference,
          payment_type: effectiveType,
          amount_naira: input.amountNaira,
          new_credits: Number(profile.credits || 0),
          credits_added: 0,
          wallet_balance: walletBalance,
          is_activated: Boolean(profile.is_activated),
          is_verified_business: verifiedBusiness,
        };
      }
      throw new Error(`Failed to record payment ledger: ${claimErr}`);
    }

    try {
      if (effectiveType === 'user_activation') {
        const bonusRaw = await getAppSetting('activation_bonus_credits');
        const bonusCredits = Math.max(0, parseInt(bonusRaw || '200', 10) || 200);
        let newCredits = Number(profile.credits || 0) + bonusCredits;

        const actRpc = await fetch(`${supabaseUrl}/rest/v1/rpc/activate_user_account`, {
          method: 'POST',
          headers: restHeaders(),
          body: JSON.stringify({
            p_user_id: input.userId,
            p_bonus: bonusCredits,
            p_source: input.source,
            p_reference: input.reference,
          }),
        });
        const actData: any = actRpc.ok ? await actRpc.json().catch(() => null) : null;
        if (actData?.success) {
          newCredits = Number(actData.new_credits ?? newCredits);
        } else if (!profile.is_activated) {
          const upd = await fetch(
            `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(input.userId)}`,
            {
              method: 'PATCH',
              headers: restHeaders(),
              body: JSON.stringify({
                is_activated: true,
                activated_at: new Date().toISOString(),
                credits: newCredits,
              }),
            }
          );
          if (!upd.ok) throw new Error('Failed to activate user profile');
        }

        await insertNotification({
          user_id: input.userId,
          title: '🎉 Account Activated! Starter Pack Unlocked',
          message: `Welcome! Your account is now activated and +${bonusCredits.toLocaleString()} GGG Starter Credits have been added from your ₦${input.amountNaira.toLocaleString()} payment.`,
          type: 'activation',
          nav_target: 'tasks',
        });

        const referral_commission = await processReferralCommissionRest({
          reference: input.reference,
          userId: input.userId,
          paymentType: effectiveType,
          amountNaira: input.amountNaira,
          gatewayFeeNaira,
          source: input.source,
        });

        return {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: 'user_activation',
          amount_naira: input.amountNaira,
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
          activated: true,
          is_activated: true,
          bonus_credits: bonusCredits,
          credits_added: bonusCredits,
          new_credits: newCredits,
          is_verified_business: verifiedBusiness,
          referral_commission,
        };
      }

      if (effectiveType === 'task_wallet_funding') {
        const wallet = await readSingle(
          `task_wallets?user_id=eq.${encodeURIComponent(input.userId)}&select=balance,total_funded&limit=1`
        );
        const nextBalance = Number(wallet?.balance || 0) + input.amountNaira;
        const nextFunded = Number(wallet?.total_funded || 0) + input.amountNaira;

        if (wallet) {
          const wUpd = await fetch(
            `${supabaseUrl}/rest/v1/task_wallets?user_id=eq.${encodeURIComponent(input.userId)}`,
            {
              method: 'PATCH',
              headers: restHeaders(),
              body: JSON.stringify({ balance: nextBalance, total_funded: nextFunded }),
            }
          );
          if (!wUpd.ok) throw new Error('Failed to update task wallet');
        } else {
          const wIns = await fetch(`${supabaseUrl}/rest/v1/task_wallets`, {
            method: 'POST',
            headers: restHeaders(),
            body: JSON.stringify({
              user_id: input.userId,
              balance: nextBalance,
              total_funded: nextFunded,
            }),
          });
          if (!wIns.ok) throw new Error('Failed to create verified task wallet');
        }

        await insertNotification({
          user_id: input.userId,
          title: '💼 Syndicate Naira Wallet Credited!',
          message: `₦${input.amountNaira.toLocaleString()} added to your Syndicate Naira Wallet.`,
          type: 'payment',
          nav_target: 'wallet',
        });

        const referral_commission = await processReferralCommissionRest({
          reference: input.reference,
          userId: input.userId,
          paymentType: 'task_wallet_funding',
          amountNaira: input.amountNaira,
          gatewayFeeNaira,
          source: input.source,
        });

        return {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: 'task_wallet_funding',
          amount_naira: input.amountNaira,
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
          new_credits: Number(profile.credits || 0),
          wallet_balance: nextBalance,
          is_activated: Boolean(profile.is_activated),
          is_verified_business: true,
          referral_commission,
        };
      }

      if (effectiveType === 'premium_upgrade' || effectiveType === 'vendor_upgrade') {
        const tier = Math.min(3, Math.max(1, parseInt(String(safeMetadata?.tier || '1'), 10) || 1));
        const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
        const roleRes = await fetch(`${supabaseUrl}/rest/v1/user_roles?on_conflict=user_id,role`, {
          method: 'POST',
          headers: restHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify({
            user_id: input.userId,
            role: 'premium',
            premium_tier: tier,
            premium_expires_at: expiresAt,
          }),
        });
        if (!roleRes.ok) throw new Error('Failed to grant premium tier');

        await insertNotification({
          user_id: input.userId,
          title: '👑 Premium Tier Activated!',
          message: `Your Premium Tier ${tier} plan is now active for 30 days.`,
          type: 'upgrade',
          nav_target: 'premium',
        });

        const referral_commission = await processReferralCommissionRest({
          reference: input.reference,
          userId: input.userId,
          paymentType: effectiveType,
          amountNaira: input.amountNaira,
          gatewayFeeNaira,
          source: input.source,
        });

        return {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: effectiveType,
          amount_naira: input.amountNaira,
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
          new_credits: Number(profile.credits || 0),
          is_activated: Boolean(profile.is_activated),
          is_verified_business: verifiedBusiness,
          referral_commission,
        };
      }

      if (effectiveType === 'co_owner_upgrade') {
        const pctRaw = await getAppSetting('co_owner_percentage');
        const pct = parseFloat(pctRaw || '5') || 5;
        await fetch(`${supabaseUrl}/rest/v1/co_owner_applications?on_conflict=user_id`, {
          method: 'POST',
          headers: restHeaders({ Prefer: 'resolution=ignore-duplicates,return=minimal' }),
          body: JSON.stringify({
            user_id: input.userId,
            bank_name: String(safeMetadata?.bank_name || 'Provided via Checkout'),
            account_number: String(safeMetadata?.account_number || '0000000000'),
            account_name: String(safeMetadata?.account_name || 'GGD Co-Owner Applicant'),
            earning_percentage: pct,
            status: 'pending',
          }),
        });

        await insertNotification({
          user_id: input.userId,
          title: '👑 Co-Owner Application Received!',
          message: `Your Paystack payment of ₦${input.amountNaira.toLocaleString()} has been verified.`,
          type: 'co_owner',
          nav_target: 'upgrade',
        });

        const referral_commission = await processReferralCommissionRest({
          reference: input.reference,
          userId: input.userId,
          paymentType: 'co_owner_upgrade',
          amountNaira: input.amountNaira,
          gatewayFeeNaira,
          source: input.source,
        });

        return {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: 'co_owner_upgrade',
          amount_naira: input.amountNaira,
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
          new_credits: Number(profile.credits || 0),
          is_activated: Boolean(profile.is_activated),
          is_verified_business: verifiedBusiness,
          referral_commission,
        };
      }

      if (['ad_extension', 'ad_purchase', 'banner_ad_purchase', 'campaign_funding'].includes(effectiveType)) {
        const adId = typeof safeMetadata?.ad_id === 'string' ? safeMetadata.ad_id.trim() : '';
        const days = Math.min(90, Math.max(1, parseInt(String(safeMetadata?.days || '7'), 10) || 7));
        if (adId) {
          const adRow = await readSingle(
            `ads?id=eq.${encodeURIComponent(adId)}&user_id=eq.${encodeURIComponent(input.userId)}&select=id,expires_at&limit=1`
          );
          if (adRow) {
            const base =
              adRow.expires_at && new Date(adRow.expires_at).getTime() > Date.now()
                ? new Date(adRow.expires_at).getTime()
                : Date.now();
            const nextExpiry = new Date(base + days * 86400000).toISOString();
            await fetch(
              `${supabaseUrl}/rest/v1/ads?id=eq.${encodeURIComponent(adId)}&user_id=eq.${encodeURIComponent(input.userId)}`,
              {
                method: 'PATCH',
                headers: restHeaders(),
                body: JSON.stringify({ expires_at: nextExpiry, is_active: true }),
              }
            );
          }
        }

        await insertNotification({
          user_id: input.userId,
          title: '📣 Campaign Confirmed!',
          message: `Your advert campaign was confirmed for ${days} days.`,
          type: 'ad',
          nav_target: 'campaigns',
        });

        const referral_commission = await processReferralCommissionRest({
          reference: input.reference,
          userId: input.userId,
          paymentType: effectiveType,
          amountNaira: input.amountNaira,
          gatewayFeeNaira,
          source: input.source,
        });

        return {
          success: true,
          already_processed: false,
          reference: input.reference,
          payment_type: effectiveType,
          amount_naira: input.amountNaira,
          gateway_fee_naira: gatewayFeeNaira,
          net_amount_naira: roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
          new_credits: Number(profile.credits || 0),
          is_activated: Boolean(profile.is_activated),
          is_verified_business: verifiedBusiness,
          referral_commission,
        };
      }

      // Default: credit_purchase
      const rateRaw = await getAppSetting('credit_exchange_rate');
      const parsedRate = parseFloat(rateRaw || '0.48');
      const rate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 0.48;
      const creditsToAdd = Math.max(1, Math.floor(input.amountNaira / rate));
      const newCredits = Number(profile.credits || 0) + creditsToAdd;

      const updProf = await fetch(
        `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(input.userId)}`,
        {
          method: 'PATCH',
          headers: restHeaders(),
          body: JSON.stringify({ credits: newCredits }),
        }
      );
      if (!updProf.ok) throw new Error('Failed to credit GGG Credits');

      await insertNotification({
        user_id: input.userId,
        title: '💰 GGG Credits Added!',
        message: `${creditsToAdd} GGG credits added from ₦${input.amountNaira.toLocaleString()} payment.`,
        type: 'payment',
        nav_target: 'wallet',
      });

      const referral_commission = await processReferralCommissionRest({
        reference: input.reference,
        userId: input.userId,
        paymentType: 'credit_purchase',
        amountNaira: input.amountNaira,
        gatewayFeeNaira,
        source: input.source,
      });

      return {
        success: true,
        already_processed: false,
        reference: input.reference,
        payment_type: 'credit_purchase',
        amount_naira: input.amountNaira,
        gateway_fee_naira: gatewayFeeNaira,
        net_amount_naira: roundCurrencyNaira(Math.max(0, input.amountNaira - gatewayFeeNaira)),
        credits_added: creditsToAdd,
        new_credits: newCredits,
        is_activated: Boolean(profile.is_activated),
        is_verified_business: verifiedBusiness,
        referral_commission,
      };
    } catch (err) {
      await fetch(
        `${supabaseUrl}/rest/v1/processed_payments?reference=eq.${encodeURIComponent(input.reference)}`,
        {
          method: 'DELETE',
          headers: restHeaders(),
        }
      ).catch(() => {});
      throw err;
    }
  }

  async function completeWithdrawal(input: {
    reference: string;
    transferCode: string | null;
    status: 'completed' | 'failed';
    reason: string | null;
  }) {
    const resp = await fetch(`${supabaseUrl}/rest/v1/rpc/complete_paystack_withdrawal`, {
      method: 'POST',
      headers: restHeaders(),
      body: JSON.stringify({
        p_reference: input.reference,
        p_transfer_code: input.transferCode,
        p_status: input.status,
        p_reason: input.reason,
      }),
    });
    return resp.json().catch(() => null);
  }

  return {
    isVerifiedBusiness,
    findProfile,
    settlePayment,
    reverseReferralCommission,
    completeWithdrawal,
  };
}
