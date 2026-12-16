import type { Express, Request, Response } from 'express';
import {
  createSupabaseRestPaystackDb,
  initPaystackCheckoutServer,
  processPaystackWebhookServer,
  verifyPaystackPaymentServer,
} from '../lib/paystackServer';
import type { ServerAuthResult } from './taskBankRoutes';

export interface PaystackRouteDeps {
  verifyServerUserToken: (req: Request) => Promise<ServerAuthResult>;
  getServerSupabaseConfig: () => { url: string; key: string };
  getPaystackSecretKey: (overrideKey?: string) => Promise<string | null>;
}

export function registerPaystackRoutes(app: Express, deps: PaystackRouteDeps) {
  // POST /api/paystack/init — server-side checkout initialization with wallet eligibility guard
  app.post('/api/paystack/init', async (req: Request, res: Response) => {
    try {
      const auth = await deps.verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status).json({ error: auth.error || 'Unauthorized' });
      }

      const { url: supabaseUrl, key: supabaseAnonKey } = deps.getServerSupabaseConfig();
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      const paystackSecret = await deps.getPaystackSecretKey();

      // If service role or Paystack secret isn't present in Node env, proxy cleanly to Edge Function
      if (!paystackSecret || !serviceRoleKey) {
        const edgeRes = await fetch(`${supabaseUrl}/functions/v1/paystack-init`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
            Authorization: req.headers.authorization || `Bearer ${auth.token || ''}`,
          },
          body: JSON.stringify(req.body || {}),
        });
        const edgeBody = await edgeRes.json().catch(() => ({ error: 'Edge init failed' }));
        return res.status(edgeRes.status).json(edgeBody);
      }

      const db = createSupabaseRestPaystackDb(supabaseUrl, serviceRoleKey);
      const result = await initPaystackCheckoutServer({
        userId: auth.userId,
        email: auth.email || String(req.body?.email || ''),
        amount: Number(req.body?.amount),
        type: req.body?.type,
        metadata: req.body?.metadata,
        origin: req.headers.origin || undefined,
        paystackSecret,
        db,
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Paystack initialization failed' });
    }
  });

  // POST /api/paystack/verify — server-side transaction verification + atomic idempotent wallet credit
  app.post('/api/paystack/verify', async (req: Request, res: Response) => {
    try {
      const auth = await deps.verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status).json({ error: auth.error || 'Unauthorized' });
      }

      const { url: supabaseUrl, key: supabaseAnonKey } = deps.getServerSupabaseConfig();
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      const paystackSecret = await deps.getPaystackSecretKey();

      if (!paystackSecret || !serviceRoleKey) {
        const edgeRes = await fetch(`${supabaseUrl}/functions/v1/paystack-verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
            Authorization: req.headers.authorization || `Bearer ${auth.token || ''}`,
          },
          body: JSON.stringify(req.body || {}),
        });
        const edgeBody = await edgeRes.json().catch(() => ({ error: 'Edge verify failed' }));
        return res.status(edgeRes.status).json(edgeBody);
      }

      const db = createSupabaseRestPaystackDb(supabaseUrl, serviceRoleKey);
      const result = await verifyPaystackPaymentServer({
        callerUserId: auth.userId,
        reference: String(req.body?.reference || ''),
        paystackSecret,
        db,
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Paystack verification failed' });
    }
  });

  // POST /api/paystack/webhook — HMAC-verified idempotent charge.success webhook handler
  app.post('/api/paystack/webhook', async (req: Request, res: Response) => {
    try {
      const { url: supabaseUrl, key: supabaseAnonKey } = deps.getServerSupabaseConfig();
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      const paystackSecret = await deps.getPaystackSecretKey();

      const rawBodyBuf: Buffer = Buffer.isBuffer((req as any).rawBody)
        ? (req as any).rawBody
        : Buffer.from(
            typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}),
            'utf8'
          );
      const signature = req.header('x-paystack-signature') || null;

      if (!paystackSecret || !serviceRoleKey) {
        const edgeRes = await fetch(`${supabaseUrl}/functions/v1/paystack-webhook`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
            ...(signature ? { 'x-paystack-signature': signature } : {}),
          },
          body: rawBodyBuf.toString('utf8'),
        });
        const edgeBody = await edgeRes.json().catch(() => ({ received: edgeRes.ok }));
        return res.status(edgeRes.status).json(edgeBody);
      }

      const db = createSupabaseRestPaystackDb(supabaseUrl, serviceRoleKey);
      const result = await processPaystackWebhookServer({
        rawBody: rawBodyBuf,
        signature,
        paystackSecret,
        db,
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('[Paystack Webhook] Error:', err);
      return res.status(500).json({ error: err?.message || 'Webhook processing error' });
    }
  });

  // POST /api/paystack/referral-reverse — Admin-only manual referral commission reversal
  app.post('/api/paystack/referral-reverse', async (req: Request, res: Response) => {
    try {
      const auth = await deps.verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status).json({ error: auth.error || 'Unauthorized' });
      }
      if (!auth.isAdmin) {
        return res.status(403).json({ error: 'Forbidden: Admin access required' });
      }

      const paymentReference = String(req.body?.paymentReference || req.body?.payment_reference || '').trim();
      const reason = String(req.body?.reason || '').trim();
      if (!paymentReference || !reason) {
        return res.status(400).json({ error: 'paymentReference and reason are required' });
      }

      const { url: supabaseUrl, key: supabaseAnonKey } = deps.getServerSupabaseConfig();
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

      if (serviceRoleKey) {
        const db = createSupabaseRestPaystackDb(supabaseUrl, serviceRoleKey);
        if (typeof db.reverseReferralCommission === 'function') {
          const out = await db.reverseReferralCommission({
            paymentReference,
            reason,
            source: `admin_manual:${auth.userId}`,
          });
          return res.status(out?.success === false ? 400 : 200).json(out);
        }
      }

      // Fallback using caller's verified admin JWT against RPC
      const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/reverse_referral_commission`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
          Authorization: req.headers.authorization || `Bearer ${auth.token || ''}`,
        },
        body: JSON.stringify({
          p_payment_reference: paymentReference,
          p_reason: reason,
          p_source: `admin_manual:${auth.userId}`,
        }),
      });
      const rpcBody = await rpcRes.json().catch(() => ({ success: false, error: 'RPC reversal failed' }));
      return res.status(rpcRes.ok ? 200 : rpcRes.status).json(rpcBody);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to reverse referral commission' });
    }
  });
}
