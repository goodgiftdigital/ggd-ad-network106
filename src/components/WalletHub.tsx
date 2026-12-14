import React, { useState, useEffect, useRef } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Wallet, Send, Coins, TrendingUp, Banknote, ShieldCheck, Smartphone, Briefcase } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import CreditFunding from "@/components/CreditFunding";
import CreditTransfer from "@/components/CreditTransfer";
import TaskWalletFunding, { GGD_TASK_WALLET_UPDATED_EVENT } from "@/components/TaskWalletFunding";
import TaskCreditWithdrawal from "@/components/TaskCreditWithdrawal";
import CreditRedeemAirtime from "@/components/CreditRedeemAirtime";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { useVerifiedBusinessAccess } from "@/hooks/useVerifiedBusinessAccess";
import { REDEEM_PRIMARY_BTN_CLASS } from "@/components/redeem/RedeemActionControls";

export type WalletHubTab = 'task-wallet' | 'buy' | 'transfer' | 'redeem' | 'withdraw';

interface WalletHubProps {
  credits: number;
  onCreditsUpdate: (c: number) => void;
  onWalletUpdate?: (bal: number) => void;
  onNavigate?: (tab: string) => void;
  isPremium: boolean;
  isVerifiedBusiness?: boolean;
  initialTab?: WalletHubTab;
}

const WalletHub = ({
  credits,
  onCreditsUpdate,
  onWalletUpdate,
  onNavigate,
  isPremium,
  isVerifiedBusiness: verifiedProp,
  initialTab,
}: WalletHubProps) => {
  const { isEnabled } = useFeatureToggles();
  const businessAccess = useVerifiedBusinessAccess();
  const canAccessNairaWallet = verifiedProp !== undefined ? verifiedProp : businessAccess.isVerifiedBusiness;

  const isCreditWalletEnabled = isEnabled('credit_wallet') && isEnabled('task_wallet');
  const isWalletTransferEnabled = isEnabled('wallet_transfer') && isEnabled('credit_transfer');
  const isRedeemEnabled = isEnabled('credit_airtime_redeem');
  const isRedeemAllowed = isRedeemEnabled;
  const isTransferAllowed = isCreditWalletEnabled && isWalletTransferEnabled;

  const resolveValidTab = (requested?: WalletHubTab): WalletHubTab => {
    const defaultOrdinaryTab: WalletHubTab = isRedeemAllowed
      ? 'redeem'
      : isCreditWalletEnabled
      ? 'buy'
      : 'withdraw';

    if (!requested) {
      return canAccessNairaWallet ? 'task-wallet' : defaultOrdinaryTab;
    }
    if (requested === 'task-wallet') {
      return canAccessNairaWallet ? 'task-wallet' : defaultOrdinaryTab;
    }
    if (requested === 'withdraw') return 'withdraw';
    if (requested === 'redeem') {
      return isRedeemAllowed ? 'redeem' : canAccessNairaWallet ? 'task-wallet' : defaultOrdinaryTab;
    }
    if (requested === 'transfer') {
      return isTransferAllowed ? 'transfer' : defaultOrdinaryTab;
    }
    if (requested === 'buy') {
      return isCreditWalletEnabled ? 'buy' : defaultOrdinaryTab;
    }
    return canAccessNairaWallet ? 'task-wallet' : defaultOrdinaryTab;
  };

  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [activeTab, setActiveTab] = useState<WalletHubTab>(() => resolveValidTab(initialTab));
  const [taskWallet, setTaskWallet] = useState<any>(null);
  const channelRef = useRef<any>(null);
  const walletChannelRef = useRef<any>(null);
  const onCreditsUpdateRef = useRef(onCreditsUpdate);
  const onWalletUpdateRef = useRef(onWalletUpdate);

  useEffect(() => {
    onCreditsUpdateRef.current = onCreditsUpdate;
  }, [onCreditsUpdate]);

  useEffect(() => {
    onWalletUpdateRef.current = onWalletUpdate;
  }, [onWalletUpdate]);

  // Keep activeTab valid when toggles or verification access change
  useEffect(() => {
    const validated = resolveValidTab(activeTab);
    if (validated !== activeTab) {
      setActiveTab(validated);
    }
  }, [isCreditWalletEnabled, isTransferAllowed, isRedeemAllowed, canAccessNairaWallet, activeTab]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(resolveValidTab(initialTab));
    }
  }, [initialTab, isCreditWalletEnabled, isTransferAllowed, isRedeemAllowed, canAccessNairaWallet]);

  useEffect(() => {
    let isMounted = true;
    let localWalletChannel: any = null;
    let localBalanceChannel: any = null;

    (async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'credit_exchange_rate')
        .maybeSingle();

      const v = parseFloat(data?.value || '');
      if (v > 0 && isMounted) setExchangeRate(v);

      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user || !isMounted) return;

      const uid = authData.user.id;
      const instanceKey = `${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      if (walletChannelRef.current) {
        void supabase.removeChannel(walletChannelRef.current);
        walletChannelRef.current = null;
      }
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }

      // Only verified businesses creating Syndicate tasks load/subscribe to task_wallets
      if (canAccessNairaWallet) {
        let { data: wData } = await supabase
          .from('task_wallets')
          .select('*')
          .eq('user_id', uid)
          .maybeSingle();

        if (!isMounted) return;

        if (!wData) {
          try {
            await supabase.from('task_wallets').insert({ user_id: uid, balance: 0, total_funded: 0 } as any);
            const { data: createdW } = await supabase
              .from('task_wallets')
              .select('*')
              .eq('user_id', uid)
              .maybeSingle();
            wData = createdW;
          } catch (e) {
            console.warn('Wallet initialization check:', e);
          }
        }

        if (wData && isMounted) {
          setTaskWallet(wData);
          onWalletUpdateRef.current?.(Number(wData.balance || 0));
        }

        localWalletChannel = supabase
          .channel(`wallet-hub-naira-${instanceKey}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'task_wallets',
              filter: `user_id=eq.${uid}`,
            },
            (payload) => {
              if (payload.new && isMounted) {
                setTaskWallet(payload.new);
                onWalletUpdateRef.current?.(Number((payload.new as any)?.balance || 0));
              }
            }
          )
          .subscribe();

        if (!isMounted) {
          void supabase.removeChannel(localWalletChannel);
          localWalletChannel = null;
          return;
        }
        walletChannelRef.current = localWalletChannel;
      } else {
        setTaskWallet(null);
      }

      localBalanceChannel = supabase
        .channel(`wallet-hub-balance-${instanceKey}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'profiles',
            filter: `user_id=eq.${uid}`,
          },
          (payload) => {
            const updated = payload.new as any;
            if (updated && typeof updated.credits === 'number' && isMounted) {
              onCreditsUpdateRef.current(updated.credits);
            }
          }
        )
        .subscribe();

      if (!isMounted) {
        void supabase.removeChannel(localBalanceChannel);
        localBalanceChannel = null;
        return;
      }
      channelRef.current = localBalanceChannel;
    })();

    const handleTaskWalletEvent = (e: Event) => {
      if (!canAccessNairaWallet) return;
      const updated = (e as CustomEvent)?.detail?.wallet;
      if (updated && isMounted) {
        setTaskWallet(updated);
        onWalletUpdateRef.current?.(Number(updated.balance || 0));
      }
    };
    window.addEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleTaskWalletEvent);

    return () => {
      isMounted = false;
      window.removeEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleTaskWalletEvent);
      if (localBalanceChannel) {
        void supabase.removeChannel(localBalanceChannel);
      } else if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
      }
      channelRef.current = null;

      if (localWalletChannel) {
        void supabase.removeChannel(localWalletChannel);
      } else if (walletChannelRef.current) {
        void supabase.removeChannel(walletChannelRef.current);
      }
      walletChannelRef.current = null;
    };
  }, [canAccessNairaWallet]);

  const gggReferenceNaira = credits * exchangeRate;
  const ecoEquivalent = credits / 125;

  const availableTabsCount =
    (canAccessNairaWallet ? 1 : 0) +
    1 + // withdraw
    (isRedeemAllowed ? 1 : 0) +
    (isCreditWalletEnabled ? 1 : 0) +
    (isTransferAllowed ? 1 : 0);

  const tabsGridClass =
    availableTabsCount >= 5
      ? 'grid-cols-2 sm:grid-cols-5'
      : availableTabsCount === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : availableTabsCount === 3
      ? 'grid-cols-2 sm:grid-cols-3'
      : 'grid-cols-2 max-w-sm';

  return (
    <div className="space-y-4">
      {/* Hero Wallet Card */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-zinc-900 to-neutral-900 p-5 text-white relative overflow-hidden shadow-xl border border-white/10">
        <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-orange-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-10 h-32 w-32 rounded-full bg-amber-400/15 blur-2xl pointer-events-none" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-orange-400 shrink-0" />
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                {canAccessNairaWallet ? 'GGD Business & Credit Wallets' : 'GGD Credit Wallet'}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 px-2.5 py-1 rounded-full text-[11px] font-bold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Wallet Synced</span>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded-full text-[11px] font-medium text-zinc-200">
                <TrendingUp className="h-3.5 w-3.5 text-orange-400" />
                <span>Live Balance</span>
              </div>
            </div>
          </div>

          <div className={canAccessNairaWallet && isCreditWalletEnabled ? "grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4" : "grid grid-cols-1 gap-3 mt-4"}>
            {/* Syndicate Naira Wallet — STRICTLY Verified Businesses */}
            {canAccessNairaWallet && (
              <div
                onClick={() => setActiveTab('task-wallet')}
                className={`bg-white/10 backdrop-blur rounded-2xl p-4 border transition-all cursor-pointer hover:bg-white/15 flex flex-col justify-between ${
                  activeTab === 'task-wallet' ? 'border-emerald-400/70 ring-2 ring-emerald-400/30' : 'border-white/15'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Banknote className="h-4 w-4 text-emerald-400" />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                        Syndicate Naira Wallet
                      </span>
                    </div>
                    <span className="text-[10px] bg-emerald-500/30 text-emerald-100 px-2 py-0.5 rounded-full font-bold">
                      Verified Business
                    </span>
                  </div>
                  <p className="text-3xl font-black mt-2 tracking-tight tabular-nums">
                    ₦{Number(taskWallet?.balance || 0).toLocaleString()}
                  </p>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/15 text-[11px] text-zinc-200 tabular-nums">
                    <span>Total Funded</span>
                    <span className="font-semibold">₦{Number(taskWallet?.total_funded || 0).toLocaleString()}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <Button
                    type="button"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveTab('task-wallet');
                    }}
                    className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    Manage Naira Wallet
                  </Button>
                  {onNavigate && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate('business-tasks');
                      }}
                      className="min-h-[40px] rounded-xl border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-bold gap-1"
                    >
                      <Briefcase className="h-3.5 w-3.5" />
                      Syndicate
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Credit Wallet (GGG) with Unified Redeem Hub Action */}
            {isCreditWalletEnabled && (
              <div
                onClick={() => setActiveTab(isRedeemAllowed ? 'redeem' : 'buy')}
                className={`bg-white/10 backdrop-blur rounded-2xl p-4 border transition-all cursor-pointer hover:bg-white/15 flex flex-col justify-between ${
                  activeTab === 'buy' || activeTab === 'transfer' || activeTab === 'redeem'
                    ? 'border-orange-400/70 ring-2 ring-orange-400/30'
                    : 'border-white/15'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Coins className="h-4 w-4 text-orange-400" />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-orange-200">
                        Credit Wallet (GGG)
                      </span>
                    </div>
                    <span className="text-[10px] bg-orange-500/30 text-orange-100 px-2 py-0.5 rounded-full font-bold">
                      REWARD CREDITS
                    </span>
                  </div>
                  <p className="text-3xl font-black mt-2 tracking-tight tabular-nums">
                    {credits.toLocaleString()} <span className="text-sm font-normal opacity-80">cr</span>
                  </p>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/15 text-[11px] text-zinc-200 tabular-nums">
                    <span>Reference value (not cash)</span>
                    <span className="font-semibold">
                      ₦{gggReferenceNaira.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[11px] text-zinc-200 tabular-nums">
                    <span>ECO redemption equivalent</span>
                    <span className="font-semibold">
                      {ecoEquivalent.toLocaleString("en-NG", { maximumFractionDigits: 2 })} ECO
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-3">
                  {isRedeemAllowed && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTab('redeem');
                      }}
                      className={`flex-1 min-h-[44px] sm:h-10 rounded-xl font-bold text-xs gap-1.5 ${REDEEM_PRIMARY_BTN_CLASS}`}
                    >
                      <Smartphone className="h-3.5 w-3.5 shrink-0" />
                      <span>Redeem Hub</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveTab('buy');
                    }}
                    className="min-h-[44px] sm:h-10 px-4 rounded-xl border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
                  >
                    Top Up Credits
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as WalletHubTab)} className="w-full">
        <TabsList className={`w-full grid h-auto sm:h-12 rounded-2xl bg-secondary/80 p-1 gap-1 ${tabsGridClass}`}>
          {canAccessNairaWallet && (
            <TabsTrigger
              value="task-wallet"
              className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-600 data-[state=active]:to-teal-600 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
            >
              <Banknote className="h-3.5 w-3.5" />
              Naira Wallet (₦)
            </TabsTrigger>
          )}
          {isRedeemAllowed && (
            <TabsTrigger
              value="redeem"
              className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#e67e22] data-[state=active]:via-orange-500 data-[state=active]:to-amber-500 data-[state=active]:text-white data-[state=active]:shadow-md font-bold h-10"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Redeem Hub
            </TabsTrigger>
          )}
          {isCreditWalletEnabled && (
            <TabsTrigger
              value="buy"
              className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#e67e22] data-[state=active]:to-red-500 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
            >
              <Coins className="h-3.5 w-3.5" />
              Top Up Credits
            </TabsTrigger>
          )}
          {isTransferAllowed && (
            <TabsTrigger
              value="transfer"
              className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-purple-600 data-[state=active]:to-pink-500 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
            >
              <Send className="h-3.5 w-3.5" />
              Transfer
            </TabsTrigger>
          )}
          <TabsTrigger
            value="withdraw"
            className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-orange-500 data-[state=active]:to-red-600 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
          >
            <Wallet className="h-3.5 w-3.5" />
            Withdraw
          </TabsTrigger>
        </TabsList>

        {canAccessNairaWallet && (
          <TabsContent value="task-wallet" className="mt-4">
            <TaskWalletFunding
              isVerifiedBusiness={canAccessNairaWallet}
              credits={credits}
              exchangeRate={exchangeRate}
              onWalletUpdated={(w) => {
                setTaskWallet(w);
                onWalletUpdateRef.current?.(Number(w?.balance || 0));
              }}
              onNavigate={onNavigate}
            />
          </TabsContent>
        )}

        <TabsContent value="withdraw" className="mt-4">
          <TaskCreditWithdrawal credits={credits} onCreditsUpdate={onCreditsUpdate} onNavigate={onNavigate} />
        </TabsContent>

        {isRedeemAllowed && (
          <TabsContent value="redeem" className="mt-4">
            <CreditRedeemAirtime currentCredits={credits} onCreditsUpdated={onCreditsUpdate} onNavigate={onNavigate} />
          </TabsContent>
        )}

        {isCreditWalletEnabled && (
          <TabsContent value="buy" className="mt-4">
            <CreditFunding credits={credits} onCreditsUpdate={onCreditsUpdate} />
          </TabsContent>
        )}

        {isTransferAllowed && (
          <TabsContent value="transfer" className="mt-4">
            <CreditTransfer credits={credits} onCreditsUpdate={onCreditsUpdate} isPremium={isPremium} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
};

export default WalletHub;
