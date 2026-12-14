import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { calculateRedeemProgress } from './redeemProgress';
import { safeStorage } from '@/utils/safeStorage';

const {
  mockGetUser,
  mockOffers,
  mockFrom,
  mockChannel,
  mockRemoveChannel,
  mockToastInfo,
  mockToastSuccess,
  mockToastError,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockOffers: {
    current: [] as any[],
    profileCredits: 320,
    redeemedIds: [] as string[],
    updateSpy: vi.fn(),
    insertSpy: vi.fn(),
  },
  mockFrom: vi.fn(),
  mockChannel: vi.fn(() => ({
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
  })),
  mockRemoveChannel: vi.fn(),
  mockToastInfo: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    info: mockToastInfo,
    success: mockToastSuccess,
    error: mockToastError,
  },
}));

vi.mock('@/hooks/useFeatureToggles', () => ({
  useFeatureToggles: () => ({
    isEnabled: (key: string) => key === 'credit_airtime_redeem',
  }),
}));

vi.mock('@/utils/conversionRates', () => ({
  DEFAULT_RATES: { gggPerEco: 25, nairaPerEco: 500, minRedeemGgg: 125 },
  getConversionRates: vi.fn().mockResolvedValue({ gggPerEco: 25, nairaPerEco: 500, minRedeemGgg: 125 }),
  gggToEco: vi.fn((c: number) => c / 25),
  ecoToNaira: vi.fn((e: number) => e * 500),
}));

vi.mock('@/utils/redeemSound', () => ({
  playRedeemSound: vi.fn(),
}));

vi.mock('@/services/adminNotificationHelper', () => ({
  notifyAdminsSystemUpdate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/components/RedeemFallingAnimation', () => ({
  RedeemFallingAnimation: ({ isOpen, offer }: any) =>
    isOpen ? <div data-testid="redeem-success-modal">Unlocked {offer?.title}</div> : null,
}));

vi.mock('@/components/MetaTags', () => ({
  default: () => null,
}));

vi.mock('@/components/AdDisplayPreview', () => ({
  default: () => <div data-testid="ad-display-preview" />,
}));

vi.mock('@/components/favorites/FavoriteButton', () => ({
  FavoriteButton: () => <button type="button">Save</button>,
}));

vi.mock('@/integrations/supabase/client', () => {
  mockFrom.mockImplementation((table: string) => {
    if (table === 'marketing_apps') {
      const chain: any = {
        select: vi.fn(() => chain),
        order: vi.fn(() => chain),
        eq: vi.fn((_col: string, val: string) => ({
          maybeSingle: vi.fn(async () => {
            const found = mockOffers.current.find((item) => item.id === val) || null;
            return { data: found, error: null };
          }),
        })),
        then: (resolve: any) => Promise.resolve({ data: mockOffers.current, error: null }).then(resolve),
      };
      return chain;
    }

    if (table === 'profiles') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: { credits: mockOffers.profileCredits, email: 'member@ggd.test' },
              error: null,
            })),
            single: vi.fn(async () => ({
              data: { credits: mockOffers.profileCredits, email: 'member@ggd.test' },
              error: null,
            })),
          })),
        })),
        update: vi.fn((patch: { credits: number }) => ({
          eq: vi.fn(() => ({
            gte: vi.fn((_col: string, minCredits: number) => ({
              select: vi.fn(() => ({
                single: vi.fn(async () => {
                  if (mockOffers.profileCredits < minCredits) {
                    return { data: null, error: { message: 'Insufficient credits' } };
                  }
                  mockOffers.updateSpy(patch);
                  mockOffers.profileCredits = patch.credits;
                  return { data: { credits: patch.credits }, error: null };
                }),
              })),
            })),
          })),
        })),
      };
    }

    if (table === 'user_app_redemptions') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn((_col: string, appId: string) => ({
              maybeSingle: vi.fn(async () => ({
                data: mockOffers.redeemedIds.includes(appId) ? { id: 'unlock-1' } : null,
                error: null,
              })),
            })),
            then: (resolve: any) =>
              Promise.resolve({
                data: mockOffers.redeemedIds.map((app_id) => ({ app_id })),
                error: null,
              }).then(resolve),
          })),
        })),
        insert: vi.fn(async (payload: { app_id: string }) => {
          mockOffers.insertSpy(payload);
          if (!mockOffers.redeemedIds.includes(payload.app_id)) {
            mockOffers.redeemedIds.push(payload.app_id);
          }
          return { data: payload, error: null };
        }),
      };
    }

    if (table === 'app_settings') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn((_col: string, key: string) => ({
            maybeSingle: vi.fn(async () => {
              if (key === 'marketing_apps_placements') {
                const map: Record<string, string[]> = {};
                for (const item of mockOffers.current) {
                  if (item.placement) map[item.id] = [item.placement];
                }
                return { data: { value: JSON.stringify(map) }, error: null };
              }
              if (key === 'airtime_data_redeem_meta') {
                const meta: Record<string, any> = {};
                for (const item of mockOffers.current) {
                  meta[item.id] = {
                    type: item.metaType,
                    network: item.network || 'all',
                    denomination: item.denomination || '',
                  };
                }
                return { data: { value: JSON.stringify(meta) }, error: null };
              }
              if (key === 'redeem_digital_products_seeded_v1') {
                return { data: { value: 'true' }, error: null };
              }
              return { data: null, error: null };
            }),
          })),
        })),
        upsert: vi.fn(async () => ({ data: null, error: null })),
      };
    }

    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(async () => ({ data: [], error: null })),
          })),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        })),
      })),
    };
  });

  return {
    supabase: {
      auth: { getUser: mockGetUser },
      from: mockFrom,
      channel: mockChannel,
      removeChannel: mockRemoveChannel,
    },
  };
});

import CreditRedeemAirtime from '@/components/CreditRedeemAirtime';
import { redeemOfferWithCredits } from '@/services/redeemMarketplaceService';

const OFFER_APP_UUID = '11111111-1111-4111-8111-111111111111';
const OFFER_DIGITAL_UUID = '22222222-2222-4222-8222-222222222222';
const OFFER_DATA_UUID = '33333333-3333-4333-8333-333333333333';

function seedCatalog() {
  mockOffers.current = [
    {
      id: OFFER_APP_UUID,
      title: 'Growth Funnel Pro',
      description: 'Automated campaign builder.',
      app_link: 'https://apps.ggd.test/funnel',
      credit_cost: 500,
      is_free: false,
      is_active: true,
      sort_order: 1,
      placement: 'airtime_data_redeem',
      metaType: 'marketing_app',
      denomination: 'Marketing App',
    },
    {
      id: OFFER_DIGITAL_UUID,
      title: 'WhatsApp Sales Playbook',
      description: 'Complete neighborhood promo guide.',
      app_link: '/guide',
      credit_cost: 500,
      is_free: false,
      is_active: true,
      sort_order: 2,
      placement: 'airtime_data_redeem',
      metaType: 'digital_product',
      denomination: 'Digital Playbook',
    },
    {
      id: OFFER_DATA_UUID,
      title: 'MTN 2GB Data Bundle',
      description: 'Instant 30-day SME data bundle.',
      app_link: 'https://topup.mtn.ng',
      credit_cost: 500,
      is_free: false,
      is_active: true,
      sort_order: 3,
      placement: 'airtime_data_redeem',
      metaType: 'data',
      network: 'mtn',
      denomination: '2GB Data',
    },
  ];
}

describe('calculateRedeemProgress', () => {
  it('computes exact progress, remaining credits, and active button label when balance is insufficient (320 / 500)', () => {
    const res = calculateRedeemProgress(500, 320);
    expect(res).toEqual({
      normalizedCost: 500,
      normalizedBalance: 320,
      isFree: false,
      canRedeem: false,
      remainingCredits: 180,
      progressPercent: 64,
      statusText: '320 / 500 credits',
      shortageText: '180 more credits needed',
      buttonLabel: '180 Credits Remaining',
    });
  });

  it('returns 100% and Redeem Now when user has exact credits (500 / 500)', () => {
    const res = calculateRedeemProgress(500, 500);
    expect(res).toEqual({
      normalizedCost: 500,
      normalizedBalance: 500,
      isFree: false,
      canRedeem: true,
      remainingCredits: 0,
      progressPercent: 100,
      statusText: '500 credits available',
      shortageText: null,
      buttonLabel: 'Redeem Now',
    });
  });

  it('caps progress at 100% and shows available balance when user has more than enough credits (650 / 500)', () => {
    const res = calculateRedeemProgress(500, 650);
    expect(res).toEqual({
      normalizedCost: 500,
      normalizedBalance: 650,
      isFree: false,
      canRedeem: true,
      remainingCredits: 0,
      progressPercent: 100,
      statusText: '650 credits available',
      shortageText: null,
      buttonLabel: 'Redeem Now',
    });
  });

  it('never rounds incomplete progress up to 100% when credits remain needed', () => {
    const res = calculateRedeemProgress(500, 499);
    expect(res.canRedeem).toBe(false);
    expect(res.remainingCredits).toBe(1);
    expect(res.progressPercent).toBe(99);
    expect(res.buttonLabel).toBe('1 Credits Remaining');
  });

  it('handles zero-cost, free, negative, and invalid values safely', () => {
    expect(calculateRedeemProgress(0, -10).isFree).toBe(true);
    expect(calculateRedeemProgress(0, -10).progressPercent).toBe(100);
    expect(calculateRedeemProgress(NaN, undefined).isFree).toBe(true);
    expect(calculateRedeemProgress(500, -50)).toMatchObject({
      normalizedBalance: 0,
      remainingCredits: 500,
      progressPercent: 0,
      canRedeem: false,
      statusText: '0 / 500 credits',
      shortageText: '500 more credits needed',
      buttonLabel: '500 Credits Remaining',
    });
  });
});

describe('CreditRedeemAirtime progress UI & redemption flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    safeStorage.clear();
    seedCatalog();
    mockOffers.redeemedIds = [];
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'member@ggd.test' } } });
  });

  it('renders enabled shortage progress across marketing app, digital product, and data bundle cards when balance is 320 and does not deduct on click', async () => {
    mockOffers.profileCredits = 320;
    const onCreditsUpdated = vi.fn();

    render(
      <MemoryRouter>
        <CreditRedeemAirtime currentCredits={320} onCreditsUpdated={onCreditsUpdated} onNavigate={vi.fn()} />
      </MemoryRouter>
    );

    const progressBlocks = await screen.findAllByText('320 / 500 credits');
    expect(progressBlocks).toHaveLength(3);
    expect(screen.getAllByText('180 more credits needed')).toHaveLength(3);
    expect(screen.getAllByText('64%')).toHaveLength(3);

    const progressBars = screen.getAllByRole('progressbar');
    expect(progressBars).toHaveLength(3);
    progressBars.forEach((bar) => {
      expect(bar).toHaveAttribute('aria-valuenow', '64');
    });

    const buttons = screen.getAllByRole('button', { name: '180 Credits Remaining' });
    expect(buttons).toHaveLength(3);
    buttons.forEach((btn) => {
      expect(btn).not.toBeDisabled();
    });

    fireEvent.click(buttons[0]);
    expect(screen.queryByText('Confirm Credit Redemption')).not.toBeInTheDocument();
    expect(mockOffers.updateSpy).not.toHaveBeenCalled();
    expect(mockToastInfo).toHaveBeenCalledWith(
      expect.stringContaining('180 more credits'),
      expect.anything()
    );
  });

  it('renders 100% progress and Redeem Now when balance is 650, then completes redemption cleanly', async () => {
    mockOffers.profileCredits = 650;
    const onCreditsUpdated = vi.fn();

    render(
      <MemoryRouter>
        <CreditRedeemAirtime currentCredits={650} onCreditsUpdated={onCreditsUpdated} />
      </MemoryRouter>
    );

    const availableTexts = await screen.findAllByText('650 credits available');
    expect(availableTexts).toHaveLength(3);
    expect(screen.getAllByText('100%')).toHaveLength(3);

    const redeemButtons = screen.getAllByRole('button', { name: 'Redeem Now' });
    expect(redeemButtons).toHaveLength(3);

    fireEvent.click(redeemButtons[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Confirm Credit Redemption')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm & Unlock' }));

    await waitFor(() => {
      expect(mockOffers.updateSpy).toHaveBeenCalledWith({ credits: 150 });
      expect(onCreditsUpdated).toHaveBeenCalledWith(150);
    });

    expect(screen.getByTestId('redeem-success-modal')).toBeInTheDocument();
  });

  it('transitions cleanly when user has exact credits (500 / 500)', async () => {
    mockOffers.profileCredits = 500;

    render(
      <MemoryRouter>
        <CreditRedeemAirtime currentCredits={500} />
      </MemoryRouter>
    );

    expect(await screen.findAllByText('500 credits available')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Redeem Now' })).toHaveLength(3);
  });
});

describe('redeemOfferWithCredits security & duplicate validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    safeStorage.clear();
    seedCatalog();
    mockOffers.redeemedIds = [];
  });

  it('enforces authoritative database credit_cost even if tampered client offer reports cost 1', async () => {
    mockOffers.profileCredits = 320;

    await expect(
      redeemOfferWithCredits('user-1', {
        id: OFFER_APP_UUID,
        title: 'Growth Funnel Pro',
        description: 'Tampered price test',
        app_link: 'https://apps.ggd.test/funnel',
        credit_cost: 1,
        is_free: false,
        is_active: true,
        sort_order: 1,
        type: 'marketing_app',
        network: 'all',
      })
    ).rejects.toThrow(/requires 500 credits/i);

    expect(mockOffers.updateSpy).not.toHaveBeenCalled();
  });

  it('prevents double-charging credits when item is already unlocked', async () => {
    mockOffers.profileCredits = 650;
    mockOffers.redeemedIds = [OFFER_DIGITAL_UUID];

    const res = await redeemOfferWithCredits('user-1', {
      id: OFFER_DIGITAL_UUID,
      title: 'WhatsApp Sales Playbook',
      description: 'Guide',
      app_link: '/guide',
      credit_cost: 500,
      is_free: false,
      is_active: true,
      sort_order: 2,
      type: 'digital_product',
      network: 'all',
    });

    expect(res.success).toBe(true);
    expect(res.alreadyUnlocked).toBe(true);
    expect(res.remainingCredits).toBe(650);
    expect(mockOffers.updateSpy).not.toHaveBeenCalled();
  });

  it('prevents concurrent duplicate redemption calls for the same user and item', async () => {
    mockOffers.profileCredits = 650;
    const offer = {
      id: OFFER_DATA_UUID,
      title: 'MTN 2GB Data Bundle',
      description: 'Data',
      app_link: 'https://topup.mtn.ng',
      credit_cost: 500,
      is_free: false,
      is_active: true,
      sort_order: 3,
      type: 'data' as const,
      network: 'mtn' as const,
    };

    const first = redeemOfferWithCredits('user-1', offer);
    const second = redeemOfferWithCredits('user-1', offer);

    const [firstResult, secondResult] = await Promise.allSettled([first, second]);
    expect(firstResult.status).toBe('fulfilled');
    expect(secondResult.status).toBe('rejected');
    expect(mockOffers.updateSpy).toHaveBeenCalledTimes(1);
  });
});

import { Route, Routes } from 'react-router-dom';
import MarketingAppDetailPage from '@/pages/MarketingAppDetailPage';
import { getRedeemItemPath } from '@/lib/marketingApps';

describe('Digital Product full detail page access prior to redemption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    safeStorage.clear();
    window.scrollTo = vi.fn();
    seedCatalog();
    mockOffers.current[1].description =
      'Full untruncated playbook manual covering WhatsApp broadcast scripts, neighborhood flyer hooks, and conversion checklists.';
    mockOffers.redeemedIds = [];
    mockOffers.profileCredits = 320;
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'member@ggd.test' } } });
  });

  it('routes digital_product, data, and marketing_app items to their detail paths', () => {
    expect(getRedeemItemPath(OFFER_DIGITAL_UUID, 'digital_product')).toBe(`/digital-product/${OFFER_DIGITAL_UUID}`);
    expect(getRedeemItemPath(OFFER_DATA_UUID, 'data')).toBe(`/redeem-item/${OFFER_DATA_UUID}`);
    expect(getRedeemItemPath(OFFER_APP_UUID, 'marketing_app')).toBe(`/marketing-app/${OFFER_APP_UUID}`);
  });

  it('opens the full Digital Product information page before redemption even when credits are insufficient', async () => {
    render(
      <MemoryRouter initialEntries={['/redeem']}>
        <Routes>
          <Route
            path="/redeem"
            element={<CreditRedeemAirtime currentCredits={320} />}
          />
          <Route
            path="/digital-product/:id"
            element={<MarketingAppDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    const viewDetailsButtons = await screen.findAllByRole('button', { name: /View Full Details/i });
    expect(viewDetailsButtons.length).toBeGreaterThanOrEqual(3);

    // Click View Full Details on the unredeemed Digital Product card (2nd card in catalog)
    fireEvent.click(viewDetailsButtons[1]);

    // Full information page loads with complete description, highlights, and progress without requiring redemption
    expect(await screen.findByText('Full Digital Product Details')).toBeInTheDocument();
    expect(
      screen.getAllByText(/Full untruncated playbook manual covering WhatsApp broadcast scripts/i).length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('320 / 500 credits')).toBeInTheDocument();
    expect(screen.getByText('180 more credits needed')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /180 Credits Remaining/i }).length).toBeGreaterThanOrEqual(1);
    expect(mockOffers.updateSpy).not.toHaveBeenCalled();
  });

  it('displays full details for seed fallback digital products before redemption', async () => {
    render(
      <MemoryRouter initialEntries={['/digital-product/seed-digital-playbook-ggd']}>
        <Routes>
          <Route path="/digital-product/:id" element={<MarketingAppDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Full Digital Product Details')).toBeInTheDocument();
    expect(screen.getAllByText('Local Growth Playbook & Guide').length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText('Click Launch to open your unlocked growth playbook and onboarding guide.')
    ).toBeInTheDocument();
  });
});

