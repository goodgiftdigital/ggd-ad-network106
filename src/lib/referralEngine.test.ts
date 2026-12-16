import { describe, it, expect } from 'vitest';
import {
  calculateReferralCommission,
  DISQUALIFIED_REFERRAL_SOURCES,
  extractPaystackGatewayFeeNaira,
  mapPaymentTypeToReferralCategory,
  parseReferralSettings,
  summarizeReferralAccount,
  type ReferralEarningRecord,
} from './referralEngine';

describe('GGD One-Level Referral Commission Engine', () => {
  it('calculates net-receipt commission strictly as (Gross - GatewayFee) * Percentage / 100', () => {
    const res = calculateReferralCommission({
      grossAmountNaira: 1000,
      gatewayFeeNaira: 25,
      commissionPercentage: 5,
    });

    expect(res.grossAmountNaira).toBe(1000);
    expect(res.gatewayFeeNaira).toBe(25);
    expect(res.netAmountNaira).toBe(975);
    // 5% of 975 = 48.75 (NOT 50.00 from 1000)
    expect(res.commissionAmountNaira).toBe(48.75);
  });

  it('extracts Paystack fees strictly from kobo integer field on verified payload', () => {
    expect(extractPaystackGatewayFeeNaira({ fees: 2500 })).toBe(25);
    expect(extractPaystackGatewayFeeNaira({ fees: 15750 })).toBe(157.5);
    expect(extractPaystackGatewayFeeNaira({ fees: null })).toBe(0);
    expect(extractPaystackGatewayFeeNaira({})).toBe(0);
  });

  it('maps qualifying paid categories and blocks all disqualified sources', () => {
    expect(mapPaymentTypeToReferralCategory('task_wallet_funding')).toBe('naira_wallet_funding');
    expect(mapPaymentTypeToReferralCategory('ad_extension')).toBe('advertising_purchases');
    expect(mapPaymentTypeToReferralCategory('ad_purchase')).toBe('advertising_purchases');
    expect(mapPaymentTypeToReferralCategory('campaign_funding')).toBe('advertising_purchases');
    expect(mapPaymentTypeToReferralCategory('user_activation')).toBe('account_activation');
    expect(mapPaymentTypeToReferralCategory('premium_upgrade')).toBe('subscriptions_plans');
    expect(mapPaymentTypeToReferralCategory('co_owner_upgrade')).toBe('subscriptions_plans');
    expect(mapPaymentTypeToReferralCategory('credit_purchase')).toBe('other_paid_services');

    // Disqualified transactions must return null (Scenario 2 & 3)
    for (const source of Array.from(DISQUALIFIED_REFERRAL_SOURCES)) {
      expect(mapPaymentTypeToReferralCategory(source)).toBeNull();
    }
    expect(mapPaymentTypeToReferralCategory('daily_task')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('signup_bonus')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('login_bonus')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('promo_credit')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('referral_commission')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('internal_transfer')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('manual_credit')).toBeNull();
    expect(mapPaymentTypeToReferralCategory('refund')).toBeNull();
  });

  it('preserves admin-configured referral_percentage and parses category toggles cleanly', () => {
    const settings = parseReferralSettings([
      { key: 'referral_commissions_enabled', value: 'true' },
      { key: 'referral_percentage', value: '7.5' },
      {
        key: 'referral_qualifying_categories',
        value: JSON.stringify({
          naira_wallet_funding: true,
          advertising_purchases: false,
          account_activation: true,
          subscriptions_plans: true,
          other_paid_services: true,
        }),
      },
    ]);

    expect(settings.enabled).toBe(true);
    expect(settings.percentage).toBe(7.5);
    expect(settings.categories.naira_wallet_funding).toBe(true);
    expect(settings.categories.advertising_purchases).toBe(false);
    expect(settings.categories.other_paid_services).toBe(true);

    // Zero hardcoded fallback percentage when setting is missing or 0
    const zeroSettings = parseReferralSettings([
      { key: 'referral_commissions_enabled', value: 'false' },
    ]);
    expect(zeroSettings.enabled).toBe(false);
    expect(zeroSettings.percentage).toBe(0);
  });

  it('summarizes referral account balances, reversals, and preserved legacy records cleanly', () => {
    const records: ReferralEarningRecord[] = [
      {
        id: '1',
        referrer_id: 'ref-A',
        referred_user_id: 'user-B',
        payment_reference: 'ref_01',
        payment_category: 'naira_wallet_funding',
        gross_amount: 1000,
        gateway_fee: 25,
        net_amount: 975,
        commission_percentage: 5,
        commission_amount: 48.75,
        status: 'completed',
        entry_type: 'commission',
        created_at: '2026-12-16T09:00:00Z',
      },
      {
        id: '2',
        referrer_id: 'ref-A',
        referred_user_id: 'user-C',
        payment_reference: 'ref_02',
        payment_category: 'advertising_purchases',
        gross_amount: 2000,
        gateway_fee: 50,
        net_amount: 1950,
        commission_percentage: 5,
        commission_amount: 97.5,
        status: 'reversed',
        entry_type: 'commission',
        reversal_reason: 'Paystack refund',
        created_at: '2026-12-16T10:00:00Z',
      },
      {
        id: '3',
        referrer_id: 'ref-A',
        referred_user_id: 'user-C',
        payment_reference: 'ref_02',
        payment_category: 'advertising_purchases',
        commission_amount: -97.5,
        status: 'reversed',
        entry_type: 'reversal_adjustment',
        created_at: '2026-12-16T11:00:00Z',
      },
      {
        id: '4',
        referrer_id: 'ref-A',
        referred_user_id: 'user-D',
        credits_earned: 25,
        status: 'legacy',
        entry_type: 'legacy',
        created_at: '2026-11-01T10:00:00Z',
      },
    ];

    const summary = summarizeReferralAccount(null, records);
    expect(summary.qualifyingTransactionsCount).toBe(2);
    expect(summary.totalEarnedNaira).toBe(146.25);
    expect(summary.reversedAmountNaira).toBe(97.5);
    expect(summary.availableBalanceNaira).toBe(48.75);
    expect(summary.pendingBalanceNaira).toBe(0);
    expect(summary.legacyCreditsEarned).toBe(25);
  });
});
