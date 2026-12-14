import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  Briefcase, Upload, Loader2, Plus, Eye, CheckCircle, Clock, XCircle, Image as ImageIcon,
  User, MapPin, Calendar, Search, Archive, BarChart3, Trophy, Hourglass, Trash2, ChevronRight, Megaphone,
  Globe, CheckCheck, Sparkles, Link2, Banknote, ShieldAlert, ChevronDown, ChevronUp, Coins,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSyndicateTask, reviewSyndicateAssignment } from "@/services/syndicateTaskService";
import { NIGERIAN_STATES } from '@/utils/nigerianStates';
import YouTubeEmbed from "@/components/YouTubeEmbed";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { useActivationStatus } from "@/hooks/useActivationStatus";
import { MarketingLinkGeneratorModal } from "@/components/MarketingLinkGeneratorModal";
import { ProductPhotoViewerModal } from "@/components/ProductPhotoViewerModal";
import { generateBannerIdempotencyKey } from "@/lib/bannerAds";
import { createBannerAdIdempotent } from "@/services/bannerAdService";
import { safeNonNegativeInt } from "@/lib/taskWorkflow";
import TaskWalletFunding, { GGD_TASK_WALLET_UPDATED_EVENT } from "@/components/TaskWalletFunding";
import { useVerifiedBusinessAccess } from "@/hooks/useVerifiedBusinessAccess";
import { BusinessVerificationModal } from "@/components/business/BusinessVerificationModal";
import { GGD_CREDITS_UPDATED_EVENT } from "@/services/redeemMarketplaceService";

const DEFAULT_PLATFORMS = [
  { platform_key: 'whatsapp', platform_name: 'WhatsApp Status', price_per_task: 50, is_active: true },
  { platform_key: 'whatsapp_group', platform_name: 'WhatsApp Group', price_per_task: 70, is_active: true },
  { platform_key: 'whatsapp_channel', platform_name: 'WhatsApp Channel', price_per_task: 60, is_active: true },
  { platform_key: 'facebook', platform_name: 'Facebook', price_per_task: 50, is_active: true },
  { platform_key: 'telegram', platform_name: 'Telegram', price_per_task: 50, is_active: true },
  { platform_key: 'tiktok', platform_name: 'TikTok', price_per_task: 60, is_active: true },
  { platform_key: 'instagram', platform_name: 'Instagram', price_per_task: 60, is_active: true },
  { platform_key: 'twitter', platform_name: 'Twitter/X', price_per_task: 50, is_active: true },
];

interface BusinessTaskCreatorProps {
  isVerifiedBusiness?: boolean;
  onNavigate?: (tab: string) => void;
}

const BusinessTaskCreator: React.FC<BusinessTaskCreatorProps> = ({
  isVerifiedBusiness: isVerifiedProp,
  onNavigate,
}) => {
  const { isEnabled } = useFeatureToggles();
  const { requireActivation } = useActivationStatus();
  const {
    isVerifiedBusiness: hookVerifiedBusiness,
    loading: verificationLoading,
    refresh: refreshVerifiedAccess,
  } = useVerifiedBusinessAccess();
  const canAccessSyndicateWallet =
    typeof isVerifiedProp === 'boolean' ? isVerifiedProp : hookVerifiedBusiness;
  const isCheckingVerification =
    typeof isVerifiedProp === 'boolean' ? false : verificationLoading;

  const allowNonWhatsapp = isEnabled('syndicate_non_whatsapp_channels');
  const [tasks, setTasks] = useState<any[]>([]);
  const [allAssignments, setAllAssignments] = useState<any[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, any>>({});
  const [taskWallet, setTaskWallet] = useState<any>(null);
  const [showWalletManager, setShowWalletManager] = useState(false);
  const [showInlineWalletFunding, setShowInlineWalletFunding] = useState(false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [userDisplayName, setUserDisplayName] = useState<string>('');
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [platformPricing, setPlatformPricing] = useState<any[]>([]);
  const [form, setForm] = useState({
    title: '', description: '', share_link: '', max_syndicates: '10',
    placements: [] as string[], target_state: '',
    approval_mode: 'manual' as 'manual' | 'auto',
  });
  const [flyerUrl, setFlyerUrl] = useState('');
  const [openTask, setOpenTask] = useState<any>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [bannerCostPerDay, setBannerCostPerDay] = useState<number>(50);
  const [converting, setConverting] = useState(false);
  const convertingRef = useRef(false);
  const convertAttemptKeysRef = useRef<Record<string, string>>({});
  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [credits, setCredits] = useState<number>(0);
  const [loginBonusCredits, setLoginBonusCredits] = useState<number>(0);
  const [payoutPct, setPayoutPct] = useState<number>(70);
  const [stateTargetingEnabled, setStateTargetingEnabled] = useState<boolean>(true);
  const [customCountEnabled, setCustomCountEnabled] = useState<boolean>(true);
  const [fixedCampaignPrice, setFixedCampaignPrice] = useState<number>(5000);
  const [showLinkGeneratorModal, setShowLinkGeneratorModal] = useState<boolean>(false);
  const [mySavedShortLinks, setMySavedShortLinks] = useState<any[]>([]);
  const [rejectingAssignmentId, setRejectingAssignmentId] = useState<string | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('Proof does not match requirements');
  const [convertingTaskTarget, setConvertingTaskTarget] = useState<any | null>(null);
  const [convertDaysInput, setConvertDaysInput] = useState('7');

  useEffect(() => {
    const handleWalletEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail && canAccessSyndicateWallet) {
        setTaskWallet(detail);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleWalletEvent);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleWalletEvent);
      }
    };
  }, [canAccessSyndicateWallet]);

  useEffect(() => {
    if (!isCheckingVerification) {
      fetchData();
    }
  }, [canAccessSyndicateWallet, isCheckingVerification]);

  const fetchData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      return;
    }
    setCurrentUserId(user.id);

    if (!canAccessSyndicateWallet) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('display_name, business_name')
        .eq('user_id', user.id)
        .maybeSingle();
      setUserDisplayName(prof?.business_name || prof?.display_name || user.email?.split('@')[0] || 'Business');
      setTaskWallet(null);
      setLoading(false);
      return;
    }

    const [tasksRes, profileRes, pricingRes, assignmentsRes, rateRes, pctRes, configRes, shortLinksRes, taskWalletRes] = await Promise.all([
      supabase.from('syndicate_tasks').select('*').eq('business_user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('profiles').select('credits, login_bonus_credits, display_name, business_name').eq('user_id', user.id).maybeSingle(),
      supabase.from('platform_pricing').select('*').order('platform_name'),
      supabase.from('syndicate_task_assignments').select('*'),
      supabase.from('app_settings').select('value').eq('key', 'credit_exchange_rate').maybeSingle(),
      supabase.from('app_settings').select('value').eq('key', 'syndicate_payout_percentage').maybeSingle(),
      supabase.from('app_settings').select('key, value').in('key', [
        'syndicate_state_targeting_enabled',
        'syndicate_custom_count_enabled',
        'syndicate_fixed_campaign_price',
      ]),
      supabase.from('short_links').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('task_wallets').select('*').eq('user_id', user.id).maybeSingle(),
    ]);

    setUserDisplayName(profileRes.data?.business_name || profileRes.data?.display_name || user.email?.split('@')[0] || 'Business');
    setMySavedShortLinks(shortLinksRes.data || []);

    const { data: setting } = await supabase.from('app_settings').select('value').eq('key', 'banner_credit_cost_per_day').maybeSingle();
    if (setting?.value) setBannerCostPerDay(parseInt(setting.value) || 50);
    const r = parseFloat(rateRes.data?.value || '');
    if (r > 0) setExchangeRate(r);
    const pct = parseInt(pctRes.data?.value || '') || 70;
    setPayoutPct(pct);

    if (configRes.data) {
      configRes.data.forEach(item => {
        if (item.key === 'syndicate_state_targeting_enabled') {
          setStateTargetingEnabled(item.value !== 'false');
        }
        if (item.key === 'syndicate_custom_count_enabled') {
          setCustomCountEnabled(item.value !== 'false');
        }
        if (item.key === 'syndicate_fixed_campaign_price') {
          const val = parseInt(item.value, 10);
          if (!isNaN(val) && val > 0) setFixedCampaignPrice(val);
        }
      });
    }

    const myTaskIds = new Set((tasksRes.data || []).map(t => t.id));
    const myAssignments = (assignmentsRes.data || []).filter(a => myTaskIds.has(a.task_id));

    setTasks(tasksRes.data || []);
    setCredits(Number(profileRes.data?.credits || 0));
    setLoginBonusCredits(Number((profileRes.data as any)?.login_bonus_credits || 0));

    let activeWallet = taskWalletRes.data || null;
    if (!activeWallet) {
      try {
        await supabase.from('task_wallets').insert({ user_id: user.id, balance: 0, total_funded: 0 } as any);
        const { data: createdWallet } = await supabase
          .from('task_wallets')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        activeWallet = createdWallet || null;
      } catch {
        // Non-blocking auto-provision
      }
    }
    setTaskWallet(activeWallet);

    const existingPricing = pricingRes.data || [];
    const mergedPricing: any[] = [];
    DEFAULT_PLATFORMS.forEach(dp => {
      const match = existingPricing.find(p => p.platform_key === dp.platform_key);
      if (match) {
        mergedPricing.push({ ...dp, ...match });
      } else {
        mergedPricing.push({ id: `default-${dp.platform_key}`, ...dp });
      }
    });
    existingPricing.forEach(ep => {
      if (!mergedPricing.some(p => p.platform_key === ep.platform_key)) {
        mergedPricing.push(ep);
      }
    });
    setPlatformPricing(mergedPricing);
    setAllAssignments(myAssignments);

    // Load profiles for all syndicates that submitted to my tasks
    const userIds = [...new Set(myAssignments.map(a => a.syndicate_user_id))];
    if (userIds.length > 0) {
      const [{ data: profiles }, { data: synProfiles }] = await Promise.all([
        supabase.from('profiles').select('user_id, display_name, email, avatar_url').in('user_id', userIds),
        supabase.from('syndicate_profiles').select('user_id, state, verified_platforms, ranking_score, tasks_completed').in('user_id', userIds),
      ]);
      const map: Record<string, any> = {};
      userIds.forEach(uid => {
        const p = (profiles || []).find(x => x.user_id === uid);
        const s = (synProfiles || []).find(x => x.user_id === uid);
        map[uid] = { ...(p || {}), ...(s || {}) };
      });
      setProfilesMap(map);
    }
    setLoading(false);
  };

  const uploadFlyer = async (file: File) => {
    setUploading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setUploading(false); return; }
    const ext = file.name.split('.').pop();
    const fileName = `${user.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('task-flyers').upload(fileName, file, { upsert: true });
    if (error) { toast.error("Upload failed"); setUploading(false); return; }
    const { data: { publicUrl } } = supabase.storage.from('task-flyers').getPublicUrl(fileName);
    setFlyerUrl(publicUrl);
    setUploading(false);
  };

  const calculateTotalCost = () => {
    if (!customCountEnabled) {
      return fixedCampaignPrice;
    }
    const maxSyndicates = parseInt(form.max_syndicates) || 1;
    let perSyndicateCost = 0;
    form.placements.forEach(pKey => {
      const pricing = platformPricing.find(p => p.platform_key === pKey);
      perSyndicateCost += pricing ? Number(pricing.price_per_task) : 50;
    });
    return maxSyndicates * perSyndicateCost;
  };

  const createTask = async () => {
    if (!requireActivation('launch Syndicate advert campaigns')) return;
    if (!form.title.trim() || !form.description.trim()) { toast.error("Title and description required"); return; }
    if (form.placements.length === 0) { toast.error("Select at least one placement"); return; }

    const maxSyndicates = !customCountEnabled ? 50 : (parseInt(form.max_syndicates) || 10);
    const targetState = !stateTargetingEnabled ? null : (form.target_state.trim() || null);
    const approvalMode = !customCountEnabled ? 'automatic' : (form.approval_mode === 'auto' ? 'automatic' : 'manual');
    try {
      const res = await createSyndicateTask({
        title: form.title.trim(),
        description: form.description.trim(),
        share_link: form.share_link.trim() || null,
        flyer_url: flyerUrl || null,
        placements: form.placements,
        target_state: targetState,
        max_syndicates: maxSyndicates,
        approval_mode: approvalMode,
      });

      if (!res.success) {
        throw new Error(res.error || 'Failed to create task');
      }

      toast.success(`Task created! ${res?.credits_debited || ''} GGD credits debited.`);
      if (typeof window !== 'undefined' && typeof res?.remaining_credits === 'number') {
        window.dispatchEvent(new CustomEvent(GGD_CREDITS_UPDATED_EVENT, { detail: { credits: res.remaining_credits } }));
      }
      setForm({ title: '', description: '', share_link: '', max_syndicates: '10', placements: [], target_state: '', approval_mode: 'manual' });
      setFlyerUrl('');
      setIsCreating(false);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || "Failed to create task");
    }
  };

  const togglePlacement = (id: string) =>
    setForm(prev => ({ ...prev,
      placements: prev.placements.includes(id) ? prev.placements.filter(p => p !== id) : [...prev.placements, id]
    }));

  const reviewSubmission = async (assignmentId: string, approve: boolean, customReason?: string) => {
    if (!approve && customReason === undefined) {
      setRejectingAssignmentId(assignmentId);
      setRejectionReasonInput("Proof does not match requirements");
      return;
    }
    try {
      const res = await reviewSyndicateAssignment({
        assignmentId,
        approve,
        rejectionReason: approve ? null : (customReason?.trim() || "Proof does not match requirements"),
      });

      if (!res.success) {
        throw new Error(res.error || 'Review failed');
      }

      toast.success(approve ? "Approved & paid" : "Rejected");
      setRejectingAssignmentId(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Review failed');
    }
  };

  // Date Filter System State
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7days' | '30days' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Double Confirmation Warning Modal State for Mark as Complete
  const [taskToComplete, setTaskToComplete] = useState<any | null>(null);
  const [completionStep, setCompletionStep] = useState<1 | 2>(1);
  const [confirmInput, setConfirmInput] = useState('');
  const [completing, setCompleting] = useState(false);

  // Trigger double confirmation warning modal before completing campaign
  const openMarkCompleteModal = (task: any) => {
    setTaskToComplete(task);
    setCompletionStep(1);
    setConfirmInput('');
  };

  // Perform full campaign completion
  const handleConfirmMarkComplete = async () => {
    if (!taskToComplete) return;
    setCompleting(true);
    try {
      const { error } = await supabase
        .from('syndicate_tasks')
        .update({
          status: 'completed',
        })
        .eq('id', taskToComplete.id);

      if (error) throw error;

      toast.success(`Campaign "${taskToComplete.title}" marked as completed. Active delivery halted!`);
      
      setTasks(prev => prev.map(t => t.id === taskToComplete.id ? { ...t, status: 'completed' } : t));
      if (openTask?.id === taskToComplete.id) {
        setOpenTask((prev: any) => prev ? { ...prev, status: 'completed' } : null);
      }
      setTaskToComplete(null);
      fetchData();
    } catch (err: any) {
      toast.error('Failed to complete campaign: ' + err.message);
    } finally {
      setCompleting(false);
    }
  };

  const convertToBannerAd = async (task: any, confirmedDays?: number) => {
    if (convertingRef.current || converting) return;
    if (!task.share_link) { toast.error('Campaign needs a share link to convert'); return; }

    if (confirmedDays === undefined) {
      setConvertingTaskTarget(task);
      setConvertDaysInput('7');
      return;
    }

    const days = confirmedDays;
    if (!days || days < 1 || days > 365) { toast.error('Enter valid days (1-365)'); return; }
    setConvertingTaskTarget(null);
    const cost = days * bannerCostPerDay;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const attemptKeyId = `${task.id}:${days}`;
    const attemptKey =
      convertAttemptKeysRef.current[attemptKeyId] ||
      (convertAttemptKeysRef.current[attemptKeyId] = generateBannerIdempotencyKey(`conv_${task.id.slice(0, 8)}`));

    convertingRef.current = true;
    setConverting(true);
    try {
      const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const result = await createBannerAdIdempotent({
        idempotencyKey: attemptKey,
        title: task.title,
        description: task.description || '',
        image_url: task.flyer_url || null,
        target_url: task.share_link,
        ad_type: 'banner',
        duration_days: days,
        is_active: true,
        approved: false,
        expires_at: expiresAt,
        deduct_credits: true,
        billing_mode: 'daily_banner',
      });

      if (!result.success) {
        if (typeof result.credits === 'number') setCredits(result.credits);
        toast.error(result.error || 'Failed to create banner ad');
        return;
      }

      if (typeof result.credits === 'number') {
        setCredits(result.credits);
      } else if (!result.alreadyExists) {
        const { data: profile } = await supabase.from('profiles').select('credits').eq('user_id', user.id).maybeSingle();
        const nextCredits = safeNonNegativeInt(
          safeNonNegativeInt(profile?.credits, 0) - safeNonNegativeInt(cost, 0),
          0,
        );
        await supabase.from('profiles').update({ credits: nextCredits }).eq('user_id', user.id);
        setCredits(nextCredits);
      }

      delete convertAttemptKeysRef.current[attemptKeyId];
      toast.success(
        result.alreadyExists
          ? 'Banner ad already created from this campaign — no extra credits deducted.'
          : `Banner ad live for ${days} days! ${cost} credits deducted.`
      );
    } finally {
      convertingRef.current = false;
      setConverting(false);
    }
  };

  // Per-task stats
  const taskStats = useMemo(() => {
    const map: Record<string, { approved: number; pending: number; rejected: number; total: number; remaining: number }> = {};
    tasks.forEach(t => {
      const subs = allAssignments.filter(a => a.task_id === t.id);
      const approved = subs.filter(s => s.status === 'approved').length;
      const pending = subs.filter(s => s.status === 'submitted' || s.status === 'accepted').length;
      const rejected = subs.filter(s => s.status === 'rejected').length;
      map[t.id] = {
        approved, pending, rejected,
        total: subs.length,
        remaining: Math.max((t.max_syndicates || 0) - approved, 0),
      };
    });
    return map;
  }, [tasks, allAssignments]);

  if (isCheckingVerification || loading) return <div className="text-center py-8 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin inline" /></div>;

  if (!canAccessSyndicateWallet) {
    return (
      <div className="space-y-4">
        <Card className="border-amber-500/40 bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-card shadow-sm rounded-3xl overflow-hidden">
          <CardContent className="p-6 sm:p-8 text-center space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 grid place-items-center mx-auto">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <Badge variant="outline" className="border-amber-500/50 bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[10px] font-black uppercase tracking-wider">
                Verified Businesses Only
              </Badge>
              <h2 className="text-lg font-black text-foreground">
                Verified Business Required for Syndicate Campaigns &amp; Naira Wallet
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Ordinary members earn and redeem GGG Credits in the Redeem Hub. Verify your business identity with NIN or CAC to unlock Syndicate task creation and manage your Syndicate Naira Wallet.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <Button
                onClick={() => setShowVerificationModal(true)}
                className="min-h-[44px] px-6 text-xs font-black bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 text-white rounded-xl shadow-md"
              >
                <ShieldAlert className="h-4 w-4 mr-1.5" />
                Verify Business Identity
              </Button>
              {onNavigate && (
                <Button
                  variant="outline"
                  onClick={() => onNavigate('my-business')}
                  className="min-h-[44px] px-5 text-xs font-bold rounded-xl"
                >
                  Open Business Portal
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {currentUserId && (
          <BusinessVerificationModal
            open={showVerificationModal}
            onOpenChange={setShowVerificationModal}
            userId={currentUserId}
            currentProfileName={userDisplayName}
            currentBusinessName={userDisplayName}
            onVerificationComplete={async () => {
              await refreshVerifiedAccess();
              fetchData();
            }}
          />
        )}
      </div>
    );
  }

  const activeTasks = tasks.filter(t => t.status === 'active');
  const completedTasks = tasks.filter(t => t.status !== 'active');

  // Auto-completed: every slot approved
  const visibleActive = activeTasks.filter(t => {
    const s = taskStats[t.id];
    return !s || s.remaining > 0;
  });
  const autoCompleted = activeTasks.filter(t => {
    const s = taskStats[t.id];
    return s && s.remaining === 0 && s.approved >= (t.max_syndicates || 0);
  });
  const allCompleted = [...completedTasks, ...autoCompleted];

  const totalCostPreview = calculateTotalCost();

  // Comprehensive Search & Date Filter
  const filterTasks = (list: any[]) => {
    const q = search.trim().toLowerCase();
    
    return list.filter(t => {
      const matchesSearch = !q || t.title?.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (datePreset === 'all') return true;

      const taskDate = new Date(t.created_at || t.campaign_date);

      if (datePreset === 'today') {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        return taskDate >= todayStart;
      }

      if (datePreset === '7days') {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        return taskDate >= sevenDaysAgo;
      }

      if (datePreset === '30days') {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        return taskDate >= thirtyDaysAgo;
      }

      if (datePreset === 'custom') {
        if (startDate) {
          const start = new Date(`${startDate}T00:00:00`);
          if (taskDate < start) return false;
        }
        if (endDate) {
          const end = new Date(`${endDate}T23:59:59`);
          if (taskDate > end) return false;
        }
        return true;
      }

      return true;
    });
  };

  const renderTaskCard = (task: any, isCompleted: boolean) => {
    const s = taskStats[task.id] || { approved: 0, pending: 0, rejected: 0, total: 0, remaining: task.max_syndicates };
    const pct = task.max_syndicates ? Math.round((s.approved / task.max_syndicates) * 100) : 0;
    return (
      <Card key={task.id} className="overflow-hidden hover:shadow-md transition cursor-pointer" onClick={() => setOpenTask(task)}>
        <CardContent className="p-0">
          {task.flyer_url && (
            <div className="aspect-video bg-muted overflow-hidden">
              <img loading="lazy" src={task.flyer_url} alt={task.title} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold text-sm text-foreground line-clamp-1">{task.title}</h3>
              <Badge className={isCompleted ? 'bg-green-600 text-white text-[9px]' : 'bg-orange-500 text-white text-[9px]'}>
                {isCompleted ? 'completed' : 'live'}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground line-clamp-2">{task.description}</p>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground">{s.approved}/{task.max_syndicates} approved</span>
                <span className="font-semibold">{pct}%</span>
              </div>
              <Progress value={pct} className="h-1.5" />
            </div>

            <div className="grid grid-cols-3 gap-1 pt-1">
              <div className="bg-green-50 rounded p-1.5 text-center">
                <p className="text-[9px] text-green-700">Done</p>
                <p className="text-xs font-bold text-green-700">{s.approved}</p>
              </div>
              <div className="bg-yellow-50 rounded p-1.5 text-center">
                <p className="text-[9px] text-yellow-700">Pending</p>
                <p className="text-xs font-bold text-yellow-700">{s.pending}</p>
              </div>
              <div className="bg-blue-50 rounded p-1.5 text-center">
                <p className="text-[9px] text-blue-700">Left</p>
                <p className="text-xs font-bold text-blue-700">{s.remaining}</p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 border-t">
              <span className="text-[10px] text-muted-foreground">₦{task.total_cost}</span>
              <Button size="sm" variant="ghost" className="h-7 text-[10px]" onClick={(e) => { e.stopPropagation(); setOpenTask(task); }}>
                <Eye className="h-3 w-3 mr-1" />View <ChevronRight className="h-3 w-3" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      {/* Hero / Syndicate Naira Wallet & Campaign Credits Summary */}
      <div className="rounded-2xl overflow-hidden shadow-lg bg-gradient-to-br from-emerald-600 via-green-600 to-teal-700 text-white p-5 relative">
        <div className="relative space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider opacity-95 font-bold">
              <Briefcase className="h-3.5 w-3.5" /> Verified Business Syndicate Console
            </div>
            <Button
              size="sm"
              type="button"
              onClick={() => setShowWalletManager((prev) => !prev)}
              className="h-8 px-3 text-[11px] font-black rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 shadow-sm"
            >
              <Banknote className="h-3.5 w-3.5 mr-1" />
              {showWalletManager ? 'Hide Naira Wallet' : 'Manage Naira Wallet'}
            </Button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="bg-white/15 rounded-xl p-3.5 backdrop-blur border border-white/20">
              <p className="text-[10px] uppercase tracking-wider font-bold opacity-85">Syndicate Naira Wallet</p>
              <p className="text-3xl font-black mt-0.5 tabular-nums">
                ₦{Number(taskWallet?.balance || 0).toLocaleString()}
              </p>
              <p className="text-[11px] opacity-85 mt-0.5 tabular-nums">
                Funded: ₦{Number(taskWallet?.total_funded || 0).toLocaleString()} · Spent: ₦{Number(taskWallet?.total_spent || 0).toLocaleString()}
              </p>
            </div>

            <div className="bg-white/15 rounded-xl p-3.5 backdrop-blur border border-white/20">
              <p className="text-[10px] uppercase tracking-wider font-bold opacity-85">GGG Campaign Credits</p>
              <p className="text-3xl font-black mt-0.5 tabular-nums">
                {credits.toLocaleString()} <span className="text-sm font-semibold opacity-80">cr</span>
              </p>
              <p className="text-[11px] opacity-85 mt-0.5 tabular-nums">
                ≈ ₦{Math.round(credits * exchangeRate).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white/15 rounded-lg p-2 text-center backdrop-blur">
              <Hourglass className="h-3 w-3 mx-auto opacity-80" />
              <p className="text-base font-bold mt-1 tabular-nums">{visibleActive.length}</p>
              <p className="text-[9px] opacity-80 uppercase">Active</p>
            </div>
            <div className="bg-white/15 rounded-lg p-2 text-center backdrop-blur">
              <Trophy className="h-3 w-3 mx-auto opacity-80" />
              <p className="text-base font-bold mt-1 tabular-nums">{allCompleted.length}</p>
              <p className="text-[9px] opacity-80 uppercase">Completed</p>
            </div>
            <div className="bg-white/15 rounded-lg p-2 text-center backdrop-blur">
              <BarChart3 className="h-3 w-3 mx-auto opacity-80" />
              <p className="text-base font-bold mt-1 tabular-nums">{allAssignments.filter(a => a.status === 'approved').length}</p>
              <p className="text-[9px] opacity-80 uppercase">Done</p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick action grid */}
      <div className="grid grid-cols-3 gap-2.5">
        <Button onClick={() => setIsCreating(true)}
          className="h-auto min-h-[52px] py-3 flex-col gap-1 bg-gradient-to-r from-[#e67e22] via-orange-500 to-red-600 text-white shadow-md rounded-xl">
          <Plus className="h-5 w-5" />
          <span className="text-xs font-semibold">New Campaign</span>
        </Button>
        <Button
          variant={showWalletManager ? 'default' : 'outline'}
          onClick={() => setShowWalletManager((prev) => !prev)}
          className={`h-auto min-h-[52px] py-3 flex-col gap-1 rounded-xl border-2 ${
            showWalletManager
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
              : 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
          }`}
        >
          <Banknote className="h-5 w-5" />
          <span className="text-xs font-semibold">Naira Wallet</span>
        </Button>
        <Button variant="outline" onClick={fetchData}
          className="h-auto min-h-[52px] py-3 flex-col gap-1 rounded-xl border-2">
          <Eye className="h-5 w-5 text-orange-600" />
          <span className="text-xs font-semibold">Refresh</span>
        </Button>
      </div>

      {/* Dedicated Syndicate Naira Wallet Management Panel */}
      {showWalletManager && (
        <Card className="border-emerald-500/40 shadow-sm rounded-2xl overflow-hidden">
          <CardHeader className="pb-2 border-b border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-black text-foreground flex items-center gap-2">
              <Banknote className="h-4 w-4 text-emerald-600" />
              Manage Syndicate Naira Wallet
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowWalletManager(false)}
              className="h-7 text-xs font-bold"
            >
              Close
            </Button>
          </CardHeader>
          <CardContent className="p-4">
            <TaskWalletFunding
              isVerifiedBusiness={true}
              credits={credits}
              exchangeRate={exchangeRate}
              onWalletUpdated={(w) => setTaskWallet(w)}
              onNavigate={onNavigate}
            />
          </CardContent>
        </Card>
      )}

      {isCreating && (
        <div className="space-y-3">
          <YouTubeEmbed section="create_syndicate" />
          <Card className="border-orange-200">
          <CardContent className="p-4 space-y-3">
            <Input placeholder="Task title *" value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
            <Textarea placeholder="Write-up / ad copy *" value={form.description} onChange={e => setForm({...form, description: e.target.value})} rows={3} />
            {/* Destination Share Link & Link Generator */}
            <div className="space-y-1.5 bg-orange-50/50 dark:bg-orange-950/20 p-3 rounded-2xl border border-orange-200/80 dark:border-orange-800/60">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-foreground flex items-center gap-1">
                  <Link2 className="h-3.5 w-3.5 text-orange-500" /> Destination Share Link (Optional)
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowLinkGeneratorModal(true)}
                  className="h-7 text-[11px] font-black text-orange-600 dark:text-orange-300 border-orange-300 dark:border-orange-700 bg-background hover:bg-orange-100 dark:hover:bg-orange-950/60 rounded-xl flex items-center gap-1 shadow-2xs"
                >
                  <Sparkles className="h-3 w-3 text-orange-500 fill-orange-500/30" />
                  <span>Generate / Select Link</span>
                </Button>
              </div>

              <div className="relative">
                <Input
                  placeholder="https://... or select/generate link"
                  value={form.share_link}
                  onChange={e => setForm({...form, share_link: e.target.value})}
                  className="pr-20 h-10 text-xs rounded-xl bg-background font-medium"
                />
                {form.share_link ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setForm({...form, share_link: ''})}
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-7 px-2 text-[10px] font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg"
                  >
                    Clear Link
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowLinkGeneratorModal(true)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-7 px-2 text-[10px] font-black text-orange-600 dark:text-orange-300 hover:bg-orange-100/50 rounded-lg"
                  >
                    <Plus className="h-3 w-3 mr-0.5" />
                    Generate
                  </Button>
                )}
              </div>

              {/* Quick Short Links Selector */}
              {mySavedShortLinks.length > 0 && (
                <div className="pt-1.5 space-y-1">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Select from your generated links:</p>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    {mySavedShortLinks.slice(0, 6).map(linkItem => {
                      const origin = typeof window !== 'undefined' ? window.location.origin : '';
                      const fullShortUrl = `${origin}/r/${linkItem.slug}`;
                      const isSelected = form.share_link === fullShortUrl || form.share_link === linkItem.target_url;
                      return (
                        <button
                          key={linkItem.id}
                          type="button"
                          onClick={() => {
                            setForm({...form, share_link: fullShortUrl});
                            toast.success("Short link attached!");
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[10px] font-bold whitespace-nowrap transition border ${
                            isSelected
                              ? 'border-orange-500 bg-orange-500 text-white shadow-xs'
                              : 'border-border/60 bg-background hover:bg-muted text-foreground'
                          }`}
                        >
                          /r/{linkItem.slug} {linkItem.title ? `(${linkItem.title})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs font-medium">Flyer / Image</Label>
              <input type="file" id="flyerUpload" accept="image/*" onChange={e => e.target.files?.[0] && uploadFlyer(e.target.files[0])} className="hidden" />
              <Button variant="outline" className="w-full mt-1 text-xs" disabled={uploading}
                onClick={() => document.getElementById('flyerUpload')?.click()}>
                {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ImageIcon className="h-4 w-4 mr-2" />}
                {uploading ? 'Uploading...' : 'Upload Flyer'}
              </Button>
              {flyerUrl && <img loading="lazy" src={flyerUrl} alt="Flyer" className="w-full rounded-lg mt-2" />}
            </div>

            <div>
              <Label className="text-xs font-medium mb-2 block">Target Placements *</Label>
              <div className="space-y-2">
                {platformPricing
                  .filter(p => p.is_active !== false)
                  .filter(p => allowNonWhatsapp || p.platform_key.startsWith('whatsapp'))
                  .map(p => {
                  const checked = form.placements.includes(p.platform_key);
                  return (
                    <div role="button" tabIndex={0} key={p.platform_key} onClick={() => togglePlacement(p.platform_key)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && togglePlacement(p.platform_key)}
                      className={`w-full flex items-center justify-between gap-2 p-2 rounded-lg border transition cursor-pointer ${checked ? 'border-orange-400 bg-orange-50' : 'border-border hover:bg-muted/40'}`}>
                      <div className="flex items-center gap-2">
                        <Checkbox checked={checked} className="pointer-events-none" />
                        {p.icon_url && <img loading="lazy" src={p.icon_url} alt={p.platform_name} className="h-5 w-5" />}
                        <span className="text-xs font-medium">{p.platform_name}</span>
                      </div>
                      <Badge variant="outline" className="text-[9px] text-green-700 border-green-300">₦{p.price_per_task}</Badge>
                    </div>
                  );
                })}
              </div>
            </div>

            {(customCountEnabled || stateTargetingEnabled) && (
              <div className={`grid ${customCountEnabled && stateTargetingEnabled ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                {customCountEnabled && (
                  <div>
                    <Label className="text-xs">Max Syndicates</Label>
                    <Input type="number" value={form.max_syndicates} onChange={e => setForm({...form, max_syndicates: e.target.value})} className="mt-1" />
                  </div>
                )}
                {stateTargetingEnabled && (
                  <div>
                    <Label className="text-xs">Target State</Label>
                    <select className="w-full mt-1 h-9 rounded-md border border-input bg-background px-2 text-xs"
                      value={form.target_state} onChange={e => setForm({...form, target_state: e.target.value})}>
                      <option value="">All States</option>
                      {NIGERIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}

            {!stateTargetingEnabled && (
              <div className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-xs text-purple-800 dark:text-purple-300 flex items-center gap-2">
                <Globe className="h-4 w-4 shrink-0 text-purple-600" />
                <span><strong>Nationwide Auto-Assigned:</strong> State targeting is currently disabled by admin. All active syndicates across Nigeria will automatically receive this campaign.</span>
              </div>
            )}

            {customCountEnabled ? (
              <div>
                <Label className="text-xs font-medium mb-2 block">Approval Mode</Label>
                <div className="grid grid-cols-2 gap-2">
                  <div role="button" tabIndex={0}
                    onClick={() => setForm({ ...form, approval_mode: 'manual' })}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setForm({ ...form, approval_mode: 'manual' })}
                    className={`p-2.5 rounded-lg border cursor-pointer transition ${form.approval_mode === 'manual' ? 'border-orange-400 bg-orange-50 dark:bg-orange-950/30' : 'border-border hover:bg-muted/40'}`}>
                    <p className="text-xs font-bold">Manual Review</p>
                    <p className="text-[10px] text-muted-foreground">You review each proof before paying</p>
                  </div>
                  <div role="button" tabIndex={0}
                    onClick={() => setForm({ ...form, approval_mode: 'auto' })}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setForm({ ...form, approval_mode: 'auto' })}
                    className={`p-2.5 rounded-lg border cursor-pointer transition ${form.approval_mode === 'auto' ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' : 'border-border hover:bg-muted/40'}`}>
                    <p className="text-xs font-bold">Auto Approve</p>
                    <p className="text-[10px] text-muted-foreground">Pay instantly when proof is uploaded</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                <span><strong>Fixed Pricing & Auto-Confirmation:</strong> Flat rate of ₦{fixedCampaignPrice.toLocaleString()} applied. Manual review is turned off; submissions are auto-approved.</span>
              </div>
            )}

            <Card className="bg-orange-50/90 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800 rounded-2xl">
              <CardContent className="p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-orange-800 dark:text-orange-300">
                      Campaign Budget &amp; Naira Wallet Check
                    </p>
                    <p className="text-xs text-orange-900 dark:text-orange-200 mt-0.5 tabular-nums">
                      Total Cost: <strong>{Math.ceil(totalCostPreview / exchangeRate).toLocaleString()} GGD credits</strong>
                      <span className="opacity-80"> (≈ ₦{totalCostPreview.toLocaleString()})</span>
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowInlineWalletFunding((prev) => !prev)}
                    className="h-8 text-[11px] font-bold border-emerald-500/50 text-emerald-700 dark:text-emerald-300 bg-background hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl shrink-0"
                  >
                    <Banknote className="h-3.5 w-3.5 mr-1" />
                    Fund / Manage Naira Wallet
                    {showInlineWalletFunding ? <ChevronUp className="h-3.5 w-3.5 ml-1" /> : <ChevronDown className="h-3.5 w-3.5 ml-1" />}
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-background/90 border border-border/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                      <Banknote className="h-3 w-3 text-emerald-600" /> Syndicate Naira Wallet
                    </p>
                    <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                      ₦{Number(taskWallet?.balance || 0).toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl bg-background/90 border border-border/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                      <Coins className="h-3 w-3 text-orange-500" /> Available Credits
                    </p>
                    <p className="text-sm font-black text-foreground mt-0.5 tabular-nums">
                      {credits.toLocaleString()} cr
                    </p>
                  </div>
                </div>

                {showInlineWalletFunding && (
                  <div className="pt-2 border-t border-orange-200/70 dark:border-orange-800/60">
                    <TaskWalletFunding
                      isVerifiedBusiness={true}
                      embedded={true}
                      campaignCostNaira={totalCostPreview}
                      credits={credits}
                      exchangeRate={exchangeRate}
                      onWalletUpdated={(w) => setTaskWallet(w)}
                      onNavigate={onNavigate}
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="flex gap-2">
              <Button onClick={createTask} className="flex-1 bg-gradient-to-r from-orange-500 to-red-600 text-white text-xs">Create Task</Button>
              <Button onClick={() => setIsCreating(false)} variant="outline" className="flex-1 text-xs">Cancel</Button>
            </div>
          </CardContent>
        </Card>
        </div>
      )}

      {/* Search & Date Filter Bar */}
      <div className="space-y-2 p-3.5 rounded-2xl border border-border bg-card shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search campaigns…" value={search} onChange={e => setSearch(e.target.value)} className="pl-10 h-9 text-xs rounded-xl" />
          </div>

          {/* Date Filter Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={datePreset === 'all' ? 'default' : 'outline'}
              onClick={() => setDatePreset('all')}
              className={`h-8 px-3 text-xs font-bold rounded-xl ${datePreset === 'all' ? 'bg-orange-500 text-white shadow-xs' : 'border-border'}`}
            >
              All Time
            </Button>
            <Button
              size="sm"
              variant={datePreset === 'today' ? 'default' : 'outline'}
              onClick={() => setDatePreset('today')}
              className={`h-8 px-3 text-xs font-bold rounded-xl ${datePreset === 'today' ? 'bg-orange-500 text-white shadow-xs' : 'border-border'}`}
            >
              Today
            </Button>
            <Button
              size="sm"
              variant={datePreset === '7days' ? 'default' : 'outline'}
              onClick={() => setDatePreset('7days')}
              className={`h-8 px-3 text-xs font-bold rounded-xl ${datePreset === '7days' ? 'bg-orange-500 text-white shadow-xs' : 'border-border'}`}
            >
              Past 7 Days
            </Button>
            <Button
              size="sm"
              variant={datePreset === '30days' ? 'default' : 'outline'}
              onClick={() => setDatePreset('30days')}
              className={`h-8 px-3 text-xs font-bold rounded-xl ${datePreset === '30days' ? 'bg-orange-500 text-white shadow-xs' : 'border-border'}`}
            >
              Past 30 Days
            </Button>
            <Button
              size="sm"
              variant={datePreset === 'custom' ? 'default' : 'outline'}
              onClick={() => setDatePreset('custom')}
              className={`h-8 px-3 text-xs font-bold rounded-xl ${datePreset === 'custom' ? 'bg-orange-500 text-white shadow-xs' : 'border-border'}`}
            >
              Custom
            </Button>
          </div>
        </div>

        {/* Custom Date Range Pickers */}
        {datePreset === 'custom' && (
          <div className="flex items-center gap-2 pt-2 border-t border-border/50 text-xs">
            <span className="font-semibold text-muted-foreground flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-orange-500" /> Start:
            </span>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="h-8 px-2 rounded-lg border border-input bg-background font-semibold text-xs"
            />
            <span className="font-semibold text-muted-foreground ml-2">End:</span>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="h-8 px-2 rounded-lg border border-input bg-background font-semibold text-xs"
            />
          </div>
        )}
      </div>

      {/* Tabs Active vs Completed */}
      <Tabs defaultValue="active">
        <TabsList className="grid grid-cols-2 w-full">
          <TabsTrigger value="active" className="text-xs">
            <Hourglass className="h-3.5 w-3.5 mr-1" />Active ({filterTasks(visibleActive).length})
          </TabsTrigger>
          <TabsTrigger value="completed" className="text-xs">
            <Trophy className="h-3.5 w-3.5 mr-1" />Completed ({filterTasks(allCompleted).length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="space-y-3 pt-3">
          {filterTasks(visibleActive).length === 0 ? (
            <Card><CardContent className="p-8 text-center text-muted-foreground text-sm">
              <Briefcase className="h-10 w-10 mx-auto mb-2 opacity-40" />
              No active campaigns found matching filters.
            </CardContent></Card>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {filterTasks(visibleActive).map(t => renderTaskCard(t, false))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="completed" className="space-y-3 pt-3">
          {filterTasks(allCompleted).length === 0 ? (
            <Card><CardContent className="p-8 text-center text-muted-foreground text-sm">
              <Trophy className="h-10 w-10 mx-auto mb-2 opacity-40" />
              No completed campaigns found matching filters.
            </CardContent></Card>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {filterTasks(allCompleted).map(t => renderTaskCard(t, true))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Task detail sheet — full submissions list */}
      <Sheet open={!!openTask} onOpenChange={o => { if (!o) { setOpenTask(null); setStatusFilter('all'); } }}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto p-0">
          {openTask && (() => {
            const subs = allAssignments.filter(a => a.task_id === openTask.id);
            const s = taskStats[openTask.id];
            const pct = openTask.max_syndicates ? Math.round((s.approved / openTask.max_syndicates) * 100) : 0;
            const filtered = subs.filter(sub => {
              if (statusFilter === 'all') return true;
              if (statusFilter === 'pending') return sub.status === 'submitted' || sub.status === 'accepted';
              return sub.status === statusFilter;
            });
            const isTaskActive = openTask.status === 'active';
            return (
              <>
                <div className="bg-gradient-to-br from-emerald-500 to-teal-700 text-white p-5">
                  <SheetHeader className="text-left">
                    <SheetTitle className="text-white text-base line-clamp-1">{openTask.title}</SheetTitle>
                  </SheetHeader>
                  <p className="text-[11px] opacity-90 mt-1 line-clamp-2">{openTask.description}</p>
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="opacity-90">{s.approved}/{openTask.max_syndicates} approved</span>
                      <span className="font-bold">{pct}%</span>
                    </div>
                    <Progress value={pct} className="h-2 bg-white/20" />
                  </div>
                  <div className="grid grid-cols-4 gap-2 mt-4">
                    <div className="bg-white/15 rounded p-2 text-center"><p className="text-[9px] opacity-80">Total</p><p className="text-sm font-bold">{subs.length}</p></div>
                    <div className="bg-white/15 rounded p-2 text-center"><p className="text-[9px] opacity-80">Done</p><p className="text-sm font-bold">{s.approved}</p></div>
                    <div className="bg-white/15 rounded p-2 text-center"><p className="text-[9px] opacity-80">Pending</p><p className="text-sm font-bold">{s.pending}</p></div>
                    <div className="bg-white/15 rounded p-2 text-center"><p className="text-[9px] opacity-80">Left</p><p className="text-sm font-bold">{s.remaining}</p></div>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex gap-1.5 flex-wrap">
                    {(['all', 'pending', 'approved', 'rejected'] as const).map(f => (
                      <Button key={f} size="sm" variant={statusFilter === f ? 'default' : 'outline'}
                        className="h-7 text-[10px] capitalize" onClick={() => setStatusFilter(f)}>{f}</Button>
                    ))}
                  </div>

                  {isTaskActive && (
                    <Button 
                      size="sm" 
                      onClick={() => openMarkCompleteModal(openTask)}
                      className="w-full text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs"
                    >
                      <Archive className="h-3.5 w-3.5 mr-1.5" /> Mark Campaign as Complete
                    </Button>
                  )}

                  <Button size="sm" disabled={converting} className="w-full text-xs bg-gradient-to-r from-orange-500 to-red-600 text-white"
                    onClick={() => convertToBannerAd(openTask)}>
                    {converting ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Megaphone className="h-3 w-3 mr-1" />}
                    Convert to Banner Ad ({bannerCostPerDay} credits/day)
                  </Button>

                  {filtered.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-6">No submissions to show</p>
                  )}

                  {filtered.map(sub => {
                    const profile = profilesMap[sub.syndicate_user_id] || {};
                    return (
                      <Card key={sub.id} className={
                        sub.status === 'approved' ? 'border-green-200 bg-green-50/30' :
                        sub.status === 'rejected' ? 'border-red-200 bg-red-50/30' :
                        'border-yellow-200'
                      }>
                        <CardContent className="p-3 space-y-2">
                          <div className="flex items-center gap-2">
                            <Avatar className="h-9 w-9">
                              <AvatarImage src={profile.avatar_url || ''} />
                              <AvatarFallback className="bg-purple-100 text-purple-700 text-xs">
                                {(profile.display_name || 'S').slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-foreground truncate">{profile.display_name || 'Syndicate'}</p>
                              <p className="text-[10px] text-muted-foreground truncate">{profile.email}</p>
                            </div>
                            <Badge className={
                              sub.status === 'approved' ? 'bg-green-600' :
                              sub.status === 'rejected' ? 'bg-red-600' :
                              'bg-yellow-500'
                            }>{sub.status}</Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-1 text-[10px] text-muted-foreground">
                            {profile.state && <div className="flex items-center gap-1"><MapPin className="h-2.5 w-2.5" />{profile.state}</div>}
                            <div className="flex items-center gap-1"><Calendar className="h-2.5 w-2.5" />{sub.submitted_at ? new Date(sub.submitted_at).toLocaleDateString() : '—'}</div>
                          </div>

                          {sub.proof_url && (
                            <div>
                              <p className="text-[10px] font-medium text-foreground mb-1">Proof:</p>
                              <button onClick={() => setZoomImage(sub.proof_url)} className="block w-full">
                                <img loading="lazy" src={sub.proof_url} alt="Proof" className="w-full rounded-lg border" />
                              </button>
                            </div>
                          )}

                          {sub.status === 'submitted' && (
                            <div className="flex gap-2">
                              <Button size="sm" className="flex-1 bg-green-600 text-white text-xs hover:bg-green-700" onClick={() => reviewSubmission(sub.id, true)}>
                                <CheckCircle className="h-3 w-3 mr-1" />Approve & Pay
                              </Button>
                              <Button size="sm" variant="destructive" className="flex-1 text-xs" onClick={() => reviewSubmission(sub.id, false)}>
                                <XCircle className="h-3 w-3 mr-1" />Reject
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      {/* Double Confirmation Warning Modal */}
      <Dialog open={!!taskToComplete} onOpenChange={open => { if (!open) setTaskToComplete(null); }}>
        <DialogContent className="max-w-md rounded-2xl p-6">
          <div className="flex items-center gap-3 text-amber-600 dark:text-amber-500">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <Archive className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-black text-base text-foreground">Mark Campaign as Complete?</h3>
              <p className="text-xs text-muted-foreground">Double Confirmation Warning</p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-foreground space-y-2 mt-2">
            <p className="font-bold">⚠️ Warning: Important Action</p>
            <p className="text-muted-foreground leading-relaxed">
              Marking <span className="font-bold text-foreground">"{taskToComplete?.title}"</span> as complete will immediately:
            </p>
            <ul className="list-disc list-inside space-y-1 text-muted-foreground pl-1">
              <li>Halt active ad delivery and distribution across the network.</li>
              <li>Close the campaign to new syndicate promoter submissions.</li>
              <li>Move the campaign to Completed Campaigns history.</li>
            </ul>
          </div>

          {completionStep === 1 ? (
            <div className="space-y-3 pt-2">
              <p className="text-xs font-semibold text-foreground">
                Step 1 of 2: Type <code className="px-1.5 py-0.5 rounded bg-muted font-mono font-black text-rose-600">COMPLETE</code> to unlock final confirmation:
              </p>
              <Input
                placeholder="Type COMPLETE to confirm"
                value={confirmInput}
                onChange={e => setConfirmInput(e.target.value)}
                className="h-10 text-xs rounded-xl font-bold tracking-wider"
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setTaskToComplete(null)} className="h-9 px-4 rounded-xl text-xs">
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={confirmInput.trim().toUpperCase() !== 'COMPLETE'}
                  onClick={() => setCompletionStep(2)}
                  className="h-9 px-4 rounded-xl font-bold bg-amber-600 hover:bg-amber-700 text-white text-xs gap-1.5"
                >
                  Proceed to Final Step <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-2">
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 font-bold">
                Final Confirmation: Tap below to confirm and halt campaign delivery immediately.
              </div>
              <div className="flex justify-between items-center pt-2">
                <Button variant="ghost" size="sm" onClick={() => setCompletionStep(1)} className="text-xs text-muted-foreground">
                  ← Back
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setTaskToComplete(null)} className="h-9 px-4 rounded-xl text-xs">
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={completing}
                    onClick={handleConfirmMarkComplete}
                    className="h-9 px-5 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white text-xs gap-1.5 shadow-sm"
                  >
                    {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                    Confirm & End Campaign
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Marketing Link Generator Modal */}
      <MarketingLinkGeneratorModal
        open={showLinkGeneratorModal}
        onOpenChange={setShowLinkGeneratorModal}
        onSelectLink={(selectedUrl) => {
          setForm(prev => ({ ...prev, share_link: selectedUrl }));
          toast.success("Marketing link attached to campaign!");
        }}
      />

      {/* Professional In-App Image Lightbox */}
      <ProductPhotoViewerModal
        isOpen={!!zoomImage}
        onClose={() => setZoomImage(null)}
        images={zoomImage ? [zoomImage] : []}
        productTitle="Syndicate Campaign Media View"
      />

      {/* Rejection Reason Dialog */}
      <Dialog open={!!rejectingAssignmentId} onOpenChange={(open) => { if (!open) setRejectingAssignmentId(null); }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-destructive">Reject Promoter Proof</DialogTitle>
            <DialogDescription className="text-xs">
              Provide a clear reason for rejecting this submission.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={rejectionReasonInput}
            onChange={(e) => setRejectionReasonInput(e.target.value)}
            placeholder="Reason for rejection..."
            className="text-xs rounded-xl resize-none"
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setRejectingAssignmentId(null)} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => rejectingAssignmentId && reviewSubmission(rejectingAssignmentId, false, rejectionReasonInput)}
              className="rounded-xl text-xs font-bold"
            >
              Confirm Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Convert Campaign to Banner Ad Dialog */}
      <Dialog open={!!convertingTaskTarget} onOpenChange={(open) => { if (!open) setConvertingTaskTarget(null); }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-orange-500" /> Convert to Banner Ad
            </DialogTitle>
            <DialogDescription className="text-xs">
              Run &ldquo;{convertingTaskTarget?.title}&rdquo; as a banner ad ({bannerCostPerDay} credits/day).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label className="text-xs font-bold">Duration (Days, 1–365)</Label>
            <Input
              type="number"
              min={1}
              max={365}
              value={convertDaysInput}
              onChange={(e) => setConvertDaysInput(e.target.value)}
              className="h-10 rounded-xl text-xs font-bold"
            />
            <p className="text-[11px] text-muted-foreground">
              Total Cost: {((parseInt(convertDaysInput, 10) || 0) * bannerCostPerDay).toLocaleString()} credits
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setConvertingTaskTarget(null)} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => convertingTaskTarget && convertToBannerAd(convertingTaskTarget, parseInt(convertDaysInput, 10) || 0)}
              className="rounded-xl text-xs font-bold bg-orange-500 hover:bg-orange-600 text-white"
            >
              Convert &amp; Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default BusinessTaskCreator;
