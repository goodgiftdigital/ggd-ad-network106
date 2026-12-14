import React, { useState, useEffect, useRef } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Wallet, Send, Coins, TrendingUp, Banknote, ShieldCheck, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import CreditFunding from "@/components/CreditFunding";
import CreditTransfer from "@/components/CreditTransfer";
import TaskWalletFunding from "@/components/TaskWalletFunding";
import TaskCreditWithdrawal from "@/components/TaskCreditWithdrawal";
import CreditRedeemAirtime from "@/components/CreditRedeemAirtime";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";

interface WalletHubProps {
  credits: number;
  onCreditsUpdate: (c: number) => void;
  onWalletUpdate?: (bal: number) => void;
  onNavigate?: (tab: string) => void;
  isPremium: boolean;
  initialTab?: 'task-wallet' | 'buy' | 'transfer' | 'redeem' | 'withdraw';
}

const WalletHub = ({ credits, onCreditsUpdate, onWalletUpdate, onNavigate, isPremium, initialTab = 'task-wallet' }: WalletHubProps) => {
  const { isEnabled } = useFeatureToggles();
  const isCreditWalletEnabled = isEnabled('credit_wallet') && isEnabled('task_wallet');
  const isWalletTransferEnabled = isEnabled('wallet_transfer') && isEnabled('credit_transfer');
  const isRedeemEnabled = isEnabled('credit_airtime_redeem');
  const isRedeemAllowed = isRedeemEnabled;
  const isTransferAllowed = isCreditWalletEnabled && isWalletTransferEnabled;

  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [activeTab, setActiveTab] = useState<'task-wallet' | 'buy' | 'transfer' | 'redeem' | 'withdraw'>(() => {
    if (initialTab === 'withdraw') return 'withdraw';
    if (initialTab === 'redeem' && isRedeemAllowed) return 'redeem';
    if (!isCreditWalletEnabled) return 'task-wallet';
    if (initialTab === 'transfer' && !isTransferAllowed) return 'task-wallet';
    if (initialTab === 'buy' && !isCreditWalletEnabled) return 'task-wallet';
    return initialTab;
  });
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

  // Keep activeTab valid if toggles change dynamically
  useEffect(() => {
    if (activeTab === 'redeem' && !isRedeemAllowed) {
      setActiveTab('task-wallet');
    } else if (activeTab === 'transfer' && !isTransferAllowed) {
      setActiveTab('task-wallet');
    } else if (activeTab === 'buy' && !isCreditWalletEnabled) {
      setActiveTab('task-wallet');
    }
  }, [isCreditWalletEnabled, isTransferAllowed, isRedeemAllowed, activeTab]);

  useEffect(() => {
    if (initialTab) {
      if (initialTab === 'withdraw') {
        setActiveTab('withdraw');
      } else if (initialTab === 'redeem') {
        setActiveTab(isRedeemAllowed ? 'redeem' : 'task-wallet');
      } else if (!isCreditWalletEnabled && initialTab !== 'task-wallet') {
        setActiveTab('task-wallet');
      } else if (initialTab === 'transfer' && !isTransferAllowed) {
        setActiveTab('task-wallet');
      } else {
        setActiveTab(initialTab);
      }
    }
  }, [initialTab, isCreditWalletEnabled, isTransferAllowed, isRedeemAllowed]);

  useEffect(() => {
    let isMounted = true;
    let localWalletChannel: any = null;
    let localBalanceChannel: any = null;

    // Load exchange rate & subscribe safely
    (async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'credit_exchange_rate')
        .maybeSingle();

      const v = parseFloat(data?.value || '');
      if (v > 0 && isMounted) setExchangeRate(v);

      // Load task wallet and subscribe to real-time updates
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user || !isMounted) return;

      const uid = authData.user.id;

      // Fetch task wallet
      let { data: wData } = await supabase
        .from('task_wallets')
        .select('*')
        .eq('user_id', uid)
        .maybeSingle();

      if (!isMounted) return;

      // Auto-initialize wallet row if user doesn't have one yet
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

      if (!isMounted) return;

      if (wData) {
        setTaskWallet(wData);
        onWalletUpdateRef.current?.(Number(wData.balance || 0));
      }

      // Unique suffix per effect instance prevents reusing an already-subscribed channel
      const instanceKey = `${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // Clean up any prior refs before creating fresh channels
      if (walletChannelRef.current) {
        void supabase.removeChannel(walletChannelRef.current);
        walletChannelRef.current = null;
      }
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }

      // Real-time task wallet changes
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

      // Subscribe to real-time profile credit updates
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

    return () => {
      isMounted = false;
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
  }, []);

  const gggReferenceNaira = credits * exchangeRate;
  const ecoEquivalent = credits / 125;

  return (
    <div className="space-y-4">
      {/* Hero dual balance card */}
      <div className="rounded-3xl bg-gradient-to-br from-orange-500 via-red-500 to-pink-600 p-5 text-white relative overflow-hidden shadow-xl shadow-orange-500/20">
        <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -left-10 -bottom-10 h-32 w-32 rounded-full bg-yellow-300/20 blur-2xl" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 opacity-90 shrink-0" />
              <span className="text-xs font-semibold uppercase tracking-wider opacity-80">GGD Digital Wallets</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 bg-emerald-500/30 text-emerald-100 border border-emerald-400/40 backdrop-blur px-2.5 py-1 rounded-full text-[11px] font-bold shadow-xs">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                </span>
                <span>Wallet Connected & Live</span>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 bg-white/20 backdrop-blur px-2.5 py-1 rounded-full text-[11px] font-medium">
                <TrendingUp className="h-3.5 w-3.5 opacity-90" />
                <span>Realtime Synced</span>
              </div>
            </div>
          </div>

          <div className={isCreditWalletEnabled ? "grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4" : "grid grid-cols-1 gap-3 mt-4"}>
            {/* Naira Task Wallet */}
            <div
              onClick={() => setActiveTab('task-wallet')}
              className={`bg-white/15 backdrop-blur rounded-2xl p-4 border transition-all cursor-pointer hover:bg-white/20 hover:scale-[1.01] ${
                activeTab === 'task-wallet' ? 'border-white/50 ring-2 ring-white/30' : 'border-white/20'
              }`}
            >
              <div className="flex items-center justify-between opacity-90">
                <div className="flex items-center gap-1.5">
                  <Banknote className="h-4 w-4" />
                  <span className="text-[11px] font-bold uppercase tracking-wider">Task Wallet (Naira)</span>
                </div>
                <span className="text-[10px] bg-emerald-500/40 text-emerald-100 px-2 py-0.5 rounded-full font-bold">₦ CASH</span>
              </div>
              <p className="text-3xl font-black mt-2 tracking-tight">₦{Number(taskWallet?.balance || 0).toLocaleString()}</p>
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/15 text-[11px] opacity-90">
                <span>Total Funded</span>
                <span className="font-semibold">₦{Number(taskWallet?.total_funded || 0).toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between mt-1 text-[11px] opacity-90">
                <span>Account Status</span>
                <span className="font-semibold text-emerald-200 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Connected & Active
                </span>
              </div>
            </div>

            {/* Credits Wallet (Only visible when credit_wallet is enabled) */}
            {isCreditWalletEnabled && (
              <div
                onClick={() => setActiveTab('buy')}
                className={`bg-white/15 backdrop-blur rounded-2xl p-4 border transition-all cursor-pointer hover:bg-white/20 hover:scale-[1.01] ${
                  activeTab === 'buy' || activeTab === 'transfer' ? 'border-white/50 ring-2 ring-white/30' : 'border-white/20'
                }`}
              >
                <div className="flex items-center justify-between opacity-90">
                  <div className="flex items-center gap-1.5">
                    <Coins className="h-4 w-4" />
                    <span className="text-[11px] font-bold uppercase tracking-wider">Credit Wallet (GGG)</span>
                  </div>
                  <span className="text-[10px] bg-amber-400/40 text-amber-100 px-2 py-0.5 rounded-full font-bold">PLATFORM REWARD CREDITS</span>
                </div>
                <p className="text-3xl font-black mt-2 tracking-tight">{credits.toLocaleString()} <span className="text-sm font-normal opacity-80">cr</span></p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/15 text-[11px] opacity-90">
                  <span>Reference value (not cash)</span>
                  <span className="font-semibold">₦{gggReferenceNaira.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                <div className="flex items-center justify-between mt-1 text-[11px] opacity-90">
                  <span>ECO redemption equivalent</span>
                  <span className="font-semibold">{ecoEquivalent.toLocaleString("en-NG", { maximumFractionDigits: 2 })} ECO</span>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-white/75">GGG is a platform reward credit, not cash and not directly withdrawable. Reference rate: ₦{exchangeRate} per GGG · 125 GGG = 1 ECO.</p>
                <div className="flex items-center justify-between mt-1 text-[11px] opacity-90">
                  <span>Account Status</span>
                  <span className="font-semibold text-amber-200 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Connected & Active
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="w-full">
        <TabsList className={`w-full grid h-auto sm:h-12 rounded-2xl bg-secondary/80 p-1 gap-1 ${
          !isCreditWalletEnabled
            ? 'grid-cols-2 max-w-sm'
            : isTransferAllowed && isRedeemAllowed
            ? 'grid-cols-2 sm:grid-cols-5'
            : isTransferAllowed || isRedeemAllowed
            ? 'grid-cols-2 sm:grid-cols-4'
            : 'grid-cols-2 sm:grid-cols-3'
        }`}>
          <TabsTrigger
            value="task-wallet"
            className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-600 data-[state=active]:to-teal-600 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
          >
            <Banknote className="h-3.5 w-3.5" />
            Naira Wallet (₦)
          </TabsTrigger>
          <TabsTrigger
            value="withdraw"
            className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-orange-500 data-[state=active]:to-red-600 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
          >
            <Wallet className="h-3.5 w-3.5" />
            Withdraw
          </TabsTrigger>
          {isRedeemAllowed && (
            <TabsTrigger
              value="redeem"
              className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-orange-500 data-[state=active]:to-amber-500 data-[state=active]:text-white data-[state=active]:shadow-md font-bold h-10"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Redeem Hub
            </TabsTrigger>
          )}
          {isCreditWalletEnabled && (
            <TabsTrigger
              value="buy"
              className="text-xs gap-1.5 rounded-xl data-[state=active]:bg-gradient-to-r data-[state=active]:from-amber-500 data-[state=active]:to-red-500 data-[state=active]:text-white data-[state=active]:shadow-md font-semibold h-10"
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
        </TabsList>

        <TabsContent value="task-wallet" className="mt-4">
          <TaskWalletFunding />
        </TabsContent>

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
