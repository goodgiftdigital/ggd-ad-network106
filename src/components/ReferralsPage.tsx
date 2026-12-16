import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Globe,
  HelpCircle,
  History,
  Info,
  Loader2,
  MapPin,
  MessageCircle,
  Percent,
  Phone,
  Receipt,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Store,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import ReferralChat from '@/components/ReferralChat';
import { linkReferralToUser, resolveReferrerByCode } from '@/services/referralService';
import {
  DEFAULT_REFERRAL_CATEGORIES,
  parseReferralSettings,
  REFERRAL_CATEGORY_LABELS,
  summarizeReferralAccount,
  type ReferralAccountRecord,
  type ReferralCategoryToggles,
  type ReferralEarningRecord,
  type ReferralQualifyingCategory,
} from '@/lib/referralEngine';

interface ReferralsPageProps {
  onSelectTab?: (tab: string) => void;
}

const formatNaira = (amount: number) =>
  `₦${Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const CATEGORY_KEYS: ReferralQualifyingCategory[] = [
  'naira_wallet_funding',
  'advertising_purchases',
  'account_activation',
  'subscriptions_plans',
  'other_paid_services',
];

const ReferralsPage: React.FC<ReferralsPageProps> = () => {
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [programEnabled, setProgramEnabled] = useState(true);
  const [percentage, setPercentage] = useState(0);
  const [categories, setCategories] = useState<ReferralCategoryToggles>({
    ...DEFAULT_REFERRAL_CATEGORIES,
  });
  const [members, setMembers] = useState<any[]>([]);
  const [referrer, setReferrer] = useState<any | null>(null);
  const [referralAccount, setReferralAccount] = useState<ReferralAccountRecord | null>(null);
  const [earningRecords, setEarningRecords] = useState<ReferralEarningRecord[]>([]);
  const [chatPeer, setChatPeer] = useState<{ id: string; name: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showHowItWorks, setShowHowItWorks] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [linkCodeInput, setLinkCodeInput] = useState('');
  const [linkingSponsor, setLinkingSponsor] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  const load = async () => {
    setLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      const [
        { data: prof },
        { data: settingsRows },
        { data: refs },
        { data: accountRow },
        { data: earningsRows },
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('referral_code, referred_by_user_id, referred_by')
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase
          .from('app_settings')
          .select('key, value')
          .in('key', [
            'referral_commissions_enabled',
            'referral_percentage',
            'referral_qualifying_categories',
          ]),
        supabase
          .from('profiles')
          .select('user_id, display_name, email, avatar_url, created_at')
          .eq('referred_by_user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('referral_accounts' as any)
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase
          .from('referral_earnings' as any)
          .select('*')
          .eq('referrer_id', user.id)
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      let referrerProfile = null;
      if (prof?.referred_by_user_id) {
        const { data: refData } = await supabase
          .from('profiles')
          .select(
            'user_id, display_name, email, avatar_url, created_at, business_name, business_phone, business_website, business_logo_url, business_location, business_slug'
          )
          .eq('user_id', prof.referred_by_user_id)
          .maybeSingle();
        referrerProfile = refData;
      } else if (prof?.referred_by) {
        // Self-heal sponsor link if referral_code is stored on profile but referred_by_user_id was not set
        const refData = await resolveReferrerByCode(prof.referred_by);
        if (refData && refData.user_id !== user.id) {
          referrerProfile = refData;
          await supabase
            .from('profiles')
            .update({ referred_by_user_id: refData.user_id })
            .eq('user_id', user.id);
        }
      }

      const parsedSettings = parseReferralSettings((settingsRows as any[]) || []);
      setProgramEnabled(parsedSettings.enabled);
      setPercentage(parsedSettings.percentage);
      setCategories(parsedSettings.categories);

      setCode(prof?.referral_code || '');
      setMembers(refs || []);
      setReferrer(referrerProfile);
      setReferralAccount((accountRow as ReferralAccountRecord | null) || null);
      setEarningRecords(((earningsRows as any[]) || []) as ReferralEarningRecord[]);
    } catch (err) {
      console.error('Error loading referral data:', err);
      toast.error('Failed to load some referral information');
    } finally {
      setLoading(false);
    }
  };

  const handleLinkSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCodeInput.trim()) {
      toast.error('Please enter a referral code');
      return;
    }
    setLinkingSponsor(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setLinkingSponsor(false);
      return;
    }
    const res = await linkReferralToUser(user.id, linkCodeInput.trim());
    if (res.success && res.referrer) {
      toast.success('Connected to sponsor successfully!');
      setReferrer(res.referrer);
      setLinkCodeInput('');
      await load();
    } else {
      toast.error(res.error || 'Failed to link sponsor');
    }
    setLinkingSponsor(false);
  };

  const link = `${window.location.origin}/?ref=${code}`;

  const copyCode = () => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    toast.success('Referral code copied!');
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const copyLink = () => {
    if (!link) return;
    navigator.clipboard.writeText(link);
    setCopiedLink(true);
    toast.success('Referral link copied!');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const shareInvite = () => {
    const shareMessage = `Join me on GGD Ad Network! Promote your business or advertise across Africa: ${link}`;
    if (navigator.share) {
      navigator
        .share({
          title: 'Join GGD Ad Network',
          text: shareMessage,
          url: link,
        })
        .catch(() => {});
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage)}`, '_blank');
    }
  };

  const shareWhatsApp = () => {
    const shareMessage = `🚀 Join me on GGD Ad Network!\n\nGrow your business with verified advertising, storefronts, and paid promotions across Africa.\n\n👉 Join free using my link: ${link}\n🔑 Referral Code: ${code}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage)}`, '_blank');
  };

  const membersById = useMemo(() => {
    const map: Record<string, any> = {};
    for (const m of members) {
      if (m?.user_id) map[m.user_id] = m;
    }
    return map;
  }, [members]);

  const summary = useMemo(
    () => summarizeReferralAccount(referralAccount, earningRecords),
    [referralAccount, earningRecords]
  );

  const activeCategoryLabels = useMemo(
    () =>
      CATEGORY_KEYS.filter((k) => categories[k]).map((k) => REFERRAL_CATEGORY_LABELS[k].label),
    [categories]
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 space-y-3">
        <Loader2 className="h-8 w-8 text-orange-500 animate-spin" />
        <p className="text-sm font-medium text-muted-foreground">Loading referral community...</p>
      </div>
    );
  }

  if (chatPeer) {
    return (
      <ReferralChat
        peerId={chatPeer.id}
        peerName={chatPeer.name}
        onBack={() => setChatPeer(null)}
      />
    );
  }

  const filteredMembers = members.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (m.display_name && m.display_name.toLowerCase().includes(q)) ||
      (m.email && m.email.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-5">
      {/* SECTION 1: REFERRAL LINK & SHARE TOOLS */}
      <Card className="border-border shadow-sm overflow-hidden bg-card">
        <div className="bg-gradient-to-r from-orange-500 via-orange-600 to-red-600 p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-[11px] font-bold uppercase tracking-wider backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-yellow-300" />
              One-Level Referral Partner Hub
            </span>
            <Badge className="bg-white/20 hover:bg-white/30 text-white border-0 text-xs font-semibold px-2.5 py-1">
              {programEnabled
                ? `Earn ${percentage}% of Net Receipt`
                : 'Referral Program Paused'}
            </Badge>
          </div>
          <h2 className="text-xl font-black mt-2">Invite Direct Referrals, Earn Commissions</h2>
          <p className="text-xs text-white/90 mt-1 max-w-xl leading-relaxed">
            Earn a <strong>{percentage}%</strong> commission in your dedicated Referral Earnings balance whenever a person you directly referred completes a qualifying verified payment (calculated on GGD&apos;s net receipt after payment gateway charges).
          </p>
        </div>

        <CardContent className="p-4 sm:p-5 space-y-4">
          {/* Quick Code & Link fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground flex items-center justify-between">
                <span>Your Referral Code</span>
                <span className="text-[11px] text-muted-foreground font-normal">Share with signups</span>
              </label>
              <div className="flex gap-2">
                <Input
                  value={code}
                  readOnly
                  className="font-mono font-bold text-sm bg-muted/40 h-11 rounded-xl"
                />
                <Button
                  type="button"
                  onClick={copyCode}
                  variant="outline"
                  className="h-11 px-3.5 rounded-xl font-semibold border-border hover:bg-muted"
                >
                  {copiedCode ? (
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground flex items-center justify-between">
                <span>Your Direct Link</span>
                <span className="text-[11px] text-muted-foreground font-normal">Auto-applies code</span>
              </label>
              <div className="flex gap-2">
                <Input
                  value={link}
                  readOnly
                  className="text-xs bg-muted/40 h-11 rounded-xl truncate"
                />
                <Button
                  type="button"
                  onClick={copyLink}
                  variant="outline"
                  className="h-11 px-3.5 rounded-xl font-semibold border-border hover:bg-muted"
                >
                  {copiedLink ? (
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </div>

          {/* Share Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              onClick={shareWhatsApp}
              className="h-12 rounded-xl text-sm font-bold bg-green-600 hover:bg-green-700 text-white shadow-sm flex items-center justify-center gap-2"
            >
              <Share2 className="h-4 w-4" />
              Share to WhatsApp
            </Button>
            <Button
              type="button"
              onClick={shareInvite}
              className="h-12 rounded-xl text-sm font-bold bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white shadow-sm flex items-center justify-center gap-2"
            >
              <Share2 className="h-4 w-4" />
              Share Invite Link
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 2: DEDICATED REFERRAL EARNINGS & STATS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <Card className="border-border shadow-sm">
          <CardContent className="p-3.5 text-center">
            <div className="inline-flex p-2 rounded-xl bg-orange-500/10 text-orange-600 mb-1.5">
              <Users className="h-4 w-4" />
            </div>
            <div className="text-lg sm:text-xl font-black text-foreground">{members.length}</div>
            <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              Successful Referrals
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="p-3.5 text-center">
            <div className="inline-flex p-2 rounded-xl bg-blue-500/10 text-blue-600 mb-1.5">
              <Receipt className="h-4 w-4" />
            </div>
            <div className="text-lg sm:text-xl font-black text-foreground">
              {summary.qualifyingTransactionsCount}
            </div>
            <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              Qualifying Txns
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="p-3.5 text-center">
            <div className="inline-flex p-2 rounded-xl bg-emerald-500/10 text-emerald-600 mb-1.5">
              <Wallet className="h-4 w-4" />
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400">
              {formatNaira(summary.availableBalanceNaira)}
            </div>
            <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              Available Earnings
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="p-3.5 text-center">
            <div className="inline-flex p-2 rounded-xl bg-green-500/10 text-green-600 mb-1.5">
              <Coins className="h-4 w-4" />
            </div>
            <div className="text-lg sm:text-xl font-black text-foreground">
              {formatNaira(summary.totalEarnedNaira)}
            </div>
            <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              Total Earned
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="p-3.5 text-center">
            <div className="inline-flex p-2 rounded-xl bg-amber-500/10 text-amber-600 mb-1.5">
              <Clock className="h-4 w-4" />
            </div>
            <div className="text-lg sm:text-xl font-black text-foreground">
              {formatNaira(summary.pendingBalanceNaira)}
            </div>
            <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              Pending
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="p-3.5 text-center">
            <div className="inline-flex p-2 rounded-xl bg-rose-500/10 text-rose-600 mb-1.5">
              <RotateCcw className="h-4 w-4" />
            </div>
            <div className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400">
              {formatNaira(summary.reversedAmountNaira)}
            </div>
            <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              Reversed
            </div>
          </CardContent>
        </Card>
      </div>

      {/* CLEAR DISTINCTION CALLOUT: REFERRAL EARNINGS VS DAILY TASK EARNINGS */}
      <Card className="border-orange-500/30 bg-orange-500/5 shadow-xs">
        <CardContent className="p-4 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-orange-500/15 text-orange-600 shrink-0 mt-0.5">
            <Info className="h-4 w-4" />
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="font-bold text-foreground flex flex-wrap items-center gap-2">
              <span>Dedicated Referral Earnings vs. Daily Task Earnings</span>
              <Badge variant="outline" className="text-[10px] font-bold border-orange-500/30 text-orange-700 dark:text-orange-300">
                <Percent className="h-3 w-3 mr-1" />
                {percentage}% of Net Receipt
              </Badge>
              {summary.legacyCreditsEarned > 0 && (
                <Badge variant="secondary" className="text-[10px] font-semibold">
                  Legacy Credits Preserved: {summary.legacyCreditsEarned.toLocaleString()} GGG
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Your <strong>Referral Earnings balance</strong> is tracked separately from Daily Task Earnings and regular credit wallets. Commissions are earned strictly from <strong>direct referrals&apos;</strong> successfully completed paid transactions after Paystack gateway fees are deducted. Daily task rewards, signup/login bonuses, promotional credits, internal wallet transfers, free rewards, and refunded transactions do not generate referral commissions.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="text-[11px] font-semibold text-foreground mr-1">
                Qualifying Categories Active:
              </span>
              {activeCategoryLabels.length > 0 && programEnabled ? (
                activeCategoryLabels.map((lbl) => (
                  <Badge key={lbl} variant="secondary" className="text-[10px] font-semibold">
                    {lbl}
                  </Badge>
                ))
              ) : (
                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                  No categories currently active
                </Badge>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 3: REFERRAL COMMISSION TRANSACTION HISTORY */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <History className="h-5 w-5 text-orange-500" />
                Referral Transaction History
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Transparent breakdown of every qualifying payment, gateway fee deduction, net receipt, commission, and reversal.
              </p>
            </div>
            <Badge variant="outline" className="text-xs font-bold shrink-0">
              {earningRecords.length} Records
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5 pt-0">
          {earningRecords.length === 0 ? (
            <div className="text-center py-8 px-4 rounded-xl border border-dashed border-border bg-muted/20 space-y-2">
              <Receipt className="h-6 w-6 text-muted-foreground mx-auto" />
              <p className="text-xs font-semibold text-foreground">
                No referral commission transactions yet
              </p>
              <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                When someone who signed up with your referral link completes a verified payment in an enabled category, your commission breakdown will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-muted/50 border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="p-3 font-bold">Date</th>
                    <th className="p-3 font-bold">Direct Referral</th>
                    <th className="p-3 font-bold">Category</th>
                    <th className="p-3 font-bold">Reference</th>
                    <th className="p-3 font-bold text-right">Paid</th>
                    <th className="p-3 font-bold text-right">Fee</th>
                    <th className="p-3 font-bold text-right">Net</th>
                    <th className="p-3 font-bold text-right">Commission</th>
                    <th className="p-3 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {earningRecords.map((rec) => {
                    const entryType = String(
                      rec.entry_type || (rec.payment_reference ? 'commission' : 'legacy')
                    );
                    const status = String(
                      rec.status || (entryType === 'legacy' ? 'legacy' : 'completed')
                    );
                    const referredMember = membersById[rec.referred_user_id];
                    const catKey = rec.payment_category as ReferralQualifyingCategory;
                    const catLabel =
                      REFERRAL_CATEGORY_LABELS[catKey]?.label ||
                      (entryType === 'legacy'
                        ? 'Historical Credit Bonus'
                        : rec.source || 'Paid Transaction');
                    const commAmt = Number(rec.commission_amount ?? 0);

                    return (
                      <tr key={rec.id} className="hover:bg-muted/20">
                        <td className="p-3 whitespace-nowrap text-muted-foreground">
                          {rec.created_at
                            ? new Date(rec.created_at).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })
                            : '—'}
                        </td>
                        <td className="p-3 font-semibold text-foreground whitespace-nowrap">
                          {referredMember?.display_name ||
                            referredMember?.email ||
                            `Member (${String(rec.referred_user_id || '').slice(0, 6)})`}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="font-medium text-foreground">{catLabel}</span>
                          {entryType === 'reversal_adjustment' && (
                            <span className="block text-[10px] font-bold text-rose-600">
                              Reversal Adjustment
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-muted-foreground">
                          <span className="truncate block max-w-[140px]" title={rec.payment_reference || ''}>
                            {rec.payment_reference || '—'}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono whitespace-nowrap">
                          {entryType === 'legacy'
                            ? '—'
                            : formatNaira(Number(rec.gross_amount ?? rec.source_amount ?? 0))}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-600 whitespace-nowrap">
                          {entryType === 'legacy'
                            ? '—'
                            : formatNaira(Number(rec.gateway_fee ?? 0))}
                        </td>
                        <td className="p-3 text-right font-mono font-semibold whitespace-nowrap">
                          {entryType === 'legacy'
                            ? '—'
                            : formatNaira(Number(rec.net_amount ?? rec.source_amount ?? 0))}
                        </td>
                        <td className="p-3 text-right font-mono font-bold whitespace-nowrap">
                          {entryType === 'legacy' ? (
                            <span className="text-muted-foreground">
                              +{Number(rec.credits_earned || 0)} GGG
                            </span>
                          ) : (
                            <span
                              className={
                                commAmt < 0
                                  ? 'text-rose-600'
                                  : status === 'reversed'
                                    ? 'line-through text-muted-foreground'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              {commAmt < 0
                                ? `-${formatNaira(Math.abs(commAmt))}`
                                : formatNaira(commAmt)}
                              {rec.commission_percentage !== null &&
                                rec.commission_percentage !== undefined && (
                                  <span className="block text-[10px] font-normal text-muted-foreground">
                                    @{rec.commission_percentage}%
                                  </span>
                                )}
                            </span>
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold uppercase ${
                              status === 'completed'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : status === 'reversed'
                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                  : status === 'pending'
                                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                    : 'border-border bg-muted text-muted-foreground'
                            }`}
                          >
                            {status}
                          </Badge>
                          {rec.reversal_reason && (
                            <div
                              className="text-[10px] text-rose-600 max-w-[140px] truncate mt-0.5"
                              title={rec.reversal_reason}
                            >
                              {rec.reversal_reason}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* SECTION 4: REFERRER INFORMATION */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-3">
          <CardTitle className="text-base font-bold flex items-center justify-between">
            <span className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-orange-500" />
              Who Referred You
            </span>
            {referrer ? (
              <Badge
                variant="outline"
                className="text-xs font-semibold text-orange-600 border-orange-300 bg-orange-50/50 dark:bg-orange-950/30"
              >
                Verified Sponsor
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-xs font-semibold text-muted-foreground border-border"
              >
                Direct Registration
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-5 pt-0">
          {referrer ? (
            <div className="p-4 rounded-2xl border border-orange-200 dark:border-orange-900/50 bg-gradient-to-br from-orange-50/70 via-background to-amber-50/50 dark:from-orange-950/20 dark:via-background dark:to-background space-y-3.5">
              <div className="flex items-center gap-3 sm:gap-4">
                <Avatar className="h-14 w-14 ring-2 ring-orange-400 shadow-sm">
                  <AvatarImage src={referrer.business_logo_url || referrer.avatar_url} />
                  <AvatarFallback className="bg-orange-500 text-white font-bold text-lg">
                    {(
                      referrer.business_name ||
                      referrer.display_name ||
                      referrer.email ||
                      '?'
                    )
                      .charAt(0)
                      .toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="text-sm sm:text-base font-bold text-foreground truncate">
                    {referrer.business_name || referrer.display_name || 'GGD Member'}
                  </div>
                  {referrer.business_name && referrer.display_name && (
                    <p className="text-xs text-muted-foreground truncate">
                      {referrer.display_name}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground truncate flex items-center gap-1 mt-0.5">
                    <span>{referrer.email}</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Calendar className="h-3 w-3" />
                    Joined{' '}
                    {referrer.created_at
                      ? new Date(referrer.created_at).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })
                      : 'Earlier'}
                  </p>
                </div>
                <Button
                  size="sm"
                  type="button"
                  onClick={() =>
                    setChatPeer({
                      id: referrer.user_id,
                      name: referrer.business_name || referrer.display_name || referrer.email,
                    })
                  }
                  className="h-11 px-4 rounded-xl font-bold bg-orange-500 hover:bg-orange-600 text-white shadow-sm flex items-center gap-1.5"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">Message</span>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                {referrer.business_phone && (
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-card border border-border/80 text-foreground">
                    <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="truncate">{referrer.business_phone}</span>
                  </div>
                )}
                {referrer.business_location && (
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-card border border-border/80 text-foreground">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="truncate">{referrer.business_location}</span>
                  </div>
                )}
                {referrer.business_website && (
                  <a
                    href={
                      referrer.business_website.startsWith('http')
                        ? referrer.business_website
                        : `https://${referrer.business_website}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 p-2 rounded-xl bg-card border border-border/80 text-blue-600 hover:underline sm:col-span-2 truncate"
                  >
                    <Globe className="h-3.5 w-3.5 flex-shrink-0" />
                    <span className="truncate">{referrer.business_website}</span>
                  </a>
                )}
                {referrer.business_slug && (
                  <a
                    href={`/business/${referrer.business_slug}`}
                    className="flex items-center justify-center gap-2 p-2 rounded-xl bg-orange-500/10 text-orange-600 hover:bg-orange-500/20 font-bold sm:col-span-2 transition"
                  >
                    <Store className="h-3.5 w-3.5" />
                    <span>View Official Storefront</span>
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-2xl border border-dashed border-border bg-muted/20 text-center space-y-3">
              <div className="inline-flex p-2.5 rounded-full bg-muted text-muted-foreground mb-1">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">Direct Registration</h4>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed mt-0.5">
                  You joined GGD AD Network directly without a sponsor referral code. You are at the root level of your own network!
                </p>
              </div>

              <div className="max-w-xs mx-auto pt-3 border-t border-border/60">
                <p className="text-xs font-semibold text-foreground mb-2">
                  Were you referred by someone? Connect your sponsor:
                </p>
                <form onSubmit={handleLinkSponsor} className="flex gap-2">
                  <Input
                    placeholder="Enter referral code"
                    value={linkCodeInput}
                    onChange={(e) => setLinkCodeInput(e.target.value.toUpperCase())}
                    className="h-9 text-xs font-mono uppercase"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={linkingSponsor}
                    className="h-9 px-3 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white flex-shrink-0"
                  >
                    {linkingSponsor ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Connect'}
                  </Button>
                </form>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* SECTION 5: HOW SHARE & EARN WORKS */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardHeader
          className="p-4 sm:p-5 pb-3 cursor-pointer select-none"
          onClick={() => setShowHowItWorks(!showHowItWorks)}
        >
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-orange-500" />
              How One-Level Commissions Work
            </CardTitle>
            <span className="text-xs font-semibold text-orange-600 hover:underline">
              {showHowItWorks ? 'Collapse' : 'Show Details'}
            </span>
          </div>
        </CardHeader>
        {showHowItWorks && (
          <CardContent className="p-4 sm:p-5 pt-0 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <span className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[10px]">
                    1
                  </span>
                  Direct Referrals Only (One-Level)
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  You earn commissions strictly from people you directly referred using your code or invite link — multi-level downlines never trigger commissions.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <span className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[10px]">
                    2
                  </span>
                  Qualifying Paid Transactions
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Commissions apply only to verified, successful paid transactions in enabled categories (such as Naira wallet funding, ad purchases, account activations, and subscriptions).
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <span className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[10px]">
                    3
                  </span>
                  Calculated on Net Receipt ({percentage}%)
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Payment gateway charges are deducted first. Your reward equals{' '}
                  <strong>(Net Amount Received by GGD × {percentage}%) ÷ 100</strong>.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <span className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[10px]">
                    4
                  </span>
                  Excluded &amp; Refund-Protected
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Daily task earnings, signup/login bonuses, free credits, and internal transfers never earn commissions. Refunded payments automatically reverse their commission.
                </p>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {/* SECTION 6: YOUR REFERRED COMMUNITY */}
      <Card className="border-border shadow-sm">
        <CardHeader className="p-4 sm:p-5 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="h-5 w-5 text-orange-500" />
                Your Direct Referrals ({members.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                People who signed up directly using your link or referral code
              </p>
            </div>
            {members.length > 0 && (
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search members..."
                  className="h-9 text-xs pl-8 rounded-xl bg-muted/40"
                />
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5 pt-0 space-y-2.5">
          {members.length === 0 ? (
            <div className="text-center py-10 px-4 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-orange-600 flex items-center justify-center mx-auto">
                <Users className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">No referrals yet</p>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  Share your link or WhatsApp message above to start inviting businesses and earners!
                </p>
              </div>
              <Button
                type="button"
                onClick={shareWhatsApp}
                className="h-11 px-5 rounded-xl font-bold bg-green-600 hover:bg-green-700 text-white shadow-sm"
              >
                <Share2 className="h-4 w-4 mr-2" />
                Share Now
              </Button>
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="text-center py-8 text-xs text-muted-foreground">
              No community members found matching &quot;{searchQuery}&quot;.
            </div>
          ) : (
            filteredMembers.map((m) => (
              <div
                key={m.user_id}
                className="flex items-center gap-3 p-3 rounded-xl border border-border/80 bg-card hover:border-orange-500/30 transition-colors"
              >
                <Avatar className="h-11 w-11 ring-1 ring-border">
                  <AvatarImage src={m.avatar_url} />
                  <AvatarFallback className="bg-muted text-foreground font-bold">
                    {(m.display_name || m.email || '?').charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-foreground truncate">
                    {m.display_name || 'Community Member'}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">{m.email}</div>
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Calendar className="h-3 w-3" />
                    Joined{' '}
                    {m.created_at
                      ? new Date(m.created_at).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })
                      : 'Recently'}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() =>
                    setChatPeer({ id: m.user_id, name: m.display_name || m.email })
                  }
                  className="h-10 px-3.5 rounded-xl font-semibold border-border hover:bg-muted text-foreground flex items-center gap-1.5"
                >
                  <MessageCircle className="h-4 w-4 text-orange-500" />
                  <span className="hidden sm:inline text-xs">Chat</span>
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ReferralsPage;
