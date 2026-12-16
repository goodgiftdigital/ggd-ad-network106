export function sanitizeSecret(val?: string | null): string | null {
  if (!val || typeof val !== 'string') return null
  const clean = val.trim().replace(/^["']|["']$/g, '').trim()
  return clean.length >= 10 ? clean : null
}

export async function resolvePaystackSecretKey(supabase: any): Promise<string | null> {
  try {
    const { data: settings } = await supabase
      .from('app_settings')
      .select('key, value')
      .in('key', [
        'paystack_secret_key',
        'paystack_live_secret_key',
        'paystack_key',
        'paystack_test_secret_key',
      ])

    if (Array.isArray(settings)) {
      const priority = [
        'paystack_secret_key',
        'paystack_live_secret_key',
        'paystack_key',
        'paystack_test_secret_key',
      ]
      for (const k of priority) {
        const match = settings.find((row: any) => row?.key === k)
        const clean = sanitizeSecret(match?.value)
        if (clean) return clean
      }
    }
  } catch (err) {
    console.warn('resolvePaystackSecretKey app_settings fallback note:', err)
  }

  return (
    sanitizeSecret(Deno.env.get('PAYSTACK_LIVE_SECRET_KEY')) ||
    sanitizeSecret(Deno.env.get('PAYSTACK_SECRET_KEY')) ||
    sanitizeSecret(Deno.env.get('PAYSTACK_TEST_SECRET_KEY'))
  )
}

export function parsePaystackMetadata(rawMeta: unknown): Record<string, any> {
  if (!rawMeta) return {}
  if (typeof rawMeta === 'string') {
    try {
      const parsed = JSON.parse(rawMeta)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  if (typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
    return rawMeta as Record<string, any>
  }
  return {}
}

export function extractPaystackGatewayFeeNaira(paystackTxData: any): number {
  const rawFeesKobo = paystackTxData?.fees
  if (typeof rawFeesKobo === 'number' && Number.isFinite(rawFeesKobo) && rawFeesKobo >= 0) {
    return Math.round((rawFeesKobo / 100) * 100) / 100
  }
  return 0
}

export function normalizePaymentType(rawType?: unknown, metadata?: Record<string, any>): string {
  const candidate = String(rawType || metadata?.type || 'credit_purchase')
    .trim()
    .toLowerCase()
  return candidate || 'credit_purchase'
}

export async function isUserVerifiedBusiness(supabase: any, userId: string): Promise<boolean> {
  if (!userId) return false
  try {
    const [profRes, bpRes, verifRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('is_verified, verification_status')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('business_profiles')
        .select('is_verified, verification_status')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('business_verifications')
        .select('verified_badge_granted, status')
        .eq('user_id', userId)
        .maybeSingle(),
    ])

    const p = profRes?.data
    const bp = bpRes?.data
    const bv = verifRes?.data

    return Boolean(
      p?.is_verified === true ||
      String(p?.verification_status || '').toUpperCase() === 'VERIFIED' ||
      bp?.is_verified === true ||
      String(bp?.verification_status || '').toUpperCase() === 'VERIFIED' ||
      bv?.verified_badge_granted === true ||
      String(bv?.status || '').toUpperCase() === 'VERIFIED'
    )
  } catch (err) {
    console.warn('isUserVerifiedBusiness check note:', err)
    return false
  }
}

function constantTimeEqualHex(aHex: string, bHex: string): boolean {
  const a = aHex.trim().toLowerCase()
  const b = bHex.trim().toLowerCase()
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

export async function verifyPaystackSignature(
  rawBody: string,
  signature: string | null,
  secretKey: string
): Promise<boolean> {
  if (!signature || !secretKey) return false
  try {
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secretKey),
      { name: 'HMAC', hash: 'SHA-512' },
      false,
      ['sign']
    )
    const signatureBuffer = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(rawBody)
    )
    const hashArray = Array.from(new Uint8Array(signatureBuffer))
    const calculatedSignature = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
    return constantTimeEqualHex(calculatedSignature, signature)
  } catch (err) {
    console.error('Signature verification error:', err)
    return false
  }
}

export async function findProfileForPayment(
  supabase: any,
  metadataUserId?: string | null,
  email?: string | null
): Promise<{ user_id: string; credits: number; is_activated?: boolean } | null> {
  if (metadataUserId) {
    const { data: byId } = await supabase
      .from('profiles')
      .select('user_id, credits, is_activated')
      .eq('user_id', metadataUserId)
      .maybeSingle()
    if (byId) return byId
  }

  if (email) {
    const { data: byEmail } = await supabase
      .from('profiles')
      .select('user_id, credits, is_activated')
      .ilike('email', email.trim())
      .maybeSingle()
    if (byEmail) return byEmail
  }

  return null
}

export interface SettlementInput {
  reference: string
  userId: string
  amountNaira: number
  gatewayFeeNaira?: number
  paymentType: string
  metadata: Record<string, any>
  source: string
}

export interface SettlementResult {
  success: boolean
  already_processed?: boolean
  reference: string
  payment_type: string
  amount_naira: number
  gateway_fee_naira?: number
  net_amount_naira?: number
  credits_added?: number
  new_credits?: number
  wallet_balance?: number | null
  is_activated?: boolean
  activated?: boolean
  bonus_credits?: number
  is_verified_business?: boolean
  referral_commission?: Record<string, any>
  error?: string
}

const DEFAULT_CATEGORIES: Record<string, boolean> = {
  naira_wallet_funding: true,
  advertising_purchases: true,
  account_activation: true,
  subscriptions_plans: true,
  other_paid_services: false,
}

function mapPaymentTypeToReferralCategory(paymentType: string): string | null {
  const t = String(paymentType || '').trim().toLowerCase()
  if (t === 'task_wallet_funding' || t === 'naira_wallet_funding') return 'naira_wallet_funding'
  if (['ad_extension', 'ad_purchase', 'advertising_purchase', 'banner_ad', 'banner_ad_purchase', 'campaign_funding', 'campaign_payment'].includes(t)) {
    return 'advertising_purchases'
  }
  if (t === 'user_activation' || t === 'account_activation') return 'account_activation'
  if (['premium_upgrade', 'vendor_upgrade', 'co_owner_upgrade', 'subscription', 'paid_plan'].includes(t)) {
    return 'subscriptions_plans'
  }
  if (['credit_purchase', 'digital_product', 'jingle_purchase', 'other_paid_service'].includes(t)) {
    return 'other_paid_services'
  }
  return null
}

async function processReferralCommissionFallback(
  supabase: any,
  input: {
    reference: string
    userId: string
    paymentType: string
    amountNaira: number
    gatewayFeeNaira: number
    metadata: Record<string, any>
    source: string
  }
): Promise<Record<string, any>> {
  try {
    // Prefer DB RPC if it exists independently
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('process_referral_commission', {
      p_payment_reference: input.reference,
      p_paying_user_id: input.userId,
      p_payment_type: input.paymentType,
      p_gross_amount_naira: input.amountNaira,
      p_gateway_fee_naira: input.gatewayFeeNaira,
      p_metadata: input.metadata || {},
      p_source: input.source,
    })
    if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
      return rpcRes
    }
  } catch {
    // Fallback below
  }

  const category = mapPaymentTypeToReferralCategory(input.paymentType)
  if (!category) return { awarded: false, reason: 'non_qualifying_transaction' }

  const { data: existingComm } = await supabase
    .from('referral_earnings')
    .select('id, commission_amount, status')
    .eq('payment_reference', input.reference)
    .eq('entry_type', 'commission')
    .maybeSingle()

  if (existingComm) {
    return { awarded: false, already_processed: true, earning_id: existingComm.id }
  }

  const { data: settingsRows } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', ['referral_commissions_enabled', 'referral_percentage', 'referral_qualifying_categories'])

  const map: Record<string, string> = {}
  for (const r of settingsRows || []) {
    if (r?.key) map[r.key] = String(r.value ?? '')
  }

  if (['false', '0', 'no', 'off'].includes(String(map.referral_commissions_enabled ?? 'true').toLowerCase())) {
    return { awarded: false, reason: 'referral_commissions_disabled' }
  }

  let cats = { ...DEFAULT_CATEGORIES }
  if (map.referral_qualifying_categories) {
    try {
      cats = { ...cats, ...JSON.parse(map.referral_qualifying_categories) }
    } catch {
      // keep defaults
    }
  }
  if (!cats[category]) {
    return { awarded: false, reason: 'category_disabled', payment_category: category }
  }

  const pct = Math.min(100, Math.max(0, parseFloat(map.referral_percentage || '0') || 0))
  if (pct <= 0) return { awarded: false, reason: 'zero_referral_percentage' }

  const { data: payer } = await supabase
    .from('profiles')
    .select('user_id, referred_by_user_id, referred_by')
    .eq('user_id', input.userId)
    .maybeSingle()

  let referrerId: string | null = payer?.referred_by_user_id || null
  if (!referrerId && payer?.referred_by) {
    const { data: sp } = await supabase
      .from('profiles')
      .select('user_id')
      .ilike('referral_code', String(payer.referred_by).trim())
      .neq('user_id', input.userId)
      .maybeSingle()
    referrerId = sp?.user_id || null
  }

  if (!referrerId || referrerId === input.userId) {
    return { awarded: false, reason: 'no_direct_referrer' }
  }

  const gross = Math.round(input.amountNaira * 100) / 100
  const fee = Math.min(gross, Math.max(0, Math.round(input.gatewayFeeNaira * 100) / 100))
  const net = Math.max(0, Math.round((gross - fee) * 100) / 100)
  const commission = Math.round(((net * pct) / 100) * 100) / 100
  if (net <= 0 || commission <= 0) {
    return { awarded: false, reason: 'zero_net_or_commission' }
  }

  const { data: inserted, error: insErr } = await supabase
    .from('referral_earnings')
    .insert({
      referrer_id: referrerId,
      referred_user_id: input.userId,
      source: category,
      source_amount: net,
      credits_earned: 0,
      payment_reference: input.reference,
      payment_category: category,
      payment_type: input.paymentType,
      gross_amount: gross,
      gateway_fee: fee,
      net_amount: net,
      commission_percentage: pct,
      commission_amount: commission,
      status: 'completed',
      entry_type: 'commission',
      metadata: { commission_source: input.source },
    })
    .select('id')
    .single()

  if (insErr) {
    if (insErr.code === '23505') return { awarded: false, already_processed: true }
    return { awarded: false, reason: insErr.message }
  }

  const { data: acct } = await supabase
    .from('referral_accounts')
    .select('available_balance, total_earned')
    .eq('user_id', referrerId)
    .maybeSingle()

  if (acct) {
    await supabase
      .from('referral_accounts')
      .update({
        available_balance: Math.round((Number(acct.available_balance || 0) + commission) * 100) / 100,
        total_earned: Math.round((Number(acct.total_earned || 0) + commission) * 100) / 100,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', referrerId)
  } else {
    await supabase.from('referral_accounts').insert({
      user_id: referrerId,
      available_balance: commission,
      pending_balance: 0,
      total_earned: commission,
      total_reversed: 0,
    })
  }

  await supabase.from('notifications').insert({
    user_id: referrerId,
    title: '🤝 Referral Commission Earned!',
    message: `You earned ₦${commission.toLocaleString()} (${pct}% of ₦${net.toLocaleString()} net) from a direct referral payment.`,
    type: 'referral',
    nav_target: 'referrals',
  })

  return {
    awarded: true,
    earning_id: inserted?.id,
    referrer_id: referrerId,
    commission_amount: commission,
    net_amount: net,
    gateway_fee: fee,
    payment_category: category,
  }
}

export async function reverseReferralCommission(
  supabase: any,
  input: { paymentReference: string; reason: string; source: string }
): Promise<Record<string, any>> {
  const cleanRef = String(input.paymentReference || '').trim()
  if (!cleanRef) return { success: false, error: 'Payment reference required' }

  const { data: rpcRes, error: rpcErr } = await supabase.rpc('reverse_referral_commission', {
    p_payment_reference: cleanRef,
    p_reason: input.reason || 'Original payment refunded or reversed',
    p_source: input.source || 'paystack_refund',
  })

  if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
    return rpcRes
  }

  // Fallback if RPC is missing
  const { data: orig } = await supabase
    .from('referral_earnings')
    .select('*')
    .eq('payment_reference', cleanRef)
    .eq('entry_type', 'commission')
    .maybeSingle()

  if (!orig) return { success: true, reversed: false, reason: 'no_commission_for_reference' }
  if (orig.status === 'reversed') return { success: true, reversed: false, already_reversed: true }

  const amount = Math.max(0, Number(orig.commission_amount || 0))
  await supabase.from('referral_earnings').insert({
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
  })

  await supabase
    .from('referral_earnings')
    .update({ status: 'reversed', reversal_reason: input.reason, reversed_at: new Date().toISOString() })
    .eq('id', orig.id)

  const { data: acct } = await supabase
    .from('referral_accounts')
    .select('available_balance, total_reversed')
    .eq('user_id', orig.referrer_id)
    .maybeSingle()

  if (acct) {
    await supabase
      .from('referral_accounts')
      .update({
        available_balance: Math.max(0, Math.round((Number(acct.available_balance || 0) - amount) * 100) / 100),
        total_reversed: Math.round((Number(acct.total_reversed || 0) + amount) * 100) / 100,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', orig.referrer_id)
  }

  return { success: true, reversed: true, payment_reference: cleanRef, reversed_amount: amount }
}

export async function settlePaystackTransaction(
  supabase: any,
  input: SettlementInput
): Promise<SettlementResult> {
  const reference = String(input.reference || '').trim()
  const paymentType = normalizePaymentType(input.paymentType, input.metadata)
  const amountNaira = Number(input.amountNaira)
  const gatewayFeeNaira =
    typeof input.gatewayFeeNaira === 'number' && Number.isFinite(input.gatewayFeeNaira) && input.gatewayFeeNaira >= 0
      ? Math.min(amountNaira, Math.round(input.gatewayFeeNaira * 100) / 100)
      : 0

  // Strip any client-supplied fee key and inject strictly verified server fee
  const safeMetadata = { ...(input.metadata || {}) }
  delete safeMetadata.paystack_fee_naira
  safeMetadata.paystack_fee_naira = gatewayFeeNaira

  if (!reference || !input.userId || !Number.isFinite(amountNaira) || amountNaira <= 0) {
    return {
      success: false,
      reference,
      payment_type: paymentType,
      amount_naira: amountNaira || 0,
      error: 'Invalid settlement parameters',
    }
  }

  // 1. Primary path: atomic Postgres RPC (locks profile row + unique processed_payments claim + referral commission in one txn)
  const { data: rpcData, error: rpcErr } = await supabase.rpc('settle_paystack_payment', {
    p_reference: reference,
    p_user_id: input.userId,
    p_amount_naira: amountNaira,
    p_payment_type: paymentType,
    p_metadata: safeMetadata,
    p_source: input.source,
  })

  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    return {
      success: Boolean(rpcData.success),
      already_processed: Boolean(rpcData.already_processed),
      reference: String(rpcData.reference || reference),
      payment_type: String(rpcData.payment_type || paymentType),
      amount_naira: Number(rpcData.amount_naira ?? amountNaira),
      gateway_fee_naira:
        typeof rpcData.gateway_fee_naira === 'number' ? rpcData.gateway_fee_naira : gatewayFeeNaira,
      net_amount_naira:
        typeof rpcData.net_amount_naira === 'number'
          ? rpcData.net_amount_naira
          : Math.max(0, Math.round((amountNaira - gatewayFeeNaira) * 100) / 100),
      credits_added: typeof rpcData.credits_added === 'number' ? rpcData.credits_added : undefined,
      new_credits: typeof rpcData.new_credits === 'number' ? rpcData.new_credits : undefined,
      wallet_balance:
        rpcData.wallet_balance !== undefined && rpcData.wallet_balance !== null
          ? Number(rpcData.wallet_balance)
          : null,
      is_activated: Boolean(rpcData.is_activated),
      activated: paymentType === 'user_activation' ? true : undefined,
      bonus_credits:
        paymentType === 'user_activation' && typeof rpcData.credits_added === 'number'
          ? rpcData.credits_added
          : undefined,
      is_verified_business: Boolean(rpcData.is_verified_business),
      referral_commission: rpcData.referral_commission || undefined,
      error: rpcData.error,
    }
  }

  // Only fall back when the RPC function does not exist yet on remote Postgres
  const rpcCode = String((rpcErr as any)?.code || '')
  const rpcMsg = String((rpcErr as any)?.message || '').toLowerCase()
  const isMissingRpc =
    rpcCode === 'PGRST202' ||
    rpcCode === '42883' ||
    rpcMsg.includes('does not exist') ||
    rpcMsg.includes('could not find the function')

  if (rpcErr && !isMissingRpc) {
    throw new Error(`Atomic payment settlement failed: ${rpcErr.message}`)
  }

  // 2. Fallback settlement path when migration has not yet been pushed
  const isVerified = await isUserVerifiedBusiness(supabase, input.userId)
  const { data: profile } = await supabase
    .from('profiles')
    .select('user_id, credits, is_activated')
    .eq('user_id', input.userId)
    .maybeSingle()

  if (!profile) {
    return {
      success: false,
      reference,
      payment_type: paymentType,
      amount_naira: amountNaira,
      error: 'User not found for payment',
    }
  }

  const { data: existingPayment } = await supabase
    .from('processed_payments')
    .select('id, payment_type, amount')
    .eq('reference', reference)
    .maybeSingle()

  if (existingPayment) {
    let walletBalance: number | null = null
    if (isVerified) {
      const { data: w } = await supabase
        .from('task_wallets')
        .select('balance')
        .eq('user_id', input.userId)
        .maybeSingle()
      walletBalance = w ? Number(w.balance || 0) : 0
    }
    return {
      success: true,
      already_processed: true,
      reference,
      payment_type: String(existingPayment.payment_type || paymentType),
      amount_naira: Number(existingPayment.amount || amountNaira),
      new_credits: Number(profile.credits || 0),
      credits_added: 0,
      wallet_balance: walletBalance,
      is_activated: Boolean(profile.is_activated),
      is_verified_business: isVerified,
    }
  }

  // Claim reference before crediting; roll back claim if balance update fails
  const effectiveType =
    paymentType === 'task_wallet_funding' && !isVerified ? 'credit_purchase' : paymentType

  const { error: ledgerErr } = await supabase.from('processed_payments').insert({
    reference,
    user_id: input.userId,
    amount: amountNaira,
    payment_type: effectiveType,
    metadata: {
      ...(input.metadata || {}),
      settlement_source: input.source,
      ...(paymentType === 'task_wallet_funding' && !isVerified
        ? { original_type: 'task_wallet_funding', fallback_reason: 'unverified_business_converted_to_credits' }
        : {}),
    },
  })

  if (ledgerErr) {
    if (ledgerErr.code === '23505') {
      let walletBalance: number | null = null
      if (isVerified) {
        const { data: w } = await supabase
          .from('task_wallets')
          .select('balance')
          .eq('user_id', input.userId)
          .maybeSingle()
        walletBalance = w ? Number(w.balance || 0) : 0
      }
      return {
        success: true,
        already_processed: true,
        reference,
        payment_type: effectiveType,
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        credits_added: 0,
        wallet_balance: walletBalance,
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
      }
    }
    throw new Error(`Failed to record payment ledger: ${ledgerErr.message}`)
  }

  try {
    if (effectiveType === 'user_activation') {
      const { data: bonusSetting } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'activation_bonus_credits')
        .maybeSingle()

      const bonusCredits = Math.max(0, parseInt(bonusSetting?.value || '200', 10) || 200)
      let newCredits = Number(profile.credits || 0) + bonusCredits

      const { data: actRes, error: actErr } = await supabase.rpc('activate_user_account', {
        p_user_id: input.userId,
        p_bonus: bonusCredits,
        p_source: input.source,
        p_reference: reference,
      })

      if (!actErr && actRes?.success) {
        newCredits = Number(actRes.new_credits ?? newCredits)
      } else if (!profile.is_activated) {
        const { error: updErr } = await supabase
          .from('profiles')
          .update({
            is_activated: true,
            activated_at: new Date().toISOString(),
            credits: newCredits,
          })
          .eq('user_id', input.userId)
        if (updErr) throw updErr
      }

      await supabase.from('notifications').insert({
        user_id: input.userId,
        title: '🎉 Account Activated! Starter Pack Unlocked',
        message: `Welcome! Your account is now activated and +${bonusCredits.toLocaleString()} GGG Starter Credits have been added from your ₦${amountNaira.toLocaleString()} payment.`,
        type: 'activation',
        nav_target: 'tasks',
      })

      const refComm = await processReferralCommissionFallback(supabase, {
        reference,
        userId: input.userId,
        paymentType: effectiveType,
        amountNaira,
        gatewayFeeNaira,
        metadata: safeMetadata,
        source: input.source,
      })

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: 'user_activation',
        amount_naira: amountNaira,
        activated: true,
        is_activated: true,
        bonus_credits: bonusCredits,
        credits_added: bonusCredits,
        new_credits: newCredits,
        is_verified_business: isVerified,
        referral_commission: refComm,
      }
    }

    if (effectiveType === 'task_wallet_funding') {
      const { data: wallet } = await supabase
        .from('task_wallets')
        .select('balance, total_funded')
        .eq('user_id', input.userId)
        .maybeSingle()

      const nextBalance = Number(wallet?.balance || 0) + amountNaira
      const nextFunded = Number(wallet?.total_funded || 0) + amountNaira

      if (wallet) {
        const { error: wErr } = await supabase
          .from('task_wallets')
          .update({ balance: nextBalance, total_funded: nextFunded })
          .eq('user_id', input.userId)
        if (wErr) throw wErr
      } else {
        const { error: wErr } = await supabase
          .from('task_wallets')
          .insert({ user_id: input.userId, balance: nextBalance, total_funded: nextFunded })
        if (wErr) throw wErr
      }

      await supabase.from('notifications').insert({
        user_id: input.userId,
        title: '💼 Syndicate Naira Wallet Credited!',
        message: `₦${amountNaira.toLocaleString()} added to your Syndicate Naira Wallet.`,
        type: 'payment',
        nav_target: 'wallet',
      })

      const refComm = await processReferralCommissionFallback(supabase, {
        reference,
        userId: input.userId,
        paymentType: 'task_wallet_funding',
        amountNaira,
        gatewayFeeNaira,
        metadata: safeMetadata,
        source: input.source,
      })

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: 'task_wallet_funding',
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        wallet_balance: nextBalance,
        is_activated: Boolean(profile.is_activated),
        is_verified_business: true,
        referral_commission: refComm,
      }
    }

    if (effectiveType === 'premium_upgrade' || effectiveType === 'vendor_upgrade') {
      const tier = Math.min(3, Math.max(1, parseInt(String(safeMetadata?.tier || '1'), 10) || 1))
      const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString()

      const { error: roleErr } = await supabase
        .from('user_roles')
        .upsert(
          { user_id: input.userId, role: 'premium', premium_tier: tier, premium_expires_at: expiresAt },
          { onConflict: 'user_id,role' }
        )
      if (roleErr) throw roleErr

      await supabase.from('notifications').insert({
        user_id: input.userId,
        title: '👑 Premium Tier Activated!',
        message: `Your Premium Tier ${tier} plan is now active for 30 days.`,
        type: 'upgrade',
        nav_target: 'premium',
      })

      const refComm = await processReferralCommissionFallback(supabase, {
        reference,
        userId: input.userId,
        paymentType: effectiveType,
        amountNaira,
        gatewayFeeNaira,
        metadata: safeMetadata,
        source: input.source,
      })

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: effectiveType,
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
        referral_commission: refComm,
      }
    }

    if (effectiveType === 'co_owner_upgrade') {
      const { data: pctSetting } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'co_owner_percentage')
        .maybeSingle()
      const pct = parseFloat(pctSetting?.value || '5') || 5

      await supabase
        .from('co_owner_applications')
        .upsert(
          {
            user_id: input.userId,
            bank_name: String(safeMetadata?.bank_name || 'Provided via Checkout'),
            account_number: String(safeMetadata?.account_number || '0000000000'),
            account_name: String(safeMetadata?.account_name || 'GGD Co-Owner Applicant'),
            earning_percentage: pct,
            status: 'pending',
          },
          { onConflict: 'user_id', ignoreDuplicates: true }
        )

      await supabase.from('notifications').insert({
        user_id: input.userId,
        title: '👑 Co-Owner Application Received!',
        message: `Your Paystack payment of ₦${amountNaira.toLocaleString()} has been verified and your Co-Owner application is pending review.`,
        type: 'co_owner',
        nav_target: 'upgrade',
      })

      const refComm = await processReferralCommissionFallback(supabase, {
        reference,
        userId: input.userId,
        paymentType: 'co_owner_upgrade',
        amountNaira,
        gatewayFeeNaira,
        metadata: safeMetadata,
        source: input.source,
      })

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: 'co_owner_upgrade',
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
        referral_commission: refComm,
      }
    }

    if (['ad_extension', 'ad_purchase', 'banner_ad_purchase', 'campaign_funding'].includes(effectiveType)) {
      const adId = typeof safeMetadata?.ad_id === 'string' ? safeMetadata.ad_id.trim() : ''
      const days = Math.min(90, Math.max(1, parseInt(String(safeMetadata?.days || '7'), 10) || 7))
      if (adId) {
        const { data: adRow } = await supabase
          .from('ads')
          .select('id, expires_at')
          .eq('id', adId)
          .eq('user_id', input.userId)
          .maybeSingle()

        if (adRow) {
          const baseTime =
            adRow.expires_at && new Date(adRow.expires_at).getTime() > Date.now()
              ? new Date(adRow.expires_at).getTime()
              : Date.now()
          const nextExpiry = new Date(baseTime + days * 86400000).toISOString()
          const { error: adErr } = await supabase
            .from('ads')
            .update({ expires_at: nextExpiry, is_active: true })
            .eq('id', adId)
            .eq('user_id', input.userId)
          if (adErr) throw adErr
        }
      }

      await supabase.from('notifications').insert({
        user_id: input.userId,
        title: '📣 Campaign Extended!',
        message: `Your advert campaign was confirmed for ${days} days.`,
        type: 'ad',
        nav_target: 'campaigns',
      })

      const refComm = await processReferralCommissionFallback(supabase, {
        reference,
        userId: input.userId,
        paymentType: effectiveType,
        amountNaira,
        gatewayFeeNaira,
        metadata: safeMetadata,
        source: input.source,
      })

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: effectiveType,
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
        referral_commission: refComm,
      }
    }

    // Default / credit_purchase
    const { data: rateSetting } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'credit_exchange_rate')
      .maybeSingle()

    const parsedRate = parseFloat(rateSetting?.value || '0.48')
    const rate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 0.48
    const creditsToAdd = Math.max(1, Math.floor(amountNaira / rate))
    const newCredits = Number(profile.credits || 0) + creditsToAdd

    const { error: profErr } = await supabase
      .from('profiles')
      .update({ credits: newCredits })
      .eq('user_id', input.userId)

    if (profErr) throw profErr

    await supabase.from('notifications').insert({
      user_id: input.userId,
      title: '💰 GGG Credits Added!',
      message: `${creditsToAdd} GGG credits added from ₦${amountNaira.toLocaleString()} payment.`,
      type: 'payment',
      nav_target: 'wallet',
    })

    const refComm = await processReferralCommissionFallback(supabase, {
      reference,
      userId: input.userId,
      paymentType: 'credit_purchase',
      amountNaira,
      gatewayFeeNaira,
      metadata: safeMetadata,
      source: input.source,
    })

    return {
      success: true,
      already_processed: false,
      reference,
      payment_type: 'credit_purchase',
      amount_naira: amountNaira,
      credits_added: creditsToAdd,
      new_credits: newCredits,
      is_activated: Boolean(profile.is_activated),
      is_verified_business: isVerified,
      referral_commission: refComm,
    }
  } catch (err) {
    // Release ledger claim if settlement update threw so retries are never blocked
    await supabase.from('processed_payments').delete().eq('reference', reference)
    throw err
  }
}
