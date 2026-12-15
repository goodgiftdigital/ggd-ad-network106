import React, { useEffect, useState, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Globe, Zap, BarChart3, Shield, Users, Smartphone, Star, MessageCircle, Menu, X, ArrowRight, 
  Briefcase, TrendingUp, Target, Building2, Store, Megaphone, Sparkles, Coins, CheckCircle2,
  Share2, Eye, PenTool, Layers, ShoppingBag, BadgeCheck, MapPin,
  ExternalLink, Phone, ArrowUpRight, Check, Mail, DollarSign, AlertTriangle
} from "lucide-react";
import { useNavigate } from 'react-router-dom';
import YouTubeEmbed from "@/components/YouTubeEmbed";
import GlobalSearchBar from "@/components/GlobalSearchBar";
import MarketingAppsMarketplace from "@/components/MarketingAppsMarketplace";
import AdNetworkFAQ from "@/components/AdNetworkFAQ";
import ggdLogo from '@/assets/ggd-logo.png';
import { supabase } from "@/integrations/supabase/client";
import { getActiveContactCampaigns } from "@/services/contactGainService";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import AdminChatWidget from "@/components/AdminChatWidget";
import { useHomepageImages } from "@/hooks/useHomepageImages";
import { HomepageSectionImage } from "@/components/HomepageSectionImage";

interface LandingPageProps {
  onGetStarted: () => void;
}

// Smooth animated counter hook
const useCountUp = (end: number, duration: number = 2000, active: boolean = true) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!active) return;
    const target = Math.max(0, end);
    if (target === 0) {
      setCount(0);
      return;
    }

    let startTime: number | null = null;
    let frameId: number;

    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setCount(Math.round(ease * target));
      if (progress < 1) {
        frameId = requestAnimationFrame(animate);
      } else {
        setCount(target);
      }
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [end, duration, active]);

  return count;
};

const LandingPage = ({ onGetStarted }: LandingPageProps) => {
  const navigate = useNavigate();
  const [waGroupLink, setWaGroupLink] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 768) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
  const [liveStats, setLiveStats] = useState({ impressions: 0, campaigns: 0, sites: 0 });
  const [verifiedWhatsappReach, setVerifiedWhatsappReach] = useState<number | null>(null);
  const [searchEnabled, setSearchEnabled] = useState(true);
  const [howItWorksTab, setHowItWorksTab] = useState<'business' | 'earners'>('business');
  const whatsappPositioning = false;

  // Rotate through every Nigerian state and the FCT in the hero headline.
  const nigerianStates = [
    'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue',
    'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu',
    'Federal Capital Territory', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano',
    'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger',
    'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba',
    'Yobe', 'Zamfara',
  ];
  const [activeHeroState, setActiveHeroState] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rotation = window.setInterval(() => {
      setActiveHeroState((current) => (current + 1) % nigerianStates.length);
    }, 1900);
    return () => window.clearInterval(rotation);
  }, []);

  // Stats Intersection Observer & Visibility Trigger
  const statsRef = useRef<HTMLDivElement>(null);
  const [statsVisible, setStatsVisible] = useState(false);

  useEffect(() => {
    if (!statsRef.current) {
      setStatsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setStatsVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0.1 });
    observer.observe(statsRef.current);

    const safetyTimer = setTimeout(() => setStatsVisible(true), 500);
    return () => {
      observer.disconnect();
      clearTimeout(safetyTimer);
    };
  }, []);

  const impressionsCount = useCountUp(liveStats.impressions, 2200, statsVisible);
  const whatsappReachCount = useCountUp(verifiedWhatsappReach || 0, 2000, statsVisible);

  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'whatsapp_group_link').maybeSingle()
      .then(({ data }) => { if (data?.value) setWaGroupLink(data.value); });
    supabase.from('app_settings').select('value').eq('key', 'landing_search_enabled').maybeSingle()
      .then(({ data }) => { if (data?.value === 'false') setSearchEnabled(false); });

    if (whatsappPositioning) {
      // When WhatsApp positioning is ON, query ONLY real verified WhatsApp reach from approved syndicate submissions/assignments
      const fetchWhatsappReach = async () => {
        try {
          const { data: approvedAssignments } = await supabase
            .from('syndicate_task_assignments')
            .select('id')
            .eq('status', 'approved');
          
          const approvedCount = approvedAssignments?.length || 0;
          setVerifiedWhatsappReach(approvedCount > 0 ? approvedCount : 0);
        } catch (err) {
          console.warn('Error fetching verified WhatsApp reach:', err);
          setVerifiedWhatsappReach(0);
        }
      };
      fetchWhatsappReach();
    } else {
      // Fetch live real campaign stats across all platform engines when positioning is OFF
      const fetchStats = async () => {
        try {
          const now = Date.now();
          const [adsRes, tasksRes, syndicateRes, keysRes, contactCampaigns] = await Promise.all([
            supabase.from('ads').select('id, impressions, is_active, expires_at'),
            supabase.from('tasks').select('id, is_active, completions_count, max_completions'),
            supabase.from('syndicate_tasks').select('id, status'),
            supabase.from('api_keys').select('id', { count: 'exact' }),
            getActiveContactCampaigns().catch(() => []),
          ]);

          const allAds = adsRes.data || [];
          const activeAdsCount = allAds.filter(a => {
            if (!a.is_active) return false;
            if (a.expires_at && new Date(a.expires_at).getTime() < now) return false;
            return true;
          }).length;

          const allTasks = tasksRes.data || [];
          const activeTasksCount = allTasks.filter(t => {
            if (!t.is_active) return false;
            if (t.max_completions && t.max_completions > 0 && (t.completions_count || 0) >= t.max_completions) return false;
            return true;
          }).length;

          const allSyndicate = syndicateRes.data || [];
          const activeSyndicateCount = allSyndicate.filter(s => s.status === 'active').length;

          const activeContactCount = (contactCampaigns || []).filter(c => c.status === 'active').length;

          const totalActiveCampaigns = activeAdsCount + activeTasksCount + activeSyndicateCount + activeContactCount;
          const totalImpressions = allAds.reduce((sum, a) => sum + (Number(a.impressions) || 0), 0);

          setLiveStats({
            impressions: totalImpressions,
            campaigns: totalActiveCampaigns,
            sites: keysRes.count || 0,
          });
        } catch (err) {
          console.warn('Error fetching live campaign stats:', err);
        }
      };
      fetchStats();
    }
  }, [whatsappPositioning]);

  const scrollTo = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const { isEnabled } = useFeatureToggles();
  const allowNonWhatsapp = isEnabled('syndicate_non_whatsapp_channels');
  const { getImage } = useHomepageImages();

  const heroImage = getImage('hero');
  const forBusinessesImage = getImage('for_businesses');
  const forPeopleImage = getImage('for_people');
  const howItWorksImage = getImage('how_it_works');
  const howItWorks2Image = getImage('how_it_works_2');
  const howItWorks3Image = getImage('how_it_works_3');
  const howItWorks4Image = getImage('how_it_works_4');
  const stateTargetingImage = getImage('state_targeting');
  const promoterNetworkImage = getImage('promoter_network');
  const finalCtaImage = getImage('final_cta');
  const featureCommunityImage = getImage('feature_community');
  const featureBannerAdsImage = getImage('feature_banner_ads');
  const featureWalletImage = getImage('feature_wallet');
  const featureMarketplaceImage = getImage('feature_marketplace');

  const navItems = whatsappPositioning
    ? [
        { id: 'why-us', label: 'Why GGD' },
        { id: 'how-it-works', label: 'How It Works' },
        { id: 'targeting', label: 'State Targeting' },
        { id: 'faq', label: 'FAQ' },
        { id: 'contact-info', label: 'Contact Us' },
      ]
    : [
        { id: 'business', label: 'For Businesses' },
        { id: 'promote-earn', label: 'Earn & Promote' },
        { id: 'targeting', label: 'Local Reach' },
        { id: 'how-it-works', label: 'How It Works' },
        { id: 'faq', label: 'FAQ' },
        { id: 'contact-info', label: 'Contact' },
      ];

  const whatsappWhyCards = [
    {
      icon: MapPin,
      title: "Choose your state. We reach real people there.",
      description: "Target specific states across Nigeria to make sure your offer reaches active local customers.",
      color: "text-[#e67e22] bg-[#e67e22]/10"
    },
    {
      icon: Users,
      title: "Local promotion coordinated by the GGD Direct Team.",
      description: "The GGD Direct Team coordinates campaign sharing through participating people and relevant WhatsApp communities.",
      color: "text-[#e74c3c] bg-[#e74c3c]/10"
    },
    {
      icon: BadgeCheck,
      title: "Pay only for the views we prove, with screenshots and a delivery report.",
      description: "Clear proof of every post and view count verified before campaign completion.",
      color: "text-emerald-400 bg-emerald-500/10"
    }
  ];

  const coreCapabilities = [
    ...(isEnabled('business_directory') ? [{
      icon: Building2,
      title: "Get Discovered",
      description: "Establish your presence in the GGD Business Directory with your brand profile, contact info, and WhatsApp link so customers can find you.",
      color: "text-blue-400 bg-blue-500/10"
    }] : []),
    ...(isEnabled('storefronts') ? [{
      icon: Store,
      title: "Show What You Sell",
      description: "Showcase physical products, digital goods, and service offerings with clear pricing and direct inquiry channels.",
      color: "text-emerald-400 bg-emerald-500/10"
    }] : []),
    ...(isEnabled('banner_ads') ? [{
      icon: Megaphone,
      title: "Get Visibility",
      description: "Run high-visibility commercial Banner Ads across GGD and partner sites, plus unlock eligible featured exposure to drive traffic.",
      color: "text-orange-400 bg-orange-500/10"
    }] : []),
    ...(isEnabled('credit_tasks') ? [{
      icon: Share2,
      title: "Promote & Reach",
      description: "Launch community Credit Tasks to gain video views, website visits, and social shares powered by the GGG credit economy.",
      color: "text-yellow-400 bg-yellow-500/10"
    }] : []),
    {
      icon: Users,
      title: "Work With the GGD Direct Team",
      description: allowNonWhatsapp
        ? "Work with the GGD Direct Team to coordinate promotion through the channels supported for your campaign."
        : "Work with the GGD Direct Team to coordinate WhatsApp and community promotion where available.",
      color: "text-purple-400 bg-purple-500/10"
    },
    ...(isEnabled('blog_creator') ? [{
      icon: Sparkles,
      title: "Create Marketing Content",
      description: "Use integrated marketing tools, including AI Content Assistant, to craft compelling articles, social posts, ads, and sales copy.",
      color: "text-pink-400 bg-pink-500/10"
    }] : []),
    ...(isEnabled('community_feed') ? [{
      icon: Globe,
      title: "Build Awareness",
      description: "Share updates, network with local entrepreneurs, and engage with the active GGD community to grow brand loyalty.",
      color: "text-cyan-400 bg-cyan-500/10"
    }] : []),
    {
      icon: BarChart3,
      title: "Track Results",
      description: "Monitor real-time performance analytics including impressions, clicks, click-through rates, and conversion feedback.",
      color: "text-red-400 bg-red-500/10"
    },
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#111114] dark text-foreground font-['Plus_Jakarta_Sans',system-ui,sans-serif] antialiased selection:bg-[#e67e22] selection:text-white">
      {/* Navigation */}
      <nav
        className="fixed top-0 left-0 right-0 z-50 w-full bg-[#141417]/95 backdrop-blur-xl border-t-2 border-t-[#e67e22] border-b border-white/[0.08] shadow-sm"
        aria-label="Main navigation"
      >
        <div className="container mx-auto px-3 sm:px-6 max-w-6xl h-16 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => scrollTo('home')}
            aria-label="Scroll to top of GGD Ad Network"
            className="flex items-center gap-2 sm:gap-2.5 text-left cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e67e22] group shrink-0 min-w-0"
          >
            <img
              src={ggdLogo}
              alt="GGD Ad Network Logo"
              className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl shadow-md border border-[#e67e22]/35 object-contain bg-black/40 p-0.5 group-hover:scale-105 transition-transform shrink-0"
            />
            <span className="font-black text-base sm:text-xl text-white tracking-tight flex items-baseline gap-1.5 truncate">
              <span>GGD</span>
              <span className="text-[#f39c12] font-bold text-[11px] tracking-wider hidden sm:inline-block">
                AD NETWORK
              </span>
            </span>
          </button>

          <div className="hidden lg:flex items-center gap-1">
            {navItems.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className="px-3 py-2 rounded-xl text-sm text-gray-300 hover:text-white hover:bg-white/[0.05] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigate('/syndicate-register')}
              className="px-3 py-2 rounded-xl text-sm text-[#f39c12] hover:text-white hover:bg-white/[0.05] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Users className="h-4 w-4 text-[#e67e22]" /> Join Direct Team
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              onClick={onGetStarted}
              aria-label="Sign in to your account"
              className="h-10 text-gray-200 hover:bg-white/[0.07] hover:text-white font-semibold px-4 rounded-xl border border-white/[0.12] transition-all cursor-pointer"
            >
              Sign In
            </Button>
            <Button
              type="button"
              onClick={onGetStarted}
              className="h-10 bg-[#e67e22] hover:bg-[#d35400] text-white font-bold px-5 rounded-xl shadow-md shadow-[#e67e22]/25 transition-all cursor-pointer"
            >
              {whatsappPositioning ? "Start My Campaign" : "Get Started"}
            </Button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 md:hidden shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={onGetStarted}
              className="h-10 px-3 sm:px-3.5 bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold rounded-xl shadow-md shadow-[#e67e22]/25 cursor-pointer whitespace-nowrap"
            >
              {whatsappPositioning ? "Start Campaign" : "Get Started"}
            </Button>
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={menuOpen}
              className="h-10 w-10 sm:h-11 sm:w-11 inline-flex items-center justify-center text-white border border-white/[0.14] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] transition cursor-pointer shrink-0"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </nav>
      <div aria-hidden="true" className="h-16 w-full" />

      {/* Mobile App-Style Drawer */}
      {menuOpen && (
        <>
          <div
            className="fixed inset-0 top-16 z-40 bg-black/60 backdrop-blur-sm md:hidden"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-x-0 top-16 z-50 bg-[#16161a] border-b border-white/[0.1] animate-fade-in md:hidden shadow-2xl max-h-[calc(100dvh-4rem)] overflow-y-auto">
            <div className="flex flex-col p-4 sm:p-6 space-y-1.5">
              {navItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    scrollTo(item.id);
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl text-left text-base text-gray-200 hover:text-white hover:bg-white/[0.06] font-medium transition-colors flex items-center justify-between cursor-pointer"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-4 w-4 text-gray-500" />
                </button>
              ))}
              <div className="pt-4 mt-2 border-t border-white/[0.08] flex flex-col gap-3">
                <Button
                  type="button"
                  onClick={() => { setMenuOpen(false); navigate('/syndicate-register'); }}
                  className="w-full min-h-[48px] bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 text-white text-sm font-bold rounded-xl shadow-lg cursor-pointer"
                >
                  <Users className="mr-2 h-4 w-4" /> Apply to Join Direct Team
                </Button>
                <div className="grid grid-cols-2 gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => { setMenuOpen(false); onGetStarted(); }}
                    className="w-full min-h-[48px] border-white/[0.14] bg-white/[0.04] hover:bg-white/[0.09] text-white text-sm font-semibold rounded-xl cursor-pointer"
                  >
                    Sign In
                  </Button>
                  <Button
                    type="button"
                    onClick={() => { setMenuOpen(false); onGetStarted(); }}
                    className="w-full min-h-[48px] bg-[#e67e22] hover:bg-[#d35400] text-white text-sm font-bold rounded-xl shadow-lg cursor-pointer"
                  >
                    {whatsappPositioning ? "Start Campaign" : "Get Started"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Unified Hero Section */}
      <div id="home" className="relative overflow-hidden pt-7 pb-14 sm:pt-10 sm:pb-16 lg:pt-14 lg:pb-24 border-b border-white/[0.07]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(230,126,34,0.13),transparent_65%)] pointer-events-none" />

        <div className="container mx-auto px-4 sm:px-6 max-w-6xl relative z-10">
          {!whatsappPositioning && searchEnabled && (
            <div className="mb-7 sm:mb-10">
              <GlobalSearchBar />
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-5 sm:space-y-6 text-left">
              {/* Clean Eyebrow Tagline */}
              <p className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#f39c12] tracking-wide">
                <span className="h-1.5 w-6 rounded-full bg-[#e67e22]" aria-hidden="true" />
                <span>Nigeria&apos;s Local Advertising Network</span>
              </p>

              {/* Master Headline */}
              <h1 className="text-[2rem] sm:text-4xl md:text-5xl lg:text-[3.35rem] font-extrabold text-white leading-[1.12] tracking-[-0.02em] [text-wrap:balance] animate-fade-in">
                Everyone Has Influence.{" "}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#e67e22] via-[#f39c12] to-[#e74c3c]">
                  Every Business Deserves Visibility
                </span>
                <span className="block mt-1 text-white">
                  in{" "}
                  <span
                    key={nigerianStates[activeHeroState]}
                    aria-live="polite"
                    aria-atomic="true"
                    className="inline-block min-w-[5ch] text-transparent bg-clip-text bg-gradient-to-r from-[#e67e22] via-[#f39c12] to-[#e74c3c] animate-fade-in"
                  >
                    {nigerianStates[activeHeroState]}.
                  </span>
                </span>
              </h1>

              {/* Sub-headline Paragraph */}
              <p className="text-[15px] sm:text-lg text-gray-300 leading-[1.65] max-w-2xl animate-fade-in">
                GGD Ad Network connects businesses with people and local audiences across Nigeria through community connections and multiple digital advertising channels. Businesses can focus on the states and locations that matter to them, subject to active local coverage. From social and community promotion to banner advertising and video campaigns, every connection can help a business get discovered.
              </p>

              {/* 4 Key Checkpoints (2x2 Grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-sm text-gray-200 animate-fade-in">
                <div className="flex items-center gap-2.5">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>Choose target states and connect with local audiences</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>People can participate in eligible promotional opportunities</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>Multiple digital advertising channels, subject to campaign availability</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>Campaign activity and available delivery evidence</span>
                </div>
              </div>

              {/* Dual CTA Buttons */}
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  onClick={onGetStarted}
                  size="lg"
                  className="w-full sm:w-auto min-h-[52px] bg-[#e67e22] hover:bg-[#d35400] text-white px-7 text-base font-bold shadow-lg shadow-[#e67e22]/25 rounded-2xl transition-all cursor-pointer"
                >
                  Advertise Your Business <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() =>
                    document.getElementById('promote-earn')
                      ? scrollTo('promote-earn')
                      : navigate('/syndicate-register')
                  }
                  className="w-full sm:w-auto min-h-[52px] border-white/[0.15] text-gray-100 hover:bg-white/[0.08] hover:text-white px-6 text-base font-semibold rounded-2xl bg-white/[0.04] transition-all cursor-pointer"
                >
                  <Coins className="mr-2 h-5 w-5 text-[#f39c12]" /> Explore Ways to Participate
                </Button>
              </div>
            </div>

            {/* Animated Nigeria Network Visual */}
            <div className="lg:col-span-5 relative group">
              <div className="relative overflow-hidden rounded-3xl border border-[#e67e22]/30 bg-[#151519] shadow-[0_25px_80px_rgba(0,0,0,0.45)]">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(230,126,34,0.18),transparent_58%)]" />
                <div className="relative p-5 sm:p-7">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] sm:text-xs font-extrabold tracking-[0.2em] text-[#f39c12] uppercase">People-powered reach</p>
                      <p className="mt-1 text-sm sm:text-base font-bold text-white">One network. Local connections.</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      NIGERIA
                    </span>
                  </div>

                  <div className="relative mt-4">
                    <svg viewBox="0 0 360 300" role="img" aria-label="Illustration of a connected network across Nigeria, with state connection points lighting up in sequence" className="w-full h-auto overflow-visible">
                      <defs>
                        <linearGradient id="ng-network-fill" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#e67e22" stopOpacity="0.24" />
                          <stop offset="100%" stopColor="#f39c12" stopOpacity="0.04" />
                        </linearGradient>
                        <filter id="ng-network-glow">
                          <feGaussianBlur stdDeviation="3.5" result="blur" />
                          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                        </filter>
                      </defs>
                      <path d="M83 24 L119 31 L145 20 L171 32 L199 29 L222 44 L247 43 L267 61 L292 72 L301 98 L289 119 L300 143 L282 165 L275 190 L256 205 L248 229 L222 237 L207 261 L178 266 L157 251 L132 256 L111 239 L87 237 L74 216 L57 207 L53 183 L39 164 L49 139 L39 115 L54 96 L52 72 L69 58 Z" fill="url(#ng-network-fill)" stroke="#e67e22" strokeOpacity="0.75" strokeWidth="2.2" strokeLinejoin="round" />
                      <path d="M83 24 L119 31 L145 20 L171 32 L199 29 L222 44 L247 43 L267 61 L292 72 L301 98 L289 119 L300 143 L282 165 L275 190 L256 205 L248 229 L222 237 L207 261 L178 266 L157 251 L132 256 L111 239 L87 237 L74 216 L57 207 L53 183 L39 164 L49 139 L39 115 L54 96 L52 72 L69 58 Z" fill="none" stroke="#f39c12" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="3 7" />
                      <g stroke="#e67e22" strokeOpacity="0.28" strokeWidth="1.2">
                        <path d="M180 148 L88 75 M180 148 L125 51 M180 148 L224 62 M180 148 L274 100 M180 148 L270 174 M180 148 L224 230 M180 148 L154 239 M180 148 L83 190 M180 148 L63 130 M180 148 L235 130 M180 148 L125 155 M180 148 L190 205" />
                      </g>
                      <g fill="#f39c12" fillOpacity="0.82">
                        <circle cx="88" cy="75" r="3.2" /><circle cx="125" cy="51" r="3.2" /><circle cx="224" cy="62" r="3.2" />
                        <circle cx="274" cy="100" r="3.2" /><circle cx="270" cy="174" r="3.2" /><circle cx="224" cy="230" r="3.2" />
                        <circle cx="154" cy="239" r="3.2" /><circle cx="83" cy="190" r="3.2" /><circle cx="63" cy="130" r="3.2" />
                        <circle cx="235" cy="130" r="3.2" /><circle cx="125" cy="155" r="3.2" /><circle cx="190" cy="205" r="3.2" />
                      </g>
                      <g transform="translate(180 148)">
                        <circle r="25" fill="#e67e22" fillOpacity="0.08" />
                        <circle r="14" fill="#e67e22" fillOpacity="0.16" stroke="#f39c12" strokeOpacity="0.8" />
                        <circle r="5" fill="#f39c12" filter="url(#ng-network-glow)" />
                        <text y="34" textAnchor="middle" fill="#f8fafc" fontSize="9" fontWeight="700" letterSpacing="1.5">CONNECTED</text>
                      </g>
                      <g transform="translate(0 0)">
                        <circle cx="224" cy="62" r="12" fill="#f39c12" fillOpacity="0.16" className="animate-ping" style={{ transformOrigin: "224px 62px" }} />
                      </g>
                      {[
                        [82,75],[125,51],[160,42],[198,43],[224,62],[258,76],[274,100],[286,132],[270,174],[250,205],
                        [224,230],[190,245],[154,239],[125,225],[96,216],[83,190],[63,160],[63,130],[85,105],[110,90],
                        [145,85],[180,82],[210,100],[238,118],[245,150],[225,170],[200,190],[175,210],[145,190],[120,170],
                        [100,145],[145,125],[180,120],[205,145],[180,175],[155,155],[120,130]
                      ].map(([x, y], index) => (
                        <g key={index}>
                          {index === activeHeroState && (
                            <circle cx={x} cy={y} r="10" fill="#f39c12" fillOpacity="0.22" className="animate-ping" />
                          )}
                          <circle cx={x} cy={y} r={index === activeHeroState ? 5.5 : 2.4} fill={index === activeHeroState ? "#fff1d6" : "#e67e22"} fillOpacity={index === activeHeroState ? 1 : 0.72} filter={index === activeHeroState ? "url(#ng-network-glow)" : undefined} />
                        </g>
                      ))}
                    </svg>
                  </div>

                  <div className="mt-1 rounded-2xl border border-[#e67e22]/25 bg-black/35 px-4 py-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-gray-400">State spotlight</p>
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <p key={nigerianStates[activeHeroState]} className="text-xl sm:text-2xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-[#e67e22] via-[#f39c12] to-[#e74c3c] animate-fade-in">
                        {nigerianStates[activeHeroState]}
                      </p>
                      <span className="text-[10px] sm:text-xs text-gray-400 text-right">Connections lighting up<br />across Nigeria</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5" aria-hidden="true">
                      {nigerianStates.map((state, index) => (
                        <span key={state} className={`h-1.5 rounded-full transition-all duration-500 ${index === activeHeroState ? 'w-5 bg-[#f39c12] shadow-[0_0_10px_rgba(243,156,18,0.8)]' : 'w-1.5 bg-white/20'}`} />
                      ))}
                    </div>
                  </div>
                  <p className="mt-3 text-center text-[10px] sm:text-xs text-gray-500">Illustrative network visual · State names cycle through all 36 states and the FCT</p>
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>

      {/* The Problem We Are Solving Section */}
      <section id="problem-solving" className="relative border-b border-white/[0.07] bg-[#141417] py-14 sm:py-20 overflow-hidden">
        <div className="container mx-auto px-4 sm:px-6 relative z-10 max-w-6xl space-y-8 sm:space-y-10">
          {/* Editorial Section Header */}
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5 pb-7 border-b border-white/[0.08]">
            <div className="space-y-2.5 max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#e67e22]">
                The Problem We Are Solving
              </p>
              <h2 className="text-2xl sm:text-3xl md:text-[2.5rem] font-extrabold text-white leading-[1.15] tracking-tight [text-wrap:balance]">
                Making Business Visibility More Accessible
              </h2>
            </div>
            <p className="text-sm sm:text-base text-gray-300 max-w-md leading-relaxed">
              Many businesses struggle to reach the right people in the places they serve. At the same time, everyday people have influence through friends, customers, colleagues and local communities. GGD connects these businesses and audiences through a people-powered local advertising network.
            </p>
          </div>

          {/* 3 Problem -> Solution Rows */}
          <div className="space-y-4 sm:space-y-5">
            {[
              {
                num: "01",
                problemTitle: "Hard to Reach the Right Local Audience",
                problemDesc:
                  "Small and growing businesses need practical ways to introduce their products and services to people in the places they serve.",
                problemIcon: DollarSign,
                solutionTitle: "Local Advertising Opportunities",
                solutionDesc:
                  "Choose the states and locations that matter to your business, then use available local promotional channels and people-powered distribution to connect with audiences in those markets.",
                solutionHighlight: "Reach people in the markets you choose",
                solutionIcon: Users,
              },
              {
                num: "02",
                problemTitle: "Everyday Influence Goes Unrecognised",
                problemDesc:
                  "You don't have to be a celebrity or content creator to have influence. Friends, family, colleagues, customers, neighbours and communities are all part of the connections that can help a business get discovered.",
                problemIcon: Smartphone,
                solutionTitle: "Opportunities to Participate and Earn",
                solutionDesc:
                  "People can take part in available promotional tasks and campaigns, sharing relevant messages in a natural, conversational way. Approved participation earns the applicable GGG Credits or campaign rewards.",
                solutionHighlight: "Every connection can create an opportunity",
                solutionIcon: Coins,
              },
              {
                num: "03",
                problemTitle: "Disconnected Business Growth Tools",
                problemDesc:
                  "Managing business visibility can mean juggling different tools for promotion, discovery, content and campaign tracking.",
                problemIcon: AlertTriangle,
                solutionTitle: "One Connected Advertising Network",
                solutionDesc:
                  "GGD brings local advertising, business discovery, people-powered promotion, community participation and digital opportunities together in one connected network.",
                solutionHighlight: "Connect businesses, audiences and opportunities",
                solutionIcon: Layers,
              },
            ].map((item) => {
              const ProblemIcon = item.problemIcon;
              const SolutionIcon = item.solutionIcon;
              return (
                <div
                  key={item.num}
                  className="grid lg:grid-cols-12 rounded-2xl border border-white/[0.08] bg-[#19191d] overflow-hidden shadow-sm hover:border-[#e67e22]/40 transition-colors"
                >
                  {/* Left: The Problem */}
                  <div className="lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-4 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#16161a]">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold tracking-wider text-gray-400 tabular-nums">
                          {item.num} · THE CHALLENGE
                        </span>
                        <div className="h-9 w-9 rounded-xl bg-red-500/10 text-red-400 flex items-center justify-center shrink-0">
                          <ProblemIcon className="h-4 w-4" />
                        </div>
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">
                        {item.problemTitle}
                      </h3>
                      <p className="text-sm text-gray-400 leading-relaxed">
                        {item.problemDesc}
                      </p>
                    </div>
                  </div>

                  {/* Right: The GGD Solution */}
                  <div className="lg:col-span-7 p-5 sm:p-7 bg-[#1d1814] flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold tracking-wider text-[#f39c12]">
                          GGD SOLUTION
                        </span>
                        <div className="h-9 w-9 rounded-xl bg-[#e67e22]/15 text-[#f39c12] flex items-center justify-center shrink-0">
                          <SolutionIcon className="h-4 w-4" />
                        </div>
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">
                        {item.solutionTitle}
                      </h3>
                      <p className="text-sm text-gray-300 leading-relaxed">
                        {item.solutionDesc}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-white/[0.07] flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-400">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{item.solutionHighlight}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Section Decision CTA */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-5 rounded-2xl border border-[#e67e22]/30 bg-[#1c1713] p-6 sm:p-7">
            <div className="text-center sm:text-left space-y-1">
              <p className="text-base sm:text-lg font-bold text-white">
                Ready to make your business visible or take part in GGD?
              </p>
              <p className="text-sm text-gray-300 leading-relaxed">
                Join the network to explore business advertising, local promotion and available participation opportunities.
              </p>
            </div>
            <Button
              onClick={onGetStarted}
              size="lg"
              className="w-full sm:w-auto min-h-[48px] shrink-0 bg-[#e67e22] hover:bg-[#d35400] text-white font-bold px-7 rounded-2xl shadow-lg shadow-[#e67e22]/20 cursor-pointer"
            >
              Get Started Free <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      {/* Stats Bar */}
      {whatsappPositioning ? (
        (verifiedWhatsappReach !== null && verifiedWhatsappReach > 0) ? (
          <div className="border-b border-white/[0.07] bg-[#101012]">
            <div className="container mx-auto px-4 sm:px-6 max-w-6xl py-8 sm:py-10" ref={statsRef}>
              <div className="flex justify-center max-w-xl mx-auto">
                <div className="text-center">
                  <div className="text-2xl sm:text-3xl font-extrabold text-[#f39c12] tabular-nums">
                    {whatsappReachCount.toLocaleString()}+
                  </div>
                  <div className="text-xs sm:text-sm text-gray-400 mt-1">Approved Promotional Assignments</div>
                </div>
              </div>
            </div>
          </div>
        ) : null
      ) : (
        <div className="border-b border-white/[0.07] bg-[#101012]">
          <div className="container mx-auto px-4 sm:px-6 max-w-6xl py-8 sm:py-10" ref={statsRef}>
            <div className="grid grid-cols-2 max-w-xl mx-auto gap-6 sm:gap-12">
              {[
                { value: impressionsCount, suffix: "+", label: "Impressions Served" },
                { value: null, display: "Free", label: "To Get Started" },
              ].map((s, i) => (
                <div key={i} className="text-center">
                  <div className="text-2xl sm:text-3xl font-extrabold text-[#f39c12] tabular-nums">
                    {s.value !== null ? `${s.value.toLocaleString()}${s.suffix}` : s.display}
                  </div>
                  <div className="text-xs sm:text-sm text-gray-400 mt-1">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Features Section */}
      <div id="why-us" className="container mx-auto px-4 sm:px-6 max-w-6xl py-14 sm:py-20">
        {whatsappPositioning ? (
          <div className="space-y-10 sm:space-y-12">
            <div className="text-center space-y-2.5">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#f39c12]">
                <BadgeCheck className="h-3.5 w-3.5" />
                <span>Verified WhatsApp Marketing</span>
              </p>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white [text-wrap:balance]">Why Businesses Use GGD</h2>
              <p className="text-gray-300 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
                Reach real customers in your target states with verified screenshot proof.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-5 sm:gap-6 max-w-5xl mx-auto">
              {whatsappWhyCards.map((item, i) => (
                <Card key={i} className="bg-[#19191d] border-white/[0.08] rounded-2xl hover:border-[#e67e22]/45 transition-all duration-200 group flex flex-col justify-between shadow-sm hover:shadow-xl">
                  <CardContent className="p-6 space-y-4">
                    <div className={`p-3 rounded-xl w-fit ${item.color}`}>
                      <item.icon className="h-6 w-6" />
                    </div>
                    <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-[#f39c12] transition-colors leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-gray-400 text-sm leading-relaxed">{item.description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-10 sm:space-y-12">
            <div className="text-center space-y-2.5">
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white [text-wrap:balance]">What GGD Helps You Do</h2>
              <p className="text-gray-300 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
                Build your business presence, choose your target locations and connect with the local audiences that matter to you.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
              {[
                {
                  title: "Community & Social Feed",
                  desc: "Connect with people and businesses, share useful updates, discover local opportunities and build relationships across the GGD community.",
                  media: featureCommunityImage,
                  badge: "Community"
                },
                {
                  title: "Credit Tasks & Earning",
                  desc: "Participate in available engagement and promotional tasks, follow each campaign's requirements and earn eligible GGG Credits or rewards after approval.",
                  media: forPeopleImage,
                  badge: "Tasks"
                },
                {
                  title: "Banner Ads & Visibility",
                  desc: "Give your business added visibility through banner advertising placements across GGD and supported partner sites.",
                  media: featureBannerAdsImage,
                  badge: "Ads"
                },
                {
                  title: "Wallet & Cash Rewards",
                  desc: "Access your available wallet features, eligible campaign rewards and supported redemption options in one place.",
                  media: featureWalletImage,
                  badge: "Wallet"
                },
                {
                  title: "Digital Products & Business Resources",
                  desc: "Explore practical digital products, playbooks, software, templates and resources that support business growth and learning.",
                  media: featureMarketplaceImage,
                  badge: "Resources"
                },
                {
                  title: "People-Powered Local Promotion",
                  desc: "Connect businesses with local promoters, communities and everyday people across multiple digital channels. Campaign messages should feel natural, conversational and relevant to the relationship between sender and recipient — not like another generic broadcast.",
                  media: promoterNetworkImage,
                  badge: "Connections"
                }
              ].map((card, idx) => (
                <Card key={idx} className="bg-[#19191d] border-white/[0.08] rounded-2xl overflow-hidden hover:border-[#e67e22]/45 transition-all duration-200 group shadow-sm hover:shadow-xl flex flex-col">
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#121215]">
                    <HomepageSectionImage
                      src={card.media.src}
                      fallbackSrc={card.media.fallbackSrc}
                      alt={card.title}
                      width={960}
                      height={540}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#19191d]/70 via-transparent to-transparent pointer-events-none" />
                  </div>
                  <CardContent className="p-5 sm:p-6 space-y-2 flex-1 flex flex-col">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#f39c12]">
                      {card.badge}
                    </p>
                    <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-[#f39c12] transition-colors leading-snug">
                      {card.title}
                    </h3>
                    <p className="text-gray-400 text-xs sm:text-sm leading-relaxed">{card.desc}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-14 sm:py-20 bg-[#151519] border-y border-white/[0.07]">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
        <div className="text-center mb-10 space-y-3">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#f39c12]">
            <Layers className="h-3.5 w-3.5" />
            <span>Transparent Process</span>
          </p>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white [text-wrap:balance]">How It Works</h2>
          <p className="text-gray-300 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
            {howItWorksTab === 'business'
              ? (whatsappPositioning
                  ? "Select your target location, deploy vetted promoters, verify proof, and review campaign metrics."
                  : "Introduce your business, choose how to promote it, reach relevant audiences and build visibility over time.")
              : "Explore available tasks and promotional opportunities, complete their requirements and earn eligible GGG Credits or campaign rewards."}
          </p>

          {/* Dual-Sided Audience Toggle */}
          <div className="pt-3 flex justify-center">
            <div
              role="tablist"
              aria-label="How It Works audience switcher"
              className="w-full sm:w-auto max-w-md sm:max-w-none grid grid-cols-1 sm:inline-flex p-1.5 rounded-2xl bg-[#0e0e11] border border-white/[0.09] gap-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={howItWorksTab === 'business'}
                onClick={() => setHowItWorksTab('business')}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  howItWorksTab === 'business'
                    ? 'bg-[#e67e22] text-white shadow-md shadow-[#e67e22]/25'
                    : 'text-gray-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Briefcase className="h-4 w-4" />
                <span>For Businesses (Advertise)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={howItWorksTab === 'earners'}
                onClick={() => setHowItWorksTab('earners')}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  howItWorksTab === 'earners'
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                    : 'text-gray-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Coins className="h-4 w-4" />
                <span>For Everyday Participants</span>
              </button>
            </div>
          </div>
        </div>

        {howItWorksTab === 'business' ? (
          <div className="space-y-10">
            {whatsappPositioning ? (
              /* 4 Responsive Step Cards with Commercial Photography */
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
                {[
                  {
                    step: "01",
                    title: "Choose Your Campaign",
                    desc: "Select WhatsApp Status, groups or channels, choose your target states, and specify campaign requirements.",
                    media: howItWorksImage,
                  },
                  {
                    step: "02",
                    title: "Our Team Promotes Your Business",
                    desc: "Managed promoters receive your flyer and approved text, sharing them directly with active local audiences.",
                    media: howItWorks2Image,
                  },
                  {
                    step: "03",
                    title: "We Verify Delivery",
                    desc: "Submitted campaign evidence and screenshot proof are audited according to our strict verification system.",
                    media: howItWorks3Image,
                  },
                  {
                    step: "04",
                    title: "Review Your Report",
                    desc: "Access verified view counts, screenshot evidence, and campaign analytics as customers message your business.",
                    media: howItWorks4Image,
                  }
                ].map((card, i) => (
                  <Card key={i} className="bg-[#1b1b20] border-white/[0.08] rounded-2xl overflow-hidden hover:border-[#e67e22]/45 transition-all duration-200 group flex flex-col shadow-sm hover:shadow-xl">
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#121215]">
                      <HomepageSectionImage
                        src={card.media.src}
                        fallbackSrc={card.media.fallbackSrc}
                        alt={card.media.alt}
                        width={960}
                        height={540}
                        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    </div>
                    <CardContent className="p-5 sm:p-6 space-y-2 flex-1 flex flex-col">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#f39c12] tabular-nums">
                        STEP {card.step}
                      </p>
                      <h3 className="text-base font-bold text-white group-hover:text-[#f39c12] transition-colors leading-snug">
                        {card.title}
                      </h3>
                      <p className="text-gray-400 text-xs sm:text-sm leading-relaxed">{card.desc}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="space-y-8">
                {howItWorksImage.isCustomPublished && (
                  <div className="max-w-4xl mx-auto rounded-2xl overflow-hidden border border-white/[0.1] bg-[#141416] shadow-xl">
                    <HomepageSectionImage
                      src={howItWorksImage.src}
                      fallbackSrc={howItWorksImage.fallbackSrc}
                      alt={howItWorksImage.alt}
                      width={1280}
                      height={720}
                      className="w-full aspect-[16/7] object-cover object-center"
                      loading="lazy"
                    />
                  </div>
                )}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
                {[
                  {
                    step: "01",
                    title: "Get Discovered",
                    desc: isEnabled('business_directory')
                      ? "Create your business profile in the directory with your logo, contact channels, WhatsApp link, and product catalog."
                      : "Create your verified business profile with your logo, direct WhatsApp contact link, and product catalog."
                  },
                  {
                    step: "02",
                    title: "Create & Promote",
                    desc: [
                      isEnabled('blog_creator') && "Craft marketing copy with AI Content Assistant",
                      isEnabled('banner_ads') && "launch Banner Ads",
                      isEnabled('credit_tasks') && "post promotional tasks",
                      "request managed promotion through the GGD Direct Team"
                    ].filter(Boolean).join(", or ") + "."
                  },
                  {
                    step: "03",
                    title: "Reach Customers",
                    desc: allowNonWhatsapp
                      ? "Participating people and local communities help extend your campaign visibility across supported channels."
                      : "The GGD Direct Team coordinates campaign distribution through WhatsApp and relevant communities where available."
                  },
                  {
                    step: "04",
                    title: "Grow",
                    desc: "Convert increased high-intent visibility into inquiries, customer orders, and long-term business growth."
                  },
                ].map((s, i) => (
                  <div key={i} className="text-left space-y-3 bg-[#1b1b20] border border-white/[0.08] rounded-2xl p-6 hover:border-[#e67e22]/45 transition-all shadow-sm">
                    <div className="text-3xl font-extrabold text-[#f39c12] tabular-nums">{s.step}</div>
                    <h3 className="text-base sm:text-lg font-bold text-white">{s.title}</h3>
                    <p className="text-gray-400 text-xs sm:text-sm leading-relaxed">{s.desc}</p>
                  </div>
                ))}
              </div>
              </div>
            )}

            {/* Business View CTA */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
              <Button
                type="button"
                onClick={onGetStarted}
                size="lg"
                className="w-full sm:w-auto min-h-[52px] bg-[#e67e22] hover:bg-[#d35400] text-white px-8 text-base font-bold shadow-lg shadow-[#e67e22]/25 rounded-2xl transition-all cursor-pointer"
              >
                {whatsappPositioning ? "Launch WhatsApp Campaign" : "Advertise Your Business"} <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </div>
          </div>
        ) : (
          /* Participation Guide: Community Credit Tasks + GGD Direct Team */
          <div className="space-y-10">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
              {[
                {
                  step: "01",
                  badge: "Get Started",
                  title: "Sign Up & Choose Your Channel",
                  desc: "Create an account to explore eligible community tasks or apply to join the GGD Direct Team partner network.",
                  icon: Users,
                },
                {
                  step: "02",
                  badge: "Tasks & Campaigns",
                  title: "Complete Tasks or Share Flyers",
                  desc: "Complete available tasks such as video views and link visits, or take part in approved paid campaigns by sharing business promotions through supported channels.",
                  icon: Share2,
                },
                {
                  step: "03",
                  badge: "Proof Review",
                  title: "Submit Screenshot Proof",
                  desc: "Submit the evidence requested for your activity or campaign. Reviews follow the instructions and approval requirements shown for that activity.",
                  icon: BadgeCheck,
                },
                {
                  step: "04",
                  badge: "Payouts & Rewards",
                  title: "Receive Approved Rewards",
                  desc: "Eligible campaign payments and GGG Credit options follow the approval, wallet and redemption rules displayed on the platform.",
                  icon: Coins,
                }
              ].map((item, idx) => {
                const StepIcon = item.icon;
                return (
                  <Card
                    key={idx}
                    className="bg-[#1b1b20] border-white/[0.08] rounded-2xl hover:border-emerald-500/45 transition-all duration-200 group flex flex-col shadow-sm"
                  >
                    <CardContent className="p-6 space-y-4 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-2xl font-extrabold text-emerald-400 tabular-nums">{item.step}</span>
                        <span className="text-[11px] font-semibold text-emerald-300">
                          {item.badge}
                        </span>
                      </div>
                      <div className="h-11 w-11 rounded-xl bg-emerald-500/12 text-emerald-400 flex items-center justify-center">
                        <StepIcon className="h-5 w-5" />
                      </div>
                      <div className="space-y-2 flex-1">
                        <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-gray-400 text-xs sm:text-sm leading-relaxed">
                          {item.desc}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Earners View Dual CTA */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
              <Button
                type="button"
                onClick={() => navigate('/syndicate-register')}
                size="lg"
                className="w-full sm:w-auto min-h-[52px] bg-emerald-600 hover:bg-emerald-700 text-white px-8 text-base font-bold shadow-lg shadow-emerald-600/20 rounded-2xl transition-all cursor-pointer"
              >
                Apply to Join Direct Team <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onGetStarted}
                size="lg"
                className="w-full sm:w-auto min-h-[52px] border-white/[0.15] text-gray-100 hover:bg-white/[0.08] hover:text-white px-7 text-base font-semibold rounded-2xl bg-white/[0.04] transition-all cursor-pointer"
              >
                <Coins className="mr-2 h-5 w-5 text-[#f39c12]" /> Start Credit Tasks
              </Button>
            </div>
          </div>
        )}
        </div>
      </section>

      {/* State Targeting & Managed Promoter Team Section */}
      {(
        <div id="targeting" className="container mx-auto px-4 sm:px-6 max-w-6xl py-14 sm:py-20 space-y-8 sm:space-y-10">
          {/* Card 1: State Targeting */}
          <div className="bg-[#18181e] border border-white/[0.09] rounded-3xl p-6 sm:p-10 overflow-hidden shadow-xl">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-4 text-left">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-purple-400">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Regional Reach across Nigeria</span>
                </p>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-white [text-wrap:balance]">
                  Connect With Local Audiences Across Nigeria
                </h3>
                <p className="text-gray-300 text-sm sm:text-base leading-relaxed">
                  Choose the Nigerian states and local markets that matter to your business. GGD is building a people-powered distribution network across Nigeria's 36 states and the Federal Capital Territory (FCT), with campaign reach depending on active local coverage. Campaign availability depends on active local coverage.
                </p>
                <ul className="space-y-2.5 text-sm text-gray-200 pt-1">
                  <li className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                    <span>Choose from campaign locations across the 36 states and FCT, subject to active local coverage</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                    <span>WhatsApp Status, groups and community connections</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                    <span>Make it easier for interested people to contact your business</span>
                  </li>
                </ul>
              </div>
              <div className="lg:col-span-6">
                <div className="rounded-2xl overflow-hidden border border-white/[0.1] shadow-lg bg-[#111114]">
                  <HomepageSectionImage
                    src={stateTargetingImage.src}
                    fallbackSrc={stateTargetingImage.fallbackSrc}
                    alt={stateTargetingImage.alt}
                    width={1200}
                    height={675}
                    className="w-full h-[240px] sm:h-[320px] object-cover object-center"
                    loading="lazy"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Managed Promoter Team */}
          {whatsappPositioning && (
          <div className="bg-[#171c19] border border-white/[0.09] rounded-3xl p-6 sm:p-10 overflow-hidden shadow-xl">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 order-2 lg:order-1">
                <div className="rounded-2xl overflow-hidden border border-white/[0.1] shadow-lg bg-[#111114]">
                  <HomepageSectionImage
                    src={promoterNetworkImage.src}
                    fallbackSrc={promoterNetworkImage.fallbackSrc}
                    alt={promoterNetworkImage.alt}
                    width={1200}
                    height={675}
                    className="w-full h-[240px] sm:h-[320px] object-cover object-center"
                    loading="lazy"
                  />
                </div>
              </div>
              <div className="lg:col-span-6 space-y-4 text-left order-1 lg:order-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-emerald-400">
                  <Users className="h-3.5 w-3.5" />
                  <span>Managed Promoter Network</span>
                </p>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-white [text-wrap:balance]">
                  Vetted & Managed Promoter Team
                </h3>
                <p className="text-gray-300 text-sm sm:text-base leading-relaxed">
                  Our network consists of active, verified Nigerian promoters who are vetted and managed. They post your promotional graphics and approved copy to genuine WhatsApp contacts.
                </p>
                <ul className="space-y-2.5 text-sm text-gray-200 pt-1">
                  <li className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                    <span>Vetted promoters with authentic local status viewers</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                    <span>Strict anti-fraud review of every screenshot submission</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                    <span>Audited proof report provided upon campaign completion</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
          )}
        </div>
      )}

      {/* Marketing Apps Marketplace */}
      {!whatsappPositioning && isEnabled('marketing_apps_marketplace') && (
        <section id="marketing-apps" className="py-14 sm:py-20 bg-[#141418] border-y border-white/[0.07]">
          <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
            <MarketingAppsMarketplace
              pagePlacement="landing"
              onRequireAuth={onGetStarted}
              title="Official Growth & Marketing Apps"
              subtitle="Admin-curated commercial applications and marketing solutions to accelerate enterprise growth on GGD"
            />
          </div>
        </section>
      )}

      {/* For Businesses Section */}
      {!whatsappPositioning && (
        <div id="business" className="container mx-auto px-4 sm:px-6 max-w-6xl py-14 sm:py-20">
          <Card className="bg-[#161a24] border-blue-500/20 rounded-3xl max-w-5xl mx-auto overflow-hidden shadow-xl">
            <CardContent className="p-6 sm:p-10 md:p-12 space-y-8 relative">
              <div className="text-center space-y-3">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-blue-400">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>For Growing Businesses</span>
                </p>
                <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white [text-wrap:balance]">
                  Your Business Deserves to Be Seen
                </h2>
                <p className="text-gray-300 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
                  Create a business presence, showcase what you offer and choose from GGD advertising and promotional channels to reach relevant audiences.
                </p>
              </div>

              <div className="mx-auto w-full max-w-lg">
                <div className="rounded-2xl overflow-hidden border border-white/[0.12] bg-[#111520] shadow-xl">
                  <HomepageSectionImage
                    src={forBusinessesImage.src}
                    fallbackSrc={forBusinessesImage.fallbackSrc}
                    alt={forBusinessesImage.alt}
                    loading="lazy"
                    width={1024}
                    height={768}
                    className="w-full aspect-[4/3] object-cover hover:scale-[1.02] transition-transform duration-500"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-1">
                {[
                  ...(isEnabled('business_directory') ? [{
                    icon: Building2,
                    title: "Establish Your Presence",
                    desc: "Create a verified profile in the Business Directory with contact info, WhatsApp link, location, and brand description."
                  }] : [{
                    icon: Building2,
                    title: "Establish Your Presence",
                    desc: "Create your verified merchant profile with direct WhatsApp contact info, location, and brand description."
                  }]),
                  {
                    icon: Store,
                    title: "Showcase What You Sell",
                    desc: "Display products, services, pricing, and key features directly on your storefront so visitors can inquire easily."
                  },
                  {
                    icon: Megaphone,
                    title: "Reach Targeted Customers",
                    desc: "Amplify your message through " + [
                      isEnabled('banner_ads') && "commercial Banner Ads",
                      isEnabled('credit_tasks') && "community credit tasks",
                      "GGD Direct Team managed campaigns"
                    ].filter(Boolean).join(", ") + "."
                  },
                  {
                    icon: TrendingUp,
                    title: "Track Performance & Grow",
                    desc: "Monitor impressions, clicks, CTR, and customer engagement to continuously turn visibility into real business growth."
                  },
                ].map((item, i) => (
                  <div key={i} className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-5 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                        <item.icon className="h-4 w-4" />
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-white">{item.title}</h3>
                    </div>
                    <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>

              <div className="text-center pt-2">
                <Button onClick={onGetStarted} size="lg" className="w-full sm:w-auto min-h-[52px] bg-blue-600 hover:bg-blue-700 text-white px-8 text-base font-bold rounded-2xl shadow-lg shadow-blue-600/20 transition-all cursor-pointer">
                  Start Your Business Presence <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Promote & Earn Section */}
      {!whatsappPositioning && (
        <div id="promote-earn" className="container mx-auto px-4 sm:px-6 max-w-6xl py-14 sm:py-20">
          <div className="text-center mb-10 sm:mb-12 space-y-2.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#f39c12]">
              <Coins className="h-3.5 w-3.5" />
              <span>{isEnabled('credit_tasks') ? 'Two Distinct Channels' : 'GGD Direct Team'}</span>
            </p>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white [text-wrap:balance]">Your Influence Has Value</h2>
            <p className="text-gray-300 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
              {isEnabled('credit_tasks')
                ? 'Everyday people can participate through available community tasks or apply for verified paid promotional campaigns. Each pathway has its own requirements and rewards.'
                : 'Work with the GGD Direct Team to coordinate promotion through the supported channels and communities for your campaign.'}
            </p>
          </div>

          {forPeopleImage.isCustomPublished && (
            <div className="max-w-5xl mx-auto mb-8 rounded-2xl overflow-hidden border border-emerald-500/30 bg-[#141416] shadow-xl">
              <HomepageSectionImage
                src={forPeopleImage.src}
                fallbackSrc={forPeopleImage.fallbackSrc}
                alt={forPeopleImage.alt}
                width={1280}
                height={720}
                loading="lazy"
                className="w-full aspect-[16/7] object-cover object-center"
              />
            </div>
          )}

          <div className={`gap-6 ${isEnabled('credit_tasks') ? 'grid md:grid-cols-2 max-w-5xl mx-auto' : 'max-w-2xl mx-auto flex justify-center'}`}>
            {/* Credit Tasks Card */}
            {isEnabled('credit_tasks') && (
              <Card className="bg-[#151c17] border-emerald-500/25 rounded-3xl overflow-hidden flex flex-col shadow-lg">
                <CardContent className="p-6 sm:p-8 space-y-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold uppercase tracking-wider text-emerald-400">
                      Community Economy
                    </span>
                    <span className="text-gray-400">Earn &amp; Spend</span>
                  </div>

                  <div className="space-y-2.5">
                    <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                      <Share2 className="h-6 w-6" />
                    </div>
                    <h3 className="text-xl font-extrabold text-white">Credit Tasks</h3>
                    <p className="text-sm text-gray-300 leading-relaxed">
                      Take part in available engagement tasks such as watching videos, sharing promotional content and visiting links to earn GGG Credits when requirements are met.
                    </p>
                  </div>

                  <div className="space-y-2.5 bg-black/25 rounded-2xl p-4 sm:p-5 border border-white/[0.06] text-xs sm:text-sm text-gray-300">
                    <p className="font-semibold text-emerald-400">How the Credit Economy Works:</p>
                    <ul className="space-y-1.5 list-disc list-inside text-gray-300">
                      <li>Accumulate <strong className="text-white">GGG Credits</strong> for every verified task you complete.</li>
                      <li>Redeem credits for <strong className="text-white">airtime, ECO network rewards, or convert to cash balance</strong>.</li>
                      <li>Re-invest your credits to <strong className="text-white">promote your own products, channels, and offers</strong> across the network for free.</li>
                    </ul>
                  </div>

                  <div className="pt-2 mt-auto">
                    <Button onClick={onGetStarted} className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl cursor-pointer">
                      Explore Credit Tasks <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Direct Team Card */}
            <Card className="bg-[#1a1520] border-purple-500/25 rounded-3xl overflow-hidden flex flex-col w-full shadow-lg">
              <CardContent className="p-6 sm:p-8 space-y-5 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold uppercase tracking-wider text-purple-300">
                    GGD Direct Team
                  </span>
                  <span className="text-gray-400">Real Paid Rewards</span>
                </div>

                <div className="space-y-2.5">
                  <div className="h-12 w-12 rounded-2xl bg-purple-500/15 text-purple-400 flex items-center justify-center">
                    <Users className="h-6 w-6" />
                  </div>
                  <h3 className="text-xl font-extrabold text-white">Direct Team Partners</h3>
                  <p className="text-sm text-gray-300 leading-relaxed">
                    {allowNonWhatsapp
                      ? 'The GGD Direct Team coordinates eligible paid campaigns through the channels supported for each campaign, with delivery evidence submitted as required.'
                      : 'The GGD Direct Team coordinates eligible WhatsApp and community campaigns, with delivery evidence submitted as required.'}
                  </p>
                </div>

                <div className="space-y-2.5 bg-black/25 rounded-2xl p-4 sm:p-5 border border-white/[0.06] text-xs sm:text-sm text-gray-300">
                  <p className="font-semibold text-purple-300">How Direct Team Promotion Works:</p>
                  <ul className="space-y-1.5 list-disc list-inside text-gray-300">
                    <li>Businesses create campaigns to reach <strong className="text-white">selected audiences</strong> through supported promotional channels.</li>
                    <li>Direct Team partners carry out assigned promotional activities and submit <strong className="text-white">required delivery evidence</strong>.</li>
                    <li>Eligible campaign payments are tracked separately from GGG Credits in the applicable earnings balance.</li>
                  </ul>
                </div>

                <div className="pt-2 mt-auto">
                  <Button onClick={() => navigate('/syndicate-register')} className="w-full min-h-[48px] bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold rounded-2xl cursor-pointer">
                    Apply to Join Direct Team <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* AI Content Section */}
      {!whatsappPositioning && isEnabled('blog_creator') && (
        <div id="content-ai" className="container mx-auto px-4 sm:px-6 max-w-6xl py-14 sm:py-20">
          <Card className="bg-[#181521] border-purple-500/25 rounded-3xl max-w-5xl mx-auto overflow-hidden shadow-xl">
            <CardContent className="p-6 sm:p-10 md:p-12 space-y-6 relative">
              <div className="text-center space-y-3">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-purple-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Marketing &amp; Content Tool</span>
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white [text-wrap:balance]">
                  AI Content Assistant — Marketing &amp; Content Creation
                </h2>
                <p className="text-gray-300 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
                  AI Content Assistant is a marketing and content creation tool inside GGD Ad Network. Turn business ideas into compelling articles, social posts, promotional ads, and sales copy in seconds.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3.5 pt-2">
                {[
                  { step: "1. Generate", desc: "Draft high-converting articles and promo copy tailored to your business." },
                  { step: "2. Edit & Save", desc: "Refine content in the editor and save to your private drafts library." },
                  { step: "3. Publish", desc: "Publish content to build organic search and platform discoverability." },
                  { step: "4. Promote", desc: "Connect content with Banner Ads or GGD Direct Team managed campaigns." },
                ].map((item, i) => (
                  <div key={i} className="bg-black/25 border border-white/[0.07] rounded-2xl p-4 sm:p-5 text-left sm:text-center space-y-1.5">
                    <h4 className="text-xs sm:text-sm font-bold text-purple-300">{item.step}</h4>
                    <p className="text-xs text-gray-400 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>

              <div className="text-center space-y-3 pt-2">
                <p className="text-xs sm:text-sm text-gray-400">
                  Content AI is one of several marketing tools within GGD designed to power your business growth.
                </p>
                <Button onClick={onGetStarted} size="lg" className="w-full sm:w-auto min-h-[48px] bg-gradient-to-r from-purple-500 to-pink-600 hover:from-purple-600 hover:to-pink-700 text-white px-8 text-sm font-bold rounded-2xl shadow-lg transition-all cursor-pointer">
                  Explore Marketing Tools <ArrowRight className="ml-2 w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Enhanced Homepage Video Section */}
      <section className="py-14 sm:py-20 border-t border-white/[0.07] bg-[#131317]">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="max-w-3xl mx-auto text-center space-y-3 mb-8 sm:mb-10 animate-fade-in">
            <p className="uppercase tracking-[0.16em] text-[#e67e22] text-xs font-bold">
              PLATFORM IN ACTION
            </p>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white leading-tight [text-wrap:balance]">
              See How Businesses Get Seen and People Take Part on GGD
            </h2>
            <p className="text-sm sm:text-base text-gray-300 max-w-2xl mx-auto leading-relaxed">
              Discover how businesses can promote their offers to local audiences and how everyday people can participate in available tasks and promotional opportunities.
            </p>
          </div>
          <div className="max-w-3xl mx-auto relative">
            <div className="relative rounded-2xl overflow-hidden border border-[#e67e22]/35 shadow-2xl bg-[#141416]">
              <YouTubeEmbed section="homepage" />
            </div>
          </div>
        </div>
      </section>

      {/* Reusable Accordion-Style FAQ Section */}
      <AdNetworkFAQ
        id="faq"
        variant="dark"
        whatsappPositioning={whatsappPositioning}
        onGetStarted={onGetStarted}
        onContactSupport={() => {
          if (waGroupLink) {
            window.open(waGroupLink, '_blank');
          } else {
            window.open('https://wa.me/2347043537401?text=' + encodeURIComponent('Hello GGD Ad Network Support, I have a question about the platform.'), '_blank');
          }
        }}
      />

      {/* Contact & Office Location Section */}
      <div id="contact-info" className="container mx-auto px-4 sm:px-6 max-w-6xl py-12 sm:py-16">
        <div className="bg-[#18181d] border border-white/[0.08] rounded-3xl p-6 sm:p-10 max-w-5xl mx-auto shadow-xl space-y-7">
          <div className="text-center space-y-2.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#f39c12]">
              <Building2 className="h-3.5 w-3.5" />
              <span>Head Office &amp; Contact Details</span>
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">Get in Touch with GGD</h2>
            <p className="text-gray-300 text-sm max-w-md mx-auto leading-relaxed">
              Visit our office, email us, or reach out directly on phone or WhatsApp.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            {/* Address */}
            <div className="bg-[#121216] border border-white/[0.07] rounded-2xl p-5 sm:p-6 text-center space-y-3 hover:border-[#e67e22]/40 transition-colors">
              <div className="p-3 bg-[#e67e22]/15 text-[#f39c12] rounded-xl w-fit mx-auto">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-gray-400 tracking-wider">Office Address</p>
                <p className="text-sm font-semibold text-white mt-1.5 leading-snug">
                  23a Adebayo Doherty Rd, Lekki Phase 1, Lagos
                </p>
              </div>
            </div>

            {/* Email */}
            <a
              href="mailto:goodgiftdigital@gmail.com"
              className="bg-[#121216] border border-white/[0.07] rounded-2xl p-5 sm:p-6 text-center space-y-3 hover:border-[#e67e22]/40 transition-colors group cursor-pointer block"
            >
              <div className="p-3 bg-blue-500/15 text-blue-400 rounded-xl w-fit mx-auto">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-gray-400 tracking-wider">Email Us</p>
                <p className="text-sm font-semibold text-white mt-1.5 group-hover:text-[#f39c12] transition-colors break-all">
                  goodgiftdigital@gmail.com
                </p>
              </div>
            </a>

            {/* Phone / WhatsApp */}
            <a
              href="tel:07043537401"
              className="bg-[#121216] border border-white/[0.07] rounded-2xl p-5 sm:p-6 text-center space-y-3 hover:border-[#e67e22]/40 transition-colors group cursor-pointer block"
            >
              <div className="p-3 bg-emerald-500/15 text-emerald-400 rounded-xl w-fit mx-auto">
                <Phone className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-gray-400 tracking-wider">Phone / WhatsApp</p>
                <p className="text-sm font-semibold text-white mt-1.5 group-hover:text-emerald-400 transition-colors tabular-nums">
                  07043537401
                </p>
              </div>
            </a>
          </div>
        </div>
      </div>

      {/* Closing CTA Banner */}
      <div id="contact" className="container mx-auto px-4 sm:px-6 max-w-6xl pb-14 pt-4">
        <div className="relative rounded-3xl overflow-hidden border border-[#e67e22]/35 shadow-2xl">
          {/* Background Commercial Photography */}
          <div className="absolute inset-0 z-0">
            <HomepageSectionImage
              src={finalCtaImage.src}
              fallbackSrc={finalCtaImage.fallbackSrc}
              alt={finalCtaImage.alt}
              width={1600}
              height={680}
              className="w-full h-full object-cover object-center"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/85 to-black/75" />
          </div>

          <div className="relative z-10 px-6 py-10 sm:p-12 md:p-16 text-center max-w-3xl mx-auto space-y-6">
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-extrabold text-white leading-tight [text-wrap:balance]">
              {whatsappPositioning ? "Ready to Get Customers Messaging You?" : "Ready to Grow Your Business?"}
            </h2>
            <p className="text-gray-200 text-sm sm:text-base md:text-lg leading-relaxed">
              {whatsappPositioning
                ? "Pick your target state, set your campaign budget, and our managed promoter team will handle the posting."
                : "Connect with a network that helps businesses reach people and gives everyday influence room to count. Everyone Has Influence. Every Business Deserves Visibility. Every Connection Counts."}
            </p>
            <div className="flex flex-col sm:flex-row gap-3.5 justify-center pt-2">
              <Button onClick={onGetStarted} size="lg" className="w-full sm:w-auto min-h-[52px] bg-[#e67e22] hover:bg-[#d35400] text-white px-8 text-base sm:text-lg font-bold rounded-2xl shadow-xl transition-all cursor-pointer">
                {whatsappPositioning ? "Start My Campaign" : "Start Free"} <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
              <Button size="lg" variant="outline" onClick={() => window.open('https://wa.me/2347043537401?text=' + encodeURIComponent('Hello GGD Ad Network Support, I would like to inquire about advertising on GGD.'), '_blank')}
                className="w-full sm:w-auto min-h-[52px] border-white/35 text-white hover:bg-white/10 px-8 text-base sm:text-lg font-semibold rounded-2xl bg-black/45 backdrop-blur-md cursor-pointer">
                <MessageCircle className="mr-2 h-5 w-5 text-emerald-400" /> WhatsApp Direct Care
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] py-10 sm:py-12 bg-[#0d0d10]">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-6">
          <div className="grid sm:grid-cols-3 gap-6 text-center sm:text-left border-b border-white/[0.07] pb-7">
            <div className="space-y-2">
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <img src={ggdLogo} alt="GGD Ad Network" className="h-6 w-6 rounded-lg opacity-95" />
                <span className="font-bold text-white">GGD Ad Network</span>
              </div>
              <p className="text-xs text-gray-400 leading-relaxed">
                A Nigerian local advertising network powered by people, connections and trust. Helping businesses reach local audiences across 36 states and the FCT, subject to active campaign coverage.
              </p>
            </div>

            <div className="space-y-1.5 text-xs text-gray-400">
              <p className="font-bold text-gray-200 uppercase tracking-wider text-[11px] mb-2">Office Address</p>
              <p className="flex items-center justify-center sm:justify-start gap-1.5 text-gray-300">
                <MapPin className="h-3.5 w-3.5 text-[#e67e22] shrink-0" />
                23a Adebayo Doherty Rd, Lekki Phase 1, Lagos
              </p>
            </div>

            <div className="space-y-1.5 text-xs text-gray-400">
              <p className="font-bold text-gray-200 uppercase tracking-wider text-[11px] mb-2">Direct Contact</p>
              <p className="flex items-center justify-center sm:justify-start gap-1.5 text-gray-300">
                <Mail className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <a href="mailto:goodgiftdigital@gmail.com" className="hover:text-white transition-colors">
                  goodgiftdigital@gmail.com
                </a>
              </p>
              <p className="flex items-center justify-center sm:justify-start gap-1.5 text-gray-300">
                <Phone className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <a href="tel:07043537401" className="hover:text-white transition-colors tabular-nums">
                  07043537401
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-400">
            <p>© {new Date().getFullYear()} GGD Ad Network. All rights reserved.</p>
            <p>Powered by <span className="text-[#f39c12] font-semibold">Goodgift Digital</span></p>
            <button
              type="button"
              onClick={() => navigate('/syndicate-register')}
              className="text-xs text-[#f39c12] hover:text-white hover:underline font-medium transition-colors cursor-pointer"
            >
              Apply to Join Direct Team
            </button>
          </div>
        </div>
      </footer>

      {/* Public Landing Page Draggable WhatsApp Support Bubble */}
      <AdminChatWidget />
    </div>
  );
};

export default LandingPage;