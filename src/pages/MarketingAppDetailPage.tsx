import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Coins,
  Copy,
  ExternalLink,
  Gift,
  Images,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Play,
  Share2,
  ShieldCheck,
  Sparkles,
  Unlock,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import MetaTags from '@/components/MetaTags';
import { FavoriteButton } from '@/components/favorites/FavoriteButton';
import { ProductPhotoViewerModal } from '@/components/ProductPhotoViewerModal';
import AdDisplayPreview from '@/components/AdDisplayPreview';
import {
  EnrichedMarketingApp,
  fetchMarketingAppById,
  getRedeemItemPath,
  splitHeadlineEmphasis,
} from '@/lib/marketingApps';
import {
  GGD_CREDITS_UPDATED_EVENT,
  getUserRedeemedOfferIds,
  NetworkProvider,
  redeemOfferWithCredits,
} from '@/services/redeemMarketplaceService';
import { calculateRedeemProgress, formatCreditNumber } from '@/lib/redeemProgress';
import { playRedeemSound } from '@/utils/redeemSound';

const MarketingAppDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [app, setApp] = useState<EnrichedMarketingApp | null>(null);
  const [relatedApps, setRelatedApps] = useState<EnrichedMarketingApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [credits, setCredits] = useState(0);
  const [redeemedIds, setRedeemedIds] = useState<string[]>([]);

  // Media stage state
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [mediaMode, setMediaMode] = useState<'gallery' | 'video'>('gallery');
  const [isPhotoViewerOpen, setIsPhotoViewerOpen] = useState(false);
  const [photoViewerIndex, setPhotoViewerIndex] = useState(0);

  // Unlock modal state
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (id) {
      loadPageData(id);
    }
  }, [id]);

  useEffect(() => {
    const handleCreditsEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ credits?: number }>)?.detail;
      if (typeof detail?.credits === 'number' && Number.isFinite(detail.credits)) {
        setCredits(detail.credits);
      }
    };
    window.addEventListener(GGD_CREDITS_UPDATED_EVENT, handleCreditsEvent);
    return () => window.removeEventListener(GGD_CREDITS_UPDATED_EVENT, handleCreditsEvent);
  }, []);

  const loadPageData = async (appId: string) => {
    setLoading(true);
    try {
      const [{ app: foundApp, relatedApps: others }, authRes] = await Promise.all([
        fetchMarketingAppById(appId),
        supabase.auth.getUser(),
      ]);

      setApp(foundApp);
      setRelatedApps(others);

      if (foundApp) {
        const firstImg = foundApp.gallery_images[0] || null;
        setActiveImage(firstImg);
        setMediaMode(firstImg ? 'gallery' : foundApp.youtube_embed_url ? 'video' : 'gallery');
      }

      const user = authRes.data?.user || null;
      setCurrentUser(user);
      if (user) {
        const [userRedeemed, profileRes] = await Promise.all([
          getUserRedeemedOfferIds(user.id),
          supabase.from('profiles').select('credits').eq('user_id', user.id).maybeSingle(),
        ]);
        setRedeemedIds(userRedeemed);
        if (profileRes.data) {
          setCredits(Number(profileRes.data.credits) || 0);
        }
      }
    } catch (err) {
      console.error('Error loading item detail page:', err);
    } finally {
      setLoading(false);
    }
  };

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(app?.redeem_type && app.redeem_type !== 'marketing_app' ? '/redeem' : '/marketplace');
  };

  const sharePage = async () => {
    try {
      if ((navigator as any).share) {
        await (navigator as any).share({
          title: app?.title || 'Marketing App',
          text: app?.sales_subheadline || app?.description || undefined,
          url: window.location.href,
        });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast.success('Sales page link copied to clipboard!');
      }
    } catch {}
  };

  const openExternalTool = (url: string) => {
    if (url.startsWith('/')) {
      navigate(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handlePrimaryAction = async () => {
    if (!app) return;

    const itemProgress = calculateRedeemProgress(app.credit_cost, credits, { isFree: app.is_free });
    const isUnlocked = redeemedIds.includes(app.id);

    if (itemProgress.isFree || isUnlocked) {
      if (itemProgress.isFree && currentUser && !isUnlocked) {
        try {
          await redeemOfferWithCredits(currentUser.id, {
            id: app.id,
            title: app.title,
            description: app.description || '',
            app_link: app.app_link,
            image_url: app.image_url || undefined,
            credit_cost: 0,
            is_free: true,
            is_active: true,
            sort_order: Number(app.sort_order) || 0,
            type: app.redeem_type || 'marketing_app',
            network: (app.network as NetworkProvider) || 'all',
            denomination: app.denomination || app.sales_badge,
          });
          setRedeemedIds((prev) => Array.from(new Set([...prev, app.id])));
        } catch {}
      }
      openExternalTool(app.app_link);
      return;
    }

    if (!currentUser) {
      toast.info('Sign in to redeem this item with your GGD wallet credits.');
      navigate('/?auth=signin');
      return;
    }

    if (!itemProgress.canRedeem) {
      toast.info(
        `You need ${formatCreditNumber(itemProgress.remainingCredits)} more credits to redeem "${app.title}" (${itemProgress.statusText}).`
      );
      return;
    }

    setIsConfirmOpen(true);
  };

  const handleConfirmUnlock = async () => {
    if (!app || !currentUser) return;
    setUnlocking(true);
    try {
      const cost = Number(app.credit_cost) || 0;
      const res = await redeemOfferWithCredits(currentUser.id, {
        id: app.id,
        title: app.title,
        description: app.description || '',
        app_link: app.app_link,
        image_url: app.image_url || undefined,
        credit_cost: cost,
        is_free: false,
        is_active: true,
        sort_order: Number(app.sort_order) || 0,
        type: app.redeem_type || 'marketing_app',
        network: (app.network as NetworkProvider) || 'all',
        denomination: app.denomination || app.sales_badge,
      });

      setCredits(res.remainingCredits);
      setRedeemedIds((prev) => Array.from(new Set([...prev, app.id])));
      setIsConfirmOpen(false);
      playRedeemSound?.();
      toast.success(`${app.title} unlocked! Launching your access link now.`);
      openExternalTool(res.appLink);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to unlock this item');
    } finally {
      setUnlocking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-orange-500 mx-auto" />
          <p className="text-xs text-muted-foreground font-medium">Loading full product details...</p>
        </div>
      </div>
    );
  }

  if (!app) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-4 text-center bg-background">
        <Sparkles className="h-12 w-12 text-muted-foreground/40" />
        <h2 className="text-lg font-black text-foreground">Item Not Found</h2>
        <p className="text-xs text-muted-foreground max-w-sm">
          This digital product or tool is currently unavailable or has been removed.
        </p>
        <Button onClick={goBack} variant="outline" className="rounded-xl">
          <ArrowLeft className="h-4 w-4 mr-2" /> Return to Redeem Hub
        </Button>
      </div>
    );
  }

  const gallery = app.gallery_images;
  const hasGallery = gallery.length > 0;
  const hasVideo = Boolean(app.youtube_embed_url);
  const progress = calculateRedeemProgress(app.credit_cost, credits, { isFree: app.is_free });
  const isFree = progress.isFree;
  const cost = progress.normalizedCost;
  const isUnlocked = redeemedIds.includes(app.id);
  const canAfford = isFree || isUnlocked || (Boolean(currentUser) && progress.canRedeem);

  const isDigitalProduct = app.redeem_type === 'digital_product';
  const isRedeemHubItem = isDigitalProduct || app.redeem_type === 'data' || app.redeem_type === 'airtime';
  const parentCatalogPath = isRedeemHubItem ? '/redeem' : '/marketplace';
  const parentCatalogLabel = isRedeemHubItem ? 'Redeem Hub' : 'Marketing Apps';
  const categoryLabel = isDigitalProduct
    ? 'Digital Product'
    : app.redeem_type === 'data'
    ? 'Data Bundle'
    : app.redeem_type === 'airtime'
    ? 'Airtime Top-Up'
    : 'Marketing App';

  const { prefix: headlinePrefix, accent: headlineAccent } = splitHeadlineEmphasis(app.sales_headline);
  const heroImage = app.image_url || app.youtube_thumbnail_url || undefined;

  const primaryCtaText = isUnlocked
    ? isDigitalProduct
      ? 'Open Unlocked Product'
      : 'Open Unlocked App Now'
    : isFree
    ? progress.buttonLabel
    : !currentUser
    ? `Sign In to Redeem (${cost.toLocaleString()} Credits)`
    : progress.buttonLabel;

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-500/[0.04] via-background to-background pb-28 md:pb-16">
      <MetaTags
        type="product"
        title={`${app.title} — ${app.sales_badge} | ${parentCatalogLabel}`}
        description={app.sales_subheadline || app.description || `Explore full details for ${app.title} on GGD Ad Network.`}
        imageUrl={heroImage}
        badge={app.sales_badge}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': isDigitalProduct ? 'Product' : 'SoftwareApplication',
          name: app.title,
          applicationCategory: 'BusinessApplication',
          description: app.sales_subheadline || app.description || undefined,
          image: heroImage,
          offers: {
            '@type': 'Offer',
            price: isFree ? 0 : cost,
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
          },
        }}
      />

      {/* Sticky Top Header */}
      <header className="bg-card/90 backdrop-blur-md border-b border-border/80 sticky top-0 z-50">
        <div className="container mx-auto px-4 py-3 max-w-6xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="ghost" size="sm" onClick={goBack} className="gap-1 rounded-xl text-xs font-bold shrink-0">
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <div className="h-4 w-[1px] bg-border hidden sm:block" />
            <nav className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground truncate">
              <Link to={parentCatalogPath} className="hover:text-foreground transition-colors">
                {parentCatalogLabel}
              </Link>
              <ChevronRight className="h-3 w-3 shrink-0" />
              <span className="text-foreground font-bold truncate max-w-[240px]">{app.title}</span>
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <FavoriteButton
              item={{
                targetId: app.id,
                type: 'product',
                title: app.title,
                subtitle: app.sales_badge,
                description: app.sales_subheadline,
                imageUrl: heroImage,
                price: isFree ? 0 : cost,
                category: categoryLabel,
                verified: true,
                linkUrl: getRedeemItemPath(app.id, app.redeem_type),
                businessName: 'Goodgift Digital Hub',
              }}
              variant="outline"
              size="sm"
              showLabel
            />
            <Button variant="outline" size="sm" onClick={sharePage} className="gap-1.5 rounded-xl text-xs font-bold">
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Share</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 pt-6 sm:pt-10 max-w-6xl space-y-12">
        {/* HERO SALES SPLIT: SHOWCASE LEFT + CONVERSION MODULE RIGHT */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-start">
          {/* LEFT: Multi-Image Showcase + Inline Video Switcher */}
          <div className="lg:col-span-7 space-y-3">
            {/* Switcher bar when both gallery & YouTube video are present */}
            {hasGallery && hasVideo && (
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/70 border border-border/80">
                <button
                  type="button"
                  onClick={() => setMediaMode('gallery')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    mediaMode === 'gallery'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Images className="h-3.5 w-3.5 text-orange-500" />
                  <span>Showcase Photos ({gallery.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaMode('video')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    mediaMode === 'video'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Watch Video Demo</span>
                </button>
              </div>
            )}

            <Card className="overflow-hidden border border-border/80 rounded-3xl shadow-xl bg-zinc-950">
              {mediaMode === 'video' && app.youtube_embed_url ? (
                <div className="aspect-video w-full bg-black">
                  <iframe
                    src={app.youtube_embed_url}
                    title={`${app.title} Demo Video`}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : activeImage ? (
                <div
                  onClick={() => {
                    const idx = gallery.indexOf(activeImage);
                    setPhotoViewerIndex(idx >= 0 ? idx : 0);
                    setIsPhotoViewerOpen(true);
                  }}
                  className="relative aspect-[16/10] w-full bg-zinc-950 flex items-center justify-center overflow-hidden group cursor-zoom-in"
                  title="Click to inspect in full-screen photo slider"
                >
                  <img
                    src={activeImage}
                    alt={app.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
                  <div className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/80 hover:bg-orange-600 text-white text-xs font-bold border border-white/15 backdrop-blur-md shadow-lg transition-colors">
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Expand View {gallery.length > 1 ? `(${gallery.length} photos)` : ''}</span>
                  </div>
                </div>
              ) : (
                <div className="aspect-[16/10] w-full bg-gradient-to-br from-slate-900 via-indigo-950 to-orange-950 flex flex-col items-center justify-center text-white p-8 text-center">
                  <div className="h-16 w-16 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-3">
                    <Sparkles className="h-8 w-8 text-amber-300" />
                  </div>
                  <p className="text-lg font-black">{app.title}</p>
                  <p className="text-xs text-white/70 mt-1 max-w-sm">{app.sales_badge}</p>
                </div>
              )}

              {/* Interactive Thumbnail Strip when multiple photos exist */}
              {gallery.length > 1 && (
                <div className="p-3 bg-card border-t border-border/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 overflow-x-auto py-0.5 no-scrollbar">
                    {gallery.map((img, idx) => (
                      <button
                        key={`${img}-${idx}`}
                        type="button"
                        onClick={() => {
                          setMediaMode('gallery');
                          setActiveImage(img);
                        }}
                        className={`relative h-14 w-20 sm:h-16 sm:w-24 rounded-xl overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                          mediaMode === 'gallery' && activeImage === img
                            ? 'border-orange-500 ring-2 ring-orange-500/30 scale-[1.03]'
                            : 'border-border/60 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={img}
                          alt={`${app.title} preview ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1 right-1 px-1 rounded bg-black/75 text-white text-[9px] font-mono tabular-nums">
                          {idx + 1}
                        </span>
                      </button>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const idx = activeImage ? gallery.indexOf(activeImage) : 0;
                      setPhotoViewerIndex(idx >= 0 ? idx : 0);
                      setIsPhotoViewerOpen(true);
                    }}
                    className="shrink-0 h-9 rounded-xl text-xs font-bold gap-1 border-orange-500/30 text-orange-600 dark:text-orange-400"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Full Slider</span>
                  </Button>
                </div>
              )}
            </Card>
          </div>

          {/* RIGHT: Sticky Contiguous Sales & Conversion Module */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
            <Card className="rounded-3xl border border-border/80 shadow-xl bg-card overflow-hidden">
              <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 via-amber-400 to-red-600" />
              <CardContent className="p-6 sm:p-7 space-y-5">
                {/* Eyebrow & App Name */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.14em] text-orange-600 dark:text-orange-400">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{app.sales_badge}</span>
                    </span>
                    {isUnlocked && (
                      <Badge className="bg-emerald-600 text-white text-[10px] font-black border-0">
                        UNLOCKED ON YOUR ACCOUNT
                      </Badge>
                    )}
                  </div>

                  {/* Decorated High-Converting Sales Headline */}
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-[1.14] [text-wrap:balance]">
                    {headlinePrefix && <span className="text-foreground">{headlinePrefix} </span>}
                    <span className="inline-block">
                      <span className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-600 dark:from-orange-400 dark:via-amber-300 dark:to-rose-400 bg-clip-text text-transparent">
                        {headlineAccent}
                      </span>
                      <span
                        aria-hidden="true"
                        className="block h-1 w-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-red-500 mt-1 opacity-85"
                      />
                    </span>
                  </h1>

                  {/* Persuasive Hook */}
                  <p className="text-sm sm:text-[15px] text-muted-foreground leading-relaxed font-medium">
                    {app.sales_subheadline}
                  </p>
                </div>

                {/* Pricing & Wallet Status Box */}
                <div className="p-4 rounded-2xl bg-muted/50 border border-border/80 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Access &amp; Licensing
                    </p>
                    {isUnlocked ? (
                      <p className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">
                        Unlocked &amp; Ready
                      </p>
                    ) : isFree ? (
                      <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                        FREE ACCESS
                      </p>
                    ) : (
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl sm:text-3xl font-black text-foreground tabular-nums">
                          {cost.toLocaleString()}
                        </span>
                        <span className="text-xs font-extrabold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                          GGD Credits
                        </span>
                      </div>
                    )}
                  </div>

                  {currentUser && !isFree && !isUnlocked && (
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Your Balance
                      </p>
                      <p className={`text-sm font-black tabular-nums ${canAfford ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {credits.toLocaleString()} Credits
                      </p>
                    </div>
                  )}
                </div>

                {/* Decorated Outcome Checklist */}
                {app.sales_highlights.length > 0 && (
                  <ul className="space-y-2.5">
                    {app.sales_highlights.slice(0, 4).map((highlight, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-foreground leading-snug">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span className="font-medium">{highlight}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Primary Conversion CTA & Live Redemption Progress */}
                <div className="space-y-3 pt-1">
                  {!isUnlocked && !isFree && currentUser && (
                    <div className="space-y-1.5 p-3 rounded-2xl bg-muted/40 border border-border/70">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-bold tabular-nums ${
                            progress.canRedeem ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
                          }`}
                        >
                          {progress.statusText}
                        </span>
                        <span
                          className={`font-black tabular-nums ${
                            progress.canRedeem ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          {progress.progressPercent}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${app.title} redemption progress`}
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
                        <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 tabular-nums">
                          {progress.shortageText}
                        </p>
                      )}
                    </div>
                  )}

                  <Button
                    type="button"
                    onClick={handlePrimaryAction}
                    className={`w-full h-12 py-3 rounded-2xl text-sm sm:text-base font-black shadow-md transition-all gap-2 cursor-pointer ${
                      isUnlocked || isFree
                        ? 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white'
                        : !currentUser || progress.canRedeem
                        ? 'bg-gradient-to-r from-[#e67e22] via-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white'
                        : 'bg-orange-500/12 hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/45'
                    }`}
                  >
                    {isUnlocked ? (
                      <ExternalLink className="h-5 w-5" />
                    ) : isFree ? (
                      <Gift className="h-5 w-5" />
                    ) : currentUser && !progress.canRedeem ? (
                      <Coins className="h-5 w-5" />
                    ) : (
                      <Zap className="h-5 w-5" />
                    )}
                    <span>{primaryCtaText}</span>
                    <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>

                  {!isUnlocked && !isFree && currentUser && !progress.canRedeem && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        onClick={() => navigate('/wallet')}
                        className="h-10 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-xs font-bold"
                      >
                        Fund Wallet
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => navigate('/tasks')}
                        className="h-10 rounded-xl text-xs font-bold"
                      >
                        Earn Credits
                      </Button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={sharePage}
                      className="h-10 rounded-xl text-xs font-bold gap-1.5"
                    >
                      <Copy className="h-3.5 w-3.5 text-orange-500" />
                      <span>Copy Link</span>
                    </Button>
                    {hasVideo ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setMediaMode('video');
                          document.getElementById('video-demo-showcase')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="h-10 rounded-xl text-xs font-bold gap-1.5"
                      >
                        <Play className="h-3.5 w-3.5 text-red-600 fill-red-600" />
                        <span>Watch Demo</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => navigate(parentCatalogPath)}
                        className="h-10 rounded-xl text-xs font-bold gap-1.5"
                      >
                        <Layers className="h-3.5 w-3.5 text-orange-500" />
                        <span>All {parentCatalogLabel}</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Buyer Assurance Footer */}
                <div className="pt-3 border-t border-border/60 flex items-start gap-2 text-xs text-muted-foreground">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{app.sales_guarantee}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* DEDICATED YOUTUBE VIDEO WALKTHROUGH SECTION */}
        {app.youtube_embed_url && (
          <section id="video-demo-showcase" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-red-600 dark:text-red-400 flex items-center gap-1.5">
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Live Video Walkthrough</span>
                </p>
                <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight mt-1 [text-wrap:balance]">
                  See How {app.title} Works in Action
                </h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Watch the quick product walkthrough before you launch
              </p>
            </div>

            <Card className="overflow-hidden rounded-3xl border border-border/80 shadow-xl bg-black">
              <div className="aspect-video w-full">
                <iframe
                  src={app.youtube_embed_url}
                  title={`${app.title} Video Walkthrough`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </Card>
          </section>
        )}

        {/* FULL PRODUCT DETAILS & WHAT'S INCLUDED (Always visible prior to redemption) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <Card className="lg:col-span-7 rounded-3xl border border-border/80 shadow-sm bg-card overflow-hidden">
            <CardContent className="p-6 sm:p-8 space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-orange-600 dark:text-orange-400">
                  {isDigitalProduct ? 'Full Digital Product Details' : isRedeemHubItem ? 'Full Plan Details' : 'Inside the App'}
                </p>
                <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight [text-wrap:balance]">
                  {isDigitalProduct
                    ? `Everything Included in ${app.title}`
                    : `Built to Make ${app.title} Your Unfair Growth Advantage`}
                </h2>
              </div>

              <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-orange-500/[0.08] via-amber-500/[0.05] to-transparent border border-orange-500/20">
                <p className="text-sm sm:text-base font-bold text-foreground leading-relaxed">
                  &ldquo;{app.sales_subheadline}&rdquo;
                </p>
              </div>

              {app.description && (
                <div className="text-sm sm:text-[15px] text-muted-foreground leading-relaxed whitespace-pre-line">
                  {app.description}
                </div>
              )}

              {app.instructions && (
                <div className="p-4 rounded-2xl bg-muted/40 border border-border/70 space-y-1.5">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                    How Delivery &amp; Access Works
                  </p>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                    {app.instructions}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Editorial Numbered Outcomes Stack */}
          <Card className="lg:col-span-5 rounded-3xl border border-border/80 shadow-sm bg-card">
            <CardContent className="p-6 sm:p-8 space-y-4">
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
                What You Get Instantly
              </p>
              <div className="space-y-3">
                {app.sales_highlights.map((point, index) => (
                  <div
                    key={index}
                    className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-muted/40 border border-border/60"
                  >
                    <span className="text-sm font-black text-orange-600 dark:text-orange-400 tabular-nums shrink-0 pt-0.5">
                      0{index + 1}
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-foreground leading-relaxed">
                      {point}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* FULL MULTI-IMAGE GALLERY SHOWCASE (When > 1 image uploaded) */}
        {gallery.length > 1 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-orange-600 dark:text-orange-400">
                  Visual Tour
                </p>
                <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                  Screens &amp; Highlights ({gallery.length})
                </h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setPhotoViewerIndex(0);
                  setIsPhotoViewerOpen(true);
                }}
                className="rounded-xl text-xs font-bold gap-1.5"
              >
                <Maximize2 className="h-3.5 w-3.5 text-orange-500" />
                Open Fullscreen Slider
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {gallery.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => {
                    setPhotoViewerIndex(idx);
                    setIsPhotoViewerOpen(true);
                  }}
                  className="group relative aspect-[4/3] rounded-2xl overflow-hidden border border-border/80 bg-muted shadow-xs hover:shadow-lg hover:border-orange-500/60 transition-all cursor-zoom-in"
                >
                  <img
                    src={img}
                    alt={`${app.title} screen ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-end justify-between p-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-bold tabular-nums">
                      Photo {idx + 1}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* FINAL CLOSING CONVERSION BANNER */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-zinc-900 to-neutral-900 text-white p-6 sm:p-10 border border-white/10 shadow-2xl relative overflow-hidden">
          <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-orange-500/20 blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6 max-w-5xl">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-amber-300">
                Start Today · Instant Access
              </p>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white [text-wrap:balance]">
                Ready to Put <span className="text-amber-300">{app.title}</span> to Work?
              </h2>
              <p className="text-sm text-zinc-300 leading-relaxed">
                {app.sales_guarantee}
              </p>
            </div>
            <div className="shrink-0">
              <Button
                type="button"
                onClick={handlePrimaryAction}
                className="w-full md:w-auto h-12 px-7 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-sm shadow-xl gap-2 cursor-pointer"
              >
                <span>{primaryCtaText}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>

        {/* MORE ITEMS */}
        {relatedApps.length > 0 && (
          <section className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-black text-foreground">
                {isDigitalProduct ? 'Explore More Digital Products' : 'Explore More Growth & Marketing Apps'}
              </h2>
              <Link
                to={parentCatalogPath}
                className="text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline"
              >
                View All →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {relatedApps.map((other) => (
                <button
                  key={other.id}
                  type="button"
                  onClick={() => navigate(getRedeemItemPath(other.id, other.redeem_type))}
                  className="text-left rounded-2xl overflow-hidden bg-card border border-border/80 hover:border-orange-500/60 hover:shadow-md transition-all group cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[16/10] bg-slate-900 overflow-hidden">
                      {other.image_url ? (
                        <img
                          src={other.image_url}
                          alt={other.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : other.youtube_thumbnail_url ? (
                        <img
                          src={other.youtube_thumbnail_url}
                          alt={other.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-600/20 to-orange-500/20">
                          <Sparkles className="h-8 w-8 text-orange-400" />
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 truncate">
                        {other.sales_badge}
                      </p>
                      <h3 className="text-sm font-extrabold text-foreground group-hover:text-orange-600 dark:group-hover:text-orange-400 line-clamp-1">
                        {other.title}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {other.sales_subheadline}
                      </p>
                    </div>
                  </div>
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-border/50 flex items-center justify-between text-xs font-bold">
                    <span className={other.is_free ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground tabular-nums'}>
                      {other.is_free ? 'FREE' : `${other.credit_cost} Credits`}
                    </span>
                    <span className="text-orange-600 dark:text-orange-400">View Full Details →</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Sponsored Partner Adverts */}
        <div className="pt-2">
          <p className="text-[10px] text-muted-foreground text-center uppercase tracking-wider mb-2 font-bold">
            Sponsored Partner Adverts
          </p>
          <AdDisplayPreview />
        </div>
      </main>

      {/* STICKY MOBILE BOTTOM CONVERSION BAR */}
      <div className="fixed inset-x-0 bottom-0 z-40 md:hidden bg-card/95 backdrop-blur-md border-t border-border px-4 py-3 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
              {app.title}
            </p>
            <p className="text-sm font-black text-foreground tabular-nums">
              {isUnlocked ? 'Unlocked' : isFree ? 'FREE ACCESS' : `${cost.toLocaleString()} Credits`}
            </p>
          </div>
          <Button
            type="button"
            onClick={handlePrimaryAction}
            className={`min-h-[44px] px-4 rounded-xl font-black text-xs shadow-md shrink-0 ${
              isUnlocked || isFree
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : !currentUser || progress.canRedeem
                ? 'bg-gradient-to-r from-[#e67e22] via-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white'
                : 'bg-orange-500/15 hover:bg-orange-500/25 text-orange-700 dark:text-orange-300 border border-orange-500/45'
            }`}
          >
            {isUnlocked ? 'Open Item' : isFree ? 'Launch Free' : !currentUser ? 'Sign In' : progress.buttonLabel}
          </Button>
        </div>
      </div>

      {/* CONFIRMATION DIALOG FOR PAID CREDIT UNLOCK */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Coins className="h-4 w-4 text-orange-500" />
              Confirm Credit Redemption
            </DialogTitle>
            <DialogDescription className="text-xs">
              Unlock permanent access to <strong>{app.title}</strong> using your GGD credit balance.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 rounded-xl bg-muted/50 border border-border/80 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">App Cost</span>
              <span className="font-black text-foreground tabular-nums">{cost.toLocaleString()} Credits</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Current Balance</span>
              <span className="font-bold text-foreground tabular-nums">{credits.toLocaleString()} Credits</span>
            </div>
            <div className="pt-2 border-t border-border/60 flex items-center justify-between">
              <span className="font-bold text-foreground">Remaining After Unlock</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                {Math.max(0, credits - cost).toLocaleString()} Credits
              </span>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsConfirmOpen(false)} disabled={unlocking}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmUnlock}
              disabled={unlocking}
              className="bg-gradient-to-r from-orange-500 to-red-600 text-white font-bold gap-1.5"
            >
              {unlocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
              {unlocking ? 'Unlocking...' : 'Confirm & Unlock'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FULLSCREEN PHOTO SLIDER */}
      {gallery.length > 0 && (
        <ProductPhotoViewerModal
          isOpen={isPhotoViewerOpen}
          onClose={() => setIsPhotoViewerOpen(false)}
          images={gallery}
          initialIndex={photoViewerIndex}
          productTitle={app.title}
          businessName={app.sales_badge}
          isVerified={true}
          productUrl={window.location.href}
        />
      )}
    </div>
  );
};

export default MarketingAppDetailPage;
