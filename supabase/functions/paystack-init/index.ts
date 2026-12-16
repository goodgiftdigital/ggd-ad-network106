import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  isUserVerifiedBusiness,
  normalizePaymentType,
  parsePaystackMetadata,
  resolvePaystackSecretKey,
} from '../_shared/paystackSettlement.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization') || ''
    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Missing session token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: userRes, error: userErr } = await userClient.auth.getUser()
    if (userErr || !userRes.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    const body = await req.json()
    const { amount, email, type } = body || {}
    const metadata = parsePaystackMetadata(body?.metadata)
    const numericAmount = Number(amount)
    const targetEmail = (userRes.user.email || email || '').trim()

    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !targetEmail) {
      return new Response(JSON.stringify({ error: 'Positive amount and valid email required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const safeType = normalizePaymentType(type, metadata)

    // Strict wallet isolation: ordinary / unverified accounts may NEVER initialize Naira Wallet funding
    if (safeType === 'task_wallet_funding') {
      const verifiedBusiness = await isUserVerifiedBusiness(supabase, userRes.user.id)
      if (!verifiedBusiness) {
        return new Response(
          JSON.stringify({
            error:
              'Only verified businesses can fund the Syndicate Naira Wallet. Use GGG Credits Top Up instead.',
          }),
          {
            status: 403,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }
    }

    const paystackKey = await resolvePaystackSecretKey(supabase)
    if (!paystackKey) {
      return new Response(JSON.stringify({ error: 'Paystack not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const reference = `ggd_${safeType}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
    const callbackUrl = metadata?.callback_url || 'https://ggd-ad-network.lovable.app'

    const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(numericAmount * 100), // Paystack uses kobo
        email: targetEmail,
        currency: 'NGN',
        reference,
        callback_url: callbackUrl,
        metadata: {
          ...metadata,
          type: safeType,
          user_id: userRes.user.id,
          custom_fields: [
            { display_name: 'Payment Type', variable_name: 'type', value: safeType },
          ],
        },
      }),
    })

    const paystackData = await paystackRes.json()

    if (!paystackData.status) {
      return new Response(JSON.stringify({ error: paystackData.message || 'Paystack error' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(
      JSON.stringify({
        authorization_url: paystackData.data.authorization_url,
        reference: paystackData.data.reference,
        access_code: paystackData.data.access_code,
        type: safeType,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
