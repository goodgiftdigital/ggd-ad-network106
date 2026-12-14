import React, { useState } from 'react';
import {
  Banknote, Coins, ArrowUpRight, Plus,
  Wallet, Shield, Crown, Briefcase, Users, ChevronDown, Smartphone
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useFeatureToggles } from '@/hooks/useFeatureToggles';
import { REDEEM_PRIMARY_BTN_CLASS } from '@/components/redeem/RedeemActionControls';

interface HeaderWalletsProps {
  walletBalance: number;
  credits: number;
  isAdmin: boolean;
  isPremium?: boolean;
  isBusiness?: boolean;
  isVerifiedBusiness?: boolean;
  isSyndicate?: boolean;
  onNavigate: (tab: string) => void;
  className?: string;
}

/**
 * Format currency compactly for small viewports to prevent header overflow
 */
function formatCompactNaira(amount: number): string {
  if (amount >= 1_000_000) {
    const val = amount / 1_000_000;
    return `₦${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}M`;
  }
  if (amount >= 100_000) {
    const val = amount / 1_000;
    return `₦${val.toFixed(0)}k`;
  }
  if (amount >= 10_000) {
    const val = amount / 1_000;
    return `₦${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}k`;
  }
  return `₦${amount.toLocaleString()}`;
}

function formatCompactCredits(credits: number, isAdmin: boolean): string {
  if (isAdmin) return '∞';
  if (credits >= 1_000_000) {
    const val = credits / 1_000_000;
    return `${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}M`;
  }
  if (credits >= 10_000) {
    const val = credits / 1_000;
    return `${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}k`;
  }
  return credits.toLocaleString();
}

export const HeaderWallets: React.FC<HeaderWalletsProps> = ({
  walletBalance,
  credits,
  isAdmin,
  isPremium,
  isBusiness,
  isVerifiedBusiness = false,
  isSyndicate,
  onNavigate,
  className = '',
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const { isEnabled } = useFeatureToggles();
  const showCreditWallet = isEnabled('credit_tasks') && isEnabled('task_wallet');
  const showAirtimeRedeem = isEnabled('credit_airtime_redeem');
  const showNairaWallet = Boolean(isVerifiedBusiness);

  if (!showNairaWallet && !showCreditWallet && !showAirtimeRedeem) {
    return null;
  }

  return (
    <div className={`flex items-center gap-1 sm:gap-2 flex-shrink-0 ${className}`}>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger asChild>
          <div className="flex items-center bg-card/95 border border-border/80 shadow-xs rounded-full min-h-[34px] sm:min-h-[38px] px-2 min-[390px]:px-2.5 sm:px-3 py-1 backdrop-blur-xs gap-1.5 sm:gap-2 cursor-pointer hover:border-orange-500/50 transition-all group whitespace-nowrap tabular-nums">
            {/* Verified Business Syndicate Naira Segment */}
            {showNairaWallet && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('task-wallet');
                }}
                className="flex items-center gap-1 text-[11px] sm:text-xs font-black text-emerald-700 dark:text-emerald-400 hover:opacity-80 transition-all tabular-nums"
                title="Syndicate Business Naira Wallet"
              >
                <Banknote className="h-3.5 w-3.5 shrink-0" />
                <span>{formatCompactNaira(walletBalance)}</span>
              </button>
            )}

            {showNairaWallet && showCreditWallet && (
              <div className="h-3.5 w-px bg-border/80 my-auto shrink-0" />
            )}

            {/* Credit Segment */}
            {showCreditWallet && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate(showAirtimeRedeem ? 'wallet' : 'fund-credits');
                }}
                className="flex items-center gap-1 text-[11px] sm:text-xs font-black text-orange-700 dark:text-orange-400 hover:opacity-80 transition-all tabular-nums"
                title="Advertising Credits Wallet"
              >
                <Coins className="h-3.5 w-3.5 shrink-0" />
                <span>{formatCompactCredits(credits, isAdmin)}</span>
                <span className="text-[9px] font-extrabold opacity-75">cr</span>
              </button>
            )}

            {!showNairaWallet && !showCreditWallet && showAirtimeRedeem && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('redeem-airtime');
                }}
                className="flex items-center gap-1 text-[11px] sm:text-xs font-black text-orange-700 dark:text-orange-400"
              >
                <Smartphone className="h-3.5 w-3.5 shrink-0" />
                <span>Redeem Hub</span>
              </button>
            )}

            <ChevronDown className="h-3 w-3 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
          </div>
        </PopoverTrigger>
        <PopoverContent className="w-72 max-w-[calc(100vw-1rem)] p-3 text-card-foreground shadow-xl rounded-2xl border-border/80 z-50" align="end">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-border/50 pb-2">
              <div className="flex items-center gap-1.5">
                <Wallet className="h-4 w-4 text-orange-500" />
                <span className="text-xs font-black">Wallet Overview</span>
              </div>
              {isAdmin ? (
                <Badge variant="outline" className="text-[9px] font-bold text-red-500 border-red-500/30">Admin Unlimited</Badge>
              ) : isPremium ? (
                <Badge variant="outline" className="text-[9px] font-bold text-amber-500 border-amber-500/30">VIP Premium</Badge>
              ) : null}
            </div>

            {/* Verified Business Naira Wallet Detail */}
            {showNairaWallet && (
              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <Banknote className="h-3.5 w-3.5" /> Syndicate Naira Wallet
                  </span>
                  <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                    ₦{walletBalance.toLocaleString()}
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">
                  Verified business funding pool for creating Syndicate campaigns.
                </p>
                <div className="grid grid-cols-2 gap-1.5 mt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full h-8 text-[10px] font-bold border-emerald-500/30 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-lg gap-1"
                    onClick={() => {
                      setPopoverOpen(false);
                      onNavigate('task-wallet');
                    }}
                  >
                    Naira Wallet <ArrowUpRight className="h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full h-8 text-[10px] font-bold border-emerald-500/30 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-lg gap-1"
                    onClick={() => {
                      setPopoverOpen(false);
                      onNavigate('business-tasks');
                    }}
                  >
                    <Briefcase className="h-3 w-3" /> Syndicate
                  </Button>
                </div>
              </div>
            )}

            {/* Credit Wallet Detail with Unified Redeem Hub Button */}
            {(showCreditWallet || showAirtimeRedeem) && (
              <div className="bg-orange-500/10 border border-orange-500/25 rounded-xl p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-orange-700 dark:text-orange-400 flex items-center gap-1">
                    <Coins className="h-3.5 w-3.5" /> Advertising Credits
                  </span>
                  <span className="text-xs font-black text-orange-700 dark:text-orange-300 tabular-nums">
                    {isAdmin ? 'Unlimited' : `${credits.toLocaleString()} cr`}
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">
                  Used to run campaigns, broadcast ads &amp; unlock items in Redeem Hub.
                </p>
                <div className={`grid ${showAirtimeRedeem && showCreditWallet ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 mt-2`}>
                  {showAirtimeRedeem && (
                    <Button
                      size="sm"
                      className={`w-full h-8 text-[10px] font-bold rounded-lg gap-1 ${REDEEM_PRIMARY_BTN_CLASS}`}
                      onClick={() => {
                        setPopoverOpen(false);
                        onNavigate('redeem-airtime');
                      }}
                    >
                      <Smartphone className="h-3 w-3 shrink-0" />
                      Redeem Hub
                    </Button>
                  )}
                  {showCreditWallet && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full h-8 text-[10px] font-bold border-orange-500/30 text-orange-700 dark:text-orange-300 hover:bg-orange-500/10 rounded-lg gap-1"
                      onClick={() => {
                        setPopoverOpen(false);
                        onNavigate('fund-credits');
                      }}
                    >
                      <Plus className="h-3 w-3" /> Top Up
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* Role Indicators (visible on wide desktop so compact tablets never crowd wallets) */}
      <div className="hidden xl:flex items-center gap-1">
        {isAdmin && (
          <span title="Administrator Access">
            <Shield className="h-4 w-4 text-red-500" />
          </span>
        )}
        {isPremium && (
          <span title="VIP Premium Member">
            <Crown className="h-4 w-4 text-yellow-500" />
          </span>
        )}
        {(isVerifiedBusiness || isBusiness) && (
          <span title={isVerifiedBusiness ? 'Verified Business' : 'Business Account'}>
            <Briefcase className="h-4 w-4 text-blue-500" />
          </span>
        )}
        {isSyndicate && (
          <span title="Syndicate Member">
            <Users className="h-4 w-4 text-purple-500" />
          </span>
        )}
      </div>
    </div>
  );
};
