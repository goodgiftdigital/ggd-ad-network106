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
  credits_added?: number
  new_credits?: number
  wallet_balance?: number | null
  is_activated?: boolean
  activated?: boolean
  bonus_credits?: number
  is_verified_business?: boolean
  error?: string
}

export async function settlePaystackTransaction(
  supabase: any,
  input: SettlementInput
): Promise<SettlementResult> {
  const reference = String(input.reference || '').trim()
  const paymentType = normalizePaymentType(input.paymentType, input.metadata)
  const amountNaira = Number(input.amountNaira)

  if (!reference || !input.userId || !Number.isFinite(amountNaira) || amountNaira <= 0) {
    return {
      success: false,
      reference,
      payment_type: paymentType,
      amount_naira: amountNaira || 0,
      error: 'Invalid settlement parameters',
    }
  }

  // 1. Primary path: atomic Postgres RPC (locks profile row + unique processed_payments claim in one txn)
  const { data: rpcData, error: rpcErr } = await supabase.rpc('settle_paystack_payment', {
    p_reference: reference,
    p_user_id: input.userId,
    p_amount_naira: amountNaira,
    p_payment_type: paymentType,
    p_metadata: input.metadata || {},
    p_source: input.source,
  })

  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    return {
      success: Boolean(rpcData.success),
      already_processed: Boolean(rpcData.already_processed),
      reference: String(rpcData.reference || reference),
      payment_type: String(rpcData.payment_type || paymentType),
      amount_naira: Number(rpcData.amount_naira ?? amountNaira),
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
      }
    }

    if (effectiveType === 'premium_upgrade' || effectiveType === 'vendor_upgrade') {
      const tier = Math.min(3, Math.max(1, parseInt(String(input.metadata?.tier || '1'), 10) || 1))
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

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: effectiveType,
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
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
            bank_name: String(input.metadata?.bank_name || 'Provided via Checkout'),
            account_number: String(input.metadata?.account_number || '0000000000'),
            account_name: String(input.metadata?.account_name || 'GGD Co-Owner Applicant'),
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

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: 'co_owner_upgrade',
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
      }
    }

    if (effectiveType === 'ad_extension') {
      const adId = typeof input.metadata?.ad_id === 'string' ? input.metadata.ad_id.trim() : ''
      const days = Math.min(90, Math.max(1, parseInt(String(input.metadata?.days || '7'), 10) || 7))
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
        message: `Your advert campaign was extended by ${days} days.`,
        type: 'ad',
        nav_target: 'campaigns',
      })

      return {
        success: true,
        already_processed: false,
        reference,
        payment_type: 'ad_extension',
        amount_naira: amountNaira,
        new_credits: Number(profile.credits || 0),
        is_activated: Boolean(profile.is_activated),
        is_verified_business: isVerified,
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
    }
  } catch (err) {
    // Release ledger claim if settlement update threw so retries are never blocked
    await supabase.from('processed_payments').delete().eq('reference', reference)
    throw err
  }
}
