import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Filter,
  Loader2,
  Percent,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import {
  calculateReferralCommission,
  DEFAULT_REFERRAL_CATEGORIES,
  parseReferralSettings,
  REFERRAL_CATEGORY_LABELS,
  roundCurrencyNaira,
  type ReferralCategoryToggles,
  type ReferralEarningRecord,
  type ReferralQualifyingCategory,
} from '@/lib/referralEngine';

interface ProfileMini {
  user_id: string;
  display_name?: string | null;
  email?: string | null;
  referral_code?: string | null;
}

const formatNaira = (amount: number) =>
  `₦${Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const CATEGORY_ORDER: ReferralQualifyingCategory[] = [
  'naira_wallet_funding',
  'advertising_purchases',
  'account_activation',
  'subscriptions_plans',
  'other_paid_services',
];

export const AdminReferralManager: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Program Settings State
  const [enabled, setEnabled] = useState(true);
  const [percentageInput, setPercentageInput] = useState('5');
  const [categories, setCategories] = useState<ReferralCategoryToggles>({
    ...DEFAULT_REFERRAL_CATEGORIES,
  });

  // Interactive preview calculator inputs
  const [previewGross, setPreviewGross] = useState('1000');
  const [previewFee, setPreviewFee] = useState('25');

  // Records & Lookups
  const [records, setRecords] = useState<ReferralEarningRecord[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileMini>>({});
  const [accountTotals, setAccountTotals] = useState({
    totalAvailable: 0,
    totalEarned: 0,
    totalReversed: 0,
  });

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Reversal Modal
  const [reverseTarget, setReverseTarget] = useState<ReferralEarningRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [settingsRes, earningsRes, accountsRes] = await Promise.all([
        supabase
          .from('app_settings')
          .select('key, value')
          .in('key', [
            'referral_commissions_enabled',
            'referral_percentage',
            'referral_qualifying_categories',
          ]),
        supabase
          .from('referral_earnings' as any)
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('referral_accounts' as any)
          .select('user_id, available_balance, total_earned, total_reversed'),
      ]);

      const parsed = parseReferralSettings((settingsRes.data as any) || []);
      setEnabled(parsed.enabled);
      setPercentageInput(String(parsed.percentage));
      setCategories(parsed.categories);

      const earningRows = ((earningsRes.data as any[]) || []) as ReferralEarningRecord[];
      setRecords(earningRows);

      const accountRows = (accountsRes.data as any[]) || [];
      setAccountTotals({
        totalAvailable: roundCurrencyNaira(
          accountRows.reduce((s, r) => s + Number(r.available_balance || 0), 0)
        ),
        totalEarned: roundCurrencyNaira(
          accountRows.reduce((s, r) => s + Number(r.total_earned || 0), 0)
        ),
        totalReversed: roundCurrencyNaira(
          accountRows.reduce((s, r) => s + Number(r.total_reversed || 0), 0)
        ),
      });

      const userIds = Array.from(
        new Set(
          earningRows
            .flatMap((r) => [r.referrer_id, r.referred_user_id])
            .filter(Boolean)
        )
      );

      if (userIds.length > 0) {
        const { data: profRows } = await supabase
          .from('profiles')
          .select('user_id, display_name, email, referral_code')
          .in('user_id', userIds);

        const lookup: Record<string, ProfileMini> = {};
        for (const p of (profRows as ProfileMini[]) || []) {
          lookup[p.user_id] = p;
        }
        setProfilesById(lookup);
      } else {
        setProfilesById({});
      }
    } catch (err: any) {
      console.error('Failed to load AdminReferralManager:', err);
      toast.error(err?.message || 'Failed to load referral commissions data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSaveSettings = async () => {
    const pctNum = parseFloat(percentageInput);
    if (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) {
      toast.error('Commission percentage must be between 0 and 100');
      return;
    }

    setSavingConfig(true);
    try {
      const updates = [
        {
          key: 'referral_commissions_enabled',
          value: enabled ? 'true' : 'false',
          updated_at: new Date().toISOString(),
        },
        {
          key: 'referral_percentage',
          value: String(roundCurrencyNaira(pctNum)),
          updated_at: new Date().toISOString(),
        },
        {
          key: 'referral_qualifying_categories',
          value: JSON.stringify(categories),
          updated_at: new Date().toISOString(),
        },
      ];

      const { error } = await supabase
        .from('app_settings')
        .upsert(updates, { onConflict: 'key' });

      if (error) throw error;
      toast.success('Referral commission settings saved');
    } catch (err: any) {
      console.error('Save referral settings error:', err);
      toast.error(err?.message || 'Could not save referral configuration');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleReverseCommission = async () => {
    if (!reverseTarget?.payment_reference) {
      toast.error('Payment reference is missing for this record');
      return;
    }
    if (!reverseReason.trim()) {
      toast.error('Please enter a reason for reversing this commission');
      return;
    }

    setReversing(true);
    try {
      // 1. Try Postgres RPC directly first
      const { data: rpcRes, error: rpcErr } = await (supabase.rpc as any)(
        'reverse_referral_commission',
        {
          p_payment_reference: reverseTarget.payment_reference,
          p_reason: reverseReason.trim(),
          p_source: 'admin_portal',
        }
      );

      if (!rpcErr && rpcRes && (rpcRes as any).success !== false) {
        toast.success('Commission reversed and audit ledger updated');
        setReverseTarget(null);
        setReverseReason('');
        await loadData();
        return;
      }

      // 2. Fallback to authenticated Express endpoint
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const resp = await fetch('/api/paystack/referral-reverse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({
          paymentReference: reverseTarget.payment_reference,
          reason: reverseReason.trim(),
        }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok || body?.success === false) {
        throw new Error(body?.error || rpcErr?.message || 'Reversal failed');
      }

      toast.success('Commission reversed and referrer balance adjusted');
      setReverseTarget(null);
      setReverseReason('');
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reverse commission');
    } finally {
      setReversing(false);
    }
  };

  const previewResult = useMemo(() => {
    const pct = parseFloat(percentageInput);
    return calculateReferralCommission({
      grossAmountNaira: Number(previewGross) || 0,
      gatewayFeeNaira: Number(previewFee) || 0,
      commissionPercentage: Number.isFinite(pct) ? pct : 0,
    });
  }, [previewGross, previewFee, percentageInput]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      const entryType = String(rec.entry_type || (rec.payment_reference ? 'commission' : 'legacy'));
      const status = String(rec.status || (entryType === 'legacy' ? 'legacy' : 'completed'));
      const category = String(rec.payment_category || (entryType === 'legacy' ? 'legacy' : rec.source || ''));

      if (categoryFilter !== 'all' && category !== categoryFilter) return false;
      if (statusFilter !== 'all' && status !== statusFilter) return false;

      if (startDate) {
        const recDate = rec.created_at ? rec.created_at.slice(0, 10) : '';
        if (recDate < startDate) return false;
      }
      if (endDate) {
        const recDate = rec.created_at ? rec.created_at.slice(0, 10) : '';
        if (recDate > endDate) return false;
      }

      if (q) {
        const referrer = profilesById[rec.referrer_id];
        const referred = profilesById[rec.referred_user_id];
        const haystack = [
          rec.payment_reference,
          rec.payment_type,
          rec.payment_category,
          rec.reversal_reason,
          referrer?.display_name,
          referrer?.email,
          referrer?.referral_code,
          referred?.display_name,
          referred?.email,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [records, searchQuery, categoryFilter, statusFilter, startDate, endDate, profilesById]);

  const kpis = useMemo(() => {
    let netVolume = 0;
    let totalCommissionAwarded = 0;
    let completedCount = 0;
    let reversedCount = 0;
    let reversedAmount = 0;

    for (const rec of filteredRecords) {
      const entryType = String(rec.entry_type || (rec.payment_reference ? 'commission' : 'legacy'));
      const status = String(rec.status || (entryType === 'legacy' ? 'legacy' : 'completed'));
      if (entryType !== 'commission') continue;

      netVolume = roundCurrencyNaira(netVolume + Number(rec.net_amount || 0));
      const amt = Math.max(0, Number(rec.commission_amount || 0));
      if (status === 'completed') {
        completedCount += 1;
        totalCommissionAwarded = roundCurrencyNaira(totalCommissionAwarded + amt);
      } else if (status === 'reversed') {
        reversedCount += 1;
        reversedAmount = roundCurrencyNaira(reversedAmount + amt);
      }
    }

    return {
      netVolume,
      totalCommissionAwarded,
      completedCount,
      reversedCount,
      reversedAmount,
    };
  }, [filteredRecords]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 space-y-3">
        <Loader2 className="h-8 w-8 text-orange-500 animate-spin" />
        <p className="text-sm font-medium text-muted-foreground">
          Loading Referral Commission Engine...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-foreground flex items-center gap-2">
            <Users className="h-5 w-5 text-orange-500" />
            Referral Commission System
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            One-level commission engine calculated strictly on GGD&apos;s verified net receipt after gateway charges.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => loadData()}
          className="h-9 rounded-xl text-xs font-bold gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Ledger
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
              <span>Net Qualifying Volume</span>
              <TrendingUp className="h-4 w-4 text-blue-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-foreground mt-1">
              {formatNaira(kpis.netVolume)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Gross minus Paystack fees
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
              <span>Active Commissions</span>
              <Coins className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {formatNaira(kpis.totalCommissionAwarded)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {kpis.completedCount} completed payouts
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
              <span>Referrer Wallet Liability</span>
              <CheckCircle2 className="h-4 w-4 text-orange-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-foreground mt-1">
              {formatNaira(accountTotals.totalAvailable)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Available across referral accounts
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
              <span>Reversed Commissions</span>
              <RotateCcw className="h-4 w-4 text-rose-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
              {formatNaira(kpis.reversedAmount)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {kpis.reversedCount} refunded / disputed txns
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Configuration & Formula Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 border-border shadow-sm">
          <CardHeader className="p-4 sm:p-5 pb-3">
            <CardTitle className="text-base font-bold flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Percent className="h-4 w-4 text-orange-500" />
                Commission Rules &amp; Qualifying Categories
              </span>
              <Badge variant={enabled ? 'default' : 'secondary'} className="text-xs">
                {enabled ? 'Program Active' : 'Program Paused'}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              Configure the global commission rate, pause/resume rewards, and control which verified paid transactions qualify.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-0 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-muted/30">
                <div className="pr-3">
                  <Label className="text-xs font-bold">Enable Referral Commissions</Label>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Master switch for awarding commissions on new verified payments.
                  </p>
                </div>
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-muted/30 space-y-1.5">
                <Label htmlFor="admin-ref-pct" className="text-xs font-bold">
                  Referral Commission Percentage (%)
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="admin-ref-pct"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={percentageInput}
                    onChange={(e) => setPercentageInput(e.target.value)}
                    className="h-9 text-sm font-bold"
                  />
                  <span className="text-xs font-bold text-muted-foreground shrink-0">% of Net Receipt</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">
                Qualifying Paid Transaction Categories (One-Level Direct Referrer Only)
              </Label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {CATEGORY_ORDER.map((catKey) => {
                  const meta = REFERRAL_CATEGORY_LABELS[catKey];
                  const isOn = categories[catKey];
                  return (
                    <div
                      key={catKey}
                      className={`flex items-center justify-between p-3 rounded-xl border transition-colors ${
                        isOn
                          ? 'border-orange-500/40 bg-orange-500/5'
                          : 'border-border bg-card opacity-75'
                      }`}
                    >
                      <div className="pr-3">
                        <div className="text-xs font-bold text-foreground">{meta.label}</div>
                        <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                          {meta.description}
                        </p>
                      </div>
                      <Switch
                        checked={isOn}
                        onCheckedChange={(checked) =>
                          setCategories((prev) => ({ ...prev, [catKey]: checked }))
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 flex items-start gap-2.5 text-xs">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-muted-foreground leading-relaxed">
                <strong className="text-foreground">Hard-Blocked Transactions:</strong> Daily task earnings, signup &amp; login bonuses, free promo credits, referral commissions themselves, internal transfers, manual/free rewards, failed payments, and refunded transactions never generate commissions.
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={handleSaveSettings}
                disabled={savingConfig}
                className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold gap-2"
              >
                {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save Referral Rules
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Live Net Receipt Commission Calculator */}
        <Card className="border-border shadow-sm">
          <CardHeader className="p-4 sm:p-5 pb-3">
            <CardTitle className="text-base font-bold">Net Receipt Formula Preview</CardTitle>
            <CardDescription className="text-xs">
              Verify how commissions are calculated after payment gateway charges.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-0 space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Customer Pays (₦ Gross)</Label>
              <Input
                type="number"
                value={previewGross}
                onChange={(e) => setPreviewGross(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Gateway Charge (₦ Fee)</Label>
              <Input
                type="number"
                value={previewFee}
                onChange={(e) => setPreviewFee(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Payment:</span>
                <span className="font-mono font-semibold">{formatNaira(previewResult.grossAmountNaira)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gateway Charge:</span>
                <span className="font-mono font-semibold text-rose-600">-{formatNaira(previewResult.gatewayFeeNaira)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-border">
                <span className="font-bold text-foreground">GGD Net Receipt:</span>
                <span className="font-mono font-bold text-foreground">{formatNaira(previewResult.netAmountNaira)}</span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-border">
                <span className="font-bold text-orange-600">
                  Referrer ({previewResult.commissionPercentage}%):
                </span>
                <span className="font-mono text-sm font-black text-emerald-600 dark:text-emerald-400">
                  {formatNaira(previewResult.commissionAmountNaira)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Commission Records & Audit Ledger */}
      <Card className="border-border shadow-sm">
        <CardHeader className="p-4 sm:p-5 pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Filter className="h-4 w-4 text-orange-500" />
                Commission Records &amp; Audit Ledger ({filteredRecords.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Inspect every commission credit and reversal adjustment by date, category, status, or Paystack reference.
              </CardDescription>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search reference, referrer, referred user..."
                className="h-9 pl-8 text-xs rounded-xl"
              />
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-9 text-xs rounded-xl">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {CATEGORY_ORDER.map((k) => (
                  <SelectItem key={k} value={k}>
                    {REFERRAL_CATEGORY_LABELS[k].label}
                  </SelectItem>
                ))}
                <SelectItem value="legacy">Legacy Historical Records</SelectItem>
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 text-xs rounded-xl">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="reversed">Reversed</SelectItem>
                <SelectItem value="legacy">Legacy</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex gap-1.5">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Filter start date"
                className="h-9 text-[11px] rounded-xl px-2"
              />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="Filter end date"
                className="h-9 text-[11px] rounded-xl px-2"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 pt-0">
          {filteredRecords.length === 0 ? (
            <div className="text-center py-12 text-xs text-muted-foreground">
              No referral commission records match the active filters.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-muted/50 border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="p-3 font-bold">Date</th>
                    <th className="p-3 font-bold">Referrer</th>
                    <th className="p-3 font-bold">Referred User</th>
                    <th className="p-3 font-bold">Payment Ref</th>
                    <th className="p-3 font-bold">Category</th>
                    <th className="p-3 font-bold text-right">Gross</th>
                    <th className="p-3 font-bold text-right">Fee</th>
                    <th className="p-3 font-bold text-right">Net Receipt</th>
                    <th className="p-3 font-bold text-right">Commission</th>
                    <th className="p-3 font-bold">Status</th>
                    <th className="p-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredRecords.map((rec) => {
                    const entryType = String(
                      rec.entry_type || (rec.payment_reference ? 'commission' : 'legacy')
                    );
                    const status = String(
                      rec.status || (entryType === 'legacy' ? 'legacy' : 'completed')
                    );
                    const referrer = profilesById[rec.referrer_id];
                    const referred = profilesById[rec.referred_user_id];
                    const catKey = rec.payment_category as ReferralQualifyingCategory;
                    const catLabel =
                      REFERRAL_CATEGORY_LABELS[catKey]?.label ||
                      (entryType === 'legacy' ? 'Legacy Credit Bonus' : rec.source || 'Paid Txn');
                    const commAmt = Number(rec.commission_amount ?? 0);

                    return (
                      <tr key={rec.id} className="hover:bg-muted/20 transition-colors">
                        <td className="p-3 whitespace-nowrap text-muted-foreground">
                          {rec.created_at
                            ? new Date(rec.created_at).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </td>
                        <td className="p-3 min-w-[140px]">
                          <div className="font-bold text-foreground truncate max-w-[160px]">
                            {referrer?.display_name || 'Member'}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                            {referrer?.email || rec.referrer_id.slice(0, 8)}
                          </div>
                        </td>
                        <td className="p-3 min-w-[140px]">
                          <div className="font-semibold text-foreground truncate max-w-[160px]">
                            {referred?.display_name || 'Member'}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                            {referred?.email || rec.referred_user_id.slice(0, 8)}
                          </div>
                        </td>
                        <td className="p-3 font-mono text-[11px]">
                          <div className="truncate max-w-[160px]" title={rec.payment_reference || ''}>
                            {rec.payment_reference || '—'}
                          </div>
                          {entryType === 'reversal_adjustment' && (
                            <span className="text-[10px] font-sans font-bold text-rose-600">
                              Reversal Adjustment
                            </span>
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="font-semibold text-foreground">{catLabel}</span>
                          {rec.payment_type && (
                            <div className="text-[10px] text-muted-foreground font-mono">
                              {rec.payment_type}
                            </div>
                          )}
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
                            <span>+{Number(rec.credits_earned || 0)} GGG</span>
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
                              {commAmt < 0 ? `-${formatNaira(Math.abs(commAmt))}` : formatNaira(commAmt)}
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
                        <td className="p-3 text-right whitespace-nowrap">
                          {entryType === 'commission' &&
                            status === 'completed' &&
                            rec.payment_reference && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setReverseTarget(rec);
                                  setReverseReason('Original payment refunded / disputed');
                                }}
                                className="h-7 px-2.5 text-[11px] font-bold text-rose-600 border-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg"
                              >
                                <RotateCcw className="h-3 w-3 mr-1" />
                                Reverse
                              </Button>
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

      {/* Reversal Confirmation Dialog */}
      <Dialog
        open={Boolean(reverseTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setReverseTarget(null);
            setReverseReason('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
              Reverse Referral Commission
            </DialogTitle>
            <DialogDescription className="text-xs">
              This creates an immutable reversal audit record, marks the original commission as reversed, and deducts{' '}
              <strong>{formatNaira(Number(reverseTarget?.commission_amount || 0))}</strong> from the referrer&apos;s available referral earnings balance.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="p-3 rounded-xl bg-muted/50 text-xs space-y-1">
              <div>
                <span className="text-muted-foreground">Payment Reference:</span>{' '}
                <span className="font-mono font-bold">{reverseTarget?.payment_reference}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Referrer:</span>{' '}
                <span className="font-semibold">
                  {reverseTarget ? profilesById[reverseTarget.referrer_id]?.display_name || reverseTarget.referrer_id : ''}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reverse-reason" className="text-xs font-bold">
                Reversal Reason *
              </Label>
              <Input
                id="reverse-reason"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="e.g., Paystack chargeback / customer refund issued"
                className="h-10 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReverseTarget(null)}
              disabled={reversing}
              className="rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleReverseCommission}
              disabled={reversing || !reverseReason.trim()}
              className="rounded-xl text-xs font-bold gap-1.5"
            >
              {reversing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
              Confirm Reversal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminReferralManager;
