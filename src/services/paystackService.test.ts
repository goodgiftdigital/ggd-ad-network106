import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockGetUser, mockGetSession, mockInvoke } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockGetSession: vi.fn(),
  mockInvoke: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getUser: mockGetUser,
      getSession: mockGetSession,
    },
    functions: {
      invoke: mockInvoke,
    },
  },
}));

import {
  GGD_PAYSTACK_VERIFIED_EVENT,
  initPaystackCheckout,
  loadPendingPaystackRefs,
  resumePendingPaystackVerifications,
  verifyPaystackReference,
} from './paystackService';
import { safeStorage } from '@/utils/safeStorage';

describe('paystackService checkout persistence & redirect recovery', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    safeStorage.removeItem('ggd_pending_paystack_refs');
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'user@ggd.test' } },
    });
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'jwt-token-1' } },
    });
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('persists pending reference on checkout init and verifies both URL redirect reference and stored pending refs', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/api/paystack/init')) {
        return new Response(
          JSON.stringify({
            authorization_url: 'https://checkout.paystack.com/xyz',
            reference: 'ref_pending_1',
            type: 'credit_purchase',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (String(url).includes('/api/paystack/verify')) {
        return new Response(
          JSON.stringify({
            success: true,
            reference: 'ref_redirect_2',
            payment_type: 'credit_purchase',
            amount_naira: 1200,
            credits_added: 2500,
            new_credits: 2600,
            is_verified_business: false,
            wallet_balance: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    });
    globalThis.fetch = fetchMock as any;

    const initOut = await initPaystackCheckout({
      amount: 1200,
      email: 'user@ggd.test',
      type: 'credit_purchase',
    });

    expect(initOut.reference).toBe('ref_pending_1');
    expect(loadPendingPaystackRefs('user-1')).toHaveLength(1);

    // Simulate returning from Paystack redirect with ?reference=ref_redirect_2
    window.history.replaceState(
      null,
      '',
      '/?tab=wallet&reference=ref_redirect_2&paystack_type=credit_purchase'
    );

    const events: any[] = [];
    const listener = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener(GGD_PAYSTACK_VERIFIED_EVENT, listener);

    const results = await resumePendingPaystackVerifications('user-1');

    window.removeEventListener(GGD_PAYSTACK_VERIFIED_EVENT, listener);

    expect(results.length).toBe(2);
    expect(results.every((r) => r.success)).toBe(true);
    expect(loadPendingPaystackRefs('user-1')).toHaveLength(0);
    expect(window.location.search).not.toContain('reference=');
    expect(window.location.search).not.toContain('paystack_type=');
    expect(events.length).toBe(2);
  });

  it('falls back to Supabase Edge Function when Express /api route is unavailable and never emits wallet update for unverified users', async () => {
    globalThis.fetch = vi.fn(async () => new Response('Not Found', { status: 404 })) as any;

    mockInvoke.mockResolvedValueOnce({
      data: {
        success: true,
        reference: 'ref_unverified_edge',
        payment_type: 'task_wallet_funding',
        is_verified_business: false,
        wallet_balance: 5000,
      },
      error: null,
    });

    const walletEvents: any[] = [];
    const walletListener = (e: Event) => walletEvents.push((e as CustomEvent).detail);
    window.addEventListener('ggd_task_wallet_updated', walletListener);

    const res = await verifyPaystackReference('ref_unverified_edge');

    window.removeEventListener('ggd_task_wallet_updated', walletListener);

    expect(res.success).toBe(true);
    expect(mockInvoke).toHaveBeenCalledWith('paystack-verify', {
      body: { reference: 'ref_unverified_edge' },
    });
    expect(walletEvents).toHaveLength(0);
  });
});
