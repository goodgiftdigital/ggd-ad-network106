import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Sparkles, ArrowRight, Link2, Grid, Bot,
  Search, Music, Play, Images, CheckCircle2, Eye, Coins, Store, Unlock, RefreshCw
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import LinkShortener from "@/components/LinkShortener";
import NaijaScriptWriter from "@/components/NaijaScriptWriter";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { VIXORA_TOOLS_REGISTRY } from "@/vixora/services/vixoraToolsRegistry";
import BrandJingleStudio from "@/components/BrandJingleStudio";
import {
  EnrichedMarketingApp,
  fetchMarketingAppsBundle,
  getMarketingAppPath,
} from "@/lib/marketingApps";
import {
  GGD_CREDITS_UPDATED_EVENT,
  getGlobalRewardLogo,
  getUserRedeemedOfferIds,
  RedeemOffer,
  redeemOfferWithCredits,
} from "@/services/redeemMarketplaceService";
import { calculateRedeemProgress, formatCreditNumber } from "@/lib/redeemProgress";
import {
  REDEEM_PRIMARY_BTN_CLASS,
  RedeemActionButtons,
  RedeemProgressMeter,
} from "@/components/redeem/RedeemActionControls";
import { RedeemFallingAnimation } from "@/components/RedeemFallingAnimation";
import { GGDRewardBrandBadge } from "@/components/telecom/TelecomLogos";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface MarketingAppsMarketplaceProps {
  pagePlacement?: 'marketplace' | 'landing' | 'dashboard' | 'directory';
  onRequireAuth?: () => void;
  onNavigate?: (tab: string) => void;
  title?: string;
  subtitle?: string;
  maxDisplay?: number;
}

const MarketingAppsMarketplace: React.FC<MarketingAppsMarketplaceProps> = ({
  pagePlacement = 'marketplace',
  onRequireAuth,
  onNavigate,
  title,
  subtitle,
  maxDisplay,
}) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isEnabled, aiChatEnabled, loading: togglesLoading } = useFeatureToggles();
  const [activeMarketTab, setActiveMarketTab] = useState<'apps' | 'naija_script' | 'brand_jingle' | 'vixora_tools' | 'link_shortener'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const sec = (params.get('section') || params.get('marketTab') || '').toLowerCase();
      if (sec === 'naija_script' || sec === 'brand_jingle' || sec === 'vixora_tools' || sec === 'link_shortener') {
        return sec as any;
      }
    }
    return 'apps';
  });
  const [vixoraSearch, setVixoraSearch] = useState('');
  const [vixoraCategory, setVixoraCategory] = useState('all');
  const [apps, setApps] = useState<EnrichedMarketingApp[]>([]);
  const [redeemed, setRedeemed] = useState<string[]>([]);
  const [credits, setCredits] = useState(0);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [globalRewardLogo, setGlobalRewardLogo] = useState<string | null>(null);
  const [selectedOfferForRedeem, setSelectedOfferForRedeem] = useState<RedeemOffer | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [unlockedOffer, setUnlockedOffer] = useState<{ offer: RedeemOffer; appLink: string } | null>(null);
  const [isSuccessOpen, setIsSuccessOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const showVixoraToolsTab = !togglesLoading && aiChatEnabled && isEnabled('vixora_tools');
  const showJingleStudioTab = !togglesLoading && isEnabled('brand_jingle_studio');

  useEffect(() => {
    const sec = (searchParams.get('section') || searchParams.get('marketTab') || '').toLowerCase();
    if (sec === 'naija_script' || sec === 'brand_jingle' || sec === 'vixora_tools' || sec === 'link_shortener' || sec === 'apps') {
      setActiveMarketTab(sec as any);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!showVixoraToolsTab && activeMarketTab === 'vixora_tools') {
      setActiveMarketTab('apps');
    }
    if (!showJingleStudioTab && activeMarketTab === 'brand_jingle') {
      setActiveMarketTab('apps');
    }
  }, [showVixoraToolsTab, showJingleStudioTab, activeMarketTab]);

  useEffect(() => {
    fetchData();
  }, [pagePlacement]);

  useEffect(() => {
    const handleCreditsEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ credits?: number }>)?.detail;
      if (typeof detail?.credits === 'number' && Number.isFinite(detail.credits)) {
        setCredits(detail.credits);
      }
    };
    const handleWindowFocus = async () => {
      if (!currentUser?.id) return;
      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('credits')
          .eq('user_id', currentUser.id)
          .maybeSingle();
        if (profile && profile.credits !== undefined) {
          setCredits(Number(profile.credits) || 0);
        }
      } catch {
        // Ignore transient sync errors
      }
    };
    window.addEventListener(GGD_CREDITS_UPDATED_EVENT, handleCreditsEvent);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      window.removeEventListener(GGD_CREDITS_UPDATED_EVENT, handleCreditsEvent);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [currentUser?.id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [{ apps: allApps }, rewardLogo, authRes] = await Promise.all([
        fetchMarketingAppsBundle({ activeOnly: true }),
        getGlobalRewardLogo().catch(() => null),
        supabase.auth.getUser(),
      ]);

      setGlobalRewardLogo(rewardLogo);

      const filteredApps = allApps.filter(app => {
        const appPlacements = app.placements || ['marketplace', 'landing'];
        if (pagePlacement === 'marketplace') {
          return appPlacements.includes('marketplace') || appPlacements.includes('all');
        }
        return appPlacements.includes(pagePlacement) || appPlacements.includes('all');
      });

      setApps(maxDisplay ? filteredApps.slice(0, maxDisplay) : filteredApps);

      const user = authRes?.data?.user || null;
      setCurrentUser(user);
      if (user) {
        const [redeemedIds, profileRes] = await Promise.all([
          getUserRedeemedOfferIds(user.id),
          supabase.from('profiles').select('credits').eq('user_id', user.id).maybeSingle(),
        ]);
        setRedeemed(redeemedIds);
        if (profileRes.data) setCredits(Number(profileRes.data.credits) || 0);
      }
    } finally {
      setLoading(false);
    }
  };

  const toRedeemOffer = (app: EnrichedMarketingApp): RedeemOffer => ({
    id: app.id,
    title: app.title,
    description: app.description || '',
    app_link: app.app_link,
    image_url: app.image_url || undefined,
    credit_cost: Number(app.credit_cost) || 0,
    is_free: Boolean(app.is_free),
    is_active: true,
    sort_order: Number(app.sort_order) || 0,
    type: app.redeem_type || 'marketing_app',
    network: (app.network as any) || 'all',
    denomination: app.sales_badge || 'Marketing App',
  });

  const openUnlockedDestination = (link: string) => {
    if (link.startsWith('/')) {
      navigate(link);
    } else {
      window.open(link, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopyLink = (link: string) => {
    const shareUrl = link.startsWith('/') && typeof window !== 'undefined'
      ? `${window.location.origin}${link}`
      : link;
    navigator.clipboard.writeText(shareUrl);
    toast.success('Access link copied to clipboard!');
  };

  const handleAppClick = async (app: EnrichedMarketingApp, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const offer = toRedeemOffer(app);
    const progress = calculateRedeemProgress(offer.credit_cost, credits, { isFree: offer.is_free });

    if (progress.isFree) {
      if (currentUser && !redeemed.includes(app.id)) {
        try {
          await redeemOfferWithCredits(currentUser.id, offer);
          setRedeemed(prev => Array.from(new Set([...prev, app.id])));
        } catch {
          // Non-blocking log
        }
      }
      openUnlockedDestination(app.app_link);
      return;
    }

    if (redeemed.includes(app.id)) {
      openUnlockedDestination(app.app_link);
      return;
    }

    if (!currentUser) {
      if (onRequireAuth) {
        onRequireAuth();
      } else {
        toast.info('Please sign in to unlock this marketing app with your GGD credits.');
      }
      return;
    }

    if (!progress.canRedeem) {
      const guidance = `You need ${formatCreditNumber(progress.remainingCredits)} more credits to redeem "${app.title}" (${progress.statusText}).`;
      toast.info(guidance, onNavigate ? {
        action: {
          label: 'Earn Credits',
          onClick: () => onNavigate('tasks'),
        },
      } : undefined);
      return;
    }

    setSelectedOfferForRedeem(offer);
    setIsConfirmOpen(true);
  };

  const handleConfirmRedeem = async () => {
    if (!selectedOfferForRedeem || !currentUser) return;
    setRedeeming(true);
    try {
      const res = await redeemOfferWithCredits(currentUser.id, selectedOfferForRedeem);
      setCredits(res.remainingCredits);
      setRedeemed(prev => Array.from(new Set([...prev, selectedOfferForRedeem.id])));
      setIsConfirmOpen(false);
      setUnlockedOffer({ offer: selectedOfferForRedeem, appLink: res.appLink });
      setIsSuccessOpen(true);
      toast.success(`Unlocked ${selectedOfferForRedeem.title}!`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to unlock app');
    } finally {
      setRedeeming(false);
    }
  };

  if (loading) {
    return null;
  }

  if (apps.length === 0 && pagePlacement !== 'marketplace') {
    return null;
  }

  const headingText = title || (pagePlacement === 'marketplace' ? 'Marketing Apps & Growth Tools' : 'Featured Growth & Marketing Apps');
  const subText = subtitle || (pagePlacement === 'marketplace' ? 'AI-powered commercial tools, WhatsApp link shorteners, and marketing apps to accelerate your business growth' : 'Accelerate your commercial reach with verified marketing tools and applications');

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-purple-500 to-indigo-600 grid place-items-center shadow-md">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <h2 className="text-lg md:text-xl font-black text-foreground">{headingText}</h2>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{subText}</p>
        </div>
        {pagePlacement === 'marketplace' && currentUser && (
          <Badge variant="outline" className="self-start sm:self-auto text-xs px-3 py-1 font-bold border-orange-500/30 text-orange-600">
            Available Credits: {credits}
          </Badge>
        )}
      </div>

      {/* Tabs navigation for Marketplace Page */}
      {pagePlacement === 'marketplace' && (
        <div className="flex flex-wrap items-center gap-2 p-1 bg-muted/60 rounded-xl border border-border/60">
          <button
            onClick={() => setActiveMarketTab('apps')}
            className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeMarketTab === 'apps'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span>Marketing Apps ({apps.length})</span>
          </button>
          <button
            onClick={() => setActiveMarketTab('naija_script')}
            className={`flex-1 min-w-[170px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeMarketTab === 'naija_script'
                ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 text-white shadow-md'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Naija Script & Copy Genius</span>
            <Badge className="bg-amber-400 text-neutral-950 text-[9px] font-black px-1.5 py-0">🇳🇬 AI</Badge>
          </button>
          {showJingleStudioTab && (
            <button
              onClick={() => setActiveMarketTab('brand_jingle')}
              className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeMarketTab === 'brand_jingle'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              <span>Nigerian Jingle Studio</span>
            </button>
          )}
          {showVixoraToolsTab && (
            <button
              onClick={() => setActiveMarketTab('vixora_tools')}
              className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeMarketTab === 'vixora_tools'
                  ? 'bg-gradient-to-r from-orange-500 via-amber-500 to-yellow-500 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Vixora AI Chat &amp; Tools</span>
              <Badge className="bg-red-500 text-white text-[9px] font-black px-1.5 py-0 animate-pulse">AI</Badge>
            </button>
          )}
          <button
            onClick={() => setActiveMarketTab('link_shortener')}
            className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeMarketTab === 'link_shortener'
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Short Link & WhatsApp Generator</span>
            <Badge className="bg-amber-400 text-neutral-950 text-[9px] font-black px-1.5 py-0">FREE</Badge>
          </button>
        </div>
      )}

      {/* When Naija Script Writer tab is active */}
      {pagePlacement === 'marketplace' && activeMarketTab === 'naija_script' && (
        <div className="pt-1">
          <NaijaScriptWriter 
            onNavigateToStudio={(script) => {
              localStorage.setItem('vixora_preloaded_script', script);
              navigate(`/vixora?prompt=${encodeURIComponent(`Polish and adapt this script for WhatsApp & social ads:\n${script}`)}`);
              toast.success('Script transferred to Vixora AI Chat!');
            }}
          />
        </div>
      )}

      {/* When Link Shortener tab is active */}
      {pagePlacement === 'marketplace' && activeMarketTab === 'link_shortener' && (
        <div className="pt-1">
          <LinkShortener />
        </div>
      )}

      {/* When Nigerian Brand Jingle Studio tab is active */}
      {pagePlacement === 'marketplace' && activeMarketTab === 'brand_jingle' && showJingleStudioTab && (
        <div className="pt-1">
          <BrandJingleStudio />
        </div>
      )}

      {/* When Vixora Tools tab is active on Marketing page */}
      {pagePlacement === 'marketplace' && activeMarketTab === 'vixora_tools' && showVixoraToolsTab && (
        <div className="space-y-4 pt-1">
          {/* Vixora Hero Launch Banner */}
          <div className="rounded-3xl bg-gradient-to-r from-orange-600 via-amber-600 to-purple-800 p-6 text-white shadow-xl relative overflow-hidden border border-orange-400/30">
            <div className="relative z-10 space-y-3 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider bg-white/20 text-white border border-white/30 backdrop-blur-xs">
                  GGD Server-Side AI Chat Suite
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-400 text-neutral-950">
                  Free-Tier Gemini &amp; Gemma
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black tracking-tight">
                Vixora AI Chat — Ad Copy, Storefront &amp; Campaign Assistant
              </h3>
              <p className="text-xs sm:text-sm text-white/90 leading-relaxed font-medium">
                Chat directly with Gemini 3.8 Flash, Gemini 3.6 Flash, Flash Lite, or Gemma 4 to write sales copy, create GGD banner adverts, inspect storefront products, and get clear direct answers.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button
                  onClick={() => navigate('/vixora')}
                  className="bg-white text-orange-600 hover:bg-orange-50 font-black text-xs px-5 py-2.5 rounded-xl shadow-lg hover:scale-105 active:scale-95 transition-all cursor-pointer"
                >
                  <Bot className="h-4 w-4 mr-1.5 text-orange-500" />
                  Open Vixora AI Chat
                </Button>
              </div>
            </div>
          </div>

          {/* Search & Category Filter for Vixora Tools */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-muted/40 rounded-2xl border border-border/50">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="text"
                value={vixoraSearch}
                onChange={e => setVixoraSearch(e.target.value)}
                placeholder="Search AI tools (e.g. video, script, voice)..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-background border border-border outline-none focus:border-orange-500"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto scrollbar-none pb-1 sm:pb-0">
              {[
                { id: 'all', label: 'All Tools' },
                { id: 'video', label: 'Video & Scripting' },
                { id: 'voice', label: 'AI Voice & Audio' },
                { id: 'growth', label: 'Growth & SEO' },
                { id: 'creative', label: 'Creative Assets' },
                { id: 'mentorship', label: 'Mentorship' },
              ].map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setVixoraCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${
                    vixoraCategory === cat.id
                      ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                      : 'bg-background hover:bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tools Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {VIXORA_TOOLS_REGISTRY.filter(tool => {
              const matchesCat = vixoraCategory === 'all' || tool.category === vixoraCategory;
              const q = vixoraSearch.toLowerCase().trim();
              if (!q) return matchesCat;
              return matchesCat && (
                tool.name.toLowerCase().includes(q) ||
                tool.shortDescription.toLowerCase().includes(q) ||
                tool.keywords.some(k => k.toLowerCase().includes(q))
              );
            }).map(tool => (
              <Card
                key={tool.id}
                className="overflow-hidden border shadow-sm hover:shadow-lg transition-all duration-300 flex flex-col justify-between group bg-card hover:border-orange-500/50"
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${tool.gradient} flex items-center justify-center text-white text-base shadow shrink-0`}>
                      <i className={`fa-solid ${tool.icon}`}></i>
                    </div>
                    {tool.badge && (
                      <Badge className="bg-orange-500/15 border border-orange-500/30 text-orange-600 font-bold text-[9px]">
                        {tool.badge}
                      </Badge>
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-foreground group-hover:text-orange-500 transition-colors">
                      {tool.name}
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
                      {tool.shortDescription}
                    </p>
                  </div>
                </div>
                <div className="p-4 pt-0">
                  <Button
                    size="sm"
                    onClick={() => {
                      const prompt = tool.suggestedPrompt || `Help me with ${tool.name}`;
                      navigate(`/vixora?prompt=${encodeURIComponent(prompt)}`);
                    }}
                    className="w-full bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xs rounded-xl shadow-xs gap-1.5 cursor-pointer"
                  >
                    <span>Open in AI Chat</span>
                    <ArrowRight className="h-3.5 w-3.5 ml-auto" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* When Apps tab is active */}
      {(pagePlacement !== 'marketplace' || activeMarketTab === 'apps') && (
        <>
          {/* Quick Highlight for Short Link Tool on Apps Tab */}
          {pagePlacement === 'marketplace' && (
            <div className="rounded-2xl bg-gradient-to-r from-orange-500/10 via-purple-500/10 to-pink-500/10 border border-orange-500/30 p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center text-white shadow shrink-0">
                  <Link2 className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-foreground flex items-center gap-1.5">
                    Short Link & WhatsApp Click-to-Chat Generator
                    <Badge className="bg-emerald-500 text-white text-[9px] font-bold">BUILT-IN</Badge>
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Create clean tracked short URLs, direct WhatsApp links, and monitor live click analytics instantly.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => setActiveMarketTab('link_shortener')}
                className="bg-gradient-to-r from-orange-500 to-red-600 text-white text-xs font-bold rounded-xl h-8 px-3.5 shrink-0 hover:from-orange-600 hover:to-red-700 shadow"
              >
                Launch Shortener <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {apps.map(app => {
              const isRedeemed = redeemed.includes(app.id);
              const detailPath = getMarketingAppPath(app.id);
              const photoCount = app.gallery_images.length;
              const hasVideo = Boolean(app.youtube_video_id);
              const progress = calculateRedeemProgress(app.credit_cost, credits, { isFree: app.is_free });

              return (
                <Card
                  key={app.id}
                  onClick={() => navigate(detailPath)}
                  className={`overflow-hidden border rounded-2xl shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between group bg-card cursor-pointer ${
                    isRedeemed
                      ? 'border-emerald-500/60 dark:border-emerald-500/40 ring-1 ring-emerald-500/20'
                      : 'border-border/80 hover:border-orange-500/50'
                  }`}
                >
                  <div>
                    {/* Top Visual Stage */}
                    <div className="relative aspect-[16/10] bg-gradient-to-br from-slate-900 via-zinc-900 to-neutral-900 overflow-hidden">
                      {app.image_url ? (
                        <img
                          loading="lazy"
                          src={app.image_url}
                          alt={app.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : app.youtube_thumbnail_url ? (
                        <img
                          loading="lazy"
                          src={app.youtube_thumbnail_url}
                          alt={app.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-600/25 via-purple-600/20 to-orange-500/20">
                          <Sparkles className="h-11 w-11 text-orange-400 opacity-80" />
                        </div>
                      )}

                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />

                      {/* Single top-right price/access tag */}
                      <div className="absolute top-3 right-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wide uppercase tabular-nums shadow-md ${
                            isRedeemed
                              ? 'bg-emerald-600 text-white'
                              : app.is_free
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-950/90 text-amber-300 border border-amber-400/35'
                          }`}
                        >
                          {isRedeemed ? 'UNLOCKED' : app.is_free ? 'FREE TOOL' : `${app.credit_cost} CREDITS`}
                        </span>
                      </div>

                      {/* Subtle bottom-left media & gallery summary */}
                      {(hasVideo || photoCount > 1) && (
                        <div className="absolute bottom-2.5 left-3 flex items-center gap-2 text-[10px] font-bold text-white/95">
                          {hasVideo && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm border border-white/15">
                              <Play className="h-2.5 w-2.5 fill-red-500 text-red-500" />
                              Video Demo
                            </span>
                          )}
                          {photoCount > 1 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm border border-white/15 tabular-nums">
                              <Images className="h-2.5 w-2.5 text-amber-300" />
                              {photoCount} Photos
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Persuasive Copy Content */}
                    <CardContent className="p-4 space-y-2.5">
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 truncate">
                          {app.sales_badge}
                        </p>
                        <h3 className="text-base font-extrabold text-foreground group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors leading-snug line-clamp-1 [text-wrap:balance]">
                          {app.title}
                        </h3>
                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {app.sales_subheadline}
                        </p>
                      </div>

                      {app.sales_highlights.length > 0 && (
                        <ul className="space-y-1 pt-1 border-t border-border/50">
                          {app.sales_highlights.slice(0, 2).map((item, idx) => (
                            <li key={idx} className="flex items-start gap-1.5 text-[11px] text-foreground/85 leading-snug">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                              <span className="line-clamp-1">{item}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(detailPath);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 dark:text-orange-400 hover:underline pt-0.5 cursor-pointer"
                      >
                        <Eye className="h-3 w-3 shrink-0" />
                        <span>View Full Details</span>
                      </button>
                    </CardContent>
                  </div>

                  {/* Unified Redemption Progress + Action Footer */}
                  <div
                    className="px-4 pb-4 pt-0 space-y-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isRedeemed && currentUser && (
                      <RedeemProgressMeter
                        itemId={app.id}
                        title={app.title}
                        progress={progress}
                        compact
                      />
                    )}
                    <RedeemActionButtons
                      isRedeemed={isRedeemed}
                      progress={progress}
                      onRedeemOrLaunch={(e) => handleAppClick(app, e)}
                      onOpenUnlocked={(e) => {
                        e.stopPropagation();
                        openUnlockedDestination(app.app_link);
                      }}
                      onCopyLink={(e) => {
                        e.stopPropagation();
                        handleCopyLink(app.app_link);
                      }}
                      unlockedLabel="Open App"
                    />
                  </div>
                </Card>
              );
            })}
          </div>

          {apps.length === 0 && pagePlacement === 'marketplace' && (
            <div className="text-center py-16 border-2 border-dashed rounded-2xl">
              <Sparkles className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-sm font-bold text-foreground">No Marketing Apps Published Yet</p>
              <p className="text-xs text-muted-foreground mt-1">Check back soon for new AI and promotional applications.</p>
            </div>
          )}
        </>
      )}

      {/* UNIFIED CONFIRMATION DIALOG MODAL */}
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
                    <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-[#e67e22] via-orange-500 to-amber-500 flex items-center justify-center text-white shrink-0">
                      <Store className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-xs font-black uppercase text-foreground truncate">
                      {selectedOfferForRedeem.denomination || 'Marketing App'}
                    </span>
                  </div>
                  <GGDRewardBrandBadge
                    customLogoUrl={globalRewardLogo}
                    size="sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                  <span className="text-xs text-muted-foreground font-medium">Item:</span>
                  <span className="text-xs font-black text-foreground text-right">{selectedOfferForRedeem.title}</span>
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
                    {Math.max(0, credits - selectedOfferForRedeem.credit_cost).toLocaleString()} Credits
                  </span>
                </div>
              </div>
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
              className={`min-h-[44px] sm:h-9 font-bold text-xs rounded-xl gap-1.5 shadow-md ${REDEEM_PRIMARY_BTN_CLASS}`}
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

      {/* UNIFIED CELEBRATORY UNLOCK MODAL */}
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

export default MarketingAppsMarketplace;
