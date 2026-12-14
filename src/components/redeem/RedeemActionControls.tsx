import React from 'react';
import { Button } from '@/components/ui/button';
import { ArrowUpRight, Coins, Copy, Unlock } from 'lucide-react';
import type { RedeemProgressResult } from '@/lib/redeemProgress';

/**
 * Shared design tokens across every Redeem Hub card, Marketplace card, Detail CTA,
 * Wallet Hub Redeem trigger, and Header Wallet Redeem button.
 */
export const REDEEM_PRIMARY_BTN_CLASS =
  'bg-gradient-to-r from-[#e67e22] via-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white shadow-xs transition-all cursor-pointer';

export const REDEEM_SHORTAGE_BTN_CLASS =
  'bg-orange-500/12 hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/45 shadow-xs transition-all cursor-pointer';

export const REDEEM_FREE_BTN_CLASS =
  'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs transition-all cursor-pointer';

export const REDEEM_OPEN_BTN_CLASS =
  'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all cursor-pointer';

export const REDEEM_PROGRESS_FILL_CLASS =
  'h-full rounded-full bg-gradient-to-r from-[#e67e22] via-orange-500 to-amber-500 transition-[width] duration-500 ease-out';

interface RedeemProgressMeterProps {
  itemId: string;
  title: string;
  progress: RedeemProgressResult;
  compact?: boolean;
  className?: string;
}

export const RedeemProgressMeter: React.FC<RedeemProgressMeterProps> = ({
  itemId,
  title,
  progress,
  compact = false,
  className = '',
}) => {
  const canAfford = progress.canRedeem;

  return (
    <div
      className={`space-y-1.5 ${compact ? 'pt-1 border-t border-border/50' : 'p-3 rounded-2xl bg-muted/40 border border-border/70'} ${className}`}
      data-testid={`redeem-progress-${itemId}`}
    >
      <div
        className={`flex items-center justify-between gap-1.5 leading-tight ${
          compact ? 'text-[10px] sm:text-[11px]' : 'text-xs'
        }`}
      >
        <span
          className={`font-bold tabular-nums truncate ${
            canAfford ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
          }`}
        >
          {progress.statusText}
        </span>
        <span
          className={`font-black tabular-nums shrink-0 ${
            canAfford ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400'
          }`}
        >
          {progress.progressPercent}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={`${title} redemption progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.progressPercent}
        className="h-2 w-full rounded-full bg-muted overflow-hidden border border-border/40"
      >
        <div
          className={REDEEM_PROGRESS_FILL_CLASS}
          style={{ width: `${progress.progressPercent}%` }}
        />
      </div>

      {progress.shortageText && (
        <p
          className={`font-semibold text-orange-600 dark:text-orange-400 tabular-nums leading-tight ${
            compact ? 'text-[10px] sm:text-[11px]' : 'text-[11px]'
          }`}
        >
          {progress.shortageText}
        </p>
      )}
    </div>
  );
};

interface RedeemActionButtonsProps {
  isRedeemed: boolean;
  progress: RedeemProgressResult;
  onRedeemOrLaunch: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenUnlocked: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onCopyLink?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  unlockedLabel?: string;
}

export const RedeemActionButtons: React.FC<RedeemActionButtonsProps> = ({
  isRedeemed,
  progress,
  onRedeemOrLaunch,
  onOpenUnlocked,
  onCopyLink,
  unlockedLabel = 'Open',
}) => {
  if (isRedeemed) {
    return (
      <div className="flex items-center gap-1.5 w-full">
        <Button
          type="button"
          onClick={onOpenUnlocked}
          className={`flex-1 min-h-[44px] sm:h-10 px-2.5 rounded-xl font-bold text-[11px] sm:text-xs gap-1 ${REDEEM_OPEN_BTN_CLASS}`}
        >
          <span className="truncate">{unlockedLabel}</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
        </Button>
        {onCopyLink && (
          <Button
            type="button"
            variant="outline"
            onClick={onCopyLink}
            aria-label="Copy link"
            title="Copy access link"
            className="min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 p-0 rounded-xl shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    );
  }

  if (progress.isFree) {
    return (
      <Button
        type="button"
        onClick={onRedeemOrLaunch}
        className={`w-full min-h-[44px] sm:h-10 rounded-xl font-bold text-[11px] sm:text-xs gap-1.5 ${REDEEM_FREE_BTN_CLASS}`}
      >
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
        <span>{progress.buttonLabel}</span>
      </Button>
    );
  }

  const canAfford = progress.canRedeem;

  return (
    <Button
      type="button"
      onClick={onRedeemOrLaunch}
      className={`w-full min-h-[44px] sm:h-10 h-auto py-2 px-2.5 rounded-xl font-bold text-[11px] sm:text-xs leading-tight gap-1.5 tabular-nums whitespace-normal text-center ${
        canAfford ? REDEEM_PRIMARY_BTN_CLASS : REDEEM_SHORTAGE_BTN_CLASS
      }`}
    >
      {canAfford ? (
        <Unlock className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Coins className="h-3.5 w-3.5 shrink-0" />
      )}
      <span>{progress.buttonLabel}</span>
    </Button>
  );
};
