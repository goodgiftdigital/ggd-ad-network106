import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  extractPaystackGatewayFeeNaira,
  findProfileForPayment,
  normalizePaymentType,
  parsePaystackMetadata,
  resolvePaystackSecretKey,
  reverseReferralCommission,
  settlePaystackTransaction,
  verifyPaystackSignature,
} from '../_shared/paystackSettlement.ts'

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const paystackSecret = await resolvePaystackSecretKey(supabase)
    const rawBody = await req.text()
    const signature = req.headers.get('x-paystack-signature')

    if (!paystackSecret) {
      console.error('Paystack webhook secret is not configured; refusing unverified webhook')
      return new Response(JSON.stringify({ error: 'Webhook secret not configured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const isValid = await verifyPaystackSignature(rawBody, signature, paystackSecret)
    if (!isValid) {
      console.warn('Invalid Paystack webhook signature rejected')
      return new Response(JSON.stringify({ error: 'Invalid signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const payload = JSON.parse(rawBody)
    const event = payload.event
    const data = payload.data || {}

    console.log(`Received Paystack webhook event: ${event}`, {
      reference: data.reference,
      transfer_code: data.transfer_code,
    })

    // 1. Handle Syndicate Automatic Payout Events
    if (event === 'transfer.success') {
      const reference = data.reference
      const transferCode = data.transfer_code || null

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('complete_paystack_withdrawal', {
        p_reference: reference,
        p_transfer_code: transferCode,
        p_status: 'completed',
        p_reason: null,
      })

      if (rpcErr) console.error('Error completing paystack withdrawal via webhook:', rpcErr)
      return new Response(JSON.stringify({ status: 'ok', result: rpcRes }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (event === 'transfer.failed' || event === 'transfer.reversed') {
      const reference = data.reference
      const transferCode = data.transfer_code || null
      const failureReason = data.reason || data.complete_message || `Transfer marked as ${event}`

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('complete_paystack_withdrawal', {
        p_reference: reference,
        p_transfer_code: transferCode,
        p_status: 'failed',
        p_reason: failureReason,
      })

      if (rpcErr) console.error('Error failing paystack withdrawal via webhook:', rpcErr)
      return new Response(JSON.stringify({ status: 'ok', result: rpcRes }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // 2. Handle Inbound Customer Payment Success (charge.success) idempotently
    if (event === 'charge.success') {
      const reference = String(data.reference || '').trim()
      const status = String(data.status || 'success').toLowerCase()
      const currency = String(data.currency || 'NGN').toUpperCase()
      const amountNaira = Number(data.amount) / 100
      const gatewayFeeNaira = extractPaystackGatewayFeeNaira(data)
      const metadata = parsePaystackMetadata(data.metadata)
      const paymentType = normalizePaymentType(metadata?.type, metadata)
      const email = data.customer?.email || null

      if (!reference || status !== 'success' || currency !== 'NGN' || !Number.isFinite(amountNaira) || amountNaira <= 0) {
        return new Response(JSON.stringify({ received: true, ignored: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      const profile = await findProfileForPayment(supabase, metadata?.user_id, email)
      if (!profile) {
        console.warn(`Webhook charge.success: no matching user found for reference=${reference}`)
        return new Response(JSON.stringify({ received: true, matched: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      const settlement = await settlePaystackTransaction(supabase, {
        reference,
        userId: profile.user_id,
        amountNaira,
        gatewayFeeNaira,
        paymentType,
        metadata,
        source: 'paystack_webhook',
      })

      return new Response(JSON.stringify({ received: true, ...settlement }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // 3. Handle Refunds & Chargebacks idempotently (reverse referral commission via adjustment record)
    if (
      event === 'refund.processed' ||
      event === 'charge.refund' ||
      event === 'charge.refund.processed' ||
      event === 'charge.dispute.create'
    ) {
      const txReference = String(data.transaction_reference || data.transaction?.reference || data.reference || '').trim()
      const reason = String(data.merchant_note || data.reason || `Paystack event: ${event}`)
      const reversal = txReference
        ? await reverseReferralCommission(supabase, {
            paymentReference: txReference,
            reason,
            source: `paystack_webhook:${event}`,
          })
        : { success: true, reversed: false, reason: 'missing_reference' }

      return new Response(JSON.stringify({ received: true, reversal }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (error: any) {
    console.error('Paystack webhook error:', error)
    return new Response(JSON.stringify({ error: error?.message || 'Webhook processing error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
})
