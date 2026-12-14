import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription
} from "@/components/ui/dialog";
import {
  Wifi, Coins, Sparkles, ShieldCheck, ArrowRight,
  Copy, Clock, Search, Lock, Unlock,
  RefreshCw, CheckCircle2, ArrowUpRight, Store,
  AlertTriangle, Package, BookOpen, Layers, Eye
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  RedeemOffer,
  NetworkProvider,
  NETWORK_THEMES,
  getRedeemOffers,
  getUserRedeemedOfferIds,
  redeemOfferWithCredits,
  getUserRedemptionHistory,
  getGlobalRewardLogo,
  UserRedemptionRecord,
  GGD_CREDITS_UPDATED_EVENT
} from "@/services/redeemMarketplaceService";
import { NetworkLogo, GGDRewardBrandBadge } from "@/components/telecom/TelecomLogos";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { RedeemFallingAnimation } from "@/components/RedeemFallingAnimation";
import { playRedeemSound } from "@/utils/redeemSound";
import { notifyAdminsSystemUpdate } from "@/services/adminNotificationHelper";
import { DEFAULT_RATES, getConversionRates, gggToEco, ecoToNaira, type ConversionRates } from "@/utils/conversionRates";
import { Label } from "@/components/ui/label";
import { getRedeemItemPath } from "@/lib/marketingApps";
import { calculateRedeemProgress, formatCreditNumber } from "@/lib/redeemProgress";

interface CreditRedeemAirtimeProps {
  currentCredits?: number;
  onCreditsUpdated?: (newCredits: number) => void;
  onNavigate?: (tab: string) => void;
}

type CategoryFilter = 'all' | 'marketing_app' | 'digital_product' | 'data';

const getCategoryMeta = (type: RedeemOffer['type']) => {
  switch (type) {
    case 'marketing_app':
      return {
        label: 'Marketing App',
        shortLabel: 'APP',
        gradient: 'from-indigo-600/90 via-purple-600/85 to-violet-700/90',
        tintBg: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
        Icon: Store,
      };
    case 'digital_product':
      return {
        label: 'Digital Product',
        shortLabel: 'DIGITAL',
        gradient: 'from-orange-500/90 via-amber-500/85 to-rose-600/90',
        tintBg: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
        Icon: BookOpen,
      };
    case 'airtime':
      return {
        label: 'Airtime Top-Up',
        shortLabel: 'AIRTIME',
        gradient: 'from-amber-500/90 via-orange-500/85 to-red-600/90',
        tintBg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        Icon: Wifi,
      };
    case 'data':
    default:
      return {
        label: 'Data Bundle',
        shortLabel: 'DATA',
        gradient: 'from-emerald-600/90 via-teal-600/85 to-cyan-700/90',
        tintBg: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
        Icon: Wifi,
      };
  }
};

export const CreditRedeemAirtime: React.FC<CreditRedeemAirtimeProps> = ({
  currentCredits: propCredits,
  onCreditsUpdated,
  onNavigate,
}) => {
  const navigate = useNavigate();
  const { isEnabled } = useFeatureToggles();
  const isRedeemEnabled = isEnabled('credit_airtime_redeem');
  const isEcoRedeemEnabled = isEnabled('eco_reward_redeem');

  const [user, setUser] = useState<any>(null);
  const [credits, setCredits] = useState<number>(propCredits ?? 0);
  const [offers, setOffers] = useState<RedeemOffer[]>([]);
  const [redeemedIds, setRedeemedIds] = useState<string[]>([]);
  const [, setUserHistory] = useState<UserRedemptionRecord[]>([]);
  const [globalRewardLogo, setGlobalRewardLogo] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'store' | 'my-items' | 'eco'>('store');
  const [filterType, setFilterType] = useState<CategoryFilter>('all');
  const [filterNetwork, setFilterNetwork] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // ECO Network Redemption State
  const [rates, setRates] = useState<ConversionRates>(DEFAULT_RATES);
  const [ecoCreditsInput, setEcoCreditsInput] = useState<string>('125');
  const [ecoRecipient, setEcoRecipient] = useState<string>('');
  const [redeemingEco, setRedeemingEco] = useState<boolean>(false);
  const [ecoHistory, setEcoHistory] = useState<any[]>([]);

  // Confirmation modal state
  const [selectedOfferForRedeem, setSelectedOfferForRedeem] = useState<RedeemOffer | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [redeeming, setRedeeming] = useState<boolean>(false);

  // Success unlocked modal state
  const [unlockedOffer, setUnlockedOffer] = useState<{ offer: RedeemOffer; appLink: string } | null>(null);
  const [isSuccessOpen, setIsSuccessOpen] = useState<boolean>(false);

  useEffect(() => {
    if (propCredits !== undefined) {
      setCredits(propCredits);
    }
  }, [propCredits]);

  useEffect(() => {
    fetchMarketplaceData();
  }, []);

  // Keep credit balance synchronized across wallet transactions, tabs, and window focus
  useEffect(() => {
    const handleCreditsEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?: string; credits?: number }>)?.detail;
      if (typeof detail?.credits === 'number' && Number.isFinite(detail.credits)) {
        setCredits(detail.credits);
        if (onCreditsUpdated) onCreditsUpdated(detail.credits);
      }
    };

    const handleWindowFocus = async () => {
      if (!user?.id) return;
      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('credits')
          .eq('user_id', user.id)
          .maybeSingle();
        if (profile && profile.credits !== undefined) {
          const next = Number(profile.credits) || 0;
          setCredits(next);
          if (onCreditsUpdated) onCreditsUpdated(next);
        }
      } catch {
        // Ignore transient focus sync errors
      }
    };

    window.addEventListener(GGD_CREDITS_UPDATED_EVENT, handleCreditsEvent);
    window.addEventListener('focus', handleWindowFocus);

    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (user?.id) {
      channel = supabase
        .channel(`redeem-hub-credits-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'profiles',
            filter: `user_id=eq.${user.id}`,
          },
          (payload: any) => {
            const updatedCredits = payload?.new?.credits;
            if (updatedCredits !== undefined && updatedCredits !== null) {
              const next = Number(updatedCredits) || 0;
              setCredits(next);
              if (onCreditsUpdated) onCreditsUpdated(next);
            }
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener(GGD_CREDITS_UPDATED_EVENT, handleCreditsEvent);
      window.removeEventListener('focus', handleWindowFocus);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [user?.id]);

  useEffect(() => {
    if (!isEcoRedeemEnabled && activeTab === 'eco') {
      setActiveTab('store');
    }
  }, [isEcoRedeemEnabled, activeTab]);

  const fetchMarketplaceData = async () => {
    setLoading(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      const currentUser = authData?.user || null;
      setUser(currentUser);

      const [offersList, { data: profile }, rewardLogo, loadedRates] = await Promise.all([
        getRedeemOffers({ includeMarketingApps: true, includeHiddenAirtime: false }),
        currentUser
          ? supabase.from('profiles').select('credits').eq('user_id', currentUser.id).maybeSingle()
          : Promise.resolve({ data: null }),
        getGlobalRewardLogo(),
        getConversionRates(),
      ]);

      setRates(loadedRates);
      // Strictly exclude all airtime items from user-facing Redeem Hub
      setOffers(offersList.filter(o => o.is_active && o.type !== 'airtime'));
      setGlobalRewardLogo(rewardLogo);

      if (profile && profile.credits !== undefined) {
        const c = Number(profile.credits) || 0;
        setCredits(c);
        if (onCreditsUpdated) onCreditsUpdated(c);
      }

      if (currentUser) {
        const [ids, history, ecoRes] = await Promise.all([
          getUserRedeemedOfferIds(currentUser.id),
          getUserRedemptionHistory(currentUser.id),
          (supabase.from as any)('eco_redemptions')
            .select('*')
            .eq('user_id', currentUser.id)
            .order('created_at', { ascending: false })
            .limit(20),
        ]);
        setRedeemedIds(ids);
        setUserHistory(history.filter(item => item.type !== 'airtime'));
        setEcoHistory(ecoRes?.data || []);
      }
    } catch (err) {
      console.error('Error fetching Redeem Hub data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleEcoRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEcoRedeemEnabled) {
      toast.error('ECO Reward Redeem is currently hidden by platform administration.');
      return;
    }
    if (!user) {
      toast.error('Please sign in to redeem GGG credits to ECO rewards.');
      return;
    }
    const creditsAmt = Math.floor(Number(ecoCreditsInput));
    if (!Number.isFinite(creditsAmt) || creditsAmt < rates.minRedeemGgg) {
      toast.error(`Minimum ECO redemption is ${rates.minRedeemGgg} GGG credits.`);
      return;
    }
    if (creditsAmt > credits) {
      toast.error(`Insufficient GGG credits. You have ${credits.toLocaleString()} GGG available.`);
      return;
    }
    if (!ecoRecipient.trim() || ecoRecipient.trim().length < 3) {
      toast.error('Please enter your valid ECO / Espee recipient identifier.');
      return;
    }

    setRedeemingEco(true);
    try {
      const { data, error } = await supabase.functions.invoke('eco-redeem', {
        body: { credits: creditsAmt, recipient: ecoRecipient.trim() },
      });

      if (error) {
        throw new Error(error.message || 'ECO redemption service unavailable.');
      }
      if (!data?.success) {
        if (data?.refunded) {
          toast.error(data.error || 'ECO provider failed; reserved credits were refunded automatically.');
          await fetchMarketplaceData();
          return;
        }
        throw new Error(data?.error || 'Could not process ECO redemption.');
      }

      const updatedCredits = typeof data.new_credits === 'number' ? data.new_credits : Math.max(0, credits - creditsAmt);
      setCredits(updatedCredits);
      if (onCreditsUpdated) onCreditsUpdated(updatedCredits);
      if (typeof window !== 'undefined' && user?.id) {
        window.dispatchEvent(
          new CustomEvent(GGD_CREDITS_UPDATED_EVENT, {
            detail: { userId: user.id, credits: updatedCredits },
          })
        );
      }
      setEcoRecipient('');
      playRedeemSound?.();
      toast.success(`Redeemed ${creditsAmt.toLocaleString()} GGG for ${data.eco_points} ECO!`);
      await fetchMarketplaceData();
    } catch (err: any) {
      toast.error(err?.message || 'ECO redemption request could not be completed.');
    } finally {
      setRedeemingEco(false);
    }
  };

  const openUnlockedDestination = (link: string) => {
    if (link.startsWith('/')) {
      navigate(link);
    } else {
      window.open(link, '_blank', 'noopener,noreferrer');
    }
  };

  const handleStartRedeem = async (offer: RedeemOffer) => {
    const progress = calculateRedeemProgress(offer.credit_cost, credits, { isFree: offer.is_free });

    if (progress.isFree) {
      if (user && !redeemedIds.includes(offer.id)) {
        try {
          await redeemOfferWithCredits(user.id, offer);
          setRedeemedIds(prev => Array.from(new Set([...prev, offer.id])));
        } catch {
          // Allow launch even if logging hits a transient error
        }
      }
      openUnlockedDestination(offer.app_link);
      return;
    }

    if (!progress.canRedeem) {
      const guidance = `You need ${formatCreditNumber(progress.remainingCredits)} more credits to redeem "${offer.title}" (${progress.statusText}).`;
      toast.info(guidance, onNavigate ? {
        action: {
          label: 'Earn Credits',
          onClick: () => onNavigate('tasks'),
        },
      } : undefined);
      return;
    }

    if (!user) {
      toast.error('Please sign in to redeem items with your wallet credits.');
      return;
    }

    setSelectedOfferForRedeem(offer);
    setIsConfirmOpen(true);
  };

  const handleConfirmRedeem = async () => {
    if (!selectedOfferForRedeem || !user) return;

    setRedeeming(true);
    try {
      const res = await redeemOfferWithCredits(user.id, selectedOfferForRedeem);

      if (res.success) {
        const newCredits = res.remainingCredits;
        setCredits(newCredits);
        if (onCreditsUpdated) onCreditsUpdated(newCredits);

        setRedeemedIds(prev => Array.from(new Set([...prev, selectedOfferForRedeem.id])));

        const newRecord: UserRedemptionRecord = {
          id: `red_${Date.now()}`,
          offerId: selectedOfferForRedeem.id,
          offerTitle: selectedOfferForRedeem.title,
          type: selectedOfferForRedeem.type,
          network: selectedOfferForRedeem.network,
          creditCost: selectedOfferForRedeem.credit_cost,
          appLink: res.appLink,
          redeemedAt: new Date().toISOString(),
          userId: user.id,
        };
        setUserHistory(prev => [newRecord, ...prev]);

        setIsConfirmOpen(false);
        setUnlockedOffer({ offer: selectedOfferForRedeem, appLink: res.appLink });
        setIsSuccessOpen(true);

        void notifyAdminsSystemUpdate({
          title: `Redemption Completed: ${selectedOfferForRedeem.title}`,
          summary: `${user.email || 'Member'} redeemed ${selectedOfferForRedeem.title} (${selectedOfferForRedeem.credit_cost} credits).`,
          category: 'redemption',
          section: 'airtime',
          tab: 'logs',
          itemId: selectedOfferForRedeem.id,
          userId: user.id,
          actionLabel: 'View Redemptions',
          actorEmail: user.email || undefined,
          urgent: false,
        }).catch(() => {});

        toast.success(`Unlocked ${selectedOfferForRedeem.title}!`);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to complete redemption. Please try again.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleCopyLink = (link: string) => {
    const shareUrl = link.startsWith('/') && typeof window !== 'undefined'
      ? `${window.location.origin}${link}`
      : link;
    navigator.clipboard.writeText(shareUrl);
    toast.success('Access link copied to clipboard!');
  };

  // Filtered store offers (strictly non-airtime)
  const filteredOffers = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return offers.filter(offer => {
      if (offer.type === 'airtime') return false;
      const matchesSearch =
        !query ||
        offer.title.toLowerCase().includes(query) ||
        offer.description.toLowerCase().includes(query) ||
        (offer.denomination && offer.denomination.toLowerCase().includes(query));

      const matchesType = filterType === 'all' || offer.type === filterType;
      const matchesNetwork =
        filterType === 'marketing_app' || filterType === 'digital_product'
          ? true
          : filterNetwork === 'all' || offer.network === filterNetwork;

      return matchesSearch && matchesType && matchesNetwork;
    });
  }, [offers, searchQuery, filterType, filterNetwork]);

  // Split into two structured layers when viewing 'All'
  const appsAndDigitalOffers = useMemo(
    () => filteredOffers.filter(o => o.type === 'marketing_app' || o.type === 'digital_product'),
    [filteredOffers]
  );

  const dataOffers = useMemo(
    () => filteredOffers.filter(o => o.type === 'data'),
    [filteredOffers]
  );

  const countByType = useMemo(() => ({
    all: offers.length,
    marketing_app: offers.filter(o => o.type === 'marketing_app').length,
    digital_product: offers.filter(o => o.type === 'digital_product').length,
    data: offers.filter(o => o.type === 'data').length,
  }), [offers]);

  const redeemedOffersList = useMemo(
    () => offers.filter(offer => offer.type !== 'airtime' && redeemedIds.includes(offer.id)),
    [offers, redeemedIds]
  );

  if (!isRedeemEnabled) {
    return (
      <div className="p-8 sm:p-12 text-center max-w-xl mx-auto my-6 bg-card rounded-3xl border border-border/80 shadow-md">
        <div className="h-16 w-16 mx-auto mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-xs">
          <AlertTriangle className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-black text-foreground">
          Redeem Hub Paused
        </h2>
        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
          The Redeem Hub is currently paused by platform administration for scheduled maintenance or catalog restocking.
        </p>
        <div className="mt-4 p-4 rounded-2xl bg-muted/40 border border-border/60 text-xs text-muted-foreground text-left space-y-1.5">
          <p className="font-bold text-foreground flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Your Credits Are 100% Safe
          </p>
          <p>
            You currently have <span className="font-black text-orange-600 dark:text-orange-400 tabular-nums">{credits.toLocaleString()} credits</span> in your account. You can continue earning credits via tasks and community activities.
          </p>
        </div>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2">
          {onNavigate && (
            <Button
              onClick={() => onNavigate('tasks')}
              className="w-full sm:w-auto min-h-[44px] px-5 text-xs font-bold bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 text-white rounded-xl shadow-xs"
            >
              Earn More Credits
            </Button>
          )}
          {onNavigate && (
            <Button
              variant="outline"
              onClick={() => onNavigate('ads')}
              className="w-full sm:w-auto min-h-[44px] px-5 text-xs font-semibold rounded-xl"
            >
              Back to Home
            </Button>
          )}
        </div>
      </div>
    );
  }

  const renderOfferCard = (offer: RedeemOffer) => {
    const theme = NETWORK_THEMES[offer.network] || NETWORK_THEMES.all;
    const catMeta = getCategoryMeta(offer.type);
    const CatIcon = catMeta.Icon;
    const isRedeemed = redeemedIds.includes(offer.id);
    const progress = calculateRedeemProgress(offer.credit_cost, credits, { isFree: offer.is_free });
    const isFree = progress.isFree;
    const canAfford = progress.canRedeem;

    const eyebrowText =
      offer.type === 'data'
        ? `${theme.name.split(' ')[0]} · Data`
        : offer.denomination || catMeta.label;

    return (
      <Card
        key={offer.id}
        className={`group rounded-2xl border transition-all duration-200 overflow-hidden flex flex-col justify-between bg-card hover:shadow-md ${
          isRedeemed
            ? 'border-emerald-500/60 dark:border-emerald-500/40 ring-1 ring-emerald-500/20'
            : canAfford
            ? 'border-border/80 hover:border-orange-500/50'
            : 'border-border/80 hover:border-orange-500/40'
        }`}
      >
        {/* LAYER 1: Top Visual Header Stage */}
        <div
          onClick={() => navigate(getRedeemItemPath(offer.id, offer.type))}
          className="relative h-24 sm:h-32 overflow-hidden bg-slate-900 cursor-pointer"
        >
          {offer.image_url ? (
            <>
              <img
                loading="lazy"
                src={offer.image_url}
                alt={offer.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent" />
            </>
          ) : (
            <div
              className={`w-full h-full bg-gradient-to-br ${
                offer.type === 'data' ? theme.gradient : catMeta.gradient
              } flex items-center justify-center relative`}
            >
              {offer.type === 'data' ? (
                <NetworkLogo network={offer.network} size="lg" className="shadow-lg ring-2 ring-white/25" />
              ) : (
                <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center text-white shadow-md">
                  <CatIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
              )}
            </div>
          )}

          {/* Top-right single credit cost pill */}
          <div className="absolute top-2 right-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] sm:text-xs font-black tabular-nums shadow-sm backdrop-blur-md ${
                isFree
                  ? 'bg-emerald-600/95 text-white'
                  : 'bg-zinc-950/85 text-amber-300 border border-amber-400/30'
              }`}
            >
              {isFree ? (
                <span>FREE</span>
              ) : (
                <>
                  <Coins className="h-3 w-3 text-amber-400 shrink-0" />
                  <span>{progress.normalizedCost.toLocaleString()}</span>
                  <span className="hidden sm:inline">Credits</span>
                  <span className="sm:hidden">cr</span>
                </>
              )}
            </span>
          </div>

          {/* Top-left subtle unlocked status indicator */}
          {isRedeemed && (
            <div className="absolute top-2 left-2">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-emerald-600/95 text-white text-[9px] font-black shadow-sm">
                <CheckCircle2 className="h-2.5 w-2.5" />
                <span>Unlocked</span>
              </span>
            </div>
          )}
        </div>

        {/* LAYER 2: Card Details, Redemption Progress & Action Body */}
        <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <div
              onClick={() => navigate(getRedeemItemPath(offer.id, offer.type))}
              className="space-y-1 cursor-pointer"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                {eyebrowText}
              </p>
              <h3 className="font-black text-xs sm:text-sm text-foreground line-clamp-2 leading-snug group-hover:text-orange-600 transition-colors">
                {offer.title}
              </h3>
              <p className="text-[11px] sm:text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                {offer.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(getRedeemItemPath(offer.id, offer.type))}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 dark:text-orange-400 hover:underline pt-0.5 cursor-pointer"
            >
              <Eye className="h-3 w-3 shrink-0" />
              <span>View Full Details</span>
            </button>
          </div>

          {/* Redemption Progress Indicator */}
          {!isRedeemed && (
            <div className="space-y-1.5 pt-1 border-t border-border/50" data-testid={`redeem-progress-${offer.id}`}>
              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] leading-tight">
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
                aria-label={`${offer.title} redemption progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.progressPercent}
                className="h-2 w-full rounded-full bg-muted overflow-hidden border border-border/40"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#e67e22] via-orange-500 to-amber-500 transition-[width] duration-500 ease-out"
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>

              {progress.shortageText && (
                <p className="text-[10px] sm:text-[11px] font-semibold text-orange-600 dark:text-orange-400 tabular-nums leading-tight">
                  {progress.shortageText}
                </p>
              )}
            </div>
          )}

          {/* Bottom Touch Action */}
          <div className="pt-0.5 mt-auto">
            {isRedeemed ? (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  onClick={() => openUnlockedDestination(offer.app_link)}
                  className="flex-1 min-h-[44px] sm:h-10 px-2.5 rounded-xl font-bold text-[11px] sm:text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs gap-1"
                >
                  <span className="truncate">Open</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleCopyLink(offer.app_link)}
                  aria-label="Copy link"
                  title="Copy access link"
                  className="min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 p-0 rounded-xl shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : isFree ? (
              <Button
                type="button"
                onClick={() => handleStartRedeem(offer)}
                className="w-full min-h-[44px] sm:h-10 rounded-xl font-bold text-[11px] sm:text-xs bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs gap-1.5"
              >
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                <span>{progress.buttonLabel}</span>
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => handleStartRedeem(offer)}
                className={`w-full min-h-[44px] sm:h-10 h-auto py-2 px-2.5 rounded-xl font-bold text-[11px] sm:text-xs leading-tight gap-1.5 shadow-xs transition-all tabular-nums whitespace-normal text-center ${
                  canAfford
                    ? 'bg-gradient-to-r from-[#e67e22] via-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white'
                    : 'bg-orange-500/12 hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/45'
                }`}
              >
                {canAfford ? (
                  <Unlock className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Coins className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{progress.buttonLabel}</span>
              </Button>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {/* Hero Header with Wallet Balance & GGD Reward Branding */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-zinc-900 to-neutral-900 text-white p-5 sm:p-7 border border-white/10 shadow-xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-orange-500/20 via-amber-500/15 to-transparent rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Brand & Title */}
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <GGDRewardBrandBadge customLogoUrl={globalRewardLogo} size="md" />
              <Badge className="bg-orange-500 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 shadow-sm">
                Credits Store
              </Badge>
            </div>

            <h1 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-white">
              Redeem Hub
            </h1>

            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Spend your wallet credits on marketing apps, digital products, and mobile data bundles — all unlocked in one place.
            </p>
          </div>

          {/* Credits Balance Card */}
          <div className="flex items-center justify-between sm:justify-start gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5 sm:p-4 backdrop-blur-md shrink-0 shadow-lg">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center text-white shadow-md shrink-0">
                <Coins className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>

              <div>
                <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                  Credit Wallet
                </p>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl sm:text-2xl font-black text-white tabular-nums">
                    {credits.toLocaleString()}
                  </span>
                  <span className="text-xs font-bold text-orange-400">Credits</span>
                </div>
              </div>
            </div>

            <div className="ml-2 pl-2.5 border-l border-white/10 flex items-center gap-1.5">
              {onNavigate && (
                <Button
                  size="sm"
                  onClick={() => onNavigate('tasks')}
                  className="min-h-[44px] sm:h-9 text-xs font-bold bg-white/10 hover:bg-white/20 text-white rounded-xl px-3 border border-white/10"
                >
                  Earn More
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={fetchMarketplaceData}
                disabled={loading}
                className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 p-0 bg-white/5 hover:bg-white/10 text-white rounded-xl"
                title="Refresh credits"
                aria-label="Refresh credits"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          <Button
            variant={activeTab === 'store' ? 'default' : 'ghost'}
            onClick={() => setActiveTab('store')}
            className={`min-h-[44px] sm:h-10 px-4 rounded-xl font-bold text-xs gap-1.5 shrink-0 transition-all ${
              activeTab === 'store'
                ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Store className="h-4 w-4" />
            <span>Browse ({offers.length})</span>
          </Button>

          <Button
            variant={activeTab === 'my-items' ? 'default' : 'ghost'}
            onClick={() => setActiveTab('my-items')}
            className={`min-h-[44px] sm:h-10 px-4 rounded-xl font-bold text-xs gap-1.5 shrink-0 transition-all ${
              activeTab === 'my-items'
                ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Unlock className="h-4 w-4" />
            <span>Unlocked ({redeemedOffersList.length})</span>
          </Button>

          {isEcoRedeemEnabled && (
            <Button
              variant={activeTab === 'eco' ? 'default' : 'ghost'}
              onClick={() => setActiveTab('eco')}
              className={`min-h-[44px] sm:h-10 px-4 rounded-xl font-bold text-xs gap-1.5 shrink-0 transition-all ${
                activeTab === 'eco'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span>ECO Rewards</span>
            </Button>
          )}
        </div>

        {/* Search Input */}
        {activeTab === 'store' && (
          <div className="relative w-full md:w-64">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Search apps, products, data..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 min-h-[44px] sm:h-10 rounded-xl text-xs"
            />
          </div>
        )}
      </div>

      {/* Category Switcher (Marketing Apps · Digital Products · Data Bundles) */}
      {activeTab === 'store' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                { id: 'all', label: `All (${countByType.all})`, icon: Layers },
                { id: 'marketing_app', label: `Marketing Apps (${countByType.marketing_app})`, icon: Store },
                { id: 'digital_product', label: `Digital Products (${countByType.digital_product})`, icon: BookOpen },
                { id: 'data', label: `Data Bundles (${countByType.data})`, icon: Wifi },
              ] as const
            ).map(cat => {
              const IconComp = cat.icon;
              const isSelected = filterType === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilterType(cat.id)}
                  className={`min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                    isSelected
                      ? 'bg-foreground text-background shadow-xs font-black'
                      : 'bg-muted/70 text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  <IconComp className="h-3.5 w-3.5" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Telecom Network Filter Row (Shown when viewing All or Data Bundles) */}
          {(filterType === 'all' || filterType === 'data') && countByType.data > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFilterNetwork('all')}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  filterNetwork === 'all'
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/40 font-black'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                All Networks
              </button>
              {(['mtn', 'airtel', 'glo', '9mobile'] as NetworkProvider[]).map(net => {
                const count = offers.filter(o => o.type === 'data' && o.network === net).length;
                if (count === 0) return null;
                const theme = NETWORK_THEMES[net];
                const isSelected = filterNetwork === net;
                return (
                  <button
                    key={net}
                    type="button"
                    onClick={() => setFilterNetwork(net)}
                    className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold transition-all uppercase whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? `${theme.badgeBg} border shadow-xs font-black ring-1 ring-orange-500/30`
                        : 'bg-muted/50 text-muted-foreground hover:text-foreground border border-transparent'
                    }`}
                  >
                    <NetworkLogo network={net} size="sm" />
                    <span>{theme.name.split(' ')[0]}</span>
                    <span className="text-[10px] opacity-75 tabular-nums">({count})</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: BROWSE REDEEM HUB (2-COLUMN MOBILE GRID IN TWO STRUCTURED LAYERS) */}
      {activeTab === 'store' && (
        <>
          {loading ? (
            <div className="p-14 text-center">
              <RefreshCw className="h-8 w-8 animate-spin text-orange-500 mx-auto mb-3" />
              <p className="text-xs font-bold text-muted-foreground">Loading Redeem Hub catalog...</p>
            </div>
          ) : filteredOffers.length === 0 ? (
            <div className="text-center p-10 bg-card rounded-2xl border border-border shadow-xs">
              <Package className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
              <h3 className="text-sm font-black text-foreground">No Matching Items Found</h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Try clearing your search or switching to another Redeem Hub category.
              </p>
              <Button
                variant="outline"
                onClick={() => { setSearchQuery(''); setFilterType('all'); setFilterNetwork('all'); }}
                className="mt-4 min-h-[44px] px-5 text-xs font-bold rounded-xl"
              >
                Show All Items
              </Button>
            </div>
          ) : filterType === 'all' ? (
            <div className="space-y-7">
              {/* LAYER 1: MARKETING APPS & DIGITAL PRODUCTS (2-Column Grid on Mobile) */}
              {appsAndDigitalOffers.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-orange-500" />
                        <span>Marketing Apps & Digital Products</span>
                      </h2>
                      <p className="text-[11px] sm:text-xs text-muted-foreground">
                        Unlock growth tools, software, and digital playbooks using wallet credits
                      </p>
                    </div>
                    <span className="text-xs font-bold text-muted-foreground tabular-nums shrink-0">
                      {appsAndDigitalOffers.length} items
                    </span>
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                    {appsAndDigitalOffers.map(renderOfferCard)}
                  </div>
                </section>
              )}

              {/* LAYER 2: MOBILE DATA BUNDLES (2-Column Grid on Mobile) */}
              {dataOffers.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
                        <Wifi className="h-4 w-4 text-emerald-500" />
                        <span>Mobile Data Bundles</span>
                      </h2>
                      <p className="text-[11px] sm:text-xs text-muted-foreground">
                        Redeem wallet credits for instant mobile data top-up links
                      </p>
                    </div>
                    <span className="text-xs font-bold text-muted-foreground tabular-nums shrink-0">
                      {dataOffers.length} plans
                    </span>
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                    {dataOffers.map(renderOfferCard)}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
              {filteredOffers.map(renderOfferCard)}
            </div>
          )}
        </>
      )}

      {/* TAB 2: MY UNLOCKED ITEMS (2-Column Grid on Mobile) */}
      {activeTab === 'my-items' && (
        <div className="space-y-4">
          {redeemedOffersList.length === 0 ? (
            <div className="text-center p-10 bg-card rounded-2xl border border-border shadow-xs space-y-3">
              <div className="h-12 w-12 rounded-full bg-orange-500/10 grid place-items-center text-orange-500 mx-auto">
                <Lock className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-black text-foreground">
                No Unlocked Items Yet
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Items you redeem with your wallet credits — apps, digital products, and data tools — are saved here for quick access.
              </p>
              <Button
                onClick={() => setActiveTab('store')}
                className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs min-h-[44px] px-5 rounded-xl"
              >
                Browse Redeem Hub
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-bold text-muted-foreground">
                You have unlocked <span className="text-foreground font-black tabular-nums">{redeemedOffersList.length}</span> rewards.
              </p>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                {redeemedOffersList.map(renderOfferCard)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ECO NETWORK REWARDS */}
      {isEcoRedeemEnabled && activeTab === 'eco' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="rounded-2xl border border-emerald-500/30 shadow-xs">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  Redeem GGG Credits to ECO
                </CardTitle>
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-0 text-[10px] font-bold tabular-nums">
                  {rates.gggPerEco} GGG = 1 ECO · ₦{rates.nairaPerEco} ref
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Atomic server-side reservation with automatic credit refund if ECO delivery fails.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleEcoRedeem} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">GGG Credits to Redeem (min {rates.minRedeemGgg})</Label>
                  <Input
                    type="number"
                    min={rates.minRedeemGgg}
                    step={1}
                    value={ecoCreditsInput}
                    onChange={(e) => setEcoCreditsInput(e.target.value)}
                    placeholder={`Minimum ${rates.minRedeemGgg} GGG`}
                    className="min-h-[44px] sm:h-10 rounded-xl font-bold"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">ECO / Espee Recipient Account or Handle</Label>
                  <Input
                    value={ecoRecipient}
                    onChange={(e) => setEcoRecipient(e.target.value)}
                    placeholder="Enter ECO wallet ID or recipient handle"
                    className="min-h-[44px] sm:h-10 rounded-xl text-xs"
                  />
                </div>
                <div className="rounded-xl bg-muted/40 border border-border/60 p-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-muted-foreground block text-[10px] font-bold uppercase">Estimated ECO</span>
                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {gggToEco(Math.max(0, Number(ecoCreditsInput) || 0), rates).toLocaleString()} ECO
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-muted-foreground block text-[10px] font-bold uppercase">Reference Value</span>
                    <span className="text-sm font-black text-foreground tabular-nums">
                      ₦{ecoToNaira(gggToEco(Math.max(0, Number(ecoCreditsInput) || 0), rates), rates).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={redeemingEco}
                  className="w-full min-h-[44px] sm:h-10 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs shadow-sm"
                >
                  {redeemingEco ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      Processing ECO Redemption...
                    </>
                  ) : (
                    <>
                      <ArrowRight className="h-3.5 w-3.5 mr-1.5" />
                      Redeem to ECO Account
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border/70 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-black flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                ECO Redemption History ({ecoHistory.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Real-time ledger from <code className="font-mono text-[10px]">eco_redemptions</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[360px] overflow-y-auto">
              {ecoHistory.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  No ECO redemptions submitted yet.
                </div>
              ) : (
                ecoHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-foreground truncate tabular-nums">
                        {Number(item.credits_spent || 0).toLocaleString()} GGG → {Number(item.eco_points || 0)} ECO
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Recipient: {item.recipient} · Ref ₦{Number(item.naira_equivalent || 0).toLocaleString()}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {new Date(item.created_at).toLocaleString()} · {item.environment}
                      </p>
                      {item.eco_reference && (
                        <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                          Ref: {item.eco_reference}
                        </p>
                      )}
                      {item.error_message && (
                        <p className="text-[10px] text-destructive">{item.error_message}</p>
                      )}
                    </div>
                    <Badge
                      className={`text-[10px] font-bold capitalize border-0 shrink-0 ${
                        item.status === 'completed'
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : item.status === 'refunded'
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          : item.status === 'failed'
                          ? 'bg-red-500/20 text-red-700 dark:text-red-300'
                          : 'bg-blue-500/20 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      {item.status}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* CONFIRMATION DIALOG MODAL */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Coins className="h-4 w-4 text-orange-500" />
              Confirm Credit Redemption
            </DialogTitle>
            <DialogDescription className="text-xs">
              Review your selection below. Wallet credits will be deducted to unlock instant access.
            </DialogDescription>
          </DialogHeader>

          {selectedOfferForRedeem && (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-xl bg-muted/30 border border-border/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {selectedOfferForRedeem.type === 'data' ? (
                      <NetworkLogo network={selectedOfferForRedeem.network} size="sm" />
                    ) : (
                      <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center text-white shrink-0">
                        {selectedOfferForRedeem.type === 'marketing_app' ? (
                          <Store className="h-3.5 w-3.5" />
                        ) : (
                          <BookOpen className="h-3.5 w-3.5" />
                        )}
                      </div>
                    )}
                    <span className="text-xs font-black uppercase text-foreground truncate">
                      {selectedOfferForRedeem.type === 'data'
                        ? (NETWORK_THEMES[selectedOfferForRedeem.network]?.name || selectedOfferForRedeem.network)
                        : getCategoryMeta(selectedOfferForRedeem.type).label}
                    </span>
                  </div>
                  <GGDRewardBrandBadge
                    customLogoUrl={selectedOfferForRedeem.reward_logo_url || globalRewardLogo}
                    size="sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                  <span className="text-xs text-muted-foreground font-medium">Item:</span>
                  <span className="text-xs font-black text-foreground text-right">{selectedOfferForRedeem.title}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-medium">Category:</span>
                  <span className="text-xs font-bold text-foreground">
                    {getCategoryMeta(selectedOfferForRedeem.type).label}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-border/50">
                  <span className="text-xs text-muted-foreground font-bold">Cost in Credits:</span>
                  <span className="text-sm font-black text-orange-600 dark:text-orange-400 tabular-nums">
                    {selectedOfferForRedeem.credit_cost.toLocaleString()} Credits
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-xl bg-orange-500/5 border border-orange-500/20 tabular-nums">
                <div>
                  <span className="text-[11px] text-muted-foreground block font-medium">Current Balance</span>
                  <span className="text-sm font-black text-foreground">{credits.toLocaleString()} Credits</span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-muted-foreground block font-medium">Balance After</span>
                  <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                    {(credits - selectedOfferForRedeem.credit_cost).toLocaleString()} Credits
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Upon confirming, access will immediately unlock and remain saved in your Unlocked tab.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setIsConfirmOpen(false)}
              className="min-h-[44px] sm:h-9 text-xs font-semibold rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmRedeem}
              disabled={redeeming}
              className="min-h-[44px] sm:h-9 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 text-white font-bold text-xs rounded-xl gap-1.5 shadow-md"
            >
              {redeeming ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Redeeming...
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  Confirm & Unlock
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FULL-SCREEN CELEBRATORY UNLOCK MODAL */}
      {unlockedOffer && (
        <RedeemFallingAnimation
          isOpen={isSuccessOpen}
          onClose={() => setIsSuccessOpen(false)}
          offer={unlockedOffer.offer}
          appLink={unlockedOffer.appLink}
          globalRewardLogo={globalRewardLogo}
          userRemainingCredits={credits}
        />
      )}
    </div>
  );
};

export default CreditRedeemAirtime;
