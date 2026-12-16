import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  extractPaystackGatewayFeeNaira,
  findProfileForPayment,
  normalizePaymentType,
  parsePaystackMetadata,
  resolvePaystackSecretKey,
  settlePaystackTransaction,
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
    const { data: callerRes, error: callerErr } = await userClient.auth.getUser()
    if (callerErr || !callerRes.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { reference } = await req.json()
    const cleanRef = String(reference || '').trim()

    if (!cleanRef) {
      return new Response(JSON.stringify({ error: 'Reference required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const paystackKey = await resolvePaystackSecretKey(supabase)
    if (!paystackKey) {
      return new Response(JSON.stringify({ error: 'Paystack not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanRef)}`,
      {
        headers: { Authorization: `Bearer ${paystackKey}` },
      }
    )

    const verifyData = await verifyRes.json()

    if (!verifyData.status || verifyData.data?.status !== 'success') {
      return new Response(
        JSON.stringify({
          success: false,
          status: verifyData.data?.status || 'pending',
          message: 'Payment not verified yet',
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const txData = verifyData.data
    const metadata = parsePaystackMetadata(txData.metadata)
    const paymentType = normalizePaymentType(metadata?.type, metadata)
    const email = txData.customer?.email || null
    const currency = String(txData.currency || 'NGN').toUpperCase()
    const amountNaira = Number(txData.amount) / 100
    const gatewayFeeNaira = extractPaystackGatewayFeeNaira(txData)

    if (currency !== 'NGN' || !Number.isFinite(amountNaira) || amountNaira <= 0) {
      return new Response(
        JSON.stringify({ success: false, message: 'Unsupported currency or invalid payment amount' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const profile = await findProfileForPayment(supabase, metadata?.user_id, email)
    if (!profile) {
      return new Response(JSON.stringify({ success: false, message: 'User not found for payment' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (profile.user_id !== callerRes.user.id) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: Reference belongs to a different account' }),
        {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const settlement = await settlePaystackTransaction(supabase, {
      reference: cleanRef,
      userId: profile.user_id,
      amountNaira,
      gatewayFeeNaira,
      paymentType,
      metadata,
      source: 'paystack_verify',
    })

    return new Response(JSON.stringify(settlement), {
      status: settlement.success ? 200 : 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
