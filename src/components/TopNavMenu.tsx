import React from 'react';
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  LayoutDashboard, Users, Wallet, Crown, Megaphone, Store, Key, Info, Share2,
  BookOpen, Building2, Sparkles, CheckSquare, Smartphone, Bot, MessageCircle,
  Heart, Link2, Send, CreditCard, Headphones, User, Music, Radio
} from "lucide-react";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { useScrollNavVisibility } from "@/hooks/useScrollNavVisibility";

interface TopNavMenuProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  isBusiness: boolean;
  isSyndicate: boolean;
  isAdmin: boolean;
  isPremium?: boolean;
}

const TopNavMenu = ({ activeTab, onTabChange, isBusiness: _isBusiness, isSyndicate, isAdmin, isPremium }: TopNavMenuProps) => {
  const { isEnabled, aiChatEnabled, loading: togglesLoading } = useFeatureToggles();
  const { isVisible: isNavVisible } = useScrollNavVisibility({ resetOnDeps: [activeTab] });

  const items = [
    ...(isEnabled('nav_home') ? [{ id: 'ads', icon: LayoutDashboard, label: 'Home', matches: ['ads'] }] : []),
    ...(!togglesLoading && aiChatEnabled && isEnabled('nav_vixora_ai') ? [{ id: 'vixora-creator', icon: Bot, label: 'Vixora AI Chat', matches: ['vixora-creator', 'vixora', 'creator', 'vixora-studio'] }] : []),
    ...(isEnabled('community_feed') && isEnabled('nav_feed') ? [{ id: 'feed', icon: Sparkles, label: 'Community', matches: ['feed', 'community'] }] : []),
    ...(isEnabled('banner_ads') && isEnabled('nav_campaigns') ? [{ id: 'campaigns', icon: Megaphone, label: 'Advertising', matches: ['campaigns', 'ads-create'] }] : []),
    ...(isEnabled('storefronts') && isEnabled('nav_my_business') ? [{ id: 'my-business', icon: Store, label: 'My Business', matches: ['my-business', 'business', 'growth', 'business-inside', 'hidden-business', 'inside-business'] }] : []),
    ...(isEnabled('nav_wallet') ? [{ id: 'wallet', icon: Wallet, label: 'Wallet', matches: ['wallet', 'fund-credits', 'task-wallet', 'syndicate-wallet'] }] : []),
    ...(isEnabled('wallet_transfer') && isEnabled('nav_transfer') ? [{ id: 'transfer', icon: Send, label: 'Transfer', matches: ['transfer'] }] : []),
    ...(isEnabled('credit_tasks') && (isEnabled('nav_credit_tasks') || isEnabled('nav_social_tasks')) ? [{ id: 'tasks', icon: CheckSquare, label: 'Tasks', matches: ['tasks'] }] : []),
    ...(isEnabled('credit_airtime_redeem') && isEnabled('nav_airtime_redeem') ? [{ id: 'redeem-airtime', icon: Smartphone, label: 'Redeem Hub', matches: ['redeem', 'redeem-airtime', 'airtime'] }] : []),
    ...(isEnabled('chat_and_calls') && isEnabled('nav_inbox') ? [{ id: 'inbox', icon: MessageCircle, label: 'GGD Inbox', matches: ['inbox', 'chat', 'messages'] }] : []),
    ...(isEnabled('chat_and_calls') && isEnabled('nav_online') ? [{ id: 'online', icon: Radio, label: 'Online', matches: ['online', 'online-navigator'] }] : []),
    ...(isEnabled('syndicate_core') && isEnabled('syndicate_portal') && (isSyndicate ? isEnabled('nav_syndicate') : isEnabled('nav_syndicate_join')) ? [{
      id: isSyndicate ? 'syndicate' : 'syndicate-join',
      icon: Users,
      label: isSyndicate ? 'Syndicate Hub' : 'Join Syndicate',
      matches: ['syndicate', 'syndicate-join', 'business-tasks']
    }] : []),
    ...((isEnabled('save_favorite') || isEnabled('favorites')) && isEnabled('nav_favorites') ? [{ id: 'favorites', icon: Heart, label: 'Saved', matches: ['favorites', 'saved', 'wishlist', 'bookmarks'] }] : []),
    ...(isEnabled('contact_gain') && isEnabled('nav_contact_gain') ? [{ id: 'contact-gain', icon: Users, label: 'Contact Gain', matches: ['contact-gain', 'contacts'] }] : []),
    ...(isEnabled('referral_system') && isEnabled('nav_share_earn') ? [{
      id: 'share-earn',
      icon: Share2,
      label: 'Share & Earn',
      matches: ['share-earn', 'referrals']
    }] : []),
    ...(isEnabled('promotional_content') && isEnabled('nav_promo') ? [{ id: 'promo', icon: Megaphone, label: 'Promo Flyers', matches: ['promo'] }] : []),
    ...(isEnabled('link_shortener') && isEnabled('nav_smart_links') ? [{ id: 'smart-links', icon: Link2, label: 'Smart Links', matches: ['smart-links'] }] : []),
    ...(isEnabled('brand_jingle_studio') && isEnabled('nav_jingle_studio') ? [{ id: 'jingle-studio', icon: Music, label: 'Jingle Studio', matches: ['jingle-studio', 'brand-jingle'] }] : []),
    ...(isEnabled('business_directory') && isEnabled('nav_directory') ? [{ id: 'directory', icon: Building2, label: 'Directory', matches: ['directory'] }] : []),
    ...(isEnabled('marketing_apps_marketplace') && isEnabled('nav_marketplace') ? [{ id: 'marketplace', icon: Store, label: 'Digital Products', matches: ['marketplace'] }] : []),
    ...(isEnabled('setup_wizard') && isEnabled('nav_wizard') ? [{ id: 'wizard', icon: CreditCard, label: 'Setup Wizard', matches: ['wizard'] }] : []),
    ...(isEnabled('premium_vip_upgrade') && isEnabled('nav_premium') ? [{ id: 'premium', icon: Crown, label: 'VIP Premium', matches: ['premium', 'upgrade'] }] : []),
    ...((isPremium || isAdmin) && isEnabled('api_keys') && isEnabled('nav_api_keys') ? [{ id: 'api-keys', icon: Key, label: 'API Keys', matches: ['api-keys'] }] : []),
    ...(isEnabled('nav_profile') ? [{ id: 'profile', icon: User, label: 'Profile', matches: ['profile'] }] : []),
    ...(isEnabled('nav_support') ? [{ id: 'support', icon: Headphones, label: 'Support', matches: ['support'] }] : []),
    ...(isEnabled('nav_guide') ? [{ id: 'guide', icon: BookOpen, label: 'User Guide', matches: ['guide'] }] : []),
    ...(isEnabled('nav_about') ? [{ id: 'about', icon: Info, label: 'About GGD', matches: ['about'] }] : []),
  ];

  return (
    <div
      className={`bg-card/90 backdrop-blur border-b border-border/80 sticky top-0 z-30 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
        isNavVisible ? 'translate-y-0 shadow-xs' : '-translate-y-full shadow-none pointer-events-none'
      }`}
    >
      <ScrollArea className="w-full">
        <div className="flex gap-2 px-3 py-2.5">
          {items.map(item => {
            const active = item.matches.includes(activeTab) || activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`${item.id}-nav-btn`}
                onClick={() => onTabChange(item.id)}
                className={`flex-shrink-0 flex flex-col items-center justify-center gap-1.5 min-w-[84px] h-[72px] rounded-2xl px-3 transition-all ${
                  active
                    ? 'bg-gradient-to-br from-orange-500 to-red-600 text-white shadow-md shadow-orange-500/20 scale-[1.03]'
                    : 'bg-secondary/40 text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                <item.icon className="h-5 w-5" strokeWidth={2.3} />
                <span className="text-[11px] font-bold leading-tight whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
};

export default TopNavMenu;
