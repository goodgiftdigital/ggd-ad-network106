export interface RedeemProgressOptions {
  isFree?: boolean;
}

export interface RedeemProgressResult {
  normalizedCost: number;
  normalizedBalance: number;
  isFree: boolean;
  canRedeem: boolean;
  remainingCredits: number;
  progressPercent: number;
  statusText: string;
  shortageText: string | null;
  buttonLabel: string;
}

export function normalizeCreditAmount(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return Math.round(value * 100) / 100;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * 100) / 100;
  }
  return 0;
}

export function formatCreditNumber(value: number): string {
  return normalizeCreditAmount(value).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });
}

/**
 * Computes consistent redemption progress, remaining credits needed, and UI copy
 * across all Redeem Hub categories without disabling insufficient-credit items.
 */
export function calculateRedeemProgress(
  creditCost: unknown,
  availableBalance: unknown,
  options: RedeemProgressOptions = {}
): RedeemProgressResult {
  const rawCost = normalizeCreditAmount(creditCost);
  const isFree = Boolean(options.isFree) || rawCost <= 0;
  const normalizedCost = isFree ? 0 : rawCost;
  const normalizedBalance = normalizeCreditAmount(availableBalance);

  if (isFree) {
    return {
      normalizedCost: 0,
      normalizedBalance,
      isFree: true,
      canRedeem: true,
      remainingCredits: 0,
      progressPercent: 100,
      statusText: 'Free access',
      shortageText: null,
      buttonLabel: 'Launch Free',
    };
  }

  const canRedeem = normalizedBalance >= normalizedCost;
  const remainingCredits = canRedeem
    ? 0
    : Math.max(0, Math.round((normalizedCost - normalizedBalance) * 100) / 100);

  // Never show 100% while credits remain needed; clamp safely to [0, 100].
  const progressPercent = canRedeem
    ? 100
    : normalizedBalance <= 0
    ? 0
    : Math.min(99, Math.max(0, Math.floor((normalizedBalance / normalizedCost) * 100)));

  const costText = formatCreditNumber(normalizedCost);
  const balanceText = formatCreditNumber(normalizedBalance);
  const remainingText = formatCreditNumber(remainingCredits);

  return {
    normalizedCost,
    normalizedBalance,
    isFree: false,
    canRedeem,
    remainingCredits,
    progressPercent,
    statusText: canRedeem
      ? `${balanceText} credits available`
      : `${balanceText} / ${costText} credits`,
    shortageText: canRedeem ? null : `${remainingText} more credits needed`,
    buttonLabel: canRedeem ? 'Redeem Now' : `${remainingText} Credits Remaining`,
  };
}
