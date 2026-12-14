import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Wallet,
  MessageCircle,
  ArrowUp,
  ArrowDown,
  Loader2,
  CreditCard,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  Briefcase,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notifyWalletCreditPush } from "@/services/pushNotificationService";
import { useVerifiedBusinessAccess } from "@/hooks/useVerifiedBusinessAccess";

const WHATSAPP_NUMBER = '2348131107416';
export const GGD_TASK_WALLET_UPDATED_EVENT = 'ggd_task_wallet_updated';

export interface TaskWalletFundingProps {
  isVerifiedBusiness?: boolean;
  embedded?: boolean;
  campaignCostNaira?: number;
  credits?: number;
  exchangeRate?: number;
  onWalletUpdated?: (wallet: any) => void;
  onRequestVerification?: () => void;
  onNavigate?: (tab: string) => void;
}

const TaskWalletFunding: React.FC<TaskWalletFundingProps> = ({
  isVerifiedBusiness: verifiedProp,
  embedded = false,
  campaignCostNaira,
  credits,
  exchangeRate = 0.48,
  onWalletUpdated,
  onRequestVerification,
  onNavigate,
}) => {
  const access = useVerifiedBusinessAccess();
  const canAccessNairaWallet = verifiedProp !== undefined ? verifiedProp : access.isVerifiedBusiness;
  const checkingAccess = verifiedProp === undefined && access.loading;

  const [wallet, setWallet] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [amount, setAmount] = useState('');
  const [paying, setPaying] = useState(false);
  const [showWa, setShowWa] = useState(false);
  const [waNote, setWaNote] = useState('');

  const onWalletUpdatedRef = useRef(onWalletUpdated);
  useEffect(() => {
    onWalletUpdatedRef.current = onWalletUpdated;
  }, [onWalletUpdated]);

  const broadcastWallet = useCallback((nextWallet: any) => {
    onWalletUpdatedRef.current?.(nextWallet);
    if (typeof window !== 'undefined' && nextWallet) {
      window.dispatchEvent(
        new CustomEvent(GGD_TASK_WALLET_UPDATED_EVENT, { detail: { wallet: nextWallet } })
      );
    }
  }, []);

  const fetchData = useCallback(async (isManualRefresh = false) => {
    if (!canAccessNairaWallet) {
      setWallet(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (isManualRefresh) setRefreshing(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }

      const { data } = await supabase
        .from('task_wallets')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!data) {
        await supabase.from('task_wallets').insert({ user_id: user.id, balance: 0, total_funded: 0 } as any);
        const { data: nw } = await supabase
          .from('task_wallets')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        setWallet(nw);
        if (nw) broadcastWallet(nw);
      } else {
        setWallet(data);
        broadcastWallet(data);
      }
    } catch (err) {
      console.warn('Task wallet load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canAccessNairaWallet, broadcastWallet]);

  useEffect(() => {
    if (checkingAccess) return;
    void fetchData();

    if (!canAccessNairaWallet) return;

    let mounted = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || !mounted) return;
      channel = supabase
        .channel(`task-wallet-funding-${user.id}-${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'task_wallets',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            if (payload.new && mounted) {
              setWallet(payload.new);
              broadcastWallet(payload.new);
            }
          }
        )
        .subscribe();
    });

    const handleExternalUpdate = (e: Event) => {
      const updated = (e as CustomEvent)?.detail?.wallet;
      if (updated && mounted) {
        setWallet(updated);
      }
    };
    window.addEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleExternalUpdate);

    return () => {
      mounted = false;
      window.removeEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleExternalUpdate);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [checkingAccess, canAccessNairaWallet, fetchData, broadcastWallet]);

  const quickAmounts = [
    { label: '₦1,000', value: 1000 },
    { label: '₦2,000', value: 2000 },
    { label: '₦5,000', value: 5000 },
    { label: '₦10,000', value: 10000 },
  ];

  const walletBalance = Number(wallet?.balance || 0);
  const totalFunded = Number(wallet?.total_funded || 0);
  const totalSpent = Number(wallet?.total_spent || 0);
  const costNaira = Number(campaignCostNaira || 0);
  const shortfallNaira = costNaira > walletBalance ? Math.ceil(costNaira - walletBalance) : 0;

  const fundViaPaystack = async () => {
    if (!canAccessNairaWallet) {
      toast.error('Only verified businesses creating Syndicate tasks can fund the Naira Wallet.');
      return;
    }
    const nairaAmount = parseInt(amount, 10);
    if (!nairaAmount || nairaAmount < 500) {
      toast.error('Minimum amount is ₦500');
      return;
    }
    setPaying(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not logged in');
      const { data, error } = await supabase.functions.invoke('paystack-init', {
        body: { amount: nairaAmount, email: user.email, type: 'task_wallet_funding', metadata: { callback_url: window.location.origin } },
      });
      if (error) throw error;
      if (data?.authorization_url) {
        window.open(data.authorization_url, '_blank', 'noopener,noreferrer');
        toast.success('Checkout opened — complete payment and return.');
        const checkInterval = setInterval(async () => {
          const { data: verifyData } = await supabase.functions.invoke('paystack-verify', { body: { reference: data.reference } });
          if (verifyData?.success) {
            clearInterval(checkInterval);
            await fetchData(true);
            notifyWalletCreditPush({
              userId: user.id,
              title: 'Naira Wallet Credited!',
              description: `₦${nairaAmount.toLocaleString()} has been verified and added to your Syndicate Naira Wallet.`,
              type: 'wallet_credit',
              url: '/?tab=business-tasks',
            }).catch(() => {});
            toast.success(`₦${nairaAmount.toLocaleString()} added to your Naira Wallet!`);
            setAmount('');
            setPaying(false);
          }
        }, 5000);
        setTimeout(() => { clearInterval(checkInterval); setPaying(false); }, 120000);
      }
    } catch (err: any) {
      toast.error(err.message || 'Checkout failed');
      setPaying(false);
    }
  };

  const sendWhatsApp = (text: string) => {
    const msg = encodeURIComponent(text);
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${msg}`, '_blank', 'noopener,noreferrer');
    setShowWa(false);
  };

  if (checkingAccess || loading) {
    return (
      <div className="text-center py-8 text-muted-foreground flex items-center justify-center gap-2 text-xs">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
        <span>Loading Syndicate Naira Wallet...</span>
      </div>
    );
  }

  if (!canAccessNairaWallet) {
    return (
      <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 rounded-2xl">
        <CardContent className="p-6 text-center space-y-3">
          <div className="h-12 w-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 grid place-items-center mx-auto">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-black text-foreground">
              Verified Business Naira Wallet
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              The Naira Wallet is reserved exclusively for verified businesses creating Syndicate campaigns. Ordinary user accounts use GGG Credits and Redeem Hub.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onRequestVerification && (
              <Button
                type="button"
                onClick={onRequestVerification}
                className="min-h-[44px] sm:h-10 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
              >
                <ShieldCheck className="h-4 w-4 mr-1.5" />
                Verify Business Identity
              </Button>
            )}
            {onNavigate && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onNavigate('my-business')}
                className="min-h-[44px] sm:h-10 px-4 rounded-xl text-xs font-bold"
              >
                Open Business Portal
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Syndicate Naira Wallet Summary Card */}
      <div className={`rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-600 to-green-700 ${embedded ? 'p-4' : 'p-5'} text-white shadow-lg relative overflow-hidden`}>
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-3xl pointer-events-none" />
        <div className="relative space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 opacity-90 text-[11px] uppercase tracking-wider font-bold">
              <Wallet className="h-4 w-4" />
              <span>Syndicate Business Naira Wallet</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="h-8 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold gap-1"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className={`${embedded ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'} font-black tracking-tight tabular-nums`}>
                ₦{walletBalance.toLocaleString()}
              </p>
              {typeof credits === 'number' && (
                <p className="text-[11px] text-white/80 mt-0.5 tabular-nums">
                  Campaign GGG Credits: {credits.toLocaleString()} cr (≈ ₦{Math.round(credits * exchangeRate).toLocaleString()})
                </p>
              )}
            </div>
            {!embedded && onNavigate && (
              <Button
                type="button"
                size="sm"
                onClick={() => onNavigate('business-tasks')}
                className="min-h-[40px] px-3.5 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 font-black text-xs gap-1.5 shadow-sm"
              >
                <Briefcase className="h-3.5 w-3.5" />
                Create Syndicate Campaign
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white/15 backdrop-blur rounded-xl p-2.5">
              <p className="text-[10px] opacity-80">Total Funded</p>
              <p className="text-sm font-bold flex items-center gap-1 tabular-nums">
                <ArrowUp className="h-3 w-3 shrink-0" />₦{totalFunded.toLocaleString()}
              </p>
            </div>
            <div className="bg-white/15 backdrop-blur rounded-xl p-2.5">
              <p className="text-[10px] opacity-80">Total Spent</p>
              <p className="text-sm font-bold flex items-center gap-1 tabular-nums">
                <ArrowDown className="h-3 w-3 shrink-0" />₦{totalSpent.toLocaleString()}
              </p>
            </div>
          </div>

          {costNaira > 0 && (
            <div className="rounded-xl bg-black/20 border border-white/15 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-200 shrink-0" />
                <span className="tabular-nums">
                  Campaign Budget: <strong>₦{costNaira.toLocaleString()}</strong>{' '}
                  {shortfallNaira === 0
                    ? '— Covered by Naira Wallet'
                    : `— Short by ₦${shortfallNaira.toLocaleString()}`}
                </span>
              </div>
              {shortfallNaira > 0 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAmount(String(Math.max(500, shortfallNaira)))}
                  className="h-7 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] tabular-nums"
                >
                  Fill ₦{Math.max(500, shortfallNaira).toLocaleString()}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Top Up Naira Wallet Card */}
      <Card className="border border-border/80 shadow-sm rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-black text-foreground">Top Up Syndicate Naira Wallet</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {quickAmounts.map(q => (
              <Button
                key={q.value}
                type="button"
                variant={amount === String(q.value) ? "default" : "outline"}
                size="sm"
                className={`min-h-[40px] text-xs font-bold tabular-nums rounded-xl ${
                  amount === String(q.value)
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-0"
                    : ""
                }`}
                onClick={() => setAmount(String(q.value))}
              >
                {q.label}
              </Button>
            ))}
          </div>
          <Input
            type="number"
            min={500}
            placeholder="Enter amount in ₦ (min ₦500)"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            className="min-h-[44px] sm:h-10 rounded-xl tabular-nums"
          />
          {parseInt(amount, 10) > 0 && (
            <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3 text-center">
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">Amount to fund</p>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                ₦{Number(amount).toLocaleString()}
              </p>
            </div>
          )}
          <Button
            type="button"
            onClick={fundViaPaystack}
            disabled={paying || !amount}
            className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl min-h-[44px] shadow-md font-bold text-xs"
          >
            {paying ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CreditCard className="h-4 w-4 mr-2" />}
            {paying ? 'Processing Checkout...' : `Fund ₦${Number(amount || 0).toLocaleString()} via Paystack`}
          </Button>
          <Button
            type="button"
            onClick={() => { setWaNote(`Hello! I want to fund my verified GGD Business Naira Wallet with ₦${amount || '___'}.`); setShowWa(true); }}
            variant="outline"
            className="w-full min-h-[44px] rounded-xl border-emerald-500/35 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 text-xs font-bold"
          >
            <MessageCircle className="h-4 w-4 mr-2" />Manual Top-up via WhatsApp
          </Button>
        </CardContent>
      </Card>

      {showWa && (
        <Card className="border-emerald-500/40 rounded-2xl">
          <CardContent className="p-4 space-y-3">
            <h4 className="font-bold text-sm text-foreground">Customise your WhatsApp funding request</h4>
            <textarea
              value={waNote}
              onChange={e => setWaNote(e.target.value)}
              rows={4}
              className="w-full rounded-xl border border-border bg-background p-2.5 text-xs text-foreground"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                onClick={() => sendWhatsApp(waNote)}
                className="flex-1 min-h-[44px] bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold"
              >
                <MessageCircle className="h-4 w-4 mr-1" />Send to WhatsApp
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowWa(false)}
                className="min-h-[44px] rounded-xl text-xs font-bold"
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!embedded && (
        <Card className="border-border/70 bg-muted/30 rounded-2xl">
          <CardContent className="p-3.5">
            <h4 className="font-bold text-xs text-foreground mb-1">How Syndicate Business Naira Wallet works</h4>
            <ul className="text-[11px] text-muted-foreground space-y-0.5 list-disc list-inside">
              <li>Available exclusively for verified businesses creating Syndicate campaigns</li>
              <li>Fund anytime via Paystack or verified WhatsApp business top-up</li>
              <li>Manage deposits directly here, in Syndicate Campaign Creation, or from your Business Portal</li>
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default TaskWalletFunding;
