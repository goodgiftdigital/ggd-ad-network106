import React, { useState, useEffect } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Store,
  Building2,
  Package,
  Zap,
  ShoppingBag,
  Megaphone,
  TrendingUp,
  ExternalLink,
  Plus,
  Search,
  Crown,
  Share2,
  Sparkles,
  Bot,
  Layers,
  ArrowRight,
  BarChart3,
  Loader2,
  Filter,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Banknote,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import TaskWalletFunding, { GGD_TASK_WALLET_UPDATED_EVENT } from "@/components/TaskWalletFunding";

// Subcomponents
import { AddListingChoiceModal } from "./business/AddListingChoiceModal";
import { ListingFormModal } from "./business/ListingFormModal";
import { ProductCardItem } from "./business/ProductCardItem";
import { BusinessProfileSection } from "./business/BusinessProfileSection";
import { StorefrontSection } from "./business/StorefrontSection";
import { AdvertisingSection } from "./business/AdvertisingSection";
import { PerformanceSection } from "./business/PerformanceSection";
import { BusinessVerificationBadge } from "./business/BusinessVerificationBadge";
import { BusinessVerificationModal } from "./business/BusinessVerificationModal";
import VixoraBusinessAiAgentModal from "./business/VixoraBusinessAiAgentModal";
import BusinessInsideModule from "./growth/BusinessInsideModule";
import { getUserVerificationRecord, subscribeToUserVerification } from "@/services/businessVerificationEngine";
import { VerificationSubmissionRecord } from "@/types/verification";
import { useVerifiedBusinessAccess } from "@/hooks/useVerifiedBusinessAccess";

interface BusinessStorefrontProps {
  onNavigate?: (tab: string) => void;
}

export const BusinessStorefront: React.FC<BusinessStorefrontProps> = ({ onNavigate }) => {
  const { isEnabled } = useFeatureToggles();
  const {
    isActivated,
    requiresActivation,
    canAccessBusinessInside: hookCanAccessBusinessInside,
  } = useVerifiedBusinessAccess();

  // Core Data States
  const [profile, setProfile] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [userId, setUserId] = useState<string>('');
  const [listings, setListings] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [taskWallet, setTaskWallet] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Active Tab
  const [activeTab, setActiveTab] = useState<string>('overview');

  // Search and Filter States for Listings
  const [productSearch, setProductSearch] = useState<string>('');
  const [productFilter, setProductFilter] = useState<'all' | 'active' | 'featured'>('all');
  const [serviceSearch, setServiceSearch] = useState<string>('');
  const [serviceFilter, setServiceFilter] = useState<'all' | 'active' | 'featured'>('all');
  const [allListingsFilter, setAllListingsFilter] = useState<'all' | 'products' | 'services' | 'featured'>('all');
  const [allListingsSearch, setAllListingsSearch] = useState<string>('');

  // Modals
  const [choiceModalOpen, setChoiceModalOpen] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formListingType, setFormListingType] = useState<'product' | 'service'>('product');
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);
  const [verificationRecord, setVerificationRecord] = useState<VerificationSubmissionRecord | null>(null);

  // Vixora AI Business Agent Modal
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [agentInitialPrompt, setAgentInitialPrompt] = useState('');

  const openAgentWithPrompt = (prompt: string = '') => {
    setAgentInitialPrompt(prompt);
    setAgentModalOpen(true);
  };

  // Load All Workspace Data
  const fetchWorkspaceData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }
      setUserId(user.id);

      // Fetch verification record
      getUserVerificationRecord(user.id).then(rec => setVerificationRecord(rec));

      // 1. Fetch categories
      const { data: cats } = await supabase
        .from('business_categories')
        .select('*')
        .order('name');
      if (cats) setCategories(cats);

      // 2. Fetch User Profile
      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      if (prof) setUserProfile(prof);

      // 3. Fetch Business Profile
      let { data: bp } = await (supabase.from('business_profiles') as any)
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      // Auto-provision business_profile if missing to guarantee a valid business_profile_id
      if (!bp) {
        const defaultName = prof?.business_name || prof?.display_name || user.email?.split('@')[0] || 'My Business';
        const defaultLogo = prof?.business_logo_url || prof?.avatar_url || null;
        const { data: createdBp, error: createErr } = await (supabase.from('business_profiles') as any)
          .insert({
            user_id: user.id,
            business_name: defaultName,
            description: prof?.business_description || null,
            phone_number: prof?.business_phone || null,
            address: prof?.business_location || null,
            website_link: prof?.business_website || null,
            logo_url: defaultLogo,
            is_directory_listed: true,
          })
          .select()
          .maybeSingle();

        if (!createErr && createdBp) {
          bp = createdBp;
        }
      }

      setProfile(bp ? { ...bp, state: bp.state || prof?.state || null } : { user_id: user.id, business_name: 'My Business', state: prof?.state || null });

      // 4. Fetch Listings (both products and services)
      const { data: listData, error: listErr } = await (supabase.from('business_listings') as any)
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (!listErr && listData) {
        setListings(listData);
      }

      // 5. Fetch verified business Syndicate Naira Wallet (only when verified)
      const isUserVerifiedNow = Boolean(
        bp?.is_verified === true ||
        prof?.is_verified === true
      );
      if (isUserVerifiedNow) {
        const { data: tw } = await supabase
          .from('task_wallets')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        if (tw) setTaskWallet(tw);
      }
    } catch (err: any) {
      console.error("Error loading business workspace:", err);
      toast.error("Failed to load business data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let unsubscribeVerif: (() => void) | undefined;

    fetchWorkspaceData();

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        unsubscribeVerif = subscribeToUserVerification(user.id, (rec) => {
          setVerificationRecord(rec);
        });
      }
    });

    return () => {
      if (unsubscribeVerif) unsubscribeVerif();
    };
  }, []);

  const isVerified = Boolean(
    verificationRecord?.verified_badge_granted === true ||
    verificationRecord?.status === 'VERIFIED' ||
    profile?.is_verified === true ||
    userProfile?.is_verified === true
  );

  useEffect(() => {
    if (!isVerified && activeTab === 'naira-wallet') {
      setActiveTab('overview');
    }
  }, [isVerified, activeTab]);

  useEffect(() => {
    if (!isVerified || !userId) {
      setTaskWallet(null);
      return;
    }
    let active = true;
    supabase
      .from('task_wallets')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setTaskWallet(data);
      });

    const handleWalletEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      const nextWallet = detail?.wallet || detail;
      if (nextWallet && active) setTaskWallet(nextWallet);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleWalletEvent);
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleWalletEvent);
      }
    };
  }, [isVerified, userId]);

  const canAccessBusinessInside = Boolean(
    hookCanAccessBusinessInside ||
    (isVerified && isActivated && !requiresActivation)
  );

  const handleOpenChoiceModal = () => {
    if (!isVerified) {
      toast.error("Business verification required to create listings. Please verify your business identity with NIN or CAC.");
      setVerificationModalOpen(true);
      return;
    }
    setEditingItem(null);
    setChoiceModalOpen(true);
  };

  const handleSelectTypeFromChoice = (type: 'product' | 'service') => {
    if (!isVerified) {
      toast.error("Business verification required to create listings. Please verify your business identity with NIN or CAC.");
      setVerificationModalOpen(true);
      return;
    }
    setEditingItem(null);
    setFormListingType(type);
    setFormModalOpen(true);
  };

  const handleAddDirectProduct = () => {
    if (!isVerified) {
      toast.error("Business verification required to add products. Please verify your business identity with NIN or CAC.");
      setVerificationModalOpen(true);
      return;
    }
    setEditingItem(null);
    setFormListingType('product');
    setFormModalOpen(true);
  };

  const handleAddDirectService = () => {
    if (!isVerified) {
      toast.error("Business verification required to add services. Please verify your business identity with NIN or CAC.");
      setVerificationModalOpen(true);
      return;
    }
    setEditingItem(null);
    setFormListingType('service');
    setFormModalOpen(true);
  };

  const handleEditItem = (item: any) => {
    if (!isVerified) {
      toast.error("Business verification required to edit listings.");
      setVerificationModalOpen(true);
      return;
    }
    setEditingItem(item);
    setFormListingType(item.listing_type === 'service' ? 'service' : 'product');
    setFormModalOpen(true);
  };

  const handleNavigateTab = (tab: string) => {
    if (!isVerified && tab !== 'overview' && tab !== 'profile') {
      toast.error("Business verification required! Commercial management tools are locked until your business is verified.");
      setVerificationModalOpen(true);
      return;
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTabChange = (tab: string) => {
    if (!isVerified && tab !== 'overview' && tab !== 'profile') {
      toast.error("Business verification required! Business management tools are locked until your business is verified with NIN or CAC.");
      setVerificationModalOpen(true);
      return;
    }
    setActiveTab(tab);
  };

  const renderLockedGate = (featureTitle: string) => (
    <Card className="border-dashed border-amber-500/50 bg-amber-50/20 dark:bg-amber-950/10 p-8 sm:p-12 text-center rounded-3xl space-y-4">
      <div className="h-16 w-16 rounded-3xl bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 grid place-items-center mx-auto shadow-md">
        <Lock className="h-8 w-8" />
      </div>
      <div className="space-y-1.5 max-w-md mx-auto">
        <div className="flex items-center justify-center gap-2">
          <h3 className="text-lg font-black text-foreground">{featureTitle} Locked</h3>
          <Badge variant="outline" className="border-amber-500 bg-amber-100 text-amber-800 text-[10px] font-black">Not Verified</Badge>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Business verification is required to access {featureTitle.toLowerCase()} and create listings. Unverified businesses only have an ordinary profile page. Verify your business with NIN or CAC to unlock full business management access.
        </p>
      </div>
      <div className="pt-2 flex items-center justify-center gap-3 flex-wrap">
        <Button
          onClick={() => setVerificationModalOpen(true)}
          className="h-11 px-6 text-xs font-black bg-amber-600 hover:bg-amber-700 text-white rounded-2xl shadow-md cursor-pointer"
        >
          <ShieldAlert className="h-4 w-4 mr-1.5" />
          Verify Business Now
        </Button>
        <Button
          variant="outline"
          onClick={() => setActiveTab('profile')}
          className="h-11 px-4 text-xs font-bold rounded-2xl cursor-pointer"
        >
          Edit Ordinary Profile
        </Button>
      </div>
    </Card>
  );

  // Derived Lists
  const allProducts = listings.filter((l) => l.listing_type !== 'service');
  const allServices = listings.filter((l) => l.listing_type === 'service');

  // Filtered Products
  const filteredProducts = allProducts.filter((p) => {
    const matchesSearch = !productSearch || p.title?.toLowerCase().includes(productSearch.toLowerCase()) || p.description?.toLowerCase().includes(productSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (productFilter === 'active') return p.is_active !== false;
    if (productFilter === 'featured') return p.is_featured;
    return true;
  });

  // Filtered Services
  const filteredServices = allServices.filter((s) => {
    const matchesSearch = !serviceSearch || s.title?.toLowerCase().includes(serviceSearch.toLowerCase()) || s.description?.toLowerCase().includes(serviceSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (serviceFilter === 'active') return s.is_active !== false;
    if (serviceFilter === 'featured') return s.is_featured;
    return true;
  });

  // Filtered All Listings
  const filteredAllListings = listings.filter((item) => {
    const matchesSearch = !allListingsSearch || item.title?.toLowerCase().includes(allListingsSearch.toLowerCase()) || item.description?.toLowerCase().includes(allListingsSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (allListingsFilter === 'products') return item.listing_type !== 'service';
    if (allListingsFilter === 'services') return item.listing_type === 'service';
    if (allListingsFilter === 'featured') return item.is_featured;
    return true;
  });

  const effectiveSlug = profile?.slug || profile?.business_slug || userProfile?.business_slug;
  const storefrontPath = effectiveSlug ? `/b/${effectiveSlug}` : `/user/${userId}`;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
        <p className="text-xs font-bold">Loading My Business Workspace...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-6xl mx-auto pb-12">
      {/* ========================================================================= */}
      {/* 1. WORKSPACE HEADER & IDENTITY BAR                                        */}
      {/* ========================================================================= */}
      <Card className="border-border/70 overflow-hidden shadow-sm bg-gradient-to-r from-card via-card to-muted/30">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            {/* Identity & Basic Details */}
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative h-14 w-14 sm:h-16 sm:w-16 rounded-2xl overflow-hidden border-2 border-orange-500/30 bg-muted shrink-0 shadow-md">
                {profile?.logo_url ? (
                  <img
                    src={profile.logo_url}
                    alt={profile.business_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-orange-500 to-red-600 text-white font-black text-xl">
                    {profile?.business_name ? profile.business_name.slice(0, 2).toUpperCase() : 'GB'}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-xl font-black text-foreground truncate max-w-xs sm:max-w-md">
                    {profile?.business_name || 'My Business'}
                  </h1>
                  <BusinessVerificationBadge
                    status={verificationRecord?.status}
                    isVerified={verificationRecord?.verified_badge_granted}
                    size="sm"
                    onClick={() => setVerificationModalOpen(true)}
                  />
                </div>

                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                  <span className="font-semibold">
                    {allProducts.length} {allProducts.length === 1 ? 'Product' : 'Products'}
                  </span>
                  <span>•</span>
                  <span className="font-semibold">
                    {allServices.length} {allServices.length === 1 ? 'Service' : 'Services'}
                  </span>
                  <span>•</span>
                  <button
                    onClick={() => window.open(storefrontPath, '_blank')}
                    className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-700 font-bold hover:underline"
                  >
                    View Storefront
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Primary Action Buttons */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {isEnabled('vixora_business_agent') && (
                <Button
                  onClick={() => openAgentWithPrompt('')}
                  className="flex-1 sm:flex-initial h-11 px-4 text-xs font-black bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:from-violet-700 hover:to-purple-700 text-white shadow-lg shadow-purple-500/25 rounded-2xl transition-all cursor-pointer flex items-center gap-1.5 border border-white/20"
                >
                  <Bot className="h-4 w-4" />
                  <span>Ask AI Agent</span>
                  <Sparkles className="h-3 w-3 text-amber-300 animate-pulse" />
                </Button>
              )}

              {isVerified ? (
                <Button
                  onClick={handleOpenChoiceModal}
                  className="flex-1 sm:flex-initial h-11 px-5 text-xs font-black bg-gradient-to-r from-orange-500 via-red-500 to-pink-600 hover:from-orange-600 hover:to-red-700 text-white shadow-lg shadow-orange-500/20 rounded-2xl transition-all cursor-pointer"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  Add Listing
                </Button>
              ) : (
                <Button
                  onClick={() => setVerificationModalOpen(true)}
                  className="flex-1 sm:flex-initial h-11 px-5 text-xs font-black bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 hover:from-amber-600 hover:to-red-700 text-white shadow-lg shadow-amber-500/20 rounded-2xl transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <ShieldAlert className="h-4 w-4" />
                  <span>Verify Business</span>
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* 2. WORKSPACE TABS NAVIGATION BAR                                          */}
      {/* ========================================================================= */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        <div className="overflow-x-auto no-scrollbar pb-1">
          <TabsList className="h-12 p-1 bg-muted/60 border border-border/60 rounded-2xl inline-flex w-auto min-w-full sm:min-w-0 justify-start sm:justify-center gap-1">
            <TabsTrigger value="overview" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Store className="h-3.5 w-3.5 text-orange-500" />
              Overview
            </TabsTrigger>

            <TabsTrigger value="profile" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Building2 className="h-3.5 w-3.5 text-blue-500" />
              Business Profile
            </TabsTrigger>

            <TabsTrigger value="products" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Package className="h-3.5 w-3.5 text-blue-600" />
              Products ({allProducts.length})
              {!isVerified && <Lock className="h-3 w-3 text-amber-500 ml-1 inline" />}
            </TabsTrigger>

            <TabsTrigger value="services" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Zap className="h-3.5 w-3.5 text-purple-600" />
              Services ({allServices.length})
              {!isVerified && <Lock className="h-3 w-3 text-amber-500 ml-1 inline" />}
            </TabsTrigger>

            <TabsTrigger value="listings" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Layers className="h-3.5 w-3.5 text-emerald-600" />
              All Listings ({listings.length})
              {!isVerified && <Lock className="h-3 w-3 text-amber-500 ml-1 inline" />}
            </TabsTrigger>

            <TabsTrigger value="storefront" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Share2 className="h-3.5 w-3.5 text-cyan-600" />
              Storefront
              {!isVerified && <Lock className="h-3 w-3 text-amber-500 ml-1 inline" />}
            </TabsTrigger>

            <TabsTrigger value="advertising" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Megaphone className="h-3.5 w-3.5 text-orange-600" />
              Promote
              {!isVerified && <Lock className="h-3 w-3 text-amber-500 ml-1 inline" />}
            </TabsTrigger>

            {isVerified && (
              <TabsTrigger value="naira-wallet" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                Naira Wallet
              </TabsTrigger>
            )}

            <TabsTrigger value="performance" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
              Performance
              {!isVerified && <Lock className="h-3 w-3 text-amber-500 ml-1 inline" />}
            </TabsTrigger>

            {canAccessBusinessInside && (
              <TabsTrigger value="business-inside" className="rounded-xl text-xs font-bold px-3 sm:px-4 h-10 gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                Business Inside
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: OVERVIEW / WORKSPACE HUB                                           */}
        {/* ========================================================================= */}
        <TabsContent value="overview" className="space-y-4">
          {/* Vixora AI Business Copilot Card */}
          {isEnabled('vixora_business_agent') && (
            <Card className="border-0 shadow-xl rounded-3xl overflow-hidden bg-gradient-to-br from-violet-950 via-slate-900 to-purple-950 text-white">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-violet-600 via-purple-600 to-fuchsia-500 text-white grid place-items-center shrink-0 shadow-lg ring-2 ring-violet-400/30">
                      <Bot className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base sm:text-lg font-black text-white">
                          Vixora AI Business Copilot
                        </h3>
                        <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30 text-[10px] font-bold">
                          AUTONOMOUS AGENT
                        </Badge>
                      </div>
                      <p className="text-xs text-violet-200/80 mt-0.5 leading-relaxed max-w-xl">
                        Your intelligent store manager. Ask Vixora AI to create products, publish professional services, adjust prices, edit descriptions, update your WhatsApp contact, or design promotional flyers.
                      </p>
                    </div>
                  </div>

                  <Button
                    onClick={() => openAgentWithPrompt('')}
                    className="bg-white text-slate-900 hover:bg-violet-100 font-black text-xs h-10 px-4 rounded-xl shadow-md shrink-0 w-full sm:w-auto cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1.5 text-violet-600" />
                    Open AI Copilot
                  </Button>
                </div>

                {/* Quick Action Prompt Chips */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
                  <span className="text-[11px] font-bold text-violet-300 shrink-0">Quick Actions:</span>
                  {[
                    { label: "Add product with price", prompt: "Create a new product for my store with price ₦" },
                    { label: "Update product pricing", prompt: "Update the price of my product" },
                    { label: "Publish a service", prompt: "Add a new professional service to my storefront" },
                    { label: "Update store phone & address", prompt: "Update my business phone and store address" },
                    { label: "Design promo flyer", prompt: "Generate a marketing flyer for my products" },
                  ].map((chip, idx) => (
                    <button
                      key={idx}
                      onClick={() => openAgentWithPrompt(chip.prompt)}
                      className="shrink-0 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-medium text-violet-100 border border-white/15 transition-all text-left cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Business Management Access Gate Card if not verified */}
          {!isVerified && (
            <Card className="border-amber-500/50 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent shadow-sm overflow-hidden rounded-3xl">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="h-12 w-12 rounded-2xl bg-amber-500 text-white grid place-items-center shrink-0 shadow-lg shadow-amber-500/25">
                      <ShieldAlert className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-black text-foreground">
                          Verification Required for Business Management
                        </h3>
                        <Badge variant="outline" className="border-amber-500/60 bg-amber-100 text-amber-800 text-[10px] font-black">
                          Not Verified
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed max-w-2xl">
                        Unverified businesses cannot create listings and do not have access to business management tools (products, services, storefront customization, or advertising) until verified with NIN or CAC. You currently have an ordinary profile page.
                      </p>
                    </div>
                  </div>

                  <Button
                    onClick={() => setVerificationModalOpen(true)}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-black text-xs h-11 px-5 rounded-2xl shadow-md shrink-0 w-full sm:w-auto cursor-pointer"
                  >
                    <ShieldAlert className="h-4 w-4 mr-1.5" />
                    {verificationRecord?.status === 'FLAGGED_FOR_MANUAL_REVIEW' ? 'Check Review Status' : 'Verify Business Identity'}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-amber-200/50 text-xs">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Listing Creation: <strong>Locked</strong></span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Business Manage Tools: <strong>Locked</strong></span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <Store className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>Ordinary Profile Page: <strong>Active</strong></span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Quick Metrics & Highlights */}
          <div className={`grid grid-cols-2 ${isVerified ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-4'} gap-3`}>
            <Card
              onClick={() => handleNavigateTab('products')}
              className="border-border/70 hover:border-blue-500/50 cursor-pointer transition-all shadow-sm group"
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Products</span>
                  <div className="h-8 w-8 rounded-xl bg-blue-500/10 text-blue-600 grid place-items-center group-hover:scale-110 transition-transform">
                    <Package className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-black text-foreground mt-2">{allProducts.length}</p>
                <p className="text-[11px] text-blue-600 font-bold mt-0.5 flex items-center gap-1">
                  Manage Products <ArrowRight className="h-3 w-3" />
                </p>
              </CardContent>
            </Card>

            <Card
              onClick={() => handleNavigateTab('services')}
              className="border-border/70 hover:border-purple-500/50 cursor-pointer transition-all shadow-sm group"
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Services</span>
                  <div className="h-8 w-8 rounded-xl bg-purple-500/10 text-purple-600 grid place-items-center group-hover:scale-110 transition-transform">
                    <Zap className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-black text-foreground mt-2">{allServices.length}</p>
                <p className="text-[11px] text-purple-600 font-bold mt-0.5 flex items-center gap-1">
                  Manage Services <ArrowRight className="h-3 w-3" />
                </p>
              </CardContent>
            </Card>

            <Card
              onClick={() => handleNavigateTab('storefront')}
              className="border-border/70 hover:border-emerald-500/50 cursor-pointer transition-all shadow-sm group"
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Storefront</span>
                  <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 grid place-items-center group-hover:scale-110 transition-transform">
                    <Store className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-black text-emerald-600 mt-2">Active</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                  Preview & Share <ArrowRight className="h-3 w-3" />
                </p>
              </CardContent>
            </Card>

            <Card
              onClick={() => handleNavigateTab('advertising')}
              className="border-border/70 hover:border-orange-500/50 cursor-pointer transition-all shadow-sm group"
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Promotion</span>
                  <div className="h-8 w-8 rounded-xl bg-orange-500/10 text-orange-600 grid place-items-center group-hover:scale-110 transition-transform">
                    <Megaphone className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-black text-orange-600 mt-2">Promote</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                  Ads & Syndicates <ArrowRight className="h-3 w-3" />
                </p>
              </CardContent>
            </Card>

            {isVerified && (
              <Card
                onClick={() => handleNavigateTab('naira-wallet')}
                className="col-span-2 sm:col-span-1 border-emerald-500/30 hover:border-emerald-500 cursor-pointer transition-all shadow-sm group bg-emerald-50/30 dark:bg-emerald-950/15"
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Naira Wallet</span>
                    <div className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 grid place-items-center group-hover:scale-110 transition-transform">
                      <Banknote className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
                    ₦{Number(taskWallet?.balance || 0).toLocaleString()}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-0.5 flex items-center gap-1">
                    Manage Wallet <ArrowRight className="h-3 w-3" />
                  </p>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Verified Business Exclusive: The Business Inside Your Business Card */}
          {canAccessBusinessInside && (
            <div className="p-4 sm:p-5 rounded-2xl bg-[#070B13] border border-emerald-500/30 text-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 shadow-md">
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-400">
                  Verified Business Revenue Lab · 18 Industries
                </p>
                <h4 className="text-sm sm:text-base font-bold text-white">
                  The Business Inside Your Business
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                  Discover hidden Naira revenue streams inside your existing customers, space, or assets—simulate extra monthly profit and launch with GGD Syndicate &amp; Banner Ads.
                </p>
              </div>
              <Button
                onClick={() => setActiveTab('business-inside')}
                className="bg-gradient-to-r from-emerald-400 to-amber-400 hover:brightness-105 text-slate-950 font-bold text-xs h-10 px-4 rounded-xl shrink-0 w-full sm:w-auto cursor-pointer"
              >
                Launch Revenue Lab <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            </div>
          )}

          {/* Quick Add Banner (Only for Verified Businesses) */}
          {isVerified ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div
                onClick={handleAddDirectProduct}
                className="p-4 rounded-2xl border-2 border-dashed border-blue-300 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 hover:border-blue-500 cursor-pointer transition-all flex items-center gap-3.5 group"
              >
                <div className="h-11 w-11 rounded-xl bg-blue-600 text-white grid place-items-center shadow-md group-hover:scale-105 transition-transform shrink-0">
                  <Package className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-black text-foreground group-hover:text-blue-600 transition-colors">
                    + Add New Product
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Physical goods, fashion, merchandise, or digital items.
                  </p>
                </div>
                <Plus className="h-5 w-5 text-blue-600 shrink-0" />
              </div>

              <div
                onClick={handleAddDirectService}
                className="p-4 rounded-2xl border-2 border-dashed border-purple-300 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20 hover:border-purple-500 cursor-pointer transition-all flex items-center gap-3.5 group"
              >
                <div className="h-11 w-11 rounded-xl bg-purple-600 text-white grid place-items-center shadow-md group-hover:scale-105 transition-transform shrink-0">
                  <Zap className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-black text-foreground group-hover:text-purple-600 transition-colors">
                    + Add New Service
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Consultation, repairs, agency work, or custom gigs.
                  </p>
                </div>
                <Plus className="h-5 w-5 text-purple-600 shrink-0" />
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl border-2 border-dashed border-amber-300 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-amber-500 text-white grid place-items-center shadow-md shrink-0">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-foreground">Active Mode: Ordinary Profile Page</h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Update your business name, bio, telephone, and address. Product/service listing creation is unlocked upon identity verification.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActiveTab('profile')}
                className="h-9 px-4 text-xs font-bold rounded-xl shrink-0 border-amber-300 hover:bg-amber-100 dark:border-amber-700 cursor-pointer"
              >
                Edit Ordinary Profile
              </Button>
            </div>
          )}

          {/* Recent Listings Preview */}
          <Card className="border-border/70 shadow-sm">
            <div className="p-4 border-b border-border/60 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-foreground">Recent Listings</h3>
                <p className="text-xs text-muted-foreground">Your most recently updated products and services</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleNavigateTab('listings')}
                className="h-8 text-xs font-bold text-orange-600"
              >
                View All ({listings.length})
              </Button>
            </div>
            <CardContent className="p-4">
              {listings.length === 0 ? (
                <div className="text-center py-10">
                  <ShoppingBag className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm font-bold text-foreground">No listings created yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                    Start by adding your first product or service to publish on your public storefront.
                  </p>
                  <Button
                    onClick={handleOpenChoiceModal}
                    className="mt-4 h-10 text-xs font-black bg-orange-600 text-white rounded-xl shadow"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Create First Listing
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {listings.slice(0, 3).map((item) => (
                    <ProductCardItem
                      key={item.id}
                      item={item}
                      onEdit={handleEditItem}
                      onRefresh={fetchWorkspaceData}
                      userCredits={userProfile?.credits || 0}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 2: BUSINESS PROFILE SECTION                                           */}
        {/* ========================================================================= */}
        <TabsContent value="profile">
          <BusinessProfileSection
            profile={profile}
            setProfile={setProfile}
            categories={categories}
            onSaved={fetchWorkspaceData}
          />
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 3: DEDICATED PRODUCTS TAB                                             */}
        {/* ========================================================================= */}
        <TabsContent value="products" className="space-y-4">
          {!isVerified ? (
            renderLockedGate("Products Catalog & Inventory")
          ) : (
            <>
              {/* Top Bar for Products */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                    <Package className="h-5 w-5 text-blue-600" />
                    Products Catalog
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Manage all physical and digital merchandise for your business.
                  </p>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {isEnabled('vixora_business_agent') && (
                    <Button
                      onClick={() => openAgentWithPrompt('Create a new product with price')}
                      variant="outline"
                      className="h-10 px-3 text-xs font-bold border-violet-500/40 text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-xl cursor-pointer flex items-center gap-1.5"
                    >
                      <Bot className="h-4 w-4 text-violet-600" />
                      <span>Add with AI</span>
                    </Button>
                  )}
                  <Button
                    onClick={handleAddDirectProduct}
                    className="h-10 px-4 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md cursor-pointer"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Product
                  </Button>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products by title or description..."
                    className="pl-9 h-10 text-xs rounded-xl"
                  />
                </div>

                <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-xl border border-border/50">
                  <Button
                    size="sm"
                    variant={productFilter === 'all' ? 'default' : 'ghost'}
                    onClick={() => setProductFilter('all')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5"
                  >
                    All ({allProducts.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={productFilter === 'active' ? 'default' : 'ghost'}
                    onClick={() => setProductFilter('active')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5"
                  >
                    Active
                  </Button>
                  <Button
                    size="sm"
                    variant={productFilter === 'featured' ? 'default' : 'ghost'}
                    onClick={() => setProductFilter('featured')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5 text-amber-600"
                  >
                    <Crown className="h-3 w-3 mr-1 fill-amber-500" />
                    Featured
                  </Button>
                </div>
              </div>

              {/* Products List */}
              {filteredProducts.length === 0 ? (
                <Card className="border-border/70 border-dashed">
                  <CardContent className="p-8 text-center">
                    <Package className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-sm font-bold text-foreground">
                      {allProducts.length === 0
                        ? "Your business doesn't have any products yet."
                        : "No products match your search or filter."}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                      Add physical or digital items to sell through your storefront and share directly on WhatsApp.
                    </p>
                    {allProducts.length === 0 && (
                      <Button
                        onClick={handleAddDirectProduct}
                        className="mt-4 h-10 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow"
                      >
                        <Plus className="h-4 w-4 mr-1" />
                        Add First Product
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredProducts.map((p) => (
                    <ProductCardItem
                      key={p.id}
                      item={p}
                      onEdit={handleEditItem}
                      onRefresh={fetchWorkspaceData}
                      userCredits={userProfile?.credits || 0}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 4: DEDICATED SERVICES TAB                                             */}
        {/* ========================================================================= */}
        <TabsContent value="services" className="space-y-4">
          {!isVerified ? (
            renderLockedGate("Services Management")
          ) : (
            <>
              {/* Top Bar for Services */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                    <Zap className="h-5 w-5 text-purple-600" />
                    Services & Offerings
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Manage your professional services, consultation packages, and client offerings.
                  </p>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {isEnabled('vixora_business_agent') && (
                    <Button
                      onClick={() => openAgentWithPrompt('Add a new professional service with price')}
                      variant="outline"
                      className="h-10 px-3 text-xs font-bold border-violet-500/40 text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-xl cursor-pointer flex items-center gap-1.5"
                    >
                      <Bot className="h-4 w-4 text-violet-600" />
                      <span>Add with AI</span>
                    </Button>
                  )}
                  <Button
                    onClick={handleAddDirectService}
                    className="h-10 px-4 text-xs font-black bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-md cursor-pointer"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Service
                  </Button>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search services by title or description..."
                    className="pl-9 h-10 text-xs rounded-xl"
                  />
                </div>

                <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-xl border border-border/50">
                  <Button
                    size="sm"
                    variant={serviceFilter === 'all' ? 'default' : 'ghost'}
                    onClick={() => setServiceFilter('all')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5"
                  >
                    All ({allServices.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={serviceFilter === 'active' ? 'default' : 'ghost'}
                    onClick={() => setServiceFilter('active')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5"
                  >
                    Active
                  </Button>
                  <Button
                    size="sm"
                    variant={serviceFilter === 'featured' ? 'default' : 'ghost'}
                    onClick={() => setServiceFilter('featured')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5 text-amber-600"
                  >
                    <Crown className="h-3 w-3 mr-1 fill-amber-500" />
                    Featured
                  </Button>
                </div>
              </div>

              {/* Services List */}
              {filteredServices.length === 0 ? (
                <Card className="border-border/70 border-dashed">
                  <CardContent className="p-8 text-center">
                    <Zap className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-sm font-bold text-foreground">
                      {allServices.length === 0
                        ? "Your business doesn't have any services yet."
                        : "No services match your search or filter."}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                      List your professional skills, consultations, and deliverables so clients can inquire directly.
                    </p>
                    {allServices.length === 0 && (
                      <Button
                        onClick={handleAddDirectService}
                        className="mt-4 h-10 text-xs font-black bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow"
                      >
                        <Plus className="h-4 w-4 mr-1" />
                        Add First Service
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredServices.map((s) => (
                    <ProductCardItem
                      key={s.id}
                      item={s}
                      onEdit={handleEditItem}
                      onRefresh={fetchWorkspaceData}
                      userCredits={userProfile?.credits || 0}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 5: ALL LISTINGS (UNIFIED SEPARATION)                                   */}
        {/* ========================================================================= */}
        <TabsContent value="listings" className="space-y-4">
          {!isVerified ? (
            renderLockedGate("All Listings Catalog")
          ) : (
            <>
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                    <Layers className="h-5 w-5 text-emerald-600" />
                    All Listings Catalog
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Consolidated overview of all {allProducts.length} Products and {allServices.length} Services.
                  </p>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleAddDirectProduct}
                    className="flex-1 sm:flex-initial h-10 text-xs font-bold text-blue-600 border-blue-200 hover:bg-blue-50"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Product
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleAddDirectService}
                    className="flex-1 sm:flex-initial h-10 text-xs font-bold text-purple-600 border-purple-200 hover:bg-purple-50"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Service
                  </Button>
                </div>
              </div>

              {/* Search and Filters */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={allListingsSearch}
                    onChange={(e) => setAllListingsSearch(e.target.value)}
                    placeholder="Search across all listings..."
                    className="pl-9 h-10 text-xs rounded-xl"
                  />
                </div>

                <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-xl border border-border/50 overflow-x-auto no-scrollbar">
                  <Button
                    size="sm"
                    variant={allListingsFilter === 'all' ? 'default' : 'ghost'}
                    onClick={() => setAllListingsFilter('all')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5 shrink-0"
                  >
                    All ({listings.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={allListingsFilter === 'products' ? 'default' : 'ghost'}
                    onClick={() => setAllListingsFilter('products')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5 shrink-0 text-blue-600"
                  >
                    Products ({allProducts.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={allListingsFilter === 'services' ? 'default' : 'ghost'}
                    onClick={() => setAllListingsFilter('services')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5 shrink-0 text-purple-600"
                  >
                    Services ({allServices.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={allListingsFilter === 'featured' ? 'default' : 'ghost'}
                    onClick={() => setAllListingsFilter('featured')}
                    className="h-8 text-xs font-bold rounded-lg px-2.5 shrink-0 text-amber-600"
                  >
                    Featured
                  </Button>
                </div>
              </div>

              {/* Listings List */}
              {filteredAllListings.length === 0 ? (
                <Card className="border-border/70 border-dashed">
                  <CardContent className="p-8 text-center">
                    <ShoppingBag className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-sm font-bold text-foreground">No listings found</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Click the buttons above to add your first product or service.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredAllListings.map((item) => (
                    <ProductCardItem
                      key={item.id}
                      item={item}
                      onEdit={handleEditItem}
                      onRefresh={fetchWorkspaceData}
                      userCredits={userProfile?.credits || 0}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 6: STOREFRONT SECTION                                                 */}
        {/* ========================================================================= */}
        <TabsContent value="storefront">
          {!isVerified ? (
            renderLockedGate("Storefront Customization")
          ) : (
            <StorefrontSection
              profile={profile}
              setProfile={setProfile}
              listings={listings}
              userId={userId}
              onNavigateToTab={handleNavigateTab}
            />
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 7: ADVERTISING & PROMOTION SECTION                                    */}
        {/* ========================================================================= */}
        <TabsContent value="advertising">
          {!isVerified ? (
            renderLockedGate("Advertising & Promotion")
          ) : (
            <AdvertisingSection
              businessName={profile?.business_name || 'Your Business'}
              userId={userId}
              nairaWalletBalance={Number(taskWallet?.balance || 0)}
              onManageWallet={() => handleNavigateTab('naira-wallet')}
              onNavigateToTab={handleNavigateTab}
            />
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 8: VERIFIED SYNDICATE NAIRA WALLET MANAGEMENT                         */}
        {/* ========================================================================= */}
        {isVerified && (
          <TabsContent value="naira-wallet">
            <TaskWalletFunding
              isVerifiedBusiness={true}
              credits={userProfile?.credits || 0}
              onWalletUpdated={(w) => setTaskWallet(w)}
              onNavigate={onNavigate}
            />
          </TabsContent>
        )}

        {/* ========================================================================= */}
        {/* TAB 8: PERFORMANCE SECTION                                                */}
        {/* ========================================================================= */}
        <TabsContent value="performance">
          {!isVerified ? (
            renderLockedGate("Performance & Analytics")
          ) : (
            <PerformanceSection
              profile={profile}
              listings={listings}
              userId={userId}
              onNavigateToTab={handleNavigateTab}
            />
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 9: THE BUSINESS INSIDE YOUR BUSINESS (VERIFIED & ACTIVATED ONLY)      */}
        {/* ========================================================================= */}
        {canAccessBusinessInside && (
          <TabsContent value="business-inside">
            <BusinessInsideModule onNavigate={onNavigate} />
          </TabsContent>
        )}
      </Tabs>

      {/* ========================================================================= */}
      {/* 3. MODALS & FORMS                                                         */}
      {/* ========================================================================= */}

      {/* Choice Modal: "What do you want to add?" [Product] [Service] */}
      <AddListingChoiceModal
        open={choiceModalOpen}
        onOpenChange={setChoiceModalOpen}
        onSelectType={handleSelectTypeFromChoice}
        isVerified={isVerified}
        onVerify={() => setVerificationModalOpen(true)}
      />

      {/* Listing Form Modal: Handles creating & editing Products and Services */}
      <ListingFormModal
        open={formModalOpen}
        onOpenChange={setFormModalOpen}
        listingType={formListingType}
        editingItem={editingItem}
        businessProfileId={profile?.id}
        userId={userId}
        onSaved={fetchWorkspaceData}
        isVerified={isVerified}
        onVerify={() => setVerificationModalOpen(true)}
      />

      {/* Business Verification Engine Modal */}
      {userId && (
        <BusinessVerificationModal
          open={verificationModalOpen}
          onOpenChange={setVerificationModalOpen}
          userId={userId}
          businessProfileId={profile?.id}
          currentProfileName={userProfile?.display_name || profile?.business_name}
          currentBusinessName={profile?.business_name}
          onVerificationComplete={fetchWorkspaceData}
        />
      )}

      {/* Vixora AI Business Copilot Modal */}
      <VixoraBusinessAiAgentModal
        isOpen={agentModalOpen}
        onClose={() => setAgentModalOpen(false)}
        onRefreshData={fetchWorkspaceData}
        initialPrompt={agentInitialPrompt}
      />
    </div>
  );
};

export default BusinessStorefront;
