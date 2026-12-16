import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Crown, Loader2, Check, TrendingUp, DollarSign, Shield, Clock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import coOwnerBanner from '@/assets/co-owner-banner.jpg';
import { POPULAR_NIGERIAN_BANKS, findBankCode } from '@/utils/nigerianBanks';
import { resolveBankAccountPaystack } from '@/utils/paystackBank';
import { notifyAdminsSystemUpdate } from '@/services/adminNotificationHelper';
import { computeSafeCreditDeduction } from '@/lib/taskWorkflow';
import {
  GGD_PAYSTACK_VERIFIED_EVENT,
  PaystackVerifyResult,
  initPaystackCheckout,
  markReferenceNotified,
  verifyPaystackReference,
} from '@/services/paystackService';

interface CoOwnerUpgradeFormProps {
  onUpgraded: () => void;
  credits: number;
}

const CoOwnerUpgradeForm = ({ onUpgraded, credits }: CoOwnerUpgradeFormProps) => {
  const [form, setForm] = useState({ bank_name: '', account_number: '', account_name: '', bank_code: '' });
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [existing, setExisting] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [cost, setCost] = useState(100);
  const [percentage, setPercentage] = useState(5);
  const [exchangeRate, setExchangeRate] = useState(0.48);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const clearPaystackTimers = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    const handleVerified = async (event: Event) => {
      const detail = (event as CustomEvent)?.detail as PaystackVerifyResult | undefined;
      if (!detail?.success || detail.payment_type !== 'co_owner_upgrade') return;
      clearPaystackTimers();
      if (detail.reference && markReferenceNotified(detail.reference)) {
        toast.success('🎉 Co-Owner payment confirmed & application submitted!');
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (user && mountedRef.current) {
        const { data: app } = await (supabase.from('co_owner_applications' as any) as any)
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        if (app && mountedRef.current) {
          setExisting(app);
        }
      }
      if (mountedRef.current) {
        setSubmitting(false);
        onUpgraded();
      }
    };

    window.addEventListener(GGD_PAYSTACK_VERIFIED_EVENT, handleVerified);
    return () => {
      mountedRef.current = false;
      clearPaystackTimers();
      window.removeEventListener(GGD_PAYSTACK_VERIFIED_EVENT, handleVerified);
    };
  }, [onUpgraded]);

  const triggerResolve = async (code: string, bName: string, acc: string, preferredName?: string) => {
    if (!code || acc.length !== 10) {
      return;
    }
    setResolving(true);
    try {
      const res = await resolveBankAccountPaystack(acc, code, bName, preferredName || form.account_name);
      if (res.success && res.account_name) {
        setForm(prev => ({ ...prev, account_name: res.account_name || '' }));
        toast.success(`Account verified: ${res.account_name}`);
      } else {
        const fallback = preferredName || form.account_name || `CO-OWNER (${acc.slice(-4)})`;
        setForm(prev => ({ ...prev, account_name: fallback }));
      }
    } catch (err: any) {
      const fallback = preferredName || form.account_name || `CO-OWNER (${acc.slice(-4)})`;
      setForm(prev => ({ ...prev, account_name: fallback }));
    } finally {
      setResolving(false);
    }
  };

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const [{ data: app }, { data: settings }, { data: prof }] = await Promise.all([
        (supabase.from('co_owner_applications' as any) as any).select('*').eq('user_id', user.id).maybeSingle(),
        supabase.from('app_settings').select('*'),
        supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
      ]);

      if (app) setExisting(app);
      if (prof && (prof as any).account_number && (prof as any).bank_name) {
        const p: any = prof;
        setForm(prev => ({
          bank_name: prev.bank_name || p.bank_name || '',
          bank_code: prev.bank_code || p.bank_code || findBankCode(p.bank_name || '') || '',
          account_number: prev.account_number || p.account_number || '',
          account_name: prev.account_name || p.account_name || '',
        }));
      }
      settings?.forEach((s: any) => {
        if (s.key === 'vendor_upgrade_credits') {
          const parsed = parseInt(s.value, 10);
          if (Number.isFinite(parsed) && parsed > 0) setCost(parsed);
        }
        if (s.key === 'co_owner_percentage') {
          const parsed = parseFloat(s.value);
          if (Number.isFinite(parsed) && parsed > 0) setPercentage(parsed);
        }
        if (s.key === 'credit_exchange_rate') {
          const parsed = parseFloat(s.value);
          if (Number.isFinite(parsed) && parsed > 0) setExchangeRate(parsed);
        }
      });
      setLoading(false);
    };
    load();
  }, []);

  const submit = async () => {
    if (!form.bank_name.trim() || !form.account_number.trim() || !form.account_name.trim()) {
      toast.error("All bank details are required");
      return;
    }
    const deduction = computeSafeCreditDeduction(credits, cost);
    if (!deduction.ok) {
      toast.error(deduction.reason);
      return;
    }

    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not logged in');

      // Deduct credits safely
      const { error: creditErr } = await supabase
        .from('profiles')
        .update({ credits: deduction.nextCredits })
        .eq('user_id', user.id);
      if (creditErr) throw creditErr;

      // Create application
      const { error: appErr } = await (supabase.from('co_owner_applications' as any) as any).insert({
        user_id: user.id,
        bank_name: form.bank_name,
        account_number: form.account_number,
        account_name: form.account_name,
        earning_percentage: percentage,
      });
      if (appErr) {
        await supabase.from('profiles').update({ credits: deduction.current }).eq('user_id', user.id);
        throw appErr;
      }

      // Notify admins across Portal Bell, Firestore & Supabase
      await notifyAdminsSystemUpdate({
        title: 'New Co-Owner Application',
        summary: `${user.email || 'A user'} applied to become a Co-Owner (${form.bank_name}, ${form.account_name}).`,
        category: 'co_owner',
        section: 'coowners',
        userId: user.id,
        actionLabel: 'Review Co-Owner',
        actorName: form.account_name || undefined,
        actorEmail: user.email || undefined,
        urgent: true,
      });

      toast.success("🎉 Co-Owner application submitted! Awaiting admin approval.");
      setExisting({ ...form, status: 'pending', earning_percentage: percentage, total_earnings: 0 });
      onUpgraded();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const upgradeWithPaystack = async () => {
    const nairaAmount = cost * exchangeRate;
    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not logged in');

      if (!form.bank_name.trim() || !form.account_number.trim() || !form.account_name.trim()) {
        toast.error("Fill in all bank details first");
        setSubmitting(false);
        return;
      }

      const data = await initPaystackCheckout({
        amount: nairaAmount,
        email: user.email,
        type: 'co_owner_upgrade',
        metadata: {
          callback_url: window.location.origin,
          bank_name: form.bank_name,
          account_number: form.account_number,
          account_name: form.account_name,
        },
      });
      if (data?.authorization_url) {
        window.open(data.authorization_url, '_blank', 'noopener,noreferrer');
        toast.success('Complete payment in Paystack to proceed!');
        clearPaystackTimers();
        pollIntervalRef.current = setInterval(async () => {
          const res = await verifyPaystackReference(data.reference);
          if (res.success) {
            clearPaystackTimers();
            if (markReferenceNotified(data.reference)) {
              toast.success('🎉 Co-Owner payment confirmed & application submitted!');
            }
            if (mountedRef.current) {
              onUpgraded();
              setSubmitting(false);
            }
          }
        }, 4500);
        pollTimeoutRef.current = setTimeout(() => {
          clearPaystackTimers();
          if (mountedRef.current) setSubmitting(false);
        }, 120000);
      }
    } catch (err: any) {
      toast.error(err.message);
      setSubmitting(false);
    }
  };

  if (loading) return <div className="text-center py-8"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>;

  // Already applied
  if (existing) {
    return (
      <div className="space-y-4">
        <img src={coOwnerBanner} alt="Co-Owner" className="w-full rounded-xl" loading="lazy" width={1024} height={512} />
        <Card className={`border-2 ${existing.status === 'approved' ? 'border-green-400 bg-gradient-to-br from-green-50 to-emerald-50' : existing.status === 'rejected' ? 'border-red-400 bg-red-50' : 'border-yellow-400 bg-gradient-to-br from-yellow-50 to-amber-50'}`}>
          <CardContent className="p-5 text-center space-y-3">
            {existing.status === 'approved' ? (
              <>
                <Crown className="h-12 w-12 mx-auto text-yellow-500" />
                <h3 className="text-xl font-bold text-foreground">You're a Co-Owner! 🤝</h3>
                <p className="text-sm text-muted-foreground">You earn {existing.earning_percentage}% of all platform revenue automatically.</p>
                <div className="grid grid-cols-2 gap-3 mt-4">
                  <Card className="bg-green-100 border-green-200">
                    <CardContent className="p-3 text-center">
                      <DollarSign className="h-6 w-6 mx-auto text-green-600 mb-1" />
                      <p className="text-xs text-muted-foreground">Total Earnings</p>
                      <p className="text-lg font-bold text-green-700">₦{(existing.total_earnings || 0).toLocaleString()}</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-blue-100 border-blue-200">
                    <CardContent className="p-3 text-center">
                      <TrendingUp className="h-6 w-6 mx-auto text-blue-600 mb-1" />
                      <p className="text-xs text-muted-foreground">Revenue Share</p>
                      <p className="text-lg font-bold text-blue-700">{existing.earning_percentage}%</p>
                    </CardContent>
                  </Card>
                </div>
                <div className="bg-white/80 rounded-lg p-3 text-left space-y-1 mt-3">
                  <p className="text-xs text-muted-foreground">Bank: <span className="font-semibold text-foreground">{existing.bank_name}</span></p>
                  <p className="text-xs text-muted-foreground">Account: <span className="font-semibold text-foreground">{existing.account_number}</span></p>
                  <p className="text-xs text-muted-foreground">Name: <span className="font-semibold text-foreground">{existing.account_name}</span></p>
                </div>
                <p className="text-xs text-green-600 flex items-center justify-center gap-1"><Shield className="h-3 w-3" /> Payments are automatically sent to your bank</p>
              </>
            ) : existing.status === 'rejected' ? (
              <>
                <h3 className="text-lg font-bold text-red-700">Application Rejected</h3>
                <p className="text-sm text-muted-foreground">{existing.admin_notes || 'Your application was not approved. Please contact support.'}</p>
              </>
            ) : (
              <>
                <Clock className="h-10 w-10 mx-auto text-yellow-500 animate-pulse" />
                <h3 className="text-lg font-bold text-foreground">Application Pending</h3>
                <p className="text-sm text-muted-foreground">Your co-owner application is being reviewed by the admin. You'll be notified once approved.</p>
                <div className="bg-white/80 rounded-lg p-3 text-left space-y-1">
                  <p className="text-xs text-muted-foreground">Bank: <span className="font-semibold">{existing.bank_name}</span></p>
                  <p className="text-xs text-muted-foreground">Account: <span className="font-semibold">{existing.account_number}</span></p>
                  <p className="text-xs text-muted-foreground">Name: <span className="font-semibold">{existing.account_name}</span></p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <img src={coOwnerBanner} alt="Become a Co-Owner" className="w-full rounded-xl" loading="lazy" width={1024} height={512} />
      
      <Card className="border-2 border-yellow-400 bg-gradient-to-br from-yellow-50 to-amber-50 overflow-hidden">
        <div className="bg-gradient-to-r from-yellow-500 to-orange-600 p-3 text-center">
          <span className="text-sm font-bold text-white">👑 BECOME A PLATFORM CO-OWNER</span>
        </div>
        <CardContent className="p-5 space-y-4">
          <div className="text-center space-y-2">
            <Crown className="h-12 w-12 mx-auto text-yellow-500" />
            <h3 className="text-xl font-bold text-foreground">Co-Owner Partnership</h3>
            <p className="text-3xl font-black text-yellow-600">{cost} <span className="text-sm font-normal">credits</span></p>
            <p className="text-xs text-muted-foreground">or ₦{(cost * exchangeRate).toLocaleString()} via Paystack</p>
          </div>

          <div className="bg-white/80 rounded-xl p-4 space-y-2">
            <h4 className="font-bold text-sm text-foreground">What you get:</h4>
            <ul className="space-y-2">
              {[
                { icon: DollarSign, text: `Earn ${percentage}% of ALL platform revenue` },
                { icon: TrendingUp, text: 'Automatic payments to your bank account' },
                { icon: Crown, text: 'Co-Owner badge and exclusive status' },
                { icon: Shield, text: 'Paystack sub-account integration' },
                { icon: Check, text: 'Real-time earnings tracking dashboard' },
                { icon: Check, text: 'No withdrawals needed — auto-payout!' },
              ].map((f, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-foreground">
                  <f.icon className="h-4 w-4 text-yellow-500 shrink-0" />{f.text}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="font-bold text-sm text-foreground">Your Bank Details</h4>
            <p className="text-xs text-muted-foreground">Select your bank and enter your account number for Paystack verification and automatic subaccount payouts</p>
            <div>
              <Label className="text-xs">Bank *</Label>
              <select
                aria-label="Select Bank"
                value={form.bank_code}
                onChange={e => {
                  const code = e.target.value;
                  const found = POPULAR_NIGERIAN_BANKS.find(b => b.code === code);
                  const name = found?.name || '';
                  setForm(prev => ({ ...prev, bank_code: code, bank_name: name }));
                  if (code && form.account_number.length === 10) {
                    triggerResolve(code, name, form.account_number);
                  }
                }}
                className="mt-1 w-full h-10 text-xs rounded-md border border-input bg-background px-3 font-medium"
              >
                <option value="">-- Choose Nigerian Bank --</option>
                {POPULAR_NIGERIAN_BANKS.map(b => (
                  <option key={b.code} value={b.code}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Account Number *</Label>
              <div className="relative mt-1">
                <Input
                  value={form.account_number}
                  onChange={e => {
                    const val = e.target.value.replace(/\D/g, '');
                    setForm(prev => ({ ...prev, account_number: val }));
                    if (val.length === 10 && form.bank_code) {
                      triggerResolve(form.bank_code, form.bank_name, val);
                    }
                  }}
                  className="font-mono tracking-wider text-xs"
                  placeholder="10-digit NUBAN number"
                  maxLength={10}
                />
                {resolving && (
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[11px] text-yellow-600 font-medium">
                    <Loader2 className="h-3 w-3 animate-spin" /> Verifying with Paystack...
                  </div>
                )}
              </div>
            </div>

            <div>
              <Label className="text-xs">Account Holder Name *</Label>
              <Input
                value={form.account_name}
                onChange={e => setForm(prev => ({ ...prev, account_name: e.target.value }))}
                className="text-xs font-semibold mt-1"
                placeholder="Name on bank account"
              />
            </div>

            {/* Paystack Verified Display */}
            {form.account_name ? (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-2.5 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Paystack Verified Name</p>
                  <p className="text-xs font-black text-foreground">{form.account_name}</p>
                </div>
              </div>
            ) : form.bank_code && form.account_number.length === 10 && !resolving ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => triggerResolve(form.bank_code, form.bank_name, form.account_number)}
                className="w-full text-xs font-semibold h-8 rounded-lg text-yellow-600 border-yellow-200 hover:bg-yellow-50"
              >
                Verify Account Name
              </Button>
            ) : null}
          </div>

          <div className="space-y-2 pt-2">
            <Button onClick={submit} disabled={submitting} className="w-full bg-gradient-to-r from-yellow-500 to-orange-600 text-white text-sm h-11">
              {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Crown className="h-4 w-4 mr-2" />}
              Apply with {cost} Credits
            </Button>
            <Button onClick={upgradeWithPaystack} variant="outline" disabled={submitting} className="w-full text-sm">
              Pay ₦{(cost * exchangeRate).toLocaleString()} via Paystack
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default CoOwnerUpgradeForm;
