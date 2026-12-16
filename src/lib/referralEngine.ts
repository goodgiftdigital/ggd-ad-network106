export type ReferralQualifyingCategory =
  | 'naira_wallet_funding'
  | 'advertising_purchases'
  | 'account_activation'
  | 'subscriptions_plans'
  | 'other_paid_services';

export interface ReferralCategoryToggles {
  naira_wallet_funding: boolean;
  advertising_purchases: boolean;
  account_activation: boolean;
  subscriptions_plans: boolean;
  other_paid_services: boolean;
}

export interface ReferralProgramSettings {
  enabled: boolean;
  percentage: number;
  categories: ReferralCategoryToggles;
}

export type ReferralTransactionStatus = 'completed' | 'pending' | 'reversed' | 'legacy';
export type ReferralEntryType = 'commission' | 'reversal_adjustment' | 'legacy';

export interface ReferralEarningRecord {
  id: string;
  referrer_id: string;
  referred_user_id: string;
  source?: string | null;
  source_amount?: number | null;
  credits_earned?: number | null;
  payment_reference?: string | null;
  payment_category?: string | null;
  payment_type?: string | null;
  gross_amount?: number | null;
  gateway_fee?: number | null;
  net_amount?: number | null;
  commission_percentage?: number | null;
  commission_amount?: number | null;
  status?: string | null;
  entry_type?: string | null;
  parent_earning_id?: string | null;
  reversal_reason?: string | null;
  reversed_at?: string | null;
  created_at: string;
}

export interface ReferralAccountRecord {
  user_id: string;
  available_balance: number;
  pending_balance: number;
  total_earned: number;
  total_reversed: number;
  total_withdrawn: number;
  updated_at?: string | null;
}

export const DEFAULT_REFERRAL_CATEGORIES: ReferralCategoryToggles = {
  naira_wallet_funding: true,
  advertising_purchases: true,
  account_activation: true,
  subscriptions_plans: true,
  other_paid_services: false,
};

export const REFERRAL_CATEGORY_LABELS: Record<
  ReferralQualifyingCategory,
  { label: string; description: string }
> = {
  naira_wallet_funding: {
    label: 'Naira Wallet Funding',
    description: 'Verified Syndicate Naira wallet deposits via Paystack.',
  },
  advertising_purchases: {
    label: 'Advertising Purchases',
    description: 'Paid advert extensions, banner placements, and campaign funding.',
  },
  account_activation: {
    label: 'Account Activation Payments',
    description: 'One-time onboarding & account activation payments.',
  },
  subscriptions_plans: {
    label: 'Subscriptions & Paid Plans',
    description: 'Premium membership tiers, vendor plans, and Co-Owner upgrades.',
  },
  other_paid_services: {
    label: 'Other Paid GGD Services',
    description: 'Paid Credit Top-Ups, Digital Store products, and add-on services enabled by admin.',
  },
};

export const DISQUALIFIED_REFERRAL_SOURCES = new Set([
  'daily_task',
  'daily_tasks',
  'task_reward',
  'task_completion',
  'signup_bonus',
  'login_bonus',
  'promo_credit',
  'promotional_credit',
  'referral_commission',
  'internal_transfer',
  'credit_transfer',
  'manual_credit',
  'manual_reward',
  'admin_override',
  'admin_grant',
  'refund',
  'reversed',
  'credits',
]);

export function roundCurrencyNaira(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Maps a raw payment type to an admin-toggleable referral category.
 * Returns null for all non-qualifying / disqualified sources (daily tasks, bonuses, transfers, etc.).
 */
export function mapPaymentTypeToReferralCategory(
  rawPaymentType?: string | null
): ReferralQualifyingCategory | null {
  const normalized = String(rawPaymentType || '')
    .trim()
    .toLowerCase();

  if (!normalized || DISQUALIFIED_REFERRAL_SOURCES.has(normalized)) {
    return null;
  }

  if (normalized === 'task_wallet_funding' || normalized === 'naira_wallet_funding') {
    return 'naira_wallet_funding';
  }

  if (
    normalized === 'ad_extension' ||
    normalized === 'ad_purchase' ||
    normalized === 'advertising_purchase' ||
    normalized === 'banner_ad' ||
    normalized === 'banner_ad_purchase' ||
    normalized === 'campaign_funding' ||
    normalized === 'campaign_payment'
  ) {
    return 'advertising_purchases';
  }

  if (normalized === 'user_activation' || normalized === 'account_activation') {
    return 'account_activation';
  }

  if (
    normalized === 'premium_upgrade' ||
    normalized === 'vendor_upgrade' ||
    normalized === 'co_owner_upgrade' ||
    normalized === 'subscription' ||
    normalized === 'paid_plan'
  ) {
    return 'subscriptions_plans';
  }

  if (
    normalized === 'credit_purchase' ||
    normalized === 'digital_product' ||
    normalized === 'jingle_purchase' ||
    normalized === 'other_paid_service'
  ) {
    return 'other_paid_services';
  }

  return null;
}

/**
 * Parses app_settings rows into ReferralProgramSettings without hardcoding an arbitrary percentage.
 * Preserves whatever `referral_percentage` is already configured.
 */
export function parseReferralSettings(
  settingsRows: Array<{ key?: string | null; value?: string | null }> | Record<string, string | undefined>
): ReferralProgramSettings {
  const map: Record<string, string> = {};
  if (Array.isArray(settingsRows)) {
    for (const row of settingsRows) {
      if (row?.key) map[row.key] = String(row.value ?? '');
    }
  } else if (settingsRows && typeof settingsRows === 'object') {
    for (const [k, v] of Object.entries(settingsRows)) {
      if (v !== undefined) map[k] = String(v);
    }
  }

  const enabledRaw = String(map.referral_commissions_enabled ?? 'true').trim().toLowerCase();
  const enabled = !['false', '0', 'no', 'off'].includes(enabledRaw);

  const pctParsed = parseFloat(String(map.referral_percentage ?? '0'));
  const percentage =
    Number.isFinite(pctParsed) && pctParsed >= 0 ? Math.min(100, pctParsed) : 0;

  let categories: ReferralCategoryToggles = { ...DEFAULT_REFERRAL_CATEGORIES };
  const rawCats = map.referral_qualifying_categories;
  if (rawCats && rawCats.trim()) {
    try {
      const parsed = JSON.parse(rawCats);
      if (parsed && typeof parsed === 'object') {
        categories = {
          naira_wallet_funding:
            typeof parsed.naira_wallet_funding === 'boolean'
              ? parsed.naira_wallet_funding
              : DEFAULT_REFERRAL_CATEGORIES.naira_wallet_funding,
          advertising_purchases:
            typeof parsed.advertising_purchases === 'boolean'
              ? parsed.advertising_purchases
              : DEFAULT_REFERRAL_CATEGORIES.advertising_purchases,
          account_activation:
            typeof parsed.account_activation === 'boolean'
              ? parsed.account_activation
              : DEFAULT_REFERRAL_CATEGORIES.account_activation,
          subscriptions_plans:
            typeof parsed.subscriptions_plans === 'boolean'
              ? parsed.subscriptions_plans
              : DEFAULT_REFERRAL_CATEGORIES.subscriptions_plans,
          other_paid_services:
            typeof parsed.other_paid_services === 'boolean'
              ? parsed.other_paid_services
              : DEFAULT_REFERRAL_CATEGORIES.other_paid_services,
        };
      }
    } catch {
      // Keep default categories if setting JSON is invalid
    }
  }

  return { enabled, percentage, categories };
}

/**
 * Authoritative One-Level Net Receipt Commission Formula:
 * Net Amount = MAX(0, Gross Amount - Payment Gateway Charges)
 * Referral Commission = (Net Amount × Admin Referral Percentage) ÷ 100
 */
export function calculateReferralCommission(input: {
  grossAmountNaira: number;
  gatewayFeeNaira?: number | null;
  commissionPercentage: number;
}): {
  grossAmountNaira: number;
  gatewayFeeNaira: number;
  netAmountNaira: number;
  commissionPercentage: number;
  commissionAmountNaira: number;
} {
  const grossAmountNaira = roundCurrencyNaira(Math.max(0, Number(input.grossAmountNaira) || 0));
  const rawFee = Number(input.gatewayFeeNaira ?? 0);
  const gatewayFeeNaira = roundCurrencyNaira(
    Number.isFinite(rawFee) && rawFee >= 0 ? Math.min(grossAmountNaira, rawFee) : 0
  );
  const netAmountNaira = roundCurrencyNaira(Math.max(0, grossAmountNaira - gatewayFeeNaira));
  const pct = Number.isFinite(Number(input.commissionPercentage))
    ? Math.max(0, Math.min(100, Number(input.commissionPercentage)))
    : 0;
  const commissionAmountNaira = roundCurrencyNaira((netAmountNaira * pct) / 100);

  return {
    grossAmountNaira,
    gatewayFeeNaira,
    netAmountNaira,
    commissionPercentage: pct,
    commissionAmountNaira,
  };
}

/**
 * Extracts Paystack gateway charge in Naira strictly from verified server/webhook Paystack data (`fees` in kobo).
 */
export function extractPaystackGatewayFeeNaira(paystackTxData: any): number {
  const rawFeesKobo = paystackTxData?.fees;
  if (typeof rawFeesKobo === 'number' && Number.isFinite(rawFeesKobo) && rawFeesKobo >= 0) {
    return roundCurrencyNaira(rawFeesKobo / 100);
  }
  return 0;
}

/**
 * Summarizes a user's referral earnings and transaction ledger for the User & Admin Dashboards.
 */
export function summarizeReferralAccount(
  account: Partial<ReferralAccountRecord> | null | undefined,
  records: ReferralEarningRecord[]
): {
  qualifyingTransactionsCount: number;
  totalEarnedNaira: number;
  availableBalanceNaira: number;
  pendingBalanceNaira: number;
  reversedAmountNaira: number;
  legacyCreditsEarned: number;
} {
  let qualifyingTransactionsCount = 0;
  let computedEarned = 0;
  let computedPending = 0;
  let computedReversed = 0;
  let legacyCreditsEarned = 0;

  for (const row of records || []) {
    const entryType = String(row.entry_type || (row.payment_reference ? 'commission' : 'legacy'));
    const status = String(row.status || (entryType === 'legacy' ? 'legacy' : 'completed'));
    const commAmount = Number(row.commission_amount ?? 0);

    if (entryType === 'legacy') {
      legacyCreditsEarned += Number(row.credits_earned ?? 0);
      continue;
    }

    if (entryType === 'commission') {
      if (status === 'completed') {
        qualifyingTransactionsCount += 1;
        computedEarned = roundCurrencyNaira(computedEarned + Math.max(0, commAmount));
      } else if (status === 'pending') {
        computedPending = roundCurrencyNaira(computedPending + Math.max(0, commAmount));
      } else if (status === 'reversed') {
        qualifyingTransactionsCount += 1;
        computedEarned = roundCurrencyNaira(computedEarned + Math.max(0, commAmount));
        computedReversed = roundCurrencyNaira(computedReversed + Math.max(0, commAmount));
      }
    }
  }

  const totalEarnedNaira =
    typeof account?.total_earned === 'number' && account.total_earned > 0
      ? roundCurrencyNaira(account.total_earned)
      : computedEarned;

  const reversedAmountNaira =
    typeof account?.total_reversed === 'number' && account.total_reversed > 0
      ? roundCurrencyNaira(account.total_reversed)
      : computedReversed;

  const pendingBalanceNaira =
    typeof account?.pending_balance === 'number' && account.pending_balance > 0
      ? roundCurrencyNaira(account.pending_balance)
      : computedPending;

  const availableBalanceNaira =
    typeof account?.available_balance === 'number'
      ? roundCurrencyNaira(account.available_balance)
      : roundCurrencyNaira(Math.max(0, totalEarnedNaira - reversedAmountNaira));

  return {
    qualifyingTransactionsCount,
    totalEarnedNaira,
    availableBalanceNaira,
    pendingBalanceNaira,
    reversedAmountNaira,
    legacyCreditsEarned,
  };
}
