import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  ArrowLeft, MapPin, Award, CheckCircle, Loader2, Briefcase, Users, Phone, Globe,
  MessageCircle, Star, Sparkles, Store, Facebook, Instagram, Send, ExternalLink, Crown, Eye,
  ShoppingBag, Share2, Mail, Play, Menu, X, Home, Info, ShieldCheck, ChevronRight,
  Clock, PackageCheck, Megaphone, ShieldAlert, Settings2
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { getCurrentUser } from '@/services/authService';
import ggdLogo from '@/assets/ggd-logo.png';
import AdDisplayPreview from '@/components/AdDisplayPreview';
import { toast } from '@/hooks/use-toast';
import { getWebsiteTemplate, DEFAULT_TEMPLATE_ID } from '@/utils/websiteTemplates';
import { getEffectiveBusinessDescription } from '@/utils/industryData';
import { CallButton } from '@/components/call/CallButton';
import MetaTags from '@/components/MetaTags';
import { BusinessVerificationBadge } from '@/components/business/BusinessVerificationBadge';
import { getUserVerificationRecord, subscribeToUserVerification } from '@/services/businessVerificationEngine';
import { VerificationSubmissionRecord } from '@/types/verification';
import { BusinessReviewsSection } from '@/components/business/BusinessReviewsSection';
import { AdminUserStorefrontModal } from '@/components/admin/AdminUserStorefrontModal';
import { FavoriteButton } from '@/components/favorites/FavoriteButton';
import { WhatsAppCheckoutModal } from '@/components/orders/WhatsAppCheckoutModal';
import { normalizePhone, buildWhatsAppLink, buildWhatsAppOrderLink } from '@/lib/whatsapp';
import { 
  subscribeToBusinessReviews, 
  BusinessReview, 
  ReviewStats, 
  calculateReviewStats 
} from '@/services/businessReviewService';
import { usePresence } from '@/contexts/PresenceContext';
import { OnlineStatusPill } from '@/components/presence/OnlineStatusBadge';

const UserProfilePublicPage: React.FC = () => {
  const { id, slug } = useParams<{ id?: string; slug?: string }>();
  const navigate = useNavigate();
  const { isUserOnline } = usePresence();
  const [profile, setProfile] = useState<any>(null);
  const [syndicate, setSyndicate] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [category, setCategory] = useState<any>(null);
  const [listings, setListings] = useState<any[]>([]);
  const [listingFilter, setListingFilter] = useState<'all' | 'products' | 'services'>('all');
  const [sitesEnabled, setSitesEnabled] = useState(true);
  const [premiumTier, setPremiumTier] = useState<number>(0);
  const [verificationRecord, setVerificationRecord] = useState<VerificationSubmissionRecord | null>(null);
  const [reviews, setReviews] = useState<BusinessReview[]>([]);
  const [reviewStats, setReviewStats] = useState<ReviewStats>(calculateReviewStats([]));
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<'overview' | 'catalog' | 'about' | 'contact' | 'socials' | 'trust' | 'reviews'>('overview');
  const [templateKey, setTemplateKey] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [storefrontManagerOpen, setStorefrontManagerOpen] = useState(false);
  const [checkoutProduct, setCheckoutProduct] = useState<any | null>(null);

  const activeTemplate = getWebsiteTemplate(templateKey);

  const scrollToSection = (sectionId: 'overview' | 'catalog' | 'about' | 'contact' | 'socials' | 'trust' | 'reviews') => {
    setActiveSection(sectionId);
    setSidebarOpen(false);
    const element = document.getElementById(sectionId);
    if (element) {
      const yOffset = -80;
      const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  const handleChatDirect = (item?: any) => {
    if (!profile?.user_id) return;
    if (!currentUser) {
      toast({
        title: "Sign in required",
        description: "Please sign in or create an account to chat directly with this business on GGD.",
      });
      navigate('/?auth=signin');
      return;
    }

    let url = `/?tab=inbox&chatWith=${profile.user_id}`;
    if (item) {
      const type = item.listing_type || 'product';
      const title = encodeURIComponent(item.title || '');
      const price = item.price ? encodeURIComponent(String(item.price)) : '';
      const id = item.id ? encodeURIComponent(item.id) : '';
      const image = item.image_url ? encodeURIComponent(item.image_url) : '';
      url += `&tagType=${type}&tagTitle=${title}&tagPrice=${price}&tagId=${id}&tagImage=${image}`;
    }
    navigate(url);
  };

  useEffect(() => {
    const handleTemplateUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string; templateKey?: string }>).detail;
      if (detail?.templateKey && (!detail.userId || detail.userId === profile?.user_id)) {
        setTemplateKey(detail.templateKey);
      }
    };
    window.addEventListener('ggd_storefront_template_updated', handleTemplateUpdated);
    return () => window.removeEventListener('ggd_storefront_template_updated', handleTemplateUpdated);
  }, [profile?.user_id]);

  useEffect(() => {
    (async () => {
      let u: any = await getCurrentUser();
      if (!u) {
        const { data } = await supabase.auth.getUser();
        u = data.user;
      }
      setCurrentUser(u);
      if (u?.id) {
        const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', u.id).eq('role', 'admin').maybeSingle();
        setIsAdmin(!!roleData);
      }
    })();
  }, []);

  useEffect(() => {
    if (!id && !slug) return;
    let unsubscribeVerif: (() => void) | undefined;
    let unsubscribeReviews: (() => void) | undefined;
    let rtChannel: any = null;
    let handleGlobalVerifEvent: ((e: any) => void) | undefined;

    (async () => {
      let resolvedId = id;

      if (!resolvedId && slug) {
        // 1. Try profiles business_slug
        const { data: bySlug } = await supabase
          .from('profiles').select('user_id').eq('business_slug', slug).maybeSingle();
        if (bySlug?.user_id) {
          resolvedId = bySlug.user_id;
        } else {
          // 2. Try profiles user_id directly or referral_code
          const { data: byUid } = await supabase
            .from('profiles').select('user_id').or(`user_id.eq.${slug},referral_code.eq.${slug}`).maybeSingle();
          if (byUid?.user_id) {
            resolvedId = byUid.user_id;
          } else {
            // 3. Try business_profiles id
            const { data: bpById } = await (supabase.from('business_profiles') as any)
              .select('user_id').eq('id', slug).maybeSingle();
            if (bpById?.user_id) {
              resolvedId = bpById.user_id;
            }
          }
        }
      } else if (resolvedId) {
        // If id was provided, check if it's actually a business_profile id
        const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resolvedId);
        if (uuidLike) {
          const { data: byProf } = await supabase
            .from('profiles').select('user_id').eq('user_id', resolvedId).maybeSingle();
          if (!byProf) {
            const { data: bpById } = await (supabase.from('business_profiles') as any)
              .select('user_id').eq('id', resolvedId).maybeSingle();
            if (bpById?.user_id) {
              resolvedId = bpById.user_id;
            }
          }
        }
      }

      if (!resolvedId) {
        setLoading(false);
        return;
      }

      // Real-time verification subscription
      unsubscribeVerif = subscribeToUserVerification(resolvedId, (rec) => {
        setVerificationRecord(rec);
        if (rec) {
          const isAppr = rec.status === 'VERIFIED' && rec.verified_badge_granted === true;
          setProfile((prev: any) => prev ? { ...prev, is_verified: isAppr, verification_status: rec.status } : prev);
          setBusiness((prev: any) => prev ? { ...prev, is_verified: isAppr, verification_status: rec.status } : prev);
        }
      });

      // Real-time reviews subscription
      unsubscribeReviews = subscribeToBusinessReviews(resolvedId, (revs, stats) => {
        setReviews(revs);
        setReviewStats(stats);
      });

      // Real-time Supabase profile changes listener
      rtChannel = supabase
        .channel(`profile_rt_${resolvedId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `user_id=eq.${resolvedId}` }, (payload: any) => {
          if (payload.new) {
            setProfile((prev: any) => ({ ...prev, ...payload.new }));
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'business_profiles', filter: `user_id=eq.${resolvedId}` }, (payload: any) => {
          if (payload.new) {
            setBusiness((prev: any) => ({ ...prev, ...payload.new }));
            setProfile((prev: any) => prev ? { ...prev, is_verified: payload.new.is_verified } : prev);
          }
        })
        .subscribe();

      handleGlobalVerifEvent = (e: any) => {
        const detail = e.detail;
        if (detail && (detail.userId === resolvedId || (business?.id && detail.businessProfileId === business.id))) {
          const isV = Boolean(detail.isVerified);
          setProfile((prev: any) => prev ? { ...prev, is_verified: isV, verification_status: detail.status || (isV ? 'VERIFIED' : 'UNVERIFIED') } : prev);
          setBusiness((prev: any) => prev ? { ...prev, is_verified: isV, verification_status: detail.status || (isV ? 'VERIFIED' : 'UNVERIFIED') } : prev);
          if (detail.record) {
            setVerificationRecord(detail.record);
          }
        }
      };
      window.addEventListener('ggd_verification_updated', handleGlobalVerifEvent);

      const [p, s, b, toggle, roleRow, defaultTplRes, userTplRes, verifRecord] = await Promise.all([
        supabase.from('profiles').select('user_id, display_name, business_name, avatar_url, business_logo_url, business_description, business_category, business_location, business_phone, business_website, business_slug, created_at, is_verified, verification_status').eq('user_id', resolvedId).maybeSingle(),
        supabase.from('syndicate_profiles').select('*').eq('user_id', resolvedId).maybeSingle(),
        (supabase.from('business_profiles') as any).select('*').eq('user_id', resolvedId).maybeSingle(),
        supabase.from('feature_toggles').select('is_enabled').eq('feature_key', 'business_sites').maybeSingle(),
        (supabase.from('user_roles') as any).select('premium_tier, premium_expires_at').eq('user_id', resolvedId).eq('role', 'premium').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'default_business_website_template').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', `biz_template_${resolvedId}`).maybeSingle(),
        getUserVerificationRecord(resolvedId),
      ]);

      // Fallback: If user profile not found, synthesize from business_profiles or create standard profile
      const effectiveProfile = p.data || (b.data ? {
        user_id: resolvedId,
        display_name: b.data.business_name || 'GGD Member',
        business_name: b.data.business_name || 'GGD Member',
        avatar_url: b.data.logo_url,
        business_logo_url: b.data.logo_url,
        business_description: b.data.description,
        business_category: b.data.category_name,
        business_location: b.data.address,
        business_phone: b.data.phone_number,
        business_website: b.data.website_link,
        business_slug: b.data.slug || slug,
        created_at: b.data.created_at || new Date().toISOString(),
        is_verified: b.data.is_verified || false,
        verification_status: b.data.is_verified ? 'VERIFIED' : 'UNVERIFIED'
      } : {
        user_id: resolvedId,
        display_name: `GGD Member`,
        business_name: null,
        avatar_url: null,
        business_logo_url: null,
        business_description: 'Active GGD Ad Network community member.',
        business_category: null,
        business_location: null,
        business_phone: '',
        business_website: '',
        business_slug: null,
        created_at: new Date().toISOString(),
        is_verified: false,
        verification_status: 'UNVERIFIED'
      });

      setProfile(effectiveProfile);
      setSyndicate(s.data);
      setBusiness(b.data);
      if (verifRecord) setVerificationRecord(verifRecord);
      setSitesEnabled(toggle.data?.is_enabled !== false);
      const tier = (roleRow as any)?.data?.premium_tier ?? 0;
      const exp = (roleRow as any)?.data?.premium_expires_at;
      const active = !exp || new Date(exp) > new Date();
      setPremiumTier(active ? Number(tier) || 0 : 0);

      // Determine template: URL query override > user-specific template > network default > fallback
      const urlParams = new URLSearchParams(window.location.search);
      const previewTpl = urlParams.get('template');
      const resolvedTpl = previewTpl || userTplRes.data?.value || defaultTplRes.data?.value || DEFAULT_TEMPLATE_ID;
      setTemplateKey(resolvedTpl);

      if (b.data?.category_id) {
        const { data: cat } = await (supabase.from('business_categories') as any).select('*').eq('id', b.data.category_id).single();
        setCategory(cat);
      }
      if (b.data?.id || resolvedId) {
        let query = (supabase.from('business_listings') as any).select('*');
        if (b.data?.id && resolvedId) {
          query = query.or(`business_profile_id.eq.${b.data.id},user_id.eq.${resolvedId}`);
        } else if (b.data?.id) {
          query = query.eq('business_profile_id', b.data.id);
        } else {
          query = query.eq('user_id', resolvedId);
        }
        const { data: L } = await query
          .eq('is_active', true)
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false });
        setListings(L || []);
      }
      setLoading(false);
    })();

    return () => {
      if (unsubscribeVerif) unsubscribeVerif();
      if (unsubscribeReviews) unsubscribeReviews();
      if (rtChannel) supabase.removeChannel(rtChannel);
      if (handleGlobalVerifEvent) window.removeEventListener('ggd_verification_updated', handleGlobalVerifEvent);
    };
  }, [id, slug]);

  const share = async () => {
    const url = window.location.href;
    const title = business?.business_name || profile?.business_name || profile?.display_name || 'Official Website';
    try {
      if ((navigator as any).share) await (navigator as any).share({ title, url });
      else { await navigator.clipboard.writeText(url); toast({ title: 'Website link copied to clipboard!' }); }
    } catch {}
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-800">
      <div className="text-center space-y-3">
        <Loader2 className="h-10 w-10 animate-spin text-orange-500 mx-auto" />
        <p className="text-sm font-semibold text-slate-500">Loading public profile...</p>
      </div>
    </div>
  );

  if (!profile) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 text-slate-800 p-4">
      <Store className="h-12 w-12 text-slate-400" />
      <p className="text-slate-600 text-center font-medium">Business storefront or user profile not found.</p>
      <Button onClick={() => navigate('/')} className="bg-orange-600 hover:bg-orange-700 text-white font-bold gap-2">
        <ArrowLeft className="h-4 w-4" /> Return to GGD Home
      </Button>
    </div>
  );

  const isBusinessAccount = Boolean(
    business ||
    (profile.business_name && profile.business_name.trim() && profile.business_name !== 'GGD Network Member')
  );
  const name = isBusinessAccount
    ? (business?.business_name || profile.business_name || profile.display_name || 'GGD Business')
    : (profile.display_name || 'GGD Member');
  const initials = name.slice(0, 2).toUpperCase();
  const logoImage = isBusinessAccount
    ? (business?.logo_url || profile.business_logo_url || profile.avatar_url)
    : profile.avatar_url;
  const heroBanner = isBusinessAccount ? (business?.hero_image_url || logoImage) : logoImage;
  const rawDescription = isBusinessAccount ? (business?.description || profile.business_description) : profile.business_description;
  const phone = isBusinessAccount ? (business?.phone_number || profile.business_phone) : '';
  const website = isBusinessAccount ? (business?.website_link || profile.business_website) : '';
  const address = isBusinessAccount ? (business?.address || profile.business_location) : '';
  const catName = isBusinessAccount ? (category?.name || profile.business_category) : 'Individual Creator';
  const description = isBusinessAccount
    ? getEffectiveBusinessDescription(rawDescription, name, catName)
    : (rawDescription || `${name} is an active member and task creator on GGD Ad Network.`);
  const waPhone = normalizePhone(phone);
  const brandedWa = waPhone ? buildWhatsAppLink(waPhone, { message: `Hello ${name}, I saw your official website on GGD Ad Network and would like to inquire about your offers.` }) : null;

  const isVerified = Boolean(
    business?.is_verified === true ||
    profile?.is_verified === true ||
    (verificationRecord && verificationRecord.status === 'VERIFIED' && verificationRecord.verified_badge_granted === true)
  );

  const socials = [
    { key: 'whatsapp', href: business?.whatsapp_link || brandedWa, icon: MessageCircle, label: 'WhatsApp', color: 'bg-green-500 hover:bg-green-600' },
    { key: 'whatsapp_group', href: business?.whatsapp_group_link, icon: Users, label: 'WA Community', color: 'bg-green-600 hover:bg-green-700' },
    { key: 'website', href: website, icon: Globe, label: 'Official Website', color: 'bg-blue-600 hover:bg-blue-700' },
    { key: 'facebook', href: business?.facebook_url, icon: Facebook, label: 'Facebook', color: 'bg-blue-700 hover:bg-blue-800' },
    { key: 'instagram', href: business?.instagram_url, icon: Instagram, label: 'Instagram', color: 'bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500' },
    { key: 'telegram', href: business?.telegram_url, icon: Send, label: 'Telegram Channel', color: 'bg-sky-500 hover:bg-sky-600' },
    { key: 'tiktok', href: business?.tiktok_url, icon: ExternalLink, label: 'TikTok', color: 'bg-zinc-800 hover:bg-zinc-700' },
  ].filter(s => s.href);

  const productCount = listings.filter(l => l.listing_type !== 'service').length;
  const serviceCount = listings.filter(l => l.listing_type === 'service').length;

  const filteredListings = listings.filter(l => {
    if (listingFilter === 'products') return l.listing_type !== 'service';
    if (listingFilter === 'services') return l.listing_type === 'service';
    return true;
  });

  const featured = filteredListings.filter(l => l.is_featured);
  const rest = filteredListings.filter(l => !l.is_featured);

  const navMenuItems = isVerified ? [
    { id: 'overview' as const, label: 'Home Overview', icon: Home },
    { id: 'catalog' as const, label: 'Products & Services', icon: ShoppingBag, count: listings.length },
    { id: 'about' as const, label: 'About Business', icon: Info },
    { id: 'reviews' as const, label: 'Customer Reviews', icon: Star, count: reviewStats.totalReviews },
    { id: 'contact' as const, label: 'Contact & Location', icon: Phone },
    { id: 'socials' as const, label: 'Social Channels', icon: Globe, count: socials.length },
    { id: 'trust' as const, label: 'Trust & Verification', icon: ShieldCheck },
  ] : [
    { id: 'overview' as const, label: 'Profile Overview', icon: Home },
    { id: 'about' as const, label: 'About Profile', icon: Info },
    { id: 'contact' as const, label: 'Contact & Location', icon: Phone },
    ...(socials.length > 0 ? [{ id: 'socials' as const, label: 'Social Channels', icon: Globe, count: socials.length }] : []),
  ];

  return (
    <div className={`min-h-screen ${activeTemplate.canvasBg} flex flex-col selection:bg-orange-500 selection:text-white transition-colors duration-200`}>
      <MetaTags
        type="business"
        title={`${name}${catName ? ' | ' + catName : ''} | Official Website`}
        description={description || `${name} official storefront & business directory on GGD Ad Network.`}
        imageUrl={logoImage || heroBanner}
        badge={catName || 'VERIFIED BUSINESS'}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': (business || profile.business_category) ? 'LocalBusiness' : 'Person',
          name,
          description: description || undefined,
          image: logoImage || heroBanner || undefined,
          url: typeof window !== 'undefined' ? window.location.href : undefined,
          ...((phone) && { telephone: phone }),
          ...((address) && { address: { '@type': 'PostalAddress', streetAddress: address, addressLocality: profile.business_location || undefined } }),
          ...((website) && { sameAs: [website].filter(Boolean) }),
        }}
      />
      
      {/* Clean unobstructed viewport: Admin controls live inside the user nav menu */}

      {/* Top Mobile Bar */}
      <header className="lg:hidden sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 py-2.5 flex items-center justify-between shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
        <div className="flex items-center gap-3 min-w-0">
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => window.history.length > 1 ? navigate(-1) : navigate('/')}
            className="text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0 h-10 w-10 rounded-xl"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="h-8 w-8 rounded-lg border border-orange-200 shrink-0 shadow-xs">
              <AvatarImage src={logoImage || ''} />
              <AvatarFallback className="bg-gradient-to-br from-orange-500 to-amber-600 text-white text-xs font-bold">{initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 truncate flex items-center gap-1">
                {name}
                {premiumTier >= 1 && <CheckCircle className={`h-3.5 w-3.5 ${activeTemplate.verifiedIconColor}`} />}
              </h1>
              <span className={`text-[11px] ${activeTemplate.accentText} font-semibold truncate block`}>{catName || 'Verified Store'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={share} 
            className="text-slate-600 hover:text-slate-900 hover:bg-slate-100 h-10 w-10 rounded-xl"
          >
            <Share2 className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="sm"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className={`${activeTemplate.secondaryBtn} text-xs gap-1.5 h-10 px-3.5 rounded-xl`}
          >
            {sidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            <span>Menu</span>
          </Button>
        </div>
      </header>

      {/* Main Website Wrapper with Desktop Sidebar and Main Content Canvas */}
      <div className="flex-1 flex flex-col lg:flex-row relative">
        {/* Mobile Backdrop Overlay */}
        {sidebarOpen && (
          <div 
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40 lg:hidden animate-fade-in"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ======================================================== */}
        {/* CUSTOM WEBSITE SIDEBAR NAVIGATION MENU                    */}
        {/* ======================================================== */}
        <aside 
          className={`
            fixed lg:sticky top-0 left-0 z-50 lg:z-30 h-full lg:h-screen
            w-80 sm:w-84 lg:w-80 shrink-0
            ${activeTemplate.sidebarBg} border-r ${activeTemplate.sidebarBorder}
            flex flex-col justify-between
            transition-transform duration-300 ease-in-out
            ${sidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'}
            overflow-y-auto shadow-xs
          `}
        >
          {/* Top Brand & Profile Badge */}
          <div className="p-6 border-b border-slate-100 space-y-4">
            <div className="flex items-center justify-between">
              <div 
                onClick={() => navigate('/')} 
                className="flex items-center gap-2 cursor-pointer opacity-80 hover:opacity-100 transition-opacity"
              >
                <img src={ggdLogo} alt="GGD" className="h-5 w-5 rounded-md" />
                <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">GGD Network</span>
              </div>
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => setSidebarOpen(false)} 
                className="lg:hidden text-slate-400 hover:text-slate-700 h-7 w-7"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-start gap-3.5 pt-1">
              <div className="relative shrink-0">
                <Avatar className="h-16 w-16 rounded-2xl border-2 border-white shadow-md ring-2 ring-orange-400/30">
                  <AvatarImage src={logoImage || ''} className="object-cover" />
                  <AvatarFallback className="bg-gradient-to-br from-orange-500 via-amber-600 to-red-600 text-white text-xl font-black">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                {isVerified && (
                  <div className="absolute -bottom-1 -right-1 bg-white p-0.5 rounded-full shadow-sm">
                    <CheckCircle className={`h-4 w-4 ${activeTemplate.verifiedIconColor}`} />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="text-base font-black text-slate-900 leading-tight truncate" title={name}>
                    {name}
                  </h2>
                  {(isBusinessAccount || isVerified) && (
                    <BusinessVerificationBadge 
                      status={isVerified ? 'VERIFIED' : (verificationRecord?.status || 'UNVERIFIED')} 
                      isVerified={isVerified} 
                      size="sm"
                      showText={false}
                    />
                  )}
                </div>
                {catName && (
                  <p className={`text-xs font-bold ${activeTemplate.accentText} mt-0.5 truncate`}>{catName}</p>
                )}
                {address && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-1 truncate">
                    <MapPin className="h-3 w-3 text-red-500 shrink-0" />
                    <span className="truncate">{address}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Quick Status Row */}
            <div className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs border ${
              isVerified ? 'bg-emerald-50 border-emerald-200/80' : isBusinessAccount ? 'bg-amber-50/90 border-amber-300/80' : 'bg-slate-50 border-slate-200/80'
            }`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className={`h-3.5 w-3.5 shrink-0 ${isVerified ? 'text-emerald-600' : isBusinessAccount ? 'text-amber-600' : 'text-slate-500'}`} />
                <span className={`${isVerified ? 'text-emerald-700' : isBusinessAccount ? 'text-amber-900' : 'text-slate-700'} font-bold text-[11px]`}>
                  {isVerified ? 'Open for Inquiries' : isBusinessAccount ? 'Business Profile' : 'Individual Creator'}
                </span>
              </div>
              {isVerified ? (
                <span className="text-[11px] text-emerald-700 font-semibold">Verified Partner</span>
              ) : isBusinessAccount ? (
                <span className="text-[11px] text-amber-800 font-bold">Not Verified</span>
              ) : (
                <span className="text-[11px] text-slate-500 font-semibold">Community Member</span>
              )}
            </div>

            {profile?.user_id && (
              <div className="flex items-center justify-between px-1 pt-0.5">
                <span className="text-[11px] font-semibold text-slate-500">Availability</span>
                <OnlineStatusPill online={isUserOnline(profile.user_id)} size="sm" />
              </div>
            )}
          </div>

          {/* Navigation Links Menu */}
          <nav className="p-4 flex-1 space-y-1.5">
            <p className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">
              {isVerified ? 'Website Navigation' : 'Profile Navigation'}
            </p>
            {navMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`
                    w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-xs font-semibold
                    transition-all duration-200 group text-left
                    ${isActive 
                      ? activeTemplate.navActive 
                      : activeTemplate.navInactive}
                  `}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`h-4 w-4 ${isActive ? 'text-white' : `${activeTemplate.accentText} group-hover:scale-110 transition-transform`}`} />
                    <span>{item.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {item.count !== undefined && item.count > 0 && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${isActive ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        {item.count}
                      </span>
                    )}
                    <ChevronRight className={`h-3.5 w-3.5 opacity-60 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  </div>
                </button>
              );
            })}
            {isAdmin && (
              <div className="pt-3 mt-3 border-t border-slate-100 space-y-1.5">
                <p className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  Admin Controls
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    setStorefrontManagerOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition-all cursor-pointer shadow-xs"
                >
                  <div className="flex items-center gap-3">
                    <Settings2 className="h-4 w-4 text-orange-400 shrink-0" />
                    <span>Manage Storefront</span>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>
              </div>
            )}
          </nav>

          {/* Direct Action Deck in Sidebar */}
          <div className="p-4 border-t border-slate-100 space-y-2.5 bg-slate-50/70">
            <p className="px-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              Direct Contact
            </p>
            
            {/* Direct GGD Chat */}
            {profile?.user_id && (
              <Button
                onClick={() => { setSidebarOpen(false); handleChatDirect(); }}
                className={`w-full ${activeTemplate.primaryBtn} text-xs h-11 rounded-xl gap-2`}
              >
                <MessageCircle className="h-4 w-4" />
                <span>Chat Directly on GGD</span>
              </Button>
            )}

            {/* WhatsApp Direct */}
            {brandedWa && (
              <Button
                onClick={() => window.open(brandedWa, '_blank')}
                className="w-full bg-green-600 hover:bg-green-700 text-white font-bold text-xs h-10 rounded-xl gap-2 shadow-xs"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp Business</span>
              </Button>
            )}

            {/* Call Button */}
            {phone && (
              <Button
                variant="outline"
                onClick={() => window.open(`tel:${phone}`)}
                className="w-full border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs h-9 rounded-xl gap-2 shadow-xs"
              >
                <Phone className={`h-3.5 w-3.5 ${activeTemplate.accentText}`} />
                <span>Call {phone}</span>
              </Button>
            )}

            <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500 px-1">
              <button 
                onClick={share} 
                className="hover:text-slate-900 flex items-center gap-1 transition-colors"
              >
                <Share2 className="h-3.5 w-3.5" /> Share Website
              </button>
              <button 
                onClick={() => navigate('/')} 
                className="hover:text-orange-600 flex items-center gap-1 transition-colors font-medium"
              >
                GGD Network <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>
        </aside>

        {/* ======================================================== */}
        {/* MAIN WEBSITE STAGE CANVAS                                */}
        {/* ======================================================== */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-10 space-y-14 max-w-6xl mx-auto w-full pb-24">
          
          {/* SECTION 1: HERO OVERVIEW */}
          <section id="overview" className="scroll-mt-6">
            <Card className={`${activeTemplate.cardBg} ${activeTemplate.cardBorder} overflow-hidden rounded-2xl sm:rounded-3xl relative border`}>
              {/* Hero Banner Image with dynamic gradient overlay */}
              <div className={`relative min-h-[220px] sm:min-h-[280px] md:min-h-[340px] max-h-[440px] w-full bg-gradient-to-br ${activeTemplate.heroCoverGradient} overflow-hidden flex items-center justify-center`}>
                {heroBanner ? (
                  <>
                    {/* Ambient backdrop blur so wide container looks filled */}
                    <img 
                      src={heroBanner} 
                      alt="" 
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover blur-xl opacity-35 scale-110 pointer-events-none" 
                    />
                    {/* Full Banner Advert / Storefront Cover - completely uncropped */}
                    <img 
                      src={heroBanner} 
                      alt={name} 
                      referrerPolicy="no-referrer"
                      className="relative z-10 w-full h-auto max-h-[420px] object-contain mx-auto transition-transform duration-700 ease-out" 
                    />
                  </>
                ) : (
                  <div className="w-full h-56 sm:h-72 flex items-center justify-center bg-gradient-to-br from-orange-400 via-amber-500 to-orange-600">
                    <Store className="h-24 w-24 text-white/30" />
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white via-white/50 to-transparent z-10" />
                
                {/* Verification Marker on Hero Banner */}
                {isVerified ? (
                  <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap">
                    <Badge className="bg-emerald-600 text-white gap-1.5 font-bold text-xs py-1 px-3 shadow-md border-0">
                      <CheckCircle className="h-3.5 w-3.5 fill-white text-emerald-600" /> Verified Partner
                    </Badge>
                  </div>
                ) : isBusinessAccount ? (
                  <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="bg-amber-500 text-white border-amber-600 gap-1.5 font-bold text-xs py-1 px-3 shadow-md">
                      <ShieldAlert className="h-3.5 w-3.5" /> Not Verified
                    </Badge>
                  </div>
                ) : (
                  <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="bg-slate-800/90 text-white border-slate-700 gap-1.5 font-semibold text-xs py-1 px-3 shadow-md">
                      Individual Creator
                    </Badge>
                  </div>
                )}
              </div>

              {/* Business Identity and Introduction Info */}
              <div className="p-5 sm:p-8 md:p-10 -mt-14 sm:-mt-16 relative z-10 space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                  <div className="flex items-end gap-4">
                    <Avatar className="h-24 w-24 sm:h-28 sm:w-28 rounded-2xl border-4 border-white shadow-[0_14px_30px_-10px_rgba(15,23,42,0.28)] ring-1 ring-slate-200/80 bg-white shrink-0">
                      <AvatarImage src={logoImage || ''} className="object-cover" />
                      <AvatarFallback className="bg-gradient-to-br from-orange-500 to-red-600 text-white text-3xl font-black">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="pb-1 min-w-0">
                      <h1 className={`text-2xl sm:text-4xl font-extrabold ${activeTemplate.headingText} tracking-tight text-balance flex items-center gap-2 flex-wrap`}>
                        <span>{name}</span>
                        {(isBusinessAccount || isVerified) && (
                          <BusinessVerificationBadge 
                            status={isVerified ? 'VERIFIED' : (verificationRecord?.status || 'UNVERIFIED')} 
                            isVerified={isVerified} 
                            size="md" 
                          />
                        )}
                      </h1>
                      <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600 mt-1.5 flex-wrap font-medium">
                        {profile?.user_id && (
                          <OnlineStatusPill online={isUserOnline(profile.user_id)} size="sm" />
                        )}
                        {catName && <span className={`${activeTemplate.accentText} font-semibold`}>{catName}</span>}
                        {catName && address && <span aria-hidden="true">·</span>}
                        {address && (
                          <span className="flex items-center gap-1 text-slate-500">
                            <MapPin className="h-3.5 w-3.5 text-red-500 shrink-0" /> {address}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Primary CTA Buttons */}
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Button
                      onClick={() => handleChatDirect()}
                      className={`${activeTemplate.primaryBtn} text-xs sm:text-sm h-11 px-5 rounded-xl gap-2 whitespace-nowrap`}
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Chat on GGD</span>
                    </Button>

                    {profile?.user_id && (
                      <>
                        <CallButton
                          calleeId={profile.user_id}
                          calleeName={name}
                          calleeAvatar={logoImage || undefined}
                          callType="audio"
                          variant="outline"
                          size="default"
                          className={`${activeTemplate.secondaryBtn} hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 text-xs sm:text-sm h-11 px-3.5 rounded-xl`}
                          showLabel
                        />
                        <CallButton
                          calleeId={profile.user_id}
                          calleeName={name}
                          calleeAvatar={logoImage || undefined}
                          callType="video"
                          variant="outline"
                          size="default"
                          className={`${activeTemplate.secondaryBtn} hover:bg-orange-50 hover:text-orange-700 hover:border-orange-300 text-xs sm:text-sm h-11 px-3.5 rounded-xl`}
                          showLabel
                        />
                      </>
                    )}

                    {brandedWa && (
                      <Button
                        onClick={() => window.open(brandedWa, '_blank')}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm h-11 px-4 rounded-xl gap-2 shadow-[0_8px_18px_-6px_rgba(5,150,105,0.45),inset_0_1px_0_rgba(255,255,255,0.25)] active:translate-y-[1px] transition-all whitespace-nowrap"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>WhatsApp Chat</span>
                      </Button>
                    )}

                    {business?.whatsapp_group_link && isVerified && (
                      <Button
                        onClick={() => window.open(business.whatsapp_group_link, '_blank')}
                        className="bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs sm:text-sm h-11 px-4 rounded-xl gap-2 shadow-[0_8px_18px_-6px_rgba(5,150,105,0.45),inset_0_1px_0_rgba(255,255,255,0.25)] active:translate-y-[1px] transition-all whitespace-nowrap"
                      >
                        <Users className="h-4 w-4" />
                        <span>Join WA Group</span>
                      </Button>
                    )}

                    <FavoriteButton
                      item={{
                        targetId: business?.id || profile.user_id || id || 'biz',
                        type: 'business',
                        title: name,
                        subtitle: catName || 'Business Profile',
                        description: description,
                        imageUrl: logoImage,
                        location: address,
                        category: catName,
                        verified: isVerified,
                        linkUrl: window.location.pathname,
                        businessName: name,
                        businessPhone: phone,
                        businessWebsite: website,
                      }}
                      variant="outline"
                      size="md"
                      showLabel
                      className={`${activeTemplate.secondaryBtn} hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 text-xs sm:text-sm h-11 px-4 rounded-xl`}
                    />

                    <Button
                      variant="outline"
                      onClick={share}
                      className={`${activeTemplate.secondaryBtn} text-xs sm:text-sm h-11 px-3.5 rounded-xl gap-1.5`}
                    >
                      <Share2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Unverified Notice Alert if not verified */}
                {!isVerified && (
                  <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200/90 text-amber-900 flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-amber-200/70 text-amber-800 shrink-0 mt-0.5">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <div className="text-xs space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-amber-950">Ordinary Business Profile</span>
                        <span className="text-[11px] font-bold text-amber-800">· Not Verified</span>
                      </div>
                      <p className="text-amber-900/90 leading-relaxed font-medium">
                        This business profile has not completed official identity verification. Storefront website extras, commercial catalog products, and accredited ratings are withheld until verified. You can reach out directly via GGD Chat, WhatsApp, or Phone below.
                      </p>
                    </div>
                  </div>
                )}

                {/* Key Highlights Metrics Bar (Storefront Extras vs Ordinary Profile) */}
                {isVerified ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 pt-5 border-t border-slate-100">
                    <div className={`${activeTemplate.statCardBg} rounded-2xl p-3.5 text-center border ${activeTemplate.statCardBorder}`}>
                      <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">Catalog</p>
                      <p className={`text-lg sm:text-xl font-extrabold tabular-nums ${activeTemplate.headingText} mt-0.5`}>{listings.length} Listings</p>
                    </div>
                    <div className={`${activeTemplate.statCardBg} rounded-2xl p-3.5 text-center border ${activeTemplate.statCardBorder}`}>
                      <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">Satisfaction</p>
                      <p className="text-lg sm:text-xl font-extrabold tabular-nums text-amber-600 mt-0.5 flex items-center justify-center gap-1">
                        <Star className="h-4 w-4 fill-current shrink-0" />
                        {reviewStats.totalReviews > 0 ? `${reviewStats.averageRating.toFixed(1)} / 5.0` : '5.0 (New)'}
                      </p>
                      <span className="text-[11px] text-slate-500 font-medium block tabular-nums">
                        {reviewStats.totalReviews > 0 ? `${reviewStats.totalReviews} verified ratings` : 'Verified rating'}
                      </span>
                    </div>
                    <div className={`${activeTemplate.statCardBg} rounded-2xl p-3.5 text-center border ${activeTemplate.statCardBorder}`}>
                      <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">Response</p>
                      <p className="text-lg sm:text-xl font-extrabold tabular-nums text-emerald-600 mt-0.5">&lt; 15 mins</p>
                    </div>
                    <div className={`${activeTemplate.statCardBg} rounded-2xl p-3.5 text-center border ${activeTemplate.statCardBorder}`}>
                      <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">Accreditation</p>
                      <p className={`text-lg sm:text-xl font-extrabold ${activeTemplate.accentText} mt-0.5`}>Verified</p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-5 border-t border-slate-100">
                    <div className="bg-slate-50/80 rounded-2xl p-3.5 text-center border border-slate-200">
                      <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">Profile Mode</p>
                      <p className="text-sm sm:text-base font-bold text-slate-800 mt-0.5">Ordinary Profile</p>
                    </div>
                    <div className="bg-amber-50/80 rounded-2xl p-3.5 text-center border border-amber-200">
                      <p className="text-[11px] text-amber-700 font-semibold uppercase tracking-wider">Verification Status</p>
                      <p className="text-sm sm:text-base font-bold text-amber-800 mt-0.5 flex items-center justify-center gap-1.5">
                        <ShieldAlert className="h-4 w-4 text-amber-600" /> Not Verified
                      </p>
                    </div>
                    <div className="bg-emerald-50/80 rounded-2xl p-3.5 text-center border border-emerald-200">
                      <p className="text-[11px] text-emerald-700 font-semibold uppercase tracking-wider">Direct Communication</p>
                      <p className="text-sm sm:text-base font-bold text-emerald-700 mt-0.5 flex items-center justify-center gap-1.5">
                        <MessageCircle className="h-4 w-4" /> Available for Chat
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </Card>
          </section>

          {/* SECTION 2: PRODUCTS & SERVICES CATALOG (Verified Stores Only) */}
          {isVerified && (
            <section id="catalog" className="scroll-mt-24 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
              <div>
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl ${activeTemplate.statCardBg} ${activeTemplate.accentText} border ${activeTemplate.statCardBorder}`}>
                    <ShoppingBag className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className={`text-2xl font-extrabold ${activeTemplate.headingText} tracking-tight`}>Products &amp; Services</h2>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Direct commercial catalog and verified client solutions</p>
                  </div>
                </div>
              </div>

              {/* Filter Segmented Control */}
              {productCount > 0 && serviceCount > 0 && (
                <div className="flex items-center gap-1.5 bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200/90 self-start sm:self-auto shadow-inner">
                  <button
                    type="button"
                    onClick={() => setListingFilter('all')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all tabular-nums ${
                      listingFilter === 'all' 
                        ? `${activeTemplate.primaryBtn}` 
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({listings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setListingFilter('products')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all tabular-nums ${
                      listingFilter === 'products' 
                        ? 'bg-blue-600 text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.45)]' 
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Products ({productCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setListingFilter('services')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all tabular-nums ${
                      listingFilter === 'services' 
                        ? 'bg-purple-600 text-white shadow-[0_6px_14px_-4px_rgba(147,51,234,0.45)]' 
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Services ({serviceCount})
                  </button>
                </div>
              )}
            </div>

            {/* Featured Spotlight Offers */}
            {featured.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-600 uppercase tracking-wider">
                  <Crown className="h-4 w-4" /> Featured Spotlight
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {featured.map((listing) => (
                    <Card 
                      key={listing.id}
                      className="bg-white border border-amber-300/90 rounded-2xl overflow-hidden hover:border-amber-500 transition-all duration-200 hover:-translate-y-0.5 shadow-[0_12px_30px_-14px_rgba(245,158,11,0.28)] hover:shadow-[0_18px_36px_-12px_rgba(245,158,11,0.34)] group cursor-pointer flex flex-col justify-between"
                      onClick={() => navigate(`/product/${listing.id}`)}
                    >
                      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                        {listing.image_url ? (
                          <img 
                            src={listing.image_url} 
                            alt={listing.title} 
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-slate-100">
                            <Store className="h-16 w-16 text-slate-300" />
                          </div>
                        )}
                        <div className="absolute top-3 left-3 bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold text-[10px] px-2.5 py-1 rounded-full uppercase tracking-wider flex items-center gap-1 shadow-md">
                          <Crown className="h-3 w-3" /> Featured {listing.listing_type === 'service' ? 'Service' : 'Product'}
                        </div>

                        {/* Favorite Overlay on Featured Card */}
                        <div className="absolute top-3 right-3 z-10" onClick={(e) => e.stopPropagation()}>
                          <FavoriteButton
                            item={{
                              targetId: listing.id,
                              type: listing.listing_type === 'service' ? 'service' : 'product',
                              title: listing.title,
                              subtitle: name,
                              description: listing.description,
                              imageUrl: listing.image_url,
                              price: listing.price,
                              location: address,
                              category: catName,
                              verified: isVerified,
                              linkUrl: `/product/${listing.id}`,
                              businessName: name,
                              businessPhone: phone,
                              businessWebsite: website,
                            }}
                            variant="overlay"
                            size="md"
                          />
                        </div>
                        {listing.video_url && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/10 transition-colors">
                            <div className="h-12 w-12 rounded-full bg-white/95 text-orange-600 flex items-center justify-center shadow-lg">
                              <Play className="h-5 w-5 ml-0.5 fill-current" />
                            </div>
                          </div>
                        )}
                      </div>

                      <CardContent className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            {listing.listing_type === 'service' ? 'Featured Service' : 'Featured Product'}
                          </p>
                          <h3 className="text-lg font-bold text-slate-900 group-hover:text-amber-600 transition-colors line-clamp-1">
                            {listing.title}
                          </h3>
                          {listing.description && (
                            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">
                              {listing.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                          <div>
                            <span className="text-[11px] text-slate-400 uppercase font-semibold block">Pricing</span>
                            {Number(listing.price) > 0 ? (
                              <p className="text-xl font-extrabold tabular-nums text-amber-600">
                                {listing.listing_type === 'service' ? 'From ' : ''}₦{Number(listing.price).toLocaleString()}
                              </p>
                            ) : (
                              <p className="text-xs font-bold text-slate-600">Quote on Request</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              onClick={(e) => { e.stopPropagation(); setCheckoutProduct(listing); }}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-10 px-3.5 rounded-xl gap-1.5 shadow-[0_6px_16px_-4px_rgba(5,150,105,0.45),inset_0_1px_0_rgba(255,255,255,0.25)] active:translate-y-[1px] transition-all cursor-pointer"
                            >
                              <MessageCircle className="h-4 w-4 fill-white" />
                              <span>{listing.listing_type === 'service' ? 'Book via WhatsApp' : 'WhatsApp Order'}</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={(e) => { e.stopPropagation(); handleChatDirect(listing); }}
                              className="border-amber-300 bg-white text-amber-700 hover:bg-amber-50 font-semibold text-xs h-10 px-3 rounded-xl gap-1 shadow-xs active:translate-y-[1px] transition-all"
                            >
                              <MessageCircle className="h-3.5 w-3.5" /> Inquire
                            </Button>
                            <Button
                              size="sm"
                              onClick={(e) => { e.stopPropagation(); navigate(`/product/${listing.id}`); }}
                              className={`${activeTemplate.primaryBtn} text-xs h-10 px-3.5 rounded-xl gap-1.5 cursor-pointer`}
                            >
                              <Eye className="h-4 w-4" />
                              <span>View Details</span>
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* Standard Catalog Grid */}
            {rest.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                {rest.map((listing) => (
                  <Card 
                    key={listing.id}
                    className={`${activeTemplate.cardBg} ${activeTemplate.cardBorder} rounded-2xl overflow-hidden hover:border-orange-400/80 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-14px_rgba(15,23,42,0.18)] transition-all duration-200 group flex flex-col justify-between cursor-pointer border`}
                    onClick={() => navigate(`/product/${listing.id}`)}
                  >
                    <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                      {listing.image_url ? (
                        <img 
                          src={listing.image_url} 
                          alt={listing.title} 
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-100">
                          <Store className="h-12 w-12 text-slate-300" />
                        </div>
                      )}

                      {/* Favorite Button on Standard Catalog Card */}
                      <div className="absolute top-2.5 right-2.5 z-10" onClick={(e) => e.stopPropagation()}>
                        <FavoriteButton
                          item={{
                            targetId: listing.id,
                            type: listing.listing_type === 'service' ? 'service' : 'product',
                            title: listing.title,
                            subtitle: name,
                            description: listing.description,
                            imageUrl: listing.image_url,
                            price: listing.price,
                            location: address,
                            category: catName,
                            verified: isVerified,
                            linkUrl: `/product/${listing.id}`,
                            businessName: name,
                            businessPhone: phone,
                            businessWebsite: website,
                          }}
                          variant="overlay"
                          size="sm"
                        />
                      </div>
                      {listing.video_url && (
                        <div className="absolute bottom-2.5 right-2.5 z-10 bg-black/75 text-white p-1.5 rounded-full shadow-md">
                          <Play className="h-3.5 w-3.5 fill-current" />
                        </div>
                      )}
                    </div>

                    <CardContent className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                          {listing.listing_type === 'service' ? 'Service' : 'Product'}
                        </p>
                        <h4 className="text-base font-bold text-slate-900 group-hover:text-orange-600 transition-colors line-clamp-1">
                          {listing.title}
                        </h4>
                        {listing.description && (
                          <p className="text-xs sm:text-sm text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                            {listing.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs text-slate-400 font-medium">Price</span>
                          {Number(listing.price) > 0 ? (
                            <span className={`text-base font-extrabold tabular-nums ${activeTemplate.accentText}`}>
                              {listing.listing_type === 'service' ? 'From ' : ''}₦{Number(listing.price).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-slate-600">Quote on Request</span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            onClick={(e) => { e.stopPropagation(); setCheckoutProduct(listing); }}
                            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-10 rounded-xl gap-1.5 shadow-[0_6px_14px_-4px_rgba(5,150,105,0.4),inset_0_1px_0_rgba(255,255,255,0.22)] active:translate-y-[1px] transition-all cursor-pointer"
                          >
                            <MessageCircle className="h-3.5 w-3.5 fill-white" />
                            <span>{listing.listing_type === 'service' ? 'Book via WA' : 'WhatsApp Buy'}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => { e.stopPropagation(); navigate(`/product/${listing.id}`); }}
                            className={`w-full ${activeTemplate.secondaryBtn} text-xs h-10 rounded-xl gap-1.5 cursor-pointer`}
                          >
                            <Eye className={`h-3.5 w-3.5 ${activeTemplate.accentText}`} />
                            <span>View Details</span>
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : featured.length === 0 && (
              <div className="text-center py-12 bg-white border border-dashed border-slate-200 rounded-3xl p-6">
                <ShoppingBag className="h-10 w-10 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-800">No active listings in this category</p>
                <p className="text-xs text-slate-500 mt-1">Please check back soon or chat directly with the business.</p>
              </div>
            )}
            </section>
          )}

          {/* SECTION 3: ABOUT THE BUSINESS */}
          <section id="about" className="scroll-mt-24 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-200/80 pb-4">
              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-200/80">
                <Info className="h-5 w-5" />
              </div>
              <div>
                <h2 className={`text-2xl font-extrabold ${activeTemplate.headingText} tracking-tight`}>About {name}</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Corporate profile, background, and service pledge</p>
              </div>
            </div>

            <Card className={`${activeTemplate.cardBg} border ${activeTemplate.cardBorder} rounded-2xl p-6 sm:p-8 space-y-6`}>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {description || `${name} is an officially accredited commercial enterprise on GGD Ad Network, committed to delivering verified products and top-quality professional services across Nigeria and beyond.`}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100 text-xs">
                <div className="space-y-1">
                  <span className="text-slate-400 block font-semibold uppercase text-[11px]">Industry Category</span>
                  <span className="text-slate-900 font-bold text-sm">{catName || 'Commercial Enterprise'}</span>
                </div>
                <div className="space-y-1">
                  <span className="text-slate-400 block font-semibold uppercase text-[11px]">Operational Base</span>
                  <span className="text-slate-900 font-bold text-sm">{address || 'Nigeria'}</span>
                </div>
                <div className="space-y-1">
                  <span className="text-slate-400 block font-semibold uppercase text-[11px]">Member Since</span>
                  <span className="text-slate-900 font-bold text-sm tabular-nums">
                    {profile.created_at ? new Date(profile.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short' }) : 'Verified GGD Member'}
                  </span>
                </div>
              </div>
            </Card>
          </section>

          {/* SECTION 4: CONTACT & LOCATION */}
          <section id="contact" className="scroll-mt-24 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-200/80 pb-4">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/80">
                <Phone className="h-5 w-5" />
              </div>
              <div>
                <h2 className={`text-2xl font-extrabold ${activeTemplate.headingText} tracking-tight`}>Contact &amp; Location</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Reach our dedicated sales, service, and inquiry desk</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Phone Card */}
              {phone && (
                <Card 
                  onClick={() => window.open(`tel:${phone}`)}
                  className={`${activeTemplate.cardBg} border ${activeTemplate.cardBorder} hover:border-orange-400 hover:-translate-y-0.5 rounded-2xl p-5 cursor-pointer transition-all duration-150 group`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="h-12 w-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                      <Phone className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 uppercase font-semibold block">Telephone</span>
                      <p className="text-base font-bold text-slate-900 truncate tabular-nums">{phone}</p>
                      <span className="text-xs text-orange-600 font-semibold">Click to dial directly</span>
                    </div>
                  </div>
                </Card>
              )}

              {/* WhatsApp Card */}
              {waPhone && (
                <Card 
                  onClick={() => brandedWa && window.open(brandedWa, '_blank')}
                  className={`${activeTemplate.cardBg} border ${activeTemplate.cardBorder} hover:border-emerald-500 hover:-translate-y-0.5 rounded-2xl p-5 cursor-pointer transition-all duration-150 group`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="h-12 w-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                      <MessageCircle className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 uppercase font-semibold block">WhatsApp Business</span>
                      <p className="text-base font-bold text-slate-900 truncate tabular-nums">{phone || 'Instant Chat'}</p>
                      <span className="text-xs text-emerald-600 font-semibold">Send verified inquiry</span>
                    </div>
                  </div>
                </Card>
              )}

              {/* Official Website Card */}
              {website && (
                <Card 
                  onClick={() => window.open(website, '_blank')}
                  className={`${activeTemplate.cardBg} border ${activeTemplate.cardBorder} hover:border-blue-400 hover:-translate-y-0.5 rounded-2xl p-5 cursor-pointer transition-all duration-150 group sm:col-span-2`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="h-12 w-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                        <Globe className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 uppercase font-semibold block">Corporate Web Portal</span>
                        <p className="text-base font-bold text-slate-900 truncate">{website}</p>
                        <span className="text-xs text-blue-600 font-semibold">Open external website</span>
                      </div>
                    </div>
                    <ExternalLink className="h-5 w-5 text-slate-400 group-hover:text-slate-800 shrink-0" />
                  </div>
                </Card>
              )}

              {/* Physical Location Address */}
              {address && (
                <Card className={`${activeTemplate.cardBg} border ${activeTemplate.cardBorder} rounded-2xl p-5 sm:col-span-2`}>
                  <div className="flex items-start gap-3.5">
                    <div className="h-12 w-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                      <MapPin className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 uppercase font-semibold block">Registered Address</span>
                      <p className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">{address}</p>
                      <p className="text-xs text-slate-500 mt-1">Available for local dispatch, order pickup, and in-person consultations.</p>
                    </div>
                  </div>
                </Card>
              )}
            </div>
          </section>

          {/* SECTION 5: SOCIAL CHANNELS */}
          {socials.length > 0 && (
            <section id="socials" className="scroll-mt-24 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-200/80 pb-4">
                <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600 border border-purple-200/80">
                  <Globe className="h-5 w-5" />
                </div>
                <div>
                  <h2 className={`text-2xl font-extrabold ${activeTemplate.headingText} tracking-tight`}>Social Channels &amp; Community</h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Follow and engage with {name} across digital networks</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                {socials.map((s) => (
                  <Button
                    key={s.key}
                    onClick={() => window.open(s.href!, '_blank')}
                    className={`${s.color} text-white font-bold justify-start gap-3 h-12 rounded-xl shadow-[0_8px_18px_-8px_rgba(15,23,42,0.35),inset_0_1px_0_rgba(255,255,255,0.22)] active:translate-y-[1px] transition-all`}
                  >
                    <s.icon className="h-5 w-5 shrink-0" />
                    <span className="text-sm">{s.label}</span>
                  </Button>
                ))}
              </div>
            </section>
          )}

          {/* SECTION 6: CUSTOMER REVIEWS & RATINGS (Verified Stores Only) */}
          {isVerified && (
            <BusinessReviewsSection
              businessUserId={profile.user_id}
              businessName={name}
              reviews={reviews}
              stats={reviewStats}
              currentUser={currentUser}
              isAdmin={isAdmin}
              activeTemplate={activeTemplate}
            />
          )}

          {/* SECTION 7: TRUST & ACCREDITATION (Verified Stores Only) */}
          {isVerified && (
            <section id="trust" className="scroll-mt-24 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-200/80 pb-4">
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/80">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className={`text-2xl font-extrabold ${activeTemplate.headingText} tracking-tight`}>Accreditation &amp; Trust</h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Verification status and accredited business pledge</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Official Verification Status Card */}
                <Card className={`rounded-2xl p-6 border ${
                  isVerified 
                    ? 'bg-gradient-to-br from-emerald-50/80 via-white to-white border-emerald-200 shadow-[0_10px_28px_-14px_rgba(5,150,105,0.18)]' 
                    : 'bg-gradient-to-br from-slate-50 via-white to-white border-slate-200 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.12)]'
                }`}>
                  <div className="flex items-start gap-3.5">
                    <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${
                      isVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {isVerified ? <ShieldCheck className="h-6 w-6" /> : <Clock className="h-6 w-6" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                        <h3 className="text-base font-bold text-slate-900">
                          {isVerified ? 'Accredited & Verified Merchant' : 'Unverified Merchant Profile'}
                        </h3>
                        <BusinessVerificationBadge 
                          status={isVerified ? 'VERIFIED' : (verificationRecord?.status || 'UNVERIFIED')} 
                          isVerified={isVerified} 
                          size="sm" 
                        />
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {isVerified 
                          ? `This merchant has completed official identity verification${verificationRecord?.document_type ? ` via ${verificationRecord.document_type}` : ''} on the GGD Merchant Network.` 
                          : 'This store has not yet completed official CAC or NIN identity verification.'
                        }
                      </p>
                    </div>
                  </div>
                </Card>

                {syndicate && (
                  <Card className="bg-gradient-to-br from-purple-50/70 via-white to-white border border-purple-200 rounded-2xl p-6 shadow-[0_10px_28px_-14px_rgba(147,51,234,0.18)]">
                    <div className="flex items-start gap-3.5">
                      <div className="h-12 w-12 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                        <Award className="h-6 w-6" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-base font-bold text-slate-900">Syndicate Promoter Verified</h3>
                        <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                          <div className="bg-purple-50/70 rounded-xl p-2 border border-purple-100">
                            <p className="text-[10px] text-purple-700 uppercase font-semibold">Score</p>
                            <p className="text-sm font-bold tabular-nums text-slate-900">{syndicate.ranking_score || 0}</p>
                          </div>
                          <div className="bg-purple-50/70 rounded-xl p-2 border border-purple-100">
                            <p className="text-[10px] text-purple-700 uppercase font-semibold">Tasks</p>
                            <p className="text-sm font-bold tabular-nums text-slate-900">{syndicate.tasks_completed || 0}</p>
                          </div>
                          <div className="bg-purple-50/70 rounded-xl p-2 border border-purple-100">
                            <p className="text-[10px] text-purple-700 uppercase font-semibold">Channels</p>
                            <p className="text-sm font-bold tabular-nums text-slate-900">{(syndicate.verified_platforms || []).length}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Card>
                )}

                {/* Network Security Guarantee Card */}
                <Card className={`bg-gradient-to-br from-blue-50/70 via-white to-white border border-blue-200 rounded-2xl p-6 ${syndicate ? 'sm:col-span-2' : ''} shadow-[0_10px_28px_-14px_rgba(37,99,235,0.15)]`}>
                  <div className="flex items-start gap-3.5">
                    <div className="h-12 w-12 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                      <ShieldCheck className="h-6 w-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">GGD Safe Commerce Pledge</h3>
                      <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                        Identity, commercial phone lines, and corporate profiles are monitored on GGD Ad Network to protect buyers and foster authentic commercial growth across Nigerian commerce.
                      </p>
                    </div>
                  </div>
                </Card>
              </div>
            </section>
          )}

          {/* Sponsored Ad Banner & Network Footer */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Megaphone className="h-3.5 w-3.5 text-orange-500" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  Sponsored Network Advert
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                Full Display Banner
              </span>
            </div>
            <AdDisplayPreview />
            
            <footer className="text-center py-6 text-xs text-slate-500 border-t border-slate-100 space-y-1">
              <p>© {new Date().getFullYear()} {name}. All rights reserved.</p>
              <p className="text-[11px]">
                Hosted on <span className="text-orange-600 font-semibold cursor-pointer" onClick={() => navigate('/')}>GGD Ad Network</span> · {isBusinessAccount ? 'Business ID' : 'Member ID'}: {profile.user_id.slice(0, 8)}...
              </p>
            </footer>
          </div>

        </main>
      </div>

      {/* Floating Chat Launcher on mobile/desktop */}
      {profile?.user_id && (
        <aside aria-label="Chat with business" className="fixed bottom-5 right-4 sm:right-6 z-40">
          <button
            type="button"
            onClick={() => handleChatDirect()}
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl ${activeTemplate.primaryBtn} text-xs sm:text-sm shadow-[0_14px_30px_-8px_rgba(15,23,42,0.38)] hover:-translate-y-0.5 active:translate-y-[1px] transition-all cursor-pointer ring-2 ring-white`}
          >
            <MessageCircle className="h-5 w-5 shrink-0" />
            <span className="truncate max-w-[140px] sm:max-w-[180px]">Chat with {name}</span>
          </button>
        </aside>
      )}

      {/* WhatsApp Checkout Modal */}
      {checkoutProduct && (
        <WhatsAppCheckoutModal
          isOpen={!!checkoutProduct}
          onClose={() => setCheckoutProduct(null)}
          product={{
            id: checkoutProduct.id,
            title: checkoutProduct.title,
            price: checkoutProduct.price,
            image_url: checkoutProduct.image_url,
            listing_type: checkoutProduct.listing_type,
            description: checkoutProduct.description,
            user_id: checkoutProduct.user_id || profile?.user_id,
            business_name: name,
            business_phone: waPhone || phone,
            seller_phone: waPhone || phone,
          }}
          sellerInfo={{
            name,
            phone: waPhone || phone,
            business_name: name,
            address,
          }}
          onChatGgd={() => {
            if (checkoutProduct) {
              handleChatDirect(checkoutProduct);
            }
          }}
        />
      )}
      {isAdmin && profile?.user_id && (
        <AdminUserStorefrontModal
          open={storefrontManagerOpen}
          onOpenChange={setStorefrontManagerOpen}
          userId={profile.user_id}
          initialProfile={profile}
          initialBusinessProfile={business}
          showOpenUserManagerLink={true}
          onUpdated={async () => {
            const [pRes, bRes, verifRes] = await Promise.all([
              supabase.from('profiles').select('user_id, display_name, business_name, avatar_url, business_logo_url, business_description, business_category, business_location, business_phone, business_website, business_slug, created_at, is_verified, verification_status').eq('user_id', profile.user_id).maybeSingle(),
              (supabase.from('business_profiles') as any).select('*').eq('user_id', profile.user_id).maybeSingle(),
              getUserVerificationRecord(profile.user_id),
            ]);
            if (pRes.data) setProfile(pRes.data);
            if (bRes.data) setBusiness(bRes.data);
            if (verifRes) setVerificationRecord(verifRes);
          }}
        />
      )}
    </div>
  );
};

export default UserProfilePublicPage;
