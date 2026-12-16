import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreditCard, ExternalLink, Loader2, RefreshCw, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notifyWalletCreditPush } from "@/services/pushNotificationService";
import {
  GGD_PAYSTACK_VERIFIED_EVENT,
  PaystackVerifyResult,
  initPaystackCheckout,
  markReferenceNotified,
  verifyPaystackReference,
} from "@/services/paystackService";
import gggCoin from '@/assets/ggg-credit.png';

interface CreditFundingProps {
  credits: number;
  onCreditsUpdate: (credits: number) => void;
}

const CreditFunding = ({ credits, onCreditsUpdate }: CreditFundingProps) => {
  const [amount, setAmount] = useState('');
  const [exchangeRate, setExchangeRate] = useState(0.48);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<string | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCreditsUpdateRef = useRef(onCreditsUpdate);

  useEffect(() => {
    onCreditsUpdateRef.current = onCreditsUpdate;
  }, [onCreditsUpdate]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'credit_exchange_rate').maybeSingle()
      .then(({ data }) => { if (data?.value) setExchangeRate(parseFloat(data.value) || 0.48); });
    return () => stopPolling();
  }, [stopPolling]);

  const applyConfirmedPayment = useCallback(async (result: PaystackVerifyResult, expectedCredits?: number) => {
    stopPolling();
    setLoading(false);
    setVerifying(false);
    setCheckoutUrl(null);
    setPendingRef(null);

    const { data: { user } } = await supabase.auth.getUser();
    let finalCredits = typeof result.new_credits === 'number' ? result.new_credits : undefined;
    if (finalCredits === undefined && user) {
      const { data: profile } = await supabase.from('profiles').select('credits').eq('user_id', user.id).single();
      if (profile && typeof profile.credits === 'number') {
        finalCredits = profile.credits;
      }
    }
    if (typeof finalCredits === 'number') {
      onCreditsUpdateRef.current(finalCredits);
    }

    const refKey = result.reference || '';
    if (!refKey || markReferenceNotified(refKey)) {
      const addedCount =
        typeof result.credits_added === 'number' && result.credits_added > 0
          ? result.credits_added
          : expectedCredits || 0;
      if (user) {
        notifyWalletCreditPush({
          userId: user.id,
          title: '💰 GGG Credits Top-Up Confirmed!',
          description: `${addedCount > 0 ? addedCount.toLocaleString() : 'Your'} GGG credits have been added to your vault.`,
          type: 'wallet_credit',
          url: '/?tab=wallet',
        }).catch(() => {});
      }
      toast.success(
        addedCount > 0
          ? `🎉 ${addedCount.toLocaleString()} GGG credits added!`
          : '🎉 GGG Credits top-up verified!'
      );
      setAmount('');
    }
  }, [stopPolling]);

  const verifyPending = useCallback(async (ref: string, silent = true, expectedCredits?: number) => {
    if (!ref) return false;
    if (!silent) setVerifying(true);
    try {
      const result = await verifyPaystackReference(ref);
      if (result.success) {
        await applyConfirmedPayment(result, expectedCredits);
        return true;
      }
      if (!silent) {
        toast.info('Payment not confirmed yet. Complete checkout in Paystack and tap Verify again.');
      }
      return false;
    } catch (err: any) {
      if (!silent) {
        toast.error(err?.message || 'Could not verify payment right now.');
      }
      return false;
    } finally {
      if (!silent) setVerifying(false);
    }
  }, [applyConfirmedPayment]);

  useEffect(() => {
    const handleVerifiedEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail as PaystackVerifyResult | undefined;
      if (detail?.success && detail.payment_type === 'credit_purchase') {
        void applyConfirmedPayment(detail);
      }
    };

    const handleResumeCheck = () => {
      if (pendingRef && (!document.visibilityState || document.visibilityState === 'visible')) {
        void verifyPending(pendingRef, true);
      }
    };

    window.addEventListener(GGD_PAYSTACK_VERIFIED_EVENT, handleVerifiedEvent);
    window.addEventListener('focus', handleResumeCheck);
    document.addEventListener('visibilitychange', handleResumeCheck);
    return () => {
      window.removeEventListener(GGD_PAYSTACK_VERIFIED_EVENT, handleVerifiedEvent);
      window.removeEventListener('focus', handleResumeCheck);
      document.removeEventListener('visibilitychange', handleResumeCheck);
    };
  }, [pendingRef, applyConfirmedPayment, verifyPending]);

  const creditsToGet = amount ? Math.floor(Math.round((parseInt(amount, 10) / exchangeRate) * 100) / 100) : 0;

  const quickAmounts = [
    { label: '₦500', value: 500 },
    { label: '₦1,000', value: 1000 },
    { label: '₦2,000', value: 2000 },
    { label: '₦5,000', value: 5000 },
  ];

  const handlePay = async () => {
    const nairaAmount = parseInt(amount, 10);
    if (!nairaAmount || nairaAmount < exchangeRate) {
      toast.error(`Minimum amount is ₦${exchangeRate}`);
      return;
    }
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not logged in');

      const data = await initPaystackCheckout({
        amount: nairaAmount,
        email: user.email,
        type: 'credit_purchase',
        metadata: {
          credits_amount: creditsToGet,
          callback_url: window.location.origin,
        },
      });

      setCheckoutUrl(data.authorization_url);
      setPendingRef(data.reference);

      window.open(data.authorization_url, '_blank', 'noopener,noreferrer');
      toast.success('Checkout opened — complete payment and return. Credits sync automatically.');

      stopPolling();
      pollRef.current = setInterval(() => {
        void verifyPending(data.reference, true, creditsToGet);
      }, 4500);
      timeoutRef.current = setTimeout(() => {
        stopPolling();
        setLoading(false);
      }, 180000);
    } catch (err: any) {
      toast.error(err.message || 'Checkout failed');
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Pro hero balance */}
      <div className="rounded-3xl bg-gradient-to-br from-orange-500 via-red-500 to-pink-600 p-5 text-white shadow-xl shadow-orange-500/25 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-3xl" />
        <div className="relative">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] bg-white/20 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider">GGG Credit Vault</span>
            <div className="flex items-center gap-1.5 bg-white/20 backdrop-blur px-2.5 py-0.5 rounded-full text-[11px] font-bold">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
              </span>
              <span>Live & Connected</span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <img loading="lazy" src={gggCoin} alt="GGG" className="h-16 w-16 drop-shadow-lg" />
            <div>
              <p className="text-[11px] uppercase tracking-wider opacity-80 font-semibold">Available Credit Balance</p>
              <p className="text-4xl font-black leading-tight">{credits.toLocaleString()} <span className="text-sm font-bold opacity-80">cr</span></p>
              <p className="text-[11px] opacity-90 font-medium mt-0.5">≈ ₦{(credits * exchangeRate).toLocaleString()} NGN · (₦{exchangeRate} / GGG)</p>
            </div>
          </div>
        </div>
      </div>

      <Card className="border-0 shadow-md rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2 text-orange-600">
            <CreditCard className="h-4 w-4" />Top up GGG Credits
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {quickAmounts.map(q => (
              <Button key={q.value} variant={amount === String(q.value) ? "default" : "outline"} size="sm"
                className={amount === String(q.value) ? "text-xs bg-gradient-to-r from-orange-500 to-red-600 text-white border-0" : "text-xs"}
                onClick={() => setAmount(String(q.value))}>
                {q.label}
              </Button>
            ))}
          </div>
          <Input type="number" placeholder={`Enter amount (min ₦${exchangeRate})`}
            value={amount} onChange={e => setAmount(e.target.value)} className="rounded-xl" />
          {creditsToGet > 0 && (
            <div className="bg-gradient-to-br from-orange-50 to-red-50 border border-orange-200 rounded-xl p-3 text-center">
              <p className="text-xs text-orange-700 font-semibold">You'll receive</p>
              <div className="flex items-center justify-center gap-2 mt-1">
                <img loading="lazy" src={gggCoin} alt="GGG" className="h-7 w-7" />
                <p className="text-2xl font-black text-orange-700">{creditsToGet} GGG</p>
              </div>
            </div>
          )}

          {checkoutUrl && pendingRef && (
            <div className="rounded-xl border border-orange-300 bg-orange-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-orange-800">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Awaiting Paystack confirmation…
                </span>
                <span className="text-[10px] font-mono opacity-80 truncate max-w-[130px]">{pendingRef}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-orange-300 bg-white text-xs font-bold text-orange-800 hover:bg-orange-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Checkout
                </a>
                <Button
                  type="button"
                  size="sm"
                  disabled={verifying}
                  onClick={() => void verifyPending(pendingRef, false, creditsToGet)}
                  className="h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  {verifying ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 mr-1" />}
                  I&apos;ve Paid — Verify
                </Button>
              </div>
            </div>
          )}

          <Button onClick={handlePay} disabled={loading || !creditsToGet}
            className="w-full bg-gradient-to-r from-orange-500 to-red-600 text-white rounded-xl h-11 shadow-lg shadow-orange-500/30 font-bold">
            {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
            {loading ? 'Processing...' : `Continue ₦${amount || 0}`}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-orange-200 bg-gradient-to-br from-orange-50/60 to-red-50/40 rounded-2xl">
        <CardContent className="p-3">
          <h4 className="font-bold text-xs text-orange-800 mb-1">💡 What GGG credits unlock</h4>
          <ul className="text-[11px] text-orange-700 space-y-0.5 list-disc list-inside">
            <li>Launch banner ad campaigns on the GGD network</li>
            <li>Create syndicate campaigns and pay-per-task offers</li>
            <li>List your business in the GGD Directory</li>
            <li>Send credits to friends and team members</li>
            <li>Redeem premium tools, slides and marketing apps</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
};

export default CreditFunding;
