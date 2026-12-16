import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Trash2, Key, Copy, Loader2, Crown } from "lucide-react";
import { toast } from "sonner";
import { supabase, SUPABASE_URL } from "@/integrations/supabase/client";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { isBannerAdvert } from "@/lib/bannerAds";
import { ensureUserProfileAndReferral } from "@/services/referralService";
import { syncPendingTransfersForUser } from "@/services/transferService";
import { getCurrentUser } from "@/services/authService";
import { safeStorage } from "@/utils/safeStorage";
import { safeNonNegativeInt } from "@/lib/taskWorkflow";
import {
  consumeAndSyncPendingSignupLocation,
  saveUserLocation,
} from "@/services/locationService";

import MobileFooterMenu from "@/components/MobileFooterMenu";
import NotificationBell from "@/components/NotificationBell";
import BusinessGrowthDashboard from "@/components/BusinessGrowthDashboard";
import SlideCarousel from "@/components/SlideCarousel";
import TaskList from "@/components/TaskList";
import SupportPage from "@/components/SupportPage";
import SideNavMenu from "@/components/SideNavMenu";
import ErrorBoundary from "@/components/ErrorBoundary";
import { SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import BusinessTaskCreator from "@/components/BusinessTaskCreator";
import SyndicateDashboard from "@/components/SyndicateDashboard";
import SyndicateWallet from "@/components/SyndicateWallet";
import UpgradePage from "@/components/UpgradePage";
import PremiumUpgrade from "@/components/PremiumUpgrade";
import CreditFunding from "@/components/CreditFunding";
import CreditTransfer from "@/components/CreditTransfer";
import WalletHub from "@/components/WalletHub";
import CreditRedeemAirtime from "@/components/CreditRedeemAirtime";
import SyndicateApplicationForm from "@/components/SyndicateApplicationForm";
import AboutPage from "@/components/AboutPage";
import SetupWizard from "@/components/SetupWizard";
import PromotionalContent from "@/components/PromotionalContent";
import PremiumRenewalBanner from "@/components/PremiumRenewalBanner";
const VixoraChatWorkspace = lazy(() => import('@/vixora/components/VixoraChatWorkspace'));

import AdDisplayPreview from "@/components/AdDisplayPreview";
import MarketingAppsMarketplace from "@/components/MarketingAppsMarketplace";
import BusinessStorefront from "@/components/BusinessStorefront";
import BusinessDirectory from "@/components/BusinessDirectory";
import UserGuide from "@/components/UserGuide";
import NotificationsPage from "@/components/NotificationsPage";
import ApiDocumentation from "@/components/ApiDocumentation";

import BusinessGuide from "@/components/BusinessGuide";
import SyndicateGuide from "@/components/SyndicateGuide";
import UserProfilePage from "@/components/UserProfilePage";
import LinkShortener from "@/components/LinkShortener";
import ReferralsPage from "@/components/ReferralsPage";
import CampaignAnalytics from "@/components/CampaignAnalytics";
import SyndicatePayouts from "@/components/SyndicatePayouts";
import GGDInbox from "@/components/GGDInbox";
import CampaignsHub from "@/components/CampaignsHub";
import CreateFab from "@/components/CreateFab";

import { usePremiumSettings } from "@/hooks/usePremiumSettings";
import ggdLogo from '@/assets/ggd-logo.png';
import GlobalSearchBar from "@/components/GlobalSearchBar";
import HomeDashboard from "@/components/HomeDashboard";
import BusinessProfileWizard from "@/components/BusinessProfileWizard";
import CommunityFeed from "@/components/CommunityFeed";
import AdminEmailStudio from "@/components/admin/AdminEmailStudio";
import ContactGainHub from "@/components/ContactGainHub";
import { FavoritesQuickButton } from "@/components/favorites/FavoritesQuickButton";
import { FavoritesPage } from "@/components/favorites/FavoritesPage";
import { HeaderWallets } from "@/components/wallet/HeaderWallets";
import { useScrollNavVisibility } from "@/hooks/useScrollNavVisibility";
import BrandJingleStudio from "@/components/BrandJingleStudio";
import { usePresence } from "@/contexts/PresenceContext";
import {
  OnlineNavigatorHeaderButton,
  OnlineNavigatorPanel,
} from "@/components/presence/OnlineNavigator";
import BusinessInsideModule from "@/components/growth/BusinessInsideModule";
import { useVerifiedBusinessAccess } from "@/hooks/useVerifiedBusinessAccess";
import { GGD_TASK_WALLET_UPDATED_EVENT } from "@/components/TaskWalletFunding";
import {
  GGD_PAYSTACK_VERIFIED_EVENT,
  PaystackVerifyResult,
  markReferenceNotified,
  resumePendingPaystackVerifications,
} from "@/services/paystackService";

interface Ad {
  id: string;
  title: string;
  description: string;
  image_url: string | null;
  target_url: string;
  is_active: boolean;
  impressions: number;
  clicks: number;
  created_at: string;
  expires_at: string | null;
}

interface ApiKey {
  id: string;
  api_key: string;
  name: string;
  domain: string | null;
  is_active: boolean;
  requests_count: number;
  created_at: string;
}

interface DashboardProps {
  onLogout: () => void;
  userEmail: string;
  initialTab?: string;
}

const AvatarMenuButton = ({ avatarUrl, displayName, email, onOpenProfile }: { avatarUrl: string | null; displayName: string; email: string; onOpenProfile: () => void }) => {
  const initial = (displayName || email || 'U').trim().charAt(0).toUpperCase();
  const { isSelfOnline } = usePresence();
  return (
    <button
      type="button"
      onClick={onOpenProfile}
      aria-label="Edit Profile"
      title={isSelfOnline ? "Online — Click to Edit Profile & Visibility Settings" : "Offline Mode — Click to Edit Profile & Visibility Settings"}
      className="h-8 w-8 sm:h-9 sm:w-9 rounded-full ring-2 ring-orange-500/30 hover:ring-orange-500 hover:scale-105 active:scale-95 transition-all cursor-pointer relative group flex items-center justify-center shrink-0"
    >
      <Avatar className="h-8 w-8 sm:h-9 sm:w-9">
        {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName || 'User'} /> : null}
        <AvatarFallback className="bg-gradient-to-br from-orange-500 to-red-600 text-white text-xs font-bold">
          {initial}
        </AvatarFallback>
      </Avatar>
      <span
        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 border-2 border-background rounded-full ${
          isSelfOnline ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
        title={isSelfOnline ? 'Online' : 'Offline'}
      />
    </button>
  );
};

const Dashboard = ({ onLogout, userEmail, initialTab }: DashboardProps) => {
  const navigate = useNavigate();
  const [ads, setAds] = useState<Ad[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyDomain, setNewKeyDomain] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [currentTier, setCurrentTier] = useState<number>(0);
  const [premiumExpiresAt, setPremiumExpiresAt] = useState<string | null>(null);
  const [isBusiness, setIsBusiness] = useState(false);
  const [isSyndicate, setIsSyndicate] = useState(false);
  const [credits, setCredits] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);
  const [adCostCredits, setAdCostCredits] = useState(5);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (initialTab) return initialTab;
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      if (tabParam) return tabParam === 'ads-create' ? 'campaigns' : tabParam;
      const path = window.location.pathname.replace(/^\//, '').replace(/\/+$/, '');
      if (['inbox', 'chat', 'messages'].includes(path)) return 'inbox';
      if (['online', 'online-navigator'].includes(path)) return 'online';
      if (['community', 'feed'].includes(path)) return 'feed';
      if (['redeem', 'redeem-airtime', 'airtime'].includes(path)) return 'redeem-airtime';
      if (['jingle-studio', 'brand-jingle'].includes(path)) return 'jingle-studio';
      if (['business-inside', 'hidden-business', 'inside-business'].includes(path)) return 'business-inside';
      if (['wallet', 'tasks', 'campaigns', 'directory', 'marketplace', 'favorites', 'my-business', 'support'].includes(path)) return path;
      const saved = safeStorage.getItem('ggd_active_tab');
      if (saved) return saved;
    }
    return 'ads';
  });
  const [analyticsAdId, setAnalyticsAdId] = useState<string | null>(null);
  
  // YouTube-like scroll behavior: header and mobile footer hide on scroll down, reveal on scroll up
  const { isVisible: isNavVisible, showNav } = useScrollNavVisibility({ resetOnDeps: [activeTab] });
  const { isEnabled, aiChatEnabled, loading: togglesLoading } = useFeatureToggles();
  const {
    loading: businessAccessLoading,
    isVerifiedBusiness,
    canAccessBusinessInside,
  } = useVerifiedBusinessAccess();

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const isTabAllowed = (tab: string): boolean => {
    if (['ads-create', 'campaigns', 'advertising'].includes(tab)) {
      return isEnabled('banner_ads');
    }
    if (['tasks'].includes(tab)) {
      return isEnabled('credit_tasks');
    }
    if (['redeem', 'redeem-airtime', 'airtime'].includes(tab)) {
      return isEnabled('credit_airtime_redeem');
    }
    if (['feed', 'community'].includes(tab)) {
      return isEnabled('community_feed');
    }
    if (['inbox', 'chat', 'messages', 'online', 'online-navigator'].includes(tab)) {
      return isEnabled('chat_and_calls') || isEnabled('nav_inbox');
    }
    if (['vixora', 'vixora-creator', 'creator', 'vixora-studio', 'studio'].includes(tab)) {
      return !togglesLoading && aiChatEnabled;
    }
    if (['directory'].includes(tab)) {
      return isEnabled('business_directory');
    }
    if (['marketplace'].includes(tab)) {
      return isEnabled('marketing_apps_marketplace');
    }
    if (['smart-links'].includes(tab)) {
      return isEnabled('link_shortener');
    }
    if (['premium'].includes(tab)) {
      return isEnabled('premium_vip_upgrade');
    }
    if (['upgrade'].includes(tab)) {
      return isEnabled('co_owner_upgrade');
    }
    if (['contact-gain', 'contacts', 'contact_gain'].includes(tab)) {
      return isEnabled('contact_gain');
    }
    if (['favorites', 'saved', 'wishlist', 'bookmarks'].includes(tab)) {
      return isEnabled('save_favorite');
    }
    if (['jingle-studio', 'brand-jingle', 'jingle'].includes(tab)) {
      return isEnabled('brand_jingle_studio') || isAdmin;
    }
    if (['business-inside', 'hidden-business', 'inside-business'].includes(tab)) {
      return canAccessBusinessInside;
    }
    return true;
  };

  const startCreateAd = () => {
    setIsCreating(true);
  };

  const handleTabChange = (tab: string) => {
    let target = tab;
    if (!isTabAllowed(target)) {
      target = isEnabled('banner_ads') ? 'ads' : 'growth';
    }

    if (target === 'ads-create') {
      setActiveTab('campaigns');
      if (typeof window !== 'undefined') {
        try {
          safeStorage.setItem('ggd_active_tab', 'campaigns');
          const url = new URL(window.location.href);
          url.searchParams.set('tab', 'campaigns');
          window.history.replaceState(null, '', url.toString());
        } catch {}
      }
      startCreateAd();
      return;
    }
    setActiveTab(target);
    if (typeof window !== 'undefined') {
      try {
        safeStorage.setItem('ggd_active_tab', target);
        const url = new URL(window.location.href);
        url.searchParams.set('tab', target);
        window.history.replaceState(null, '', url.toString());
      } catch {}
    }
  };

  useEffect(() => {
    if (togglesLoading) return;
    if (
      businessAccessLoading &&
      ['business-inside', 'hidden-business', 'inside-business'].includes(activeTab)
    ) {
      return;
    }
    if (!isTabAllowed(activeTab)) {
      const fallbackTab = isEnabled('banner_ads') ? 'ads' : 'growth';
      setActiveTab(fallbackTab);
      if (typeof window !== 'undefined') {
        try {
          safeStorage.setItem('ggd_active_tab', fallbackTab);
          const url = new URL(window.location.href);
          url.searchParams.set('tab', fallbackTab);
          window.history.replaceState(null, '', url.toString());
        } catch {}
      }
    }
  }, [togglesLoading, businessAccessLoading, canAccessBusinessInside, activeTab, aiChatEnabled]);
  const [showWizard, setShowWizard] = useState(false);
  const [profileSetupComplete, setProfileSetupComplete] = useState<boolean | null>(null);
  const [whatsappGroupLink, setWhatsappGroupLink] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string>('');
  const premium = usePremiumSettings();
  // Premium subscription is considered active if not expired
  const subscriptionActive = !premiumExpiresAt || new Date(premiumExpiresAt) > new Date();
  const effectiveTier = subscriptionActive ? currentTier : 0;
  const maxAdDays = (premium.tiers.find(t => t.tier === effectiveTier)?.days) || premium.freeAdDays;
  // Effective premium (paid): master toggle off, admin, or active paid tier (1-4)
  const effectivePremium = !premium.enabled || isAdmin || (subscriptionActive && currentTier >= 1);

  const supabaseUrl = SUPABASE_URL;
  const dailyLoginCheckedUsersRef = useRef<Set<string>>(new Set());

  useEffect(() => { initDashboard(); }, []);

  // Real-time synchronization for profiles (credits)
  useEffect(() => {
    let subChannel: any = null;
    let isMounted = true;
    (async () => {
      try {
        const user = await getCurrentUser();
        if (!user || !isMounted) return;
        subChannel = supabase
          .channel(`dashboard-credits-sync-${user.id}`)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `user_id=eq.${user.id}` },
            (payload: any) => {
              if (payload.new && payload.new.credits !== undefined && payload.new.credits !== null && isMounted) {
                setCredits(safeNonNegativeInt(payload.new.credits, 0));
              }
            }
          )
          .subscribe();
      } catch (err) {
        console.warn("Real-time channel init skipped:", err);
      }
    })();

    return () => {
      isMounted = false;
      if (subChannel) {
        try {
          supabase.removeChannel(subChannel);
        } catch {}
      }
    };
  }, []);

  // Verified-business-only synchronization & initialization for task_wallets (₦ cash)
  useEffect(() => {
    if (!isVerifiedBusiness) {
      setWalletBalance(0);
      return;
    }

    let subChannel: any = null;
    let isMounted = true;

    const handleWalletEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail && typeof detail.balance === 'number' && isMounted) {
        setWalletBalance(detail.balance);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleWalletEvent);
    }

    (async () => {
      try {
        const uid = currentUserId || (await getCurrentUser())?.id;
        if (!uid || !isMounted) return;

        let { data: tw } = await supabase.from('task_wallets').select('*').eq('user_id', uid).maybeSingle();
        if (!tw) {
          await supabase.from('task_wallets').insert({ user_id: uid, balance: 0, total_funded: 0 } as any);
          const { data: createdTw } = await supabase.from('task_wallets').select('*').eq('user_id', uid).maybeSingle();
          tw = createdTw;
        }
        if (isMounted) {
          setWalletBalance(Number(tw?.balance || 0));
        }

        subChannel = supabase
          .channel(`dashboard-task-wallet-sync-${uid}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'task_wallets', filter: `user_id=eq.${uid}` },
            (payload: any) => {
              if (payload.new && typeof payload.new.balance === 'number' && isMounted) {
                setWalletBalance(payload.new.balance);
              }
            }
          )
          .subscribe();
      } catch (e) {
        console.warn('Dashboard verified task wallet sync:', e);
      }
    })();

    return () => {
      isMounted = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(GGD_TASK_WALLET_UPDATED_EVENT, handleWalletEvent);
      }
      if (subChannel) {
        try {
          supabase.removeChannel(subChannel);
        } catch {}
      }
    };
  }, [isVerifiedBusiness, currentUserId]);

  const applyPaystackOutcome = (result: PaystackVerifyResult) => {
    if (!result?.success) return;

    if (typeof result.new_credits === 'number') {
      setCredits(safeNonNegativeInt(result.new_credits, 0));
    }

    if (
      isVerifiedBusiness &&
      result.is_verified_business !== false &&
      typeof result.wallet_balance === 'number'
    ) {
      setWalletBalance(result.wallet_balance);
    }

    if (result.payment_type === 'premium_upgrade' || result.payment_type === 'vendor_upgrade') {
      setIsPremium(true);
    }

    if (result.payment_type === 'ad_extension') {
      void fetchAds();
    }

    if (result.reference && markReferenceNotified(result.reference)) {
      if (result.payment_type === 'task_wallet_funding' && isVerifiedBusiness && result.is_verified_business !== false) {
        toast.success(`🎉 +₦${Number(result.amount_naira || 0).toLocaleString()} credited to your Naira Wallet!`);
      } else if (typeof result.credits_added === 'number' && result.credits_added > 0) {
        toast.success(`🎉 +${result.credits_added.toLocaleString()} GGG Credits credited to your wallet!`);
      } else if (result.payment_type === 'premium_upgrade' || result.payment_type === 'vendor_upgrade') {
        toast.success('🎉 Premium access activated!');
      } else if (result.payment_type === 'user_activation' || result.activated) {
        toast.success('🎉 Account activated!');
      } else if (result.payment_type === 'ad_extension') {
        toast.success('🎉 Campaign extension confirmed!');
      }
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleVerifiedEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail as PaystackVerifyResult | undefined;
      if (detail?.success) {
        applyPaystackOutcome(detail);
      }
    };

    const handleResumeCheck = () => {
      if (currentUserId && !document.hidden) {
        void resumePendingPaystackVerifications(currentUserId);
      }
    };

    window.addEventListener(GGD_PAYSTACK_VERIFIED_EVENT, handleVerifiedEvent);
    window.addEventListener('focus', handleResumeCheck);
    document.addEventListener('visibilitychange', handleResumeCheck);

    return () => {
      window.removeEventListener(GGD_PAYSTACK_VERIFIED_EVENT, handleVerifiedEvent);
      window.removeEventListener('focus', handleResumeCheck);
      document.removeEventListener('visibilitychange', handleResumeCheck);
    };
  }, [currentUserId, isVerifiedBusiness]);

  const [searchParams] = useSearchParams();

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) {
      handleTabChange(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    const handler = (e: any) => { if (e?.detail) handleTabChange(e.detail); };
    window.addEventListener('ggd-nav', handler);
    return () => window.removeEventListener('ggd-nav', handler);
  }, []);

  const initDashboard = async () => {
    try {
      const user = await getCurrentUser();
      if (!user) {
        setLoading(false);
        return;
      }
      setCurrentUserId(user.id);
      setDisplayName(user.user_metadata?.display_name || user.email?.split('@')[0] || 'GGD Member');

      try {
        const [rolesRes, synProfRes, synAppRes] = await Promise.all([
          supabase.from('user_roles').select('role, premium_tier, premium_expires_at').eq('user_id', user.id),
          supabase.from('syndicate_profiles').select('id, is_suspended').eq('user_id', user.id).maybeSingle(),
          supabase.from('syndicate_applications').select('status').eq('user_id', user.id).maybeSingle(),
        ]);

        const userRoles = (rolesRes.data || []).map(r => r.role);
        setIsAdmin(userRoles.includes('admin') || user.email === 'goodgiftdigital@gmail.com' || user.email === 'accessa787@gmail.com');
        setIsPremium(userRoles.includes('premium'));
        const premRow: any = (rolesRes.data || []).find((r: any) => r.role === 'premium');
        if (premRow) {
          setCurrentTier(premRow.premium_tier ?? 0);
          setPremiumExpiresAt(premRow.premium_expires_at ?? null);
        }
        setIsBusiness(true);
        const hasSyndicateAccess = userRoles.includes('syndicate') || 
          Boolean(synProfRes.data && !synProfRes.data.is_suspended) ||
          synAppRes.data?.status === 'approved';
        setIsSyndicate(hasSyndicateAccess);
      } catch (err) {
        console.warn('Roles fetch non-blocking:', err);
      }

      // Automatically sync any pending incoming transfers from credit_transfers
      try {
        const syncResult = await syncPendingTransfersForUser(user.id);
        if (syncResult.credited && syncResult.totalAdded > 0) {
          toast.success(`🎉 +${syncResult.totalAdded} credits received from transfer!`);
        }
      } catch {
        // Non-blocking sync
      }

      let profile: any = null;
      try {
        const { data: p } = await (supabase.from('profiles')
          .select('credits, last_credit_date, referral_code, avatar_url, display_name, business_name, business_phone, business_slug, profile_setup_complete, login_bonus_credits, syndicate_status, state')
          .eq('user_id', user.id)
          .maybeSingle() as any);
        profile = p;
      } catch {}

      if (!profile) {
        try {
          const ensured = await ensureUserProfileAndReferral(user);
          profile = (ensured as any)?.profile || ensured;
        } catch {}
      }

      // Sync any pending signup location (e.g., if email confirmation delayed initial session)
      try {
        const syncedPending = await consumeAndSyncPendingSignupLocation(user.id);
        if (!syncedPending && !profile?.state && user.user_metadata?.state) {
          await saveUserLocation(user.id, {
            country: user.user_metadata.country || 'Nigeria',
            state: user.user_metadata.state,
            lga: user.user_metadata.lga || '',
            city: user.user_metadata.city || '',
            street_address: '',
            latitude: null,
            longitude: null,
            location_precision: 'manual',
            location_source: 'manual',
          });
        }
      } catch {
        // Non-blocking location sync
      }
      const isSyndicateMember = isSyndicate || profile?.syndicate_status === 'active';
      if (isSyndicateMember) {
        setIsSyndicate(true);
        // Automatic Login Redirect: registered Syndicate members land straight on Syndicate Portal only on root/default entry
        if (typeof window !== 'undefined') {
          const urlParams = new URLSearchParams(window.location.search);
          const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
          const isDefaultEntryPath = ['/', '/index', '/dashboard', '/auth'].includes(pathname);
          const hasExplicitDestination = Boolean(initialTab) || urlParams.has('tab') || !isDefaultEntryPath;
          if (!hasExplicitDestination) {
            handleTabChange('syndicate');
          }
        }
      }

      // Check if user already has an active business storefront or ads
      let hasExistingBusinessProfile = false;
      try {
        const { data: bp } = await (supabase.from('business_profiles') as any)
          .select('id')
          .eq('user_id', user.id)
          .maybeSingle();
        if (bp?.id) hasExistingBusinessProfile = true;
      } catch {}

      let hasExistingAds = false;
      try {
        const { count } = await supabase
          .from('ads')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id);
        if (count && count > 0) hasExistingAds = true;
      } catch {}

      const isAlreadyActivated = 
        Boolean((profile as any)?.profile_setup_complete) ||
        Boolean((profile as any)?.business_name && (profile as any).business_name.trim().length > 0) ||
        Boolean((profile as any)?.business_phone && (profile as any).business_phone.trim().length > 0) ||
        Boolean((profile as any)?.business_slug && (profile as any).business_slug.trim().length > 0) ||
        Boolean((profile as any)?.syndicate_status === 'active') ||
        hasExistingBusinessProfile ||
        hasExistingAds ||
        localStorage.getItem('ggd_wizard_seen') === 'true' ||
        localStorage.getItem(`ggd_wizard_seen_${user.id}`) === 'true' ||
        localStorage.getItem('ggd_profile_setup_complete') === 'true' ||
        localStorage.getItem(`ggd_profile_activated_${user.id}`) === 'true';

      setProfileSetupComplete(isAlreadyActivated);

      try {
        const { data: settings } = await supabase.from('app_settings').select('*');
        const loginCreditsAmount = parseInt(settings?.find(s => s.key === 'login_credits')?.value || '10');
        const adCost = parseInt(settings?.find(s => s.key === 'ad_cost_credits')?.value || '5');
        setAdCostCredits(adCost);
        const waGroup = settings?.find(s => s.key === 'whatsapp_group_link')?.value || '';
        setWhatsappGroupLink(waGroup);
      } catch {}

      setShowWizard(false);

      if (profile) {
        setAvatarUrl(profile.avatar_url || null);
        setDisplayName(profile.display_name || profile.business_name || user.email || '');
        setCredits(safeNonNegativeInt(profile.credits, 0));
      }

      // Check and display activity notifications upon user entry
      if (typeof window !== 'undefined' && !sessionStorage.getItem('ggd_entry_activities_checked')) {
        sessionStorage.setItem('ggd_entry_activities_checked', 'true');
        setTimeout(async () => {
          try {
            const [notifRes, tasksRes] = await Promise.all([
              supabase.from('notifications').select('id, title, message').eq('user_id', user.id).eq('is_read', false).limit(3),
              (supabase.from as any)('credit_tasks').select('id', { count: 'exact', head: true }).eq('is_active', true),
            ]);
            const unreadCount = notifRes.data?.length || 0;
            const taskCount = tasksRes.count || 0;
            if (unreadCount > 0) {
              const latest = notifRes.data![0];
              toast(`🔔 ${latest.title || 'New Activity Notification'}`, {
                description: latest.message || `You have ${unreadCount} unread update${unreadCount > 1 ? 's' : ''}`,
                action: {
                  label: 'View',
                  onClick: () => handleTabChange('notifications'),
                },
              });
            } else if (taskCount > 0) {
              toast.info(`⚡ ${taskCount} active credit tasks are ready to earn rewards today!`, {
                action: {
                  label: 'View Tasks',
                  onClick: () => handleTabChange('tasks'),
                },
              });
            }
          } catch (actErr) {
            console.warn('Dashboard entry activity check:', actErr);
          }
        }, 1200);
      }

      await fetchAds();
      await fetchApiKeys();
      // Recover any Paystack redirect reference (?reference= / ?trxref=) or pending refs
      void resumePendingPaystackVerifications(user.id);
    } catch (criticalErr) {
      console.warn('initDashboard non-blocking error handled:', criticalErr);
    } finally {
      setLoading(false);
    }
  };

  const fetchAds = async () => {
    try {
      const user = await getCurrentUser();
      if (!user) return;
      const { data } = await supabase.from('ads').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
      setAds((data || []).filter(isBannerAdvert));
    } catch (e) {
      console.warn('fetchAds non-blocking:', e);
    } finally {
      setLoading(false);
    }
  };

  const fetchApiKeys = async () => {
    try {
      const { data } = await supabase.from('api_keys').select('*').order('created_at', { ascending: false });
      setApiKeys(data || []);
    } catch (e) {
      console.warn('fetchApiKeys non-blocking:', e);
    }
  };



  const createApiKey = async () => {
    if (!isPremium && !isAdmin) { toast.error("Upgrade to Premium to create API keys"); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('api_keys').insert({ user_id: user.id, name: newKeyName || 'Default', domain: newKeyDomain || null });
    if (error) { toast.error("Failed to create API key"); return; }
    toast.success("API key created!");
    setNewKeyName('');
    setNewKeyDomain('');
    fetchApiKeys();
  };

  const deleteApiKey = async (id: string) => {
    await supabase.from('api_keys').delete().eq('id', id);
    toast.success("API key deleted!");
    fetchApiKeys();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied!");
  };

  const getEmbedCode = (apiKey: string) => {
    return `<!-- GGD Ad Network: state-aware, contextual publisher tag -->
<div id="ggd-ad-container" data-state="" data-category="" data-keywords="" style="max-width:340px;margin:20px auto;font-family:system-ui,-apple-system,Arial,sans-serif;"></div>
<script>
(function() {
  var API_KEY = ${JSON.stringify(apiKey)};
  var API_URL = ${JSON.stringify(`${supabaseUrl}/functions/v1/serve-ads`)};
  var container = document.getElementById("ggd-ad-container");
  if (!container) return;

  var ads = [], index = 0, activeAd = null, activeCleanup = null;
  var visible = false, fetched = false, fetching = false, interacting = false;
  var rotateTimer = null, viewTimer = null, pauseUntil = 0;
  var impressions = Object.create(null);
  var style = document.createElement("style");
  style.textContent = [
    ".ggd-publisher-card{position:relative;overflow:hidden;border:1px solid #e2e8f0;border-radius:10px;background:#fff;color:#0f172a;box-shadow:0 6px 18px rgba(15,23,42,.1);font-family:system-ui,-apple-system,Arial,sans-serif}",
    ".ggd-publisher-image{display:block;width:100%;max-height:320px;object-fit:contain;background:#f8fafc}",
    ".ggd-publisher-body{padding:14px}",
    ".ggd-publisher-title{margin:0 0 6px;font-size:16px;font-weight:800;line-height:1.3}",
    ".ggd-publisher-copy{margin:0 0 12px;color:#475569;font-size:13px;line-height:1.45}",
    ".ggd-publisher-cta{display:block;padding:10px 14px;border-radius:7px;background:linear-gradient(135deg,#f97316,#dc2626);color:#fff;text-align:center;text-decoration:none;font-size:13px;font-weight:800}",
    ".ggd-publisher-pulse{animation:ggdPublisherPulse 2.3s ease-in-out infinite}",
    "@keyframes ggdPublisherPulse{0%,100%{box-shadow:0 0 0 0 rgba(249,115,22,.28)}50%{box-shadow:0 0 0 7px rgba(249,115,22,0)}}",
    ".ggd-publisher-footer{padding:6px;border-top:1px solid #f1f5f9;background:#f8fafc;color:#64748b;text-align:center;font-size:10px}",
    ".ggd-publisher-cube-stage{position:relative;height:230px;overflow:hidden;perspective:850px;background:#f8fafc;touch-action:pan-y;cursor:grab;user-select:none}",
    ".ggd-publisher-cube{position:relative;width:100%;height:100%;transform-style:preserve-3d}",
    ".ggd-publisher-face{position:absolute;inset:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;box-sizing:border-box;padding:12px;border:1px solid #e2e8f0;border-radius:9px;background:#fff;text-align:center;backface-visibility:hidden}",
    ".ggd-publisher-cube-tip{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);padding:4px 10px;border-radius:999px;background:rgba(15,23,42,.8);color:#fff;font-size:10px;white-space:nowrap;pointer-events:none}",
    ".ggd-publisher-scratch{position:relative;min-height:220px;overflow:hidden;background:linear-gradient(135deg,#0f172a,#451a03);color:#fff}",
    ".ggd-publisher-scratch-under{display:flex;min-height:220px;box-sizing:border-box;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:14px;text-align:center}",
    ".ggd-publisher-scratch-under img{width:100%;max-height:110px;object-fit:contain}",
    ".ggd-publisher-prize{box-sizing:border-box;width:100%;padding:10px;border:1px solid rgba(252,211,77,.6);border-radius:8px;background:rgba(245,158,11,.22);font-size:14px;font-weight:800}",
    ".ggd-publisher-foil{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;transition:opacity .3s ease}",
    ".ggd-publisher-scratch-hint{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);padding:7px 12px;border:1px solid rgba(252,211,77,.7);border-radius:999px;background:rgba(15,23,42,.88);color:#fde68a;font-size:12px;font-weight:800;white-space:nowrap;pointer-events:none}",
    ".ggd-publisher-rich{padding:14px;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff}",
    ".ggd-publisher-glitter{background:linear-gradient(125deg,#1e1b4b,#581c87,#9d174d,#b45309);background-size:220% 220%;animation:ggdPubGlitter 5s ease infinite}",
    "@keyframes ggdPubGlitter{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}",
    ".ggd-publisher-pill{display:inline-block;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.16);color:#fde68a;font-size:10px;font-weight:800;margin-bottom:8px}",
    ".ggd-publisher-box{padding:10px;border-radius:8px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);margin:8px 0;font-size:12px;line-height:1.4}",
    ".ggd-publisher-btn{display:inline-flex;align-items:center;justify-content:center;padding:7px 12px;border-radius:7px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.18);color:#fff;font-size:12px;font-weight:800;cursor:pointer;margin:4px 4px 4px 0}"
  ].join("");
  document.head.appendChild(style);

  function pageContext() {
    var params = new URLSearchParams(window.location.search);
    var search = params.get("q") || params.get("query") || params.get("search") || "";
    var keywordsMeta = document.querySelector('meta[name="keywords"]');
    var descriptionMeta = document.querySelector('meta[name="description"]');
    var geoMeta = document.querySelector('meta[name="geo.region"]');
    return {
      state: (container.getAttribute("data-state") || (geoMeta && geoMeta.content) || "").slice(0, 80),
      category: (container.getAttribute("data-category") || "").slice(0, 100),
      keywords: [container.getAttribute("data-keywords") || "", keywordsMeta ? keywordsMeta.content : ""].join(" ").slice(0, 600),
      q: [search, document.title || "", descriptionMeta ? descriptionMeta.content : ""].join(" ").slice(0, 600)
    };
  }

  function feedUrl() {
    var url = new URL(API_URL);
    var context = pageContext();
    url.searchParams.set("api_key", API_KEY);
    if (context.state) url.searchParams.set("state", context.state);
    if (context.category) url.searchParams.set("category", context.category);
    if (context.keywords) url.searchParams.set("keywords", context.keywords);
    if (context.q) url.searchParams.set("q", context.q);
    return url.toString();
  }

  function safeUrl(value) {
    try {
      var url = new URL(String(value || ""), window.location.href);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch (error) { return ""; }
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  var loggedEvents = Object.create(null);
  function track(adId, eventType) {
    if (!adId || adId === "fallback") return;
    if (eventType !== "click" && eventType !== "cta_click") {
      var k = adId + ":" + eventType;
      if (loggedEvents[k]) return;
      loggedEvents[k] = true;
    }
    var url = new URL(API_URL);
    url.searchParams.set("api_key", API_KEY);
    url.searchParams.set("ad_id", adId);
    url.searchParams.set("event", eventType);
    fetch(url.toString(), { method: "GET", mode: "cors", keepalive: true }).catch(function() {});
  }

  function clearRotation() {
    if (rotateTimer) { clearTimeout(rotateTimer); rotateTimer = null; }
  }

  function scheduleRotation() {
    clearRotation();
    if (!visible || interacting || ads.length < 2) return;
    var dwell = activeAd && activeAd.animation_type && activeAd.animation_type !== "none" ? 25000 : 12000;
    rotateTimer = setTimeout(function() {
      if (!visible || interacting || Date.now() < pauseUntil) { scheduleRotation(); return; }
      renderNext();
    }, Math.max(dwell, pauseUntil - Date.now()));
  }

  function holdFor(milliseconds) {
    pauseUntil = Math.max(pauseUntil, Date.now() + milliseconds);
    scheduleRotation();
  }

  function noteViewable(ad) {
    if (!visible || !ad.id || ad.id === "fallback" || impressions[ad.id] || viewTimer) return;
    viewTimer = setTimeout(function() {
      viewTimer = null;
      if (visible && activeAd && activeAd.id === ad.id && !impressions[ad.id]) {
        impressions[ad.id] = true;
        track(ad.id, "impression");
      }
    }, 1000);
  }

  function addImage(parent, ad) {
    var src = safeUrl(ad.image_url);
    if (!src) return;
    var image = element("img", "ggd-publisher-image");
    image.loading = "lazy";
    image.src = src;
    image.alt = ad.title || "Sponsored advert";
    parent.appendChild(image);
  }

  function addAction(parent, ad, label) {
    var href = safeUrl(ad.target_url);
    if (!href) return;
    var action = element("a", "ggd-publisher-cta", label);
    action.href = href;
    action.target = "_blank";
    action.rel = "noopener noreferrer";
    action.addEventListener("click", function() { track(ad.id, "click"); });
    parent.appendChild(action);
  }

  function buildCube(ad, card) {
    var stage = element("div", "ggd-publisher-cube-stage");
    var cube = element("div", "ggd-publisher-cube");
    var faces = [];
    var faceCopy = [ad.title || "Sponsored offer", ad.description || ad.title || "Discover this offer", "Explore more from this advertiser", "Tap to visit the offer"];
    var source = safeUrl(ad.image_url);
    for (var i = 0; i < 4; i++) {
      var face = element("div", "ggd-publisher-face");
      if ((i === 0 || i === 2) && source) {
        var image = element("img");
        image.src = source;
        image.alt = ad.title || "Sponsored advert";
        image.style.cssText = "max-height:120px;width:100%;object-fit:contain;margin-bottom:8px";
        face.appendChild(image);
      }
      face.appendChild(element("strong", "ggd-publisher-title", faceCopy[i]));
      faces.push(face);
      cube.appendChild(face);
    }
    stage.appendChild(cube);
    stage.appendChild(element("div", "ggd-publisher-cube-tip", "Swipe or drag to explore"));
    card.appendChild(stage);
    var yaw = 0, lastX = 0, moved = 0, dragging = false;
    function layout() {
      var depth = Math.max(90, Math.round(((stage.clientWidth || 300) - 20) / 2));
      faces.forEach(function(face, faceIndex) { face.style.transform = "rotateY(" + (faceIndex * 90) + "deg) translateZ(" + depth + "px)"; });
      cube.style.transform = "translateZ(-" + depth + "px) rotateY(" + yaw + "deg)";
    }
    function onMove(event) {
      if (!dragging) return;
      var delta = event.clientX - lastX;
      lastX = event.clientX;
      moved += Math.abs(delta);
      yaw += delta * 0.55;
      pauseUntil = Date.now() + 30000;
      layout();
    }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      interacting = false;
      holdFor(25000);
    }
    stage.addEventListener("pointerdown", function(event) {
      dragging = true;
      moved = 0;
      lastX = event.clientX;
      interacting = true;
      clearRotation();
    });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    stage.addEventListener("click", function(event) {
      if (moved > 6) { event.preventDefault(); event.stopPropagation(); moved = 0; return; }
      var href = safeUrl(ad.target_url);
      if (href) { track(ad.id, "click"); window.open(href, "_blank", "noopener,noreferrer"); }
    });
    layout();
    var spin = setInterval(function() { if (!dragging) { yaw += 0.35; layout(); } }, 40);
    return function() {
      clearInterval(spin);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }

  function buildScratch(ad, card) {
    var wrap = element("div", "ggd-publisher-scratch");
    var under = element("div", "ggd-publisher-scratch-under");
    var src = safeUrl(ad.image_url);
    if (src) { var image = element("img"); image.src = src; image.alt = ad.title || "Sponsored offer"; under.appendChild(image); }
    under.appendChild(element("strong", "ggd-publisher-title", ad.title || "Sponsored offer"));
    var meta = ad.creative_meta && typeof ad.creative_meta === "object" ? ad.creative_meta : {};
    var reveal = typeof meta.reveal_message === "string" && meta.reveal_message.trim() ? meta.reveal_message : (ad.description || "Special offer unlocked!");
    under.appendChild(element("div", "ggd-publisher-prize", reveal));
    addAction(under, ad, "Claim offer");
    wrap.appendChild(under);
    var foil = element("canvas", "ggd-publisher-foil");
    var hint = element("div", "ggd-publisher-scratch-hint", "Scratch or tap to reveal");
    wrap.appendChild(foil);
    wrap.appendChild(hint);
    card.appendChild(wrap);
    var context = foil.getContext("2d", { willReadFrequently: true });
    var revealed = false, drawing = false, moves = 0;
    function paintFoil() {
      foil.width = Math.max(260, wrap.clientWidth || 300);
      foil.height = Math.max(220, wrap.clientHeight || 220);
      if (!context) return;
      var gradient = context.createLinearGradient(0, 0, foil.width, foil.height);
      gradient.addColorStop(0, "#d1d5db"); gradient.addColorStop(0.5, "#e5e7eb"); gradient.addColorStop(1, "#9ca3af");
      context.fillStyle = gradient;
      context.fillRect(0, 0, foil.width, foil.height);
      context.fillStyle = "rgba(17,24,39,.72)";
      context.font = "800 13px system-ui,sans-serif";
      context.textAlign = "center";
      context.fillText("SCRATCH TO REVEAL YOUR OFFER", foil.width / 2, Math.round(foil.height * 0.28));
    }
    function revealOffer() {
      if (revealed) return;
      revealed = true;
      drawing = false;
      interacting = false;
      foil.style.opacity = "0";
      foil.style.pointerEvents = "none";
      hint.style.display = "none";
      track(ad.id, "scratch_reveal");
      holdFor(20000);
    }
    function scratch(event) {
      if (!context) { revealOffer(); return; }
      var rect = foil.getBoundingClientRect();
      context.save();
      context.globalCompositeOperation = "destination-out";
      context.beginPath();
      context.arc((event.clientX - rect.left) * (foil.width / rect.width), (event.clientY - rect.top) * (foil.height / rect.height), 28, 0, Math.PI * 2);
      context.fill();
      context.restore();
      if (++moves % 4 === 0) {
        var pixels = context.getImageData(0, 0, foil.width, foil.height).data;
        var cleared = 0, sampled = 0;
        for (var i = 3; i < pixels.length; i += 64) { sampled++; if (pixels[i] < 32) cleared++; }
        if (sampled && cleared / sampled >= 0.4) revealOffer();
      }
    }
    foil.addEventListener("pointerdown", function(event) {
      if (revealed) return;
      drawing = true;
      interacting = true;
      clearRotation();
      pauseUntil = Date.now() + 30000;
      moves = 0;
      if (foil.setPointerCapture) foil.setPointerCapture(event.pointerId);
      scratch(event);
      event.preventDefault();
    });
    foil.addEventListener("pointermove", function(event) { if (drawing && !revealed) { scratch(event); event.preventDefault(); } });
    foil.addEventListener("pointerup", function() { if (drawing && !revealed) { drawing = false; if (moves < 3) revealOffer(); else holdFor(12000); } });
    foil.addEventListener("pointercancel", function() { if (drawing) { drawing = false; interacting = false; holdFor(12000); } });
    paintFoil();
    return function() {};
  }

  function buildRichMedia(ad, card, animation) {
    var meta = ad.creative_meta && typeof ad.creative_meta === "object" ? ad.creative_meta : {};
    var stage = element("div", "ggd-publisher-rich" + (animation === "glitter_ad" ? " ggd-publisher-glitter" : ""));
    var labels = {
      glitter_ad: "GLITTER AD", swipe_deck: "SWIPE DECK", drag_drop: "DRAG & DROP",
      shake_reveal: "SHAKE TO REVEAL", swipe_reveal: "BEFORE & AFTER", spin_wheel: "SPIN THE WHEEL",
      tap_pop: "TAP & POP", parallax_3d: "3D PARALLAX", carousel_3d: "3D CAROUSEL",
      mini_game: "MINI-GAME", expandable_banner: "EXPANDABLE AD"
    };
    stage.appendChild(element("span", "ggd-publisher-pill", labels[animation] || "INTERACTIVE AD"));
    addImage(stage, ad);
    var heading = element("h3", "ggd-publisher-title", ad.title || "Sponsored offer");
    heading.style.color = "#ffffff";
    stage.appendChild(heading);
    var box = element("div", "ggd-publisher-box", ad.description || meta.reveal_message || "Interact below to reveal the offer.");
    stage.appendChild(box);

    if (animation === "swipe_deck" || animation === "carousel_3d") {
      var cards = Array.isArray(meta.cards) && meta.cards.length ? meta.cards : [{ title: ad.title || "Offer 1", subtitle: ad.description || "" }, { title: "Exclusive Deal", subtitle: "Tap CTA below" }];
      var idx = 0;
      function showCard() {
        var c = cards[idx % cards.length];
        box.textContent = (idx + 1) + "/" + cards.length + ": " + String(c.title || "") + (c.subtitle ? " — " + String(c.subtitle) : "");
      }
      showCard();
      var prev = element("button", "ggd-publisher-btn", "Prev");
      prev.type = "button";
      var next = element("button", "ggd-publisher-btn", "Next");
      next.type = "button";
      prev.addEventListener("click", function() { idx = (idx - 1 + cards.length) % cards.length; showCard(); track(ad.id, animation === "carousel_3d" ? "carousel_spin" : "swipe"); });
      next.addEventListener("click", function() { idx = (idx + 1) % cards.length; showCard(); track(ad.id, animation === "carousel_3d" ? "carousel_spin" : "swipe"); });
      stage.appendChild(prev); stage.appendChild(next);
    } else if (animation === "swipe_reveal") {
      var range = element("input");
      range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50";
      range.style.cssText = "width:100%;margin:8px 0";
      var prefix = (meta.before_label || "Before") + " vs " + (meta.after_label || "After");
      box.textContent = prefix + " — 50%";
      range.addEventListener("input", function() { box.textContent = prefix + " — " + range.value + "%"; track(ad.id, "reveal"); });
      stage.appendChild(range);
    } else if (animation === "spin_wheel") {
      var prizes = Array.isArray(meta.wheel_prizes) && meta.wheel_prizes.length >= 2 ? meta.wheel_prizes : ["10% OFF", "VIP Gift", "Bonus", "20% OFF"];
      var spin = element("button", "ggd-publisher-btn", "Spin Wheel");
      spin.type = "button";
      spin.addEventListener("click", function() {
        box.textContent = "Result unlocked: " + String(prizes[Math.floor(Math.random() * prizes.length)]);
        track(ad.id, "wheel_spin");
      });
      stage.appendChild(spin);
    } else if (animation === "tap_pop") {
      var popped = 0;
      for (var t = 1; t <= 3; t++) {
        (function(n) {
          var pop = element("button", "ggd-publisher-btn", "Pop #" + n);
          pop.type = "button";
          pop.addEventListener("click", function() {
            if (pop.disabled) return;
            pop.disabled = true; pop.style.opacity = "0.45"; popped++;
            box.textContent = popped >= 3 ? (meta.reveal_message || "All offers unlocked!") : ("Popped " + popped + "/3");
            track(ad.id, "tap_pop");
          });
          stage.appendChild(pop);
        })(t);
      }
    } else if (animation === "mini_game") {
      var score = 0, goal = Number(meta.game_goal) || 3;
      var hit = element("button", "ggd-publisher-btn", "Catch Token (0/" + goal + ")");
      hit.type = "button";
      hit.addEventListener("click", function() {
        if (score === 0) track(ad.id, "game_start");
        score++;
        if (score >= goal) {
          hit.textContent = meta.game_reward_label || "Reward Unlocked!";
          box.textContent = meta.reveal_message || "Challenge complete! Claim below.";
          track(ad.id, "game_complete");
        } else {
          hit.textContent = "Catch Token (" + score + "/" + goal + ")";
        }
      });
      stage.appendChild(hit);
    } else if (animation === "expandable_banner") {
      var details = element("div", "ggd-publisher-box", (meta.expanded_headline ? meta.expanded_headline + " — " : "") + (meta.expanded_body || ad.description || "Expanded campaign details."));
      details.style.display = "none";
      var toggle = element("button", "ggd-publisher-btn", "Expand Offer");
      toggle.type = "button";
      toggle.addEventListener("click", function() {
        var openNow = details.style.display === "none";
        details.style.display = openNow ? "block" : "none";
        toggle.textContent = openNow ? "Close" : "Expand Offer";
        track(ad.id, openNow ? "expand" : "collapse");
      });
      stage.appendChild(details);
      stage.appendChild(toggle);
    } else {
      var btn = element("button", "ggd-publisher-btn", animation === "glitter_ad" ? "Sparkle Shimmer" : "Reveal Offer");
      btn.type = "button";
      btn.addEventListener("click", function() {
        box.textContent = meta.reveal_message || ad.description || "Offer unlocked!";
        var evtMap = { glitter_ad: "glitter_spark", drag_drop: "drag_drop", shake_reveal: "reveal", parallax_3d: "parallax_move" };
        track(ad.id, evtMap[animation] || "reveal");
      });
      stage.appendChild(btn);
    }

    addAction(stage, ad, (typeof meta.cta_label === "string" && meta.cta_label.trim()) || "Learn more");
    card.appendChild(stage);
    return function() {};
  }

  function render(ad) {
    if (activeCleanup) { activeCleanup(); activeCleanup = null; }
    if (viewTimer) { clearTimeout(viewTimer); viewTimer = null; }
    container.replaceChildren();
    activeAd = ad;
    var allowed = [
      "none", "pulse_glow", "cube_3d", "scratch_reveal", "glitter_ad",
      "swipe_deck", "drag_drop", "shake_reveal", "swipe_reveal",
      "spin_wheel", "tap_pop", "parallax_3d", "carousel_3d",
      "mini_game", "expandable_banner"
    ];
    var animation = allowed.indexOf(ad.animation_type) >= 0 ? ad.animation_type : "none";
    var card = element("div", "ggd-publisher-card" + (animation === "pulse_glow" ? " ggd-publisher-pulse" : ""));
    if (animation === "scratch_reveal") {
      activeCleanup = buildScratch(ad, card);
    } else if (animation === "cube_3d") {
      activeCleanup = buildCube(ad, card);
    } else if (animation !== "none" && animation !== "pulse_glow") {
      activeCleanup = buildRichMedia(ad, card, animation);
    } else {
      addImage(card, ad);
      var body = element("div", "ggd-publisher-body");
      body.appendChild(element("h3", "ggd-publisher-title", ad.title || "Sponsored offer"));
      if (ad.description) body.appendChild(element("p", "ggd-publisher-copy", ad.description));
      addAction(body, ad, animation === "pulse_glow" ? "Explore offer" : "Learn more");
      card.appendChild(body);
    }
    card.appendChild(element("div", "ggd-publisher-footer", "Sponsored · GGD AD NETWORK"));
    container.appendChild(card);
    noteViewable(ad);
  }

  function renderNext() {
    if (!visible || !ads.length) return;
    render(ads[index % ads.length]);
    index = (index + 1) % ads.length;
    scheduleRotation();
  }

  function fetchAds() {
    if (fetched || fetching || !visible) return;
    fetching = true;
    fetch(feedUrl())
      .then(function(response) { if (!response.ok) throw new Error("Ad request failed"); return response.json(); })
      .then(function(data) { fetched = true; ads = Array.isArray(data.ads) ? data.ads : []; if (visible && ads.length) renderNext(); })
      .catch(function(error) { console.error("GGD Ad Network error:", error); })
      .finally(function() { fetching = false; });
  }

  function setVisible(nextVisible) {
    nextVisible = nextVisible && !document.hidden;
    if (visible === nextVisible) return;
    visible = nextVisible;
    if (!visible) {
      clearRotation();
      if (viewTimer) { clearTimeout(viewTimer); viewTimer = null; }
      return;
    }
    if (ads.length && !activeAd) renderNext();
    else if (activeAd) { noteViewable(activeAd); scheduleRotation(); }
    fetchAds();
  }

  container.addEventListener("pointerenter", function() { holdFor(10000); });
  container.addEventListener("focusin", function() { interacting = true; clearRotation(); });
  container.addEventListener("focusout", function() { interacting = false; holdFor(15000); });
  document.addEventListener("visibilitychange", function() { setVisible(visible); });
  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) { setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.5); });
    }, { threshold: [0, 0.5] });
    observer.observe(container);
  } else {
    setVisible(true);
  }
})();
</script>`;
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    onLogout();
  };

  const handleUpgraded = () => { initDashboard(); };

  if (loading) return <div className="flex items-center justify-center min-h-[400px]"><Loader2 className="h-8 w-8 animate-spin text-orange-500" /></div>;

  // MANDATORY: business profile setup must be completed before any other UI is shown.
  if (profileSetupComplete === false) {
    return (
      <BusinessProfileWizard
        onComplete={() => {
          setProfileSetupComplete(true);
          setShowWizard(false);
          try {
            localStorage.setItem('ggd_wizard_seen', 'true');
            localStorage.setItem('ggd_profile_setup_complete', 'true');
          } catch {}
          initDashboard();
        }}
      />
    );
  }

  if (showWizard && profileSetupComplete !== true) {
    // Allow admin to switch off the wizard
    if (!isEnabled('setup_wizard')) {
      // Skip wizard entirely
    } else {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-orange-50 pb-20">
        <header className="bg-card/80 backdrop-blur border-b sticky top-0 z-50">
          <div className="container mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <img loading="lazy" src={ggdLogo} alt="GGD" className="h-7 w-7 rounded-lg" />
              <h1 className="text-lg font-black bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent">GGD Ad Network</h1>
            </div>
          </div>
        </header>
        <div className="container mx-auto px-4 py-4">
          <SetupWizard onComplete={() => { setShowWizard(false); localStorage.setItem('ggd_wizard_seen', 'true'); }} onNavigate={setActiveTab} />
        </div>
      </div>
    );
    }
  }

  const renderContent = () => {
    const disabled = <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;
    switch (activeTab) {
      case 'ads':
        if (!isEnabled('banner_ads') && !isEnabled('ads')) {
          return <BusinessGrowthDashboard onNavigate={handleTabChange} />;
        }
        if (analyticsAdId) {
          return <CampaignAnalytics adId={analyticsAdId} onBack={() => setAnalyticsAdId(null)} />;
        }
        return (
          <div className="space-y-4">
            {/* Slider directly under the search bar */}
            {isEnabled('action_center_banners') && isEnabled('featured_slider') && isEnabled('slides') && <SlideCarousel />}

            <HomeDashboard credits={credits} walletBalance={walletBalance} isAdmin={isAdmin} isVerifiedBusiness={isVerifiedBusiness} onNavigate={handleTabChange} />

            {/* Ad Display Preview */}
            {isEnabled('action_center_banners') && (isEnabled('banner_ads') || isEnabled('ads')) && <AdDisplayPreview />}
          </div>
        );

      case 'advertising':
      case 'campaigns':
        if (!isEnabled('banner_ads') && !isEnabled('ads')) {
          return <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;
        }
        if (analyticsAdId) {
          return <CampaignAnalytics adId={analyticsAdId} onBack={() => setAnalyticsAdId(null)} />;
        }
        return (
          <CampaignsHub
            onNavigate={handleTabChange}
            userCredits={credits}
            isAdmin={isAdmin}
            isPremium={isPremium}
            adCostCredits={adCostCredits}
            maxAdDays={maxAdDays}
            initialCreating={isCreating}
            onCreatingChange={setIsCreating}
            onCreditsUpdated={setCredits}
            onAdsChanged={fetchAds}
          />
        );

      case 'tasks':
        return isEnabled('credit_tasks')
          ? <TaskList onCreditsUpdate={setCredits} credits={credits} onNavigate={handleTabChange} />
          : disabled;

      case 'redeem':
      case 'redeem-airtime':
      case 'redeem-hub':
      case 'airtime':
        return isEnabled('credit_airtime_redeem')
          ? (
            <CreditRedeemAirtime
              currentCredits={credits}
              onCreditsUpdated={(c) => setCredits(c)}
              onNavigate={handleTabChange}
            />
          )
          : disabled;

      case 'fund-credits':
      case 'transfer':
      case 'task-wallet':
      case 'wallet': {
        const resolvedWalletTab =
          activeTab === 'transfer'
            ? 'transfer'
            : activeTab === 'fund-credits'
            ? 'buy'
            : isVerifiedBusiness
            ? 'task-wallet'
            : isEnabled('credit_airtime_redeem')
            ? 'redeem'
            : 'buy';
        return (
          <WalletHub
            credits={credits}
            onCreditsUpdate={setCredits}
            onWalletUpdate={(bal) => setWalletBalance(bal)}
            onNavigate={handleTabChange}
            isPremium={isPremium}
            isVerifiedBusiness={isVerifiedBusiness}
            initialTab={resolvedWalletTab}
          />
        );
      }

      case 'premium':
        return isEnabled('premium_vip_upgrade') ? <PremiumUpgrade onUpgraded={handleUpgraded} credits={credits} isPremium={isPremium} /> : <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;

      case 'marketplace':
        return isEnabled('marketing_apps_marketplace') ? <MarketingAppsMarketplace onNavigate={handleTabChange} /> : disabled;

      case 'share-earn':
      case 'promo':
      case 'referrals':
        return isEnabled('promotional_content') || isEnabled('referral_system')
          ? <PromotionalContent initialTab={activeTab === 'promo' ? 'flyers' : (activeTab === 'referrals' ? 'referrals' : 'referrals')} />
          : <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;

      case 'guide':
      case 'user-guide':
      case 'business-guide':
      case 'syndicate-guide':
      case 'quick_guide':
      case 'guide_step_completion':
      case 'step_1':
      case 'step_2':
      case 'step_3':
      case 'step_4':
      case 'step_5':
      case 'step_6':
      case 'step_7':
      case 'step_8':
      case 'step_9':
      case 'step_10':
        return <UserGuide />;

      case 'notifications':
      case 'all-notifications':
      case 'notification':
        return <NotificationsPage onNavigate={handleTabChange} />;


      case 'wizard':
        return isEnabled('setup_wizard')
          ? <SetupWizard onComplete={() => setActiveTab('ads')} onNavigate={(tab) => { setActiveTab(tab); }} />
          : disabled;

      case 'about':
        return isEnabled('nav_about') ? <AboutPage /> : disabled;

      case 'business-tasks':
        return isEnabled('business_tasks') ? <BusinessTaskCreator isVerifiedBusiness={isVerifiedBusiness} onNavigate={handleTabChange} /> : <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;

      case 'profile':
        return isEnabled('nav_profile') || isAdmin ? <UserProfilePage /> : disabled;

      case 'smart-links':
        return isEnabled('link_shortener') ? <LinkShortener /> : <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;

      case 'business':
      case 'my-business':
      case 'storefront':
      case 'business-storefront':
      case 'business-site':
      case 'business-website':
      case 'store':
      case 'biz':
      case 'my-biz':
      case 'business-hub':
        return (isEnabled('nav_my_business') || isEnabled('business_sites') || isBusiness || isAdmin) 
          ? <BusinessStorefront onNavigate={handleTabChange} /> 
          : disabled;

      case 'inbox':
      case 'chat':
      case 'messages':
        return (isEnabled('chat_and_calls') || isEnabled('p2p_chat') || isEnabled('nav_inbox')) ? <GGDInbox /> : <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;

      case 'online':
      case 'online-navigator':
        return (isEnabled('chat_and_calls') || isEnabled('p2p_chat') || isEnabled('nav_inbox')) ? (
          <OnlineNavigatorPanel onOpenSettings={() => handleTabChange('profile')} />
        ) : (
          <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>
        );

      case 'vixora':
      case 'vixora-creator':
      case 'creator':
      case 'vixora-studio':
      case 'studio':
        if (togglesLoading || !aiChatEnabled) {
          return disabled;
        }
        return (
          <Suspense fallback={
            <div className="flex flex-col items-center justify-center p-12 space-y-3">
              <div className="animate-spin h-9 w-9 border-4 border-orange-500 border-t-transparent rounded-full" />
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Loading Vixora AI Chat...</p>
            </div>
          }>
            <VixoraChatWorkspace
              embedded={true}
              onBackToDashboard={() => setActiveTab('ads')}
              userEmail={userEmail}
            />
          </Suspense>
        );

      case 'favorites':
      case 'saved':
      case 'wishlist':
      case 'bookmarks':
        return isEnabled('save_favorite') ? <FavoritesPage onNavigateTab={handleTabChange} /> : disabled;

      case 'directory':
        return isEnabled('business_directory') ? <BusinessDirectory isBusiness={isBusiness} /> : disabled;

      case 'syndicate':
        if (!isEnabled('syndicate_core')) return <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;
        if (!isSyndicate && !isAdmin) return <SyndicateApplicationForm onApplied={() => initDashboard()} />;
        return <SyndicateDashboard onNavigate={handleTabChange} />;

      case 'syndicate-join':
        return isEnabled('syndicate_core') ? <SyndicateApplicationForm onApplied={() => initDashboard()} /> : disabled;

      case 'syndicate-wallet':
        if (!isEnabled('syndicate_core')) return <div className="text-center py-8 text-muted-foreground">This feature is currently disabled.</div>;
        if (!isSyndicate && !isAdmin) return <SyndicateApplicationForm onApplied={() => initDashboard()} />;
        return <SyndicateWallet />;

      case 'upgrade':
        return isEnabled('premium_vip_upgrade') || isEnabled('co_owner_upgrade')
          ? <UpgradePage onUpgraded={handleUpgraded} credits={credits} onNavigate={setActiveTab} />
          : disabled;

      case 'api-keys':
        return !isEnabled('api_keys') ? disabled : (
          <div className="space-y-4">
            {!isPremium && !isAdmin ? (
              <Card className="border-yellow-300 bg-gradient-to-r from-yellow-50 to-orange-50">
                <CardContent className="p-6 text-center space-y-3">
                  <Crown className="h-10 w-10 mx-auto text-yellow-500" />
                  <h3 className="font-bold text-foreground">Premium Feature</h3>
                  <p className="text-sm text-muted-foreground">API keys and embed codes are available for Premium users.</p>
                  <Button className="bg-gradient-to-r from-yellow-500 to-orange-500 text-white" onClick={() => setActiveTab('premium')}>
                    <Crown className="h-4 w-4 mr-2" />Upgrade to Premium
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Generate API Key</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    <Input placeholder="Key name (e.g. My Blog)" value={newKeyName} onChange={e => setNewKeyName(e.target.value)} className="h-9 text-sm" />
                    <Input placeholder="Domain (optional)" value={newKeyDomain} onChange={e => setNewKeyDomain(e.target.value)} className="h-9 text-sm" />
                    <Button onClick={createApiKey} className="w-full bg-gradient-to-r from-orange-500 to-red-600 text-white text-xs">
                      <Key className="h-4 w-4 mr-1" />Generate Key
                    </Button>
                  </CardContent>
                </Card>
                <div className="space-y-3">
                  {apiKeys.map(key => (
                    <Card key={key.id}>
                      <CardContent className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-semibold text-foreground text-xs">{key.name}</h3>
                            <code className="text-[11px] text-orange-600 bg-orange-50 px-2 py-0.5 rounded block truncate">{key.api_key}</code>
                            {key.domain && <p className="text-[10px] text-muted-foreground mt-1">{key.domain}</p>}
                            <p className="text-[10px] text-muted-foreground">{key.requests_count} requests</p>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => copyToClipboard(key.api_key)}><Copy className="h-3 w-3" /></Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => deleteApiKey(key.id)}><Trash2 className="h-3 w-3" /></Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <Card>
                  <CardHeader><CardTitle className="text-sm">Embed Code</CardTitle></CardHeader>
                  <CardContent className="space-y-4">
                    {apiKeys.length === 0 ? (
                      <p className="text-center py-6 text-sm text-muted-foreground">Create an API key first</p>
                    ) : (
                      apiKeys.map(key => (
                        <div key={key.id} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="font-semibold text-xs">{key.name}</Label>
                            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => copyToClipboard(getEmbedCode(key.api_key))}>
                              <Copy className="h-3 w-3 mr-1" />Copy
                            </Button>
                          </div>
                          <div className="bg-gray-950 rounded-lg p-3 overflow-x-auto">
                            <pre className="text-[10px] text-green-400 whitespace-pre-wrap">{getEmbedCode(key.api_key)}</pre>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* API Documentation */}
                <ApiDocumentation />
              </>
            )}
          </div>
        );

      case 'feed':
      case 'community':
        return isEnabled('community_feed') ? (
          <CommunityFeed onNavigate={handleTabChange} credits={credits} onCreditsUpdate={setCredits} />
        ) : disabled;

      case 'contact-gain':
      case 'contacts':
      case 'contact_gain':
        return isEnabled('contact_gain') 
          ? <ContactGainHub userId={currentUserId || undefined} userEmail={userEmail} onNavigateTab={handleTabChange} />
          : disabled;

      case 'growth':
        return <BusinessGrowthDashboard onNavigate={handleTabChange} />;

      case 'business-inside':
      case 'hidden-business':
      case 'inside-business':
        if (businessAccessLoading) {
          return (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-500" />
            </div>
          );
        }
        return canAccessBusinessInside ? (
          <BusinessInsideModule onNavigate={handleTabChange} />
        ) : (
          disabled
        );

      case 'syndicate-payouts':
        return isEnabled('syndicate') && isEnabled('business_pays_syndicate') ? <SyndicatePayouts /> : disabled;

      case 'support':
        return <SupportPage userEmail={userEmail} onNavigate={handleTabChange} />;

      case 'email-studio':
        return <AdminEmailStudio />;

      case 'jingle-studio':
      case 'brand-jingle':
      case 'jingle':
        return (isEnabled('brand_jingle_studio') || isAdmin)
          ? <BrandJingleStudio isAdminView={isAdmin} onNavigate={handleTabChange} />
          : disabled;

      case 'admin':
        return null;

      default:
        if (activeTab?.startsWith('step_') || activeTab?.toLowerCase().includes('guide')) {
          return <UserGuide />;
        }
        if (activeTab?.toLowerCase().includes('notif')) {
          return <NotificationsPage onNavigate={handleTabChange} />;
        }
        return <BusinessGrowthDashboard onNavigate={handleTabChange} />;
    }
  };


  if (activeTab === 'syndicate' && isEnabled('syndicate') && (isSyndicate || isAdmin)) {
    return (
      <div className="min-h-screen bg-background text-foreground w-full overflow-x-clip">
        <SyndicateDashboard onNavigate={handleTabChange} />
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full max-w-full overflow-x-clip bg-gradient-to-br from-gray-50 to-orange-50 dark:from-slate-950 dark:to-slate-900">
        <SideNavMenu
          activeTab={activeTab}
          onTabChange={handleTabChange}
          isBusiness={isBusiness}
          isSyndicate={isSyndicate}
          isAdmin={isAdmin}
          isPremium={isPremium}
          onLogout={handleLogout}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <header
            onFocusCapture={showNav}
            className={`bg-card/95 backdrop-blur-md border-b border-border sticky top-0 z-40 console-header-3d transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
              isNavVisible ? 'translate-y-0' : '-translate-y-full shadow-none pointer-events-none'
            }`}
          >
            <div className="px-2 min-[360px]:px-2.5 sm:px-4 py-2 sm:py-2.5 flex flex-col gap-2 max-w-7xl mx-auto w-full min-w-0">
              <div className="flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
                {/* Left Brand & Sidebar Trigger Zone */}
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
                  <SidebarTrigger className="flex-shrink-0 h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-gradient-to-br from-orange-500 to-red-600 text-white console-pill-3d hover:from-orange-600 hover:to-red-700 [&_svg]:h-5 [&_svg]:w-5 [&_svg]:text-white transition-all" />
                  <img loading="lazy" src={ggdLogo} alt="GGD" className="hidden min-[360px]:block h-7 w-7 rounded-lg flex-shrink-0 md:hidden" />
                  <h1 className="hidden sm:inline md:hidden lg:inline text-sm xl:text-lg font-black bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent truncate">
                    GGD AD NETWORK
                  </h1>
                </div>

                {/* Right Utility & Wallets Zone */}
                <div className="flex items-center gap-1 min-[390px]:gap-1.5 sm:gap-2 min-w-0 flex-shrink-0">
                  {/* Structured Responsive Cash & Credit Wallets */}
                  <HeaderWallets
                    walletBalance={walletBalance}
                    credits={credits}
                    isAdmin={isAdmin}
                    isPremium={isPremium}
                    isBusiness={isBusiness}
                    isVerifiedBusiness={isVerifiedBusiness}
                    isSyndicate={isSyndicate}
                    onNavigate={handleTabChange}
                  />

                  {/* Online Navigator Quick Button */}
                  {(isEnabled('chat_and_calls') || isEnabled('nav_inbox')) && isEnabled('nav_online') && (
                    <OnlineNavigatorHeaderButton onNavigateTab={handleTabChange} />
                  )}

                  {/* Saved & Favorites Quick Drawer/Modal Trigger */}
                  {(isEnabled('save_favorite') || isEnabled('favorites')) && isEnabled('nav_favorites') && (
                    <FavoritesQuickButton onNavigateTab={(tab) => handleTabChange(tab)} />
                  )}

                  {/* Notifications */}
                  {isEnabled('nav_notifications') && <NotificationBell />}

                  {/* User Profile Avatar Menu */}
                  <AvatarMenuButton avatarUrl={avatarUrl} displayName={displayName} email={userEmail} onOpenProfile={() => handleTabChange('profile')} />
                </div>
              </div>
              {activeTab !== 'feed' && isEnabled('nav_global_search') && <GlobalSearchBar />}
            </div>
          </header>

          <main className={`flex-1 min-w-0 px-3 sm:px-4 py-4 ${activeTab === 'directory' ? 'pb-12 md:pb-24' : 'pb-40 md:pb-24'} max-w-5xl w-full mx-auto overflow-x-clip`}>
            {isPremium && (
              <PremiumRenewalBanner
                expiresAt={premiumExpiresAt}
                currentTier={currentTier}
                onRenew={async () => {
                  const { error } = await supabase.rpc('self_upgrade_premium', { _tier: currentTier });
                  if (error) { toast.error(error.message || 'Renewal failed'); return; }
                  toast.success('🎉 Subscription renewed for another month!');
                  initDashboard();
                }}
                onUpgrade={() => handleTabChange('premium')}
              />
            )}
            <ErrorBoundary resetKey={activeTab} sectionName="Dashboard Section" inline>
              {renderContent()}
            </ErrorBoundary>
          </main>

          {activeTab !== 'directory' && (
            <MobileFooterMenu
              activeTab={activeTab}
              onTabChange={handleTabChange}
              isAdmin={isAdmin}
              isBusiness={isBusiness}
              isSyndicate={isSyndicate}
              isVisible={isNavVisible}
            />
          )}

          <CreateFab onNavigate={handleTabChange} activeTab={activeTab} />
        </div>
      </div>
    </SidebarProvider>
  );
};

export default Dashboard;
