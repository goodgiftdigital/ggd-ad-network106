import { supabase } from '@/integrations/supabase/client';
import { safeStorage } from '@/utils/safeStorage';
import { dispatchActivationUpdated } from '@/hooks/useActivationStatus';

export const GGD_PAYSTACK_VERIFIED_EVENT = 'ggd_paystack_verified';
const PENDING_REFS_KEY = 'ggd_pending_paystack_refs';
const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingPaystackRef {
  reference: string;
  type: string;
  amount: number;
  userId?: string;
  createdAt: number;
}

export interface PaystackInitInput {
  amount: number;
  email?: string | null;
  type: string;
  metadata?: Record<string, any>;
}

export interface PaystackInitResult {
  authorization_url: string;
  reference: string;
  access_code?: string;
  type: string;
}

export interface PaystackVerifyResult {
  success: boolean;
  already_processed?: boolean;
  status?: string;
  message?: string;
  error?: string;
  reference?: string;
  payment_type?: string;
  amount_naira?: number;
  credits_added?: number;
  new_credits?: number;
  wallet_balance?: number | null;
  is_activated?: boolean;
  activated?: boolean;
  bonus_credits?: number;
  is_verified_business?: boolean;
}

const inflightVerifications = new Map<string, Promise<PaystackVerifyResult>>();
const notifiedReferences = new Set<string>();

export function markReferenceNotified(reference: string): boolean {
  const ref = String(reference || '').trim();
  if (!ref) return false;
  if (notifiedReferences.has(ref)) return false;
  notifiedReferences.add(ref);
  return true;
}

export function loadPendingPaystackRefs(userId?: string): PendingPaystackRef[] {
  try {
    const raw = safeStorage.getItem(PENDING_REFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - PENDING_TTL_MS;
    const valid = parsed.filter(
      (item: any): item is PendingPaystackRef =>
        Boolean(item && typeof item.reference === 'string' && item.reference.trim()) &&
        Number(item.createdAt || 0) >= cutoff &&
        (!userId || !item.userId || item.userId === userId)
    );
    return valid;
  } catch {
    return [];
  }
}

export function savePendingPaystackRef(entry: PendingPaystackRef): void {
  try {
    const existing = loadPendingPaystackRefs().filter(
      (item) => item.reference !== entry.reference
    );
    existing.unshift(entry);
    safeStorage.setItem(PENDING_REFS_KEY, JSON.stringify(existing.slice(0, 10)));
  } catch {
    // Non-blocking storage fallback
  }
}

export function removePendingPaystackRef(reference: string): void {
  try {
    const clean = String(reference || '').trim();
    if (!clean) return;
    const remaining = loadPendingPaystackRefs().filter((item) => item.reference !== clean);
    if (remaining.length === 0) {
      safeStorage.removeItem(PENDING_REFS_KEY);
    } else {
      safeStorage.setItem(PENDING_REFS_KEY, JSON.stringify(remaining));
    }
  } catch {
    // Non-blocking
  }
}

function buildClientCallbackUrl(type: string, customCallback?: string): string {
  const fallback = typeof window !== 'undefined' ? window.location.origin : '';
  const base = customCallback && customCallback.startsWith('http') ? customCallback : fallback;
  if (!base) return '';
  try {
    const url = new URL(base);
    if (!url.searchParams.has('tab')) {
      if (type === 'task_wallet_funding' || type === 'credit_purchase') {
        url.searchParams.set('tab', 'wallet');
      } else if (type === 'premium_upgrade' || type === 'vendor_upgrade') {
        url.searchParams.set('tab', 'premium');
      } else if (type === 'ad_extension') {
        url.searchParams.set('tab', 'campaigns');
      } else if (type === 'co_owner_upgrade') {
        url.searchParams.set('tab', 'upgrade');
      }
    }
    url.searchParams.set('paystack_type', type);
    return url.toString();
  } catch {
    return base;
  }
}

async function getAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

export async function initPaystackCheckout(input: PaystackInitInput): Promise<PaystackInitResult> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;
  if (!user) {
    throw new Error('Please sign in first to continue with Paystack checkout.');
  }

  const token = await getAccessToken();
  const safeType = String(input.type || input.metadata?.type || 'credit_purchase').trim();
  const callbackUrl = buildClientCallbackUrl(safeType, input.metadata?.callback_url);

  const payload = {
    amount: input.amount,
    email: input.email || user.email,
    type: safeType,
    metadata: {
      ...(input.metadata || {}),
      user_id: user.id,
      type: safeType,
      callback_url: callbackUrl,
    },
  };

  let initResponse: PaystackInitResult | null = null;
  let shouldFallback = false;

  if (token) {
    try {
      const resp = await fetch('/api/paystack/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const ct = resp.headers.get('content-type') || '';
      if (resp.status === 404 || resp.status === 405 || !ct.includes('application/json')) {
        shouldFallback = true;
      } else {
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.authorization_url && json?.reference) {
          initResponse = {
            authorization_url: json.authorization_url,
            reference: json.reference,
            access_code: json.access_code,
            type: json.type || safeType,
          };
        } else if (resp.status >= 500) {
          shouldFallback = true;
        } else {
          throw new Error(json?.error || 'Could not initialize Paystack checkout.');
        }
      }
    } catch (err: any) {
      if (err?.message && !String(err.message).toLowerCase().includes('fetch')) {
        throw err;
      }
      shouldFallback = true;
    }
  } else {
    shouldFallback = true;
  }

  if (!initResponse && shouldFallback) {
    const { data, error } = await supabase.functions.invoke('paystack-init', {
      body: payload,
    });
    if (error || !data?.authorization_url || !data?.reference) {
      throw new Error(error?.message || data?.error || 'Could not initialize Paystack checkout.');
    }
    initResponse = {
      authorization_url: data.authorization_url,
      reference: data.reference,
      access_code: data.access_code,
      type: data.type || safeType,
    };
  }

  if (!initResponse) {
    throw new Error('Could not initialize Paystack checkout.');
  }

  savePendingPaystackRef({
    reference: initResponse.reference,
    type: initResponse.type || safeType,
    amount: Number(input.amount),
    userId: user.id,
    createdAt: Date.now(),
  });

  return initResponse;
}

function broadcastVerificationOutcome(result: PaystackVerifyResult): void {
  if (!result.success || typeof window === 'undefined') return;

  window.dispatchEvent(new CustomEvent(GGD_PAYSTACK_VERIFIED_EVENT, { detail: result }));

  if (
    result.payment_type === 'task_wallet_funding' &&
    typeof result.wallet_balance === 'number' &&
    result.is_verified_business !== false
  ) {
    window.dispatchEvent(
      new CustomEvent('ggd_task_wallet_updated', {
        detail: {
          balance: result.wallet_balance,
          wallet: { balance: result.wallet_balance },
        },
      })
    );
  }

  if (result.payment_type === 'user_activation' || result.activated) {
    dispatchActivationUpdated({
      activated: true,
      newCredits: result.new_credits,
    });
  }
}

export async function verifyPaystackReference(reference: string): Promise<PaystackVerifyResult> {
  const cleanRef = String(reference || '').trim();
  if (!cleanRef) {
    return { success: false, error: 'Reference is required' };
  }

  const existingInFlight = inflightVerifications.get(cleanRef);
  if (existingInFlight) return existingInFlight;

  const promise = (async (): Promise<PaystackVerifyResult> => {
    const token = await getAccessToken();
    let result: PaystackVerifyResult | null = null;
    let shouldFallback = false;

    if (token) {
      try {
        const resp = await fetch('/api/paystack/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reference: cleanRef }),
        });
        const ct = resp.headers.get('content-type') || '';
        if (resp.status === 404 || resp.status === 405 || !ct.includes('application/json')) {
          shouldFallback = true;
        } else {
          const json = await resp.json().catch(() => null);
          if (resp.status >= 500 || !json) {
            shouldFallback = true;
          } else {
            result = json as PaystackVerifyResult;
          }
        }
      } catch {
        shouldFallback = true;
      }
    } else {
      shouldFallback = true;
    }

    if (!result && shouldFallback) {
      const { data, error } = await supabase.functions.invoke('paystack-verify', {
        body: { reference: cleanRef },
      });
      if (error && !data) {
        return { success: false, error: error.message || 'Verification failed' };
      }
      result = (data || { success: false }) as PaystackVerifyResult;
    }

    if (result?.success) {
      removePendingPaystackRef(cleanRef);
      broadcastVerificationOutcome({ ...result, reference: result.reference || cleanRef });
    }

    return result || { success: false };
  })().finally(() => {
    inflightVerifications.delete(cleanRef);
  });

  inflightVerifications.set(cleanRef, promise);
  return promise;
}

export async function resumePendingPaystackVerifications(
  userId?: string
): Promise<PaystackVerifyResult[]> {
  if (typeof window === 'undefined') return [];

  const refsToVerify = new Set<string>();
  const url = new URL(window.location.href);
  const urlRef = (url.searchParams.get('reference') || url.searchParams.get('trxref') || '').trim();
  if (urlRef) {
    refsToVerify.add(urlRef);
  }

  for (const item of loadPendingPaystackRefs(userId)) {
    refsToVerify.add(item.reference);
  }

  if (refsToVerify.size === 0) return [];

  const results: PaystackVerifyResult[] = [];
  for (const ref of refsToVerify) {
    try {
      const res = await verifyPaystackReference(ref);
      results.push(res);
    } catch {
      // Non-blocking retry on next focus/reload
    }
  }

  if (urlRef) {
    try {
      url.searchParams.delete('reference');
      url.searchParams.delete('trxref');
      url.searchParams.delete('paystack_type');
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore history errors
    }
  }

  return results;
}
