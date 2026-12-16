import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const {
  mockGetUser,
  mockFrom,
  mockChannel,
  mockRemoveChannel,
  mockInvoke,
  state,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockFrom: vi.fn(),
  mockChannel: vi.fn(() => ({
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
  })),
  mockRemoveChannel: vi.fn(),
  mockInvoke: vi.fn(),
  state: {
    credits: 320,
    walletBalance: 12500,
    taskWalletQueries: 0,
    isVerified: false,
    redeemedIds: [] as string[],
    apps: [] as any[],
  },
}));

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/hooks/useFeatureToggles', () => ({
  useFeatureToggles: () => ({
    loading: false,
    aiChatEnabled: true,
    isEnabled: () => true,
  }),
}));

vi.mock('@/hooks/useActivationStatus', () => ({
  useActivationStatus: () => ({
    loading: false,
    userId: 'user-1',
    isActivated: true,
    requiresActivation: false,
    feeEnabled: false,
    requireActivation: () => true,
    refresh: vi.fn(),
  }),
}));

vi.mock('@/hooks/useVerifiedBusinessAccess', () => ({
  useVerifiedBusinessAccess: () => ({
    loading: false,
    isActivated: true,
    requiresActivation: false,
    isVerifiedBusiness: false,
    canAccessBusinessInside: false,
    refresh: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/services/pushNotificationService', () => ({
  notifyWalletCreditPush: vi.fn(),
}));

vi.mock('@/services/adminNotificationHelper', () => ({
  notifyAdminsSystemUpdate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/utils/redeemSound', () => ({
  playRedeemSound: vi.fn(),
}));

vi.mock('@/components/RedeemFallingAnimation', () => ({
  RedeemFallingAnimation: ({ isOpen, offer }: any) =>
    isOpen ? <div data-testid="redeem-success-modal">Unlocked {offer?.title}</div> : null,
}));

vi.mock('@/components/CreditFunding', () => ({
  default: () => <div data-testid="credit-funding-panel">Credit Funding</div>,
}));

vi.mock('@/components/CreditTransfer', () => ({
  default: () => <div data-testid="credit-transfer-panel">Credit Transfer</div>,
}));

vi.mock('@/components/TaskCreditWithdrawal', () => ({
  default: () => <div data-testid="credit-withdraw-panel">Withdraw Credits</div>,
}));

vi.mock('@/components/YouTubeEmbed', () => ({
  default: () => null,
}));

vi.mock('@/components/MarketingLinkGeneratorModal', () => ({
  MarketingLinkGeneratorModal: () => null,
}));

vi.mock('@/components/ProductPhotoViewerModal', () => ({
  ProductPhotoViewerModal: () => null,
}));

vi.mock('@/components/business/BusinessVerificationModal', () => ({
  BusinessVerificationModal: () => null,
}));

vi.mock('@/components/AdDisplayPreview', () => ({
  default: () => null,
}));

vi.mock('@/components/WatchVideoAd', () => ({
  default: () => null,
}));

vi.mock('@/components/business/AddListingChoiceModal', () => ({
  AddListingChoiceModal: () => null,
}));

vi.mock('@/components/business/ListingFormModal', () => ({
  ListingFormModal: () => null,
}));

vi.mock('@/components/business/BusinessProfileSection', () => ({
  BusinessProfileSection: () => <div data-testid="business-profile-section" />,
}));

vi.mock('@/components/business/StorefrontSection', () => ({
  StorefrontSection: () => null,
}));

vi.mock('@/components/business/AdvertisingSection', () => ({
  AdvertisingSection: () => null,
}));

vi.mock('@/components/business/PerformanceSection', () => ({
  PerformanceSection: () => null,
}));

vi.mock('@/components/business/VixoraBusinessAiAgentModal', () => ({
  default: () => null,
}));

vi.mock('@/components/growth/BusinessInsideModule', () => ({
  default: () => null,
}));

vi.mock('@/services/businessVerificationEngine', () => ({
  getUserVerificationRecord: vi.fn(async () =>
    state.isVerified
      ? { status: 'VERIFIED', verified_badge_granted: true }
      : null
  ),
  subscribeToUserVerification: vi.fn(() => () => {}),
}));

vi.mock('@/components/favorites/FavoriteButton', () => ({
  FavoriteButton: () => <button type="button">Save</button>,
}));

vi.mock('@/utils/conversionRates', () => ({
  DEFAULT_RATES: { gggPerEco: 25, nairaPerEco: 500, minRedeemGgg: 125 },
  getConversionRates: vi.fn().mockResolvedValue({ gggPerEco: 25, nairaPerEco: 500, minRedeemGgg: 125 }),
  gggToEco: vi.fn((c: number) => c / 25),
  ecoToNaira: vi.fn((e: number) => e * 500),
}));

vi.mock('@/integrations/supabase/client', () => {
  mockFrom.mockImplementation((table: string) => {
    if (table === 'task_wallets') {
      state.taskWalletQueries += 1;
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: {
                user_id: 'user-1',
                balance: state.walletBalance,
                total_funded: 20000,
                total_spent: 7500,
              },
              error: null,
            })),
          })),
        })),
        insert: vi.fn(async () => ({ data: null, error: null })),
      };
    }

    if (table === 'profiles') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: {
                credits: state.credits,
                login_bonus_credits: 0,
                display_name: 'Ada Biz',
                business_name: 'Ada Foods Ltd',
                email: 'ada@ggd.test',
                is_verified: state.isVerified,
                verification_status: state.isVerified ? 'VERIFIED' : 'UNVERIFIED',
              },
              error: null,
            })),
            single: vi.fn(async () => ({
              data: { credits: state.credits, email: 'ada@ggd.test' },
              error: null,
            })),
          })),
        })),
        update: vi.fn((patch: { credits: number }) => ({
          eq: vi.fn(() => ({
            gte: vi.fn((_col: string, minCredits: number) => ({
              select: vi.fn(() => ({
                single: vi.fn(async () => {
                  if (state.credits < minCredits) {
                    return { data: null, error: { message: 'Insufficient credits' } };
                  }
                  state.credits = patch.credits;
                  return { data: { credits: patch.credits }, error: null };
                }),
              })),
            })),
          })),
        })),
      };
    }

    if (table === 'marketing_apps') {
      let filteredId: string | null = null;
      const chain: any = {
        select: vi.fn(() => chain),
        order: vi.fn(() => chain),
        eq: vi.fn((col: string, val: any) => {
          if (col === 'id') filteredId = String(val);
          return chain;
        }),
        maybeSingle: vi.fn(async () => ({
          data: (filteredId ? state.apps.find((a) => a.id === filteredId) : state.apps[0]) || null,
          error: null,
        })),
        then: (resolve: any) => Promise.resolve({ data: state.apps, error: null }).then(resolve),
      };
      return chain;
    }

    if (table === 'user_app_redemptions') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn((_col: string, appId: string) => ({
              maybeSingle: vi.fn(async () => ({
                data: state.redeemedIds.includes(appId) ? { id: 'unlock-1' } : null,
                error: null,
              })),
            })),
            then: (resolve: any) =>
              Promise.resolve({
                data: state.redeemedIds.map((app_id) => ({ app_id })),
                error: null,
              }).then(resolve),
          })),
        })),
        insert: vi.fn(async (payload: { app_id: string }) => {
          if (!state.redeemedIds.includes(payload.app_id)) {
            state.redeemedIds.push(payload.app_id);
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
              if (key === 'credit_exchange_rate') return { data: { value: '0.48' }, error: null };
              if (key === 'redeem_digital_products_seeded_v1') return { data: { value: 'true' }, error: null };
              return { data: null, error: null };
            }),
          })),
          in: vi.fn(async () => ({ data: [], error: null })),
        })),
        upsert: vi.fn(async () => ({ data: null, error: null })),
      };
    }

    if (table === 'business_profiles') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: {
                id: 'bp-1',
                user_id: 'user-1',
                business_name: 'Ada Foods Ltd',
                is_verified: state.isVerified,
                verification_status: state.isVerified ? 'VERIFIED' : 'UNVERIFIED',
              },
              error: null,
            })),
          })),
        })),
      };
    }

    const emptyChain: any = {
      select: vi.fn(() => emptyChain),
      eq: vi.fn(() => emptyChain),
      in: vi.fn(() => emptyChain),
      gte: vi.fn(() => emptyChain),
      order: vi.fn(() => emptyChain),
      limit: vi.fn(async () => ({ data: [], error: null })),
      maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return emptyChain;
  });

  return {
    supabase: {
      auth: { getUser: mockGetUser },
      from: mockFrom,
      channel: mockChannel,
      removeChannel: mockRemoveChannel,
      functions: { invoke: mockInvoke },
    },
  };
});

import WalletHub from '@/components/WalletHub';
import { HeaderWallets } from '@/components/wallet/HeaderWallets';
import MarketingAppsMarketplace from '@/components/MarketingAppsMarketplace';
import BusinessTaskCreator from '@/components/BusinessTaskCreator';
import HomeDashboard from '@/components/HomeDashboard';
import { BusinessStorefront } from '@/components/BusinessStorefront';

describe('Wallet Access Control & Unified Redeem Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.credits = 320;
    state.walletBalance = 12500;
    state.taskWalletQueries = 0;
    state.isVerified = false;
    state.redeemedIds = [];
    state.apps = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: 'Growth Funnel Pro',
        description: 'Automated marketing funnel builder.',
        app_link: 'https://apps.ggd.test/funnel',
        credit_cost: 500,
        is_free: false,
        is_active: true,
        sort_order: 1,
      },
    ];
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'ada@ggd.test' } },
    });
  });

  it('hides Naira Wallet completely from unverified ordinary users in WalletHub and displays unified Redeem Hub button', async () => {
    render(
      <MemoryRouter>
        <WalletHub
          credits={320}
          onCreditsUpdate={vi.fn()}
          isPremium={false}
          isVerifiedBusiness={false}
          initialTab="task-wallet"
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('GGD Credit Wallet')).toBeInTheDocument();
    });

    expect(screen.queryByText('Syndicate Naira Wallet')).not.toBeInTheDocument();
    expect(screen.queryByText('Naira Wallet (₦)')).not.toBeInTheDocument();
    expect(state.taskWalletQueries).toBe(0);

    // Unified orange Redeem Hub button appears inside the Credit Wallet hero card and tab list
    const redeemBtns = screen.getAllByRole('button', { name: /Redeem Hub/i });
    expect(redeemBtns.length).toBeGreaterThanOrEqual(1);
    expect(redeemBtns[0].className).toContain('from-[#e67e22]');
  });

  it('shows Syndicate Naira Wallet tab and card in WalletHub when isVerifiedBusiness is true', async () => {
    render(
      <MemoryRouter>
        <WalletHub
          credits={650}
          onCreditsUpdate={vi.fn()}
          isPremium={false}
          isVerifiedBusiness={true}
          initialTab="task-wallet"
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('GGD Business & Credit Wallets')).toBeInTheDocument();
    });

    expect(screen.getByText('Syndicate Naira Wallet')).toBeInTheDocument();
    expect(screen.getByText('Naira Wallet (₦)')).toBeInTheDocument();
    expect(state.taskWalletQueries).toBeGreaterThan(0);
  });

  it('restricts HeaderWallets Naira pill & popover block strictly to verified businesses', () => {
    const { rerender } = render(
      <HeaderWallets
        walletBalance={12500}
        credits={320}
        isAdmin={false}
        isPremium={false}
        isBusiness={true}
        isVerifiedBusiness={false}
        isSyndicate={false}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.queryByTitle('Syndicate Business Naira Wallet')).not.toBeInTheDocument();

    rerender(
      <HeaderWallets
        walletBalance={12500}
        credits={320}
        isAdmin={false}
        isPremium={false}
        isBusiness={true}
        isVerifiedBusiness={true}
        isSyndicate={false}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByTitle('Syndicate Business Naira Wallet')).toBeInTheDocument();
  });

  it('uses unified RedeemProgressMeter, enabled Credits Remaining button, and confirmation modal inside MarketingAppsMarketplace', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <MarketingAppsMarketplace />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Growth Funnel Pro')).toBeInTheDocument();
    });

    expect(screen.getByText('320 / 500 credits')).toBeInTheDocument();
    expect(screen.getByText('64%')).toBeInTheDocument();
    expect(screen.getByText('180 more credits needed')).toBeInTheDocument();

    const remainingBtn = screen.getByRole('button', { name: '180 Credits Remaining' });
    expect(remainingBtn).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /View Full Details/i })).toBeInTheDocument();

    // Now test sufficient credits flow (650 >= 500)
    state.credits = 650;
    rerender(
      <MemoryRouter key="sufficient">
        <MarketingAppsMarketplace />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Redeem Now/i })).toBeInTheDocument();
    });

    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('650 credits available')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Redeem Now/i }));

    expect(screen.getByText('Confirm Credit Redemption')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Unlock/i }));

    await waitFor(() => {
      expect(screen.getByTestId('redeem-success-modal')).toBeInTheDocument();
    });
    expect(state.credits).toBe(150);
  });

  it('gates BusinessTaskCreator behind verification and exposes Syndicate Naira Wallet management for verified businesses', async () => {
    const { rerender } = render(
      <BusinessTaskCreator isVerifiedBusiness={false} onNavigate={vi.fn()} />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Verified Business Required for Syndicate Campaigns/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByText('New Campaign')).not.toBeInTheDocument();

    rerender(<BusinessTaskCreator isVerifiedBusiness={true} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Verified Business Syndicate Console')).toBeInTheDocument();
    });

    expect(screen.getByText('Syndicate Naira Wallet')).toBeInTheDocument();
    expect(screen.getByText('₦12,500')).toBeInTheDocument();

    // Open New Campaign and expand inline Syndicate Naira Wallet funding
    fireEvent.click(screen.getByRole('button', { name: /New Campaign/i }));
    await waitFor(() => {
      expect(screen.getByText(/Campaign Budget & Naira Wallet Check/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Fund \/ Manage Naira Wallet/i }));
    await waitFor(() => {
      expect(screen.getByText('Top Up Syndicate Naira Wallet')).toBeInTheDocument();
    });
  });

  it('hides Naira Wallet KPI card from ordinary users in HomeDashboard and displays Redeem Hub card', async () => {
    const { rerender } = render(
      <HomeDashboard
        credits={320}
        walletBalance={12500}
        isAdmin={false}
        isVerifiedBusiness={false}
        onNavigate={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Redeem Hub')).toBeInTheDocument();
    });

    expect(screen.queryByText('Naira Wallet')).not.toBeInTheDocument();
    expect(state.taskWalletQueries).toBe(0);

    rerender(
      <HomeDashboard
        credits={320}
        walletBalance={12500}
        isAdmin={false}
        isVerifiedBusiness={true}
        onNavigate={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Naira Wallet')).toBeInTheDocument();
    });
    expect(state.taskWalletQueries).toBeGreaterThan(0);
  });

  it('hides Naira Wallet tab completely from unverified ordinary users inside BusinessStorefront', async () => {
    state.isVerified = false;
    const { rerender } = render(
      <MemoryRouter>
        <BusinessStorefront onNavigate={vi.fn()} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Verification Required for Business Management')).toBeInTheDocument();
    });

    expect(screen.queryByText('Naira Wallet')).not.toBeInTheDocument();
    expect(state.taskWalletQueries).toBe(0);

    state.isVerified = true;
    rerender(
      <MemoryRouter key="verified-storefront">
        <BusinessStorefront onNavigate={vi.fn()} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Naira Wallet').length).toBeGreaterThan(0);
    });
  });
});
