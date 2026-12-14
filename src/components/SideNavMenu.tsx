import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard, Briefcase, Users, Wallet, Crown, CreditCard, Send, BarChart2,
  Megaphone, Store, Key, Info, Share2, BookOpen, Building2, Headphones, User, Link2, ClipboardList, Edit3, LogOut, Shield, Sparkles, MessageCircle, Rocket, Heart, Bot, Smartphone, Music, Radio, PanelLeftClose, X
} from "lucide-react";
import ggdLogo from '@/assets/ggd-logo.png';
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { useNavigate } from 'react-router-dom';

interface SideNavMenuProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  isBusiness: boolean;
  isSyndicate: boolean;
  isAdmin: boolean;
  isPremium?: boolean;
  onLogout?: () => void;
}

const SideNavMenu = ({ activeTab, onTabChange, isBusiness, isSyndicate, isAdmin, isPremium, onLogout }: SideNavMenuProps) => {
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const handleSelect = (id: string) => {
    onTabChange(id);
    if (isMobile) setOpenMobile(false);
  };
  const { isEnabled, aiChatEnabled, loading: togglesLoading } = useFeatureToggles();
  const navigate = useNavigate();

  const main = [
    ...(isEnabled('nav_home') ? [{ id: 'ads', icon: LayoutDashboard, label: 'Home' }] : []),
    ...(!togglesLoading && aiChatEnabled && isEnabled('nav_vixora_ai') ? [{ id: 'vixora-creator', icon: Bot, label: 'Vixora AI Chat' }] : []),
    ...(isEnabled('community_feed') && isEnabled('nav_feed') ? [{ id: 'feed', icon: Sparkles, label: 'Community' }] : []),
    ...(isEnabled('credit_tasks') && isEnabled('nav_credit_tasks') ? [{ id: 'tasks', icon: ClipboardList, label: 'Credit Tasks' }] : []),
    ...(isEnabled('banner_ads') && isEnabled('nav_campaigns') ? [{ id: 'campaigns', icon: BarChart2, label: 'Banner Ads' }] : []),
    ...(isEnabled('credit_airtime_redeem') && isEnabled('nav_airtime_redeem') ? [{ id: 'redeem-airtime', icon: Smartphone, label: 'Redeem Hub' }] : []),
    ...(isEnabled('nav_wallet') ? [{ id: 'wallet', icon: Wallet, label: 'Wallet' }] : []),
    ...(isEnabled('wallet_transfer') && isEnabled('nav_transfer') ? [{ id: 'transfer', icon: Send, label: 'Send & Transfer' }] : []),
    ...(isEnabled('chat_and_calls') && isEnabled('nav_inbox') ? [{ id: 'inbox', icon: MessageCircle, label: 'GGD Inbox' }] : []),
    ...(isEnabled('chat_and_calls') && isEnabled('nav_online') ? [{ id: 'online', icon: Radio, label: 'Online Navigator' }] : []),
    ...(isEnabled('nav_profile') ? [{ id: 'profile', icon: User, label: 'My Profile' }] : []),
    ...(isEnabled('premium_vip_upgrade') && isEnabled('nav_premium') ? [{ id: 'premium', icon: Crown, label: 'VIP Membership' }] : []),
  ];

  const work = [
    ...(isEnabled('storefronts') && isEnabled('nav_my_business') ? [{ id: 'my-business', icon: Store, label: 'My Business' }] : []),
    ...(isEnabled('nav_growth') ? [{ id: 'growth', icon: Rocket, label: 'Business Growth' }] : []),
    ...(isEnabled('syndicate_core') && isEnabled('business_tasks') && isEnabled('nav_business_tasks') ? [{ id: 'business-tasks', icon: Briefcase, label: 'Syndicate Campaigns' }] : []),
    ...(isEnabled('syndicate_core') && isEnabled('syndicate_portal') ? (isSyndicate ? (
      isEnabled('nav_syndicate') ? [{ id: 'syndicate', icon: Users, label: 'Syndicate Hub' }] : []
    ) : (
      isEnabled('nav_syndicate_join') ? [{ id: 'syndicate-join', icon: Users, label: 'Join Syndicate' }] : []
    )) : []),
    ...(isEnabled('setup_wizard') && isEnabled('nav_wizard') ? [{ id: 'wizard', icon: CreditCard, label: 'Setup Wizard' }] : []),
    ...(!isBusiness && !isSyndicate && isEnabled('co_owner_upgrade') && isEnabled('nav_upgrade') ? [{ id: 'upgrade', icon: Edit3, label: 'Upgrade Tier' }] : []),
  ];

  const discover = [
    ...((isEnabled('save_favorite') || isEnabled('favorites')) && isEnabled('nav_favorites') ? [{ id: 'favorites', icon: Heart, label: 'Saved & Favorites' }] : []),
    ...(isEnabled('contact_gain') && isEnabled('nav_contact_gain') ? [{ id: 'contact-gain', icon: Users, label: 'Contact Gain Hub' }] : []),
    ...(isEnabled('referral_system') && isEnabled('nav_share_earn') ? [{ id: 'share-earn', icon: Share2, label: 'Share & Earn' }] : []),
    ...(isEnabled('promotional_content') && isEnabled('nav_promo') ? [{ id: 'promo', icon: Megaphone, label: 'Promo Flyers' }] : []),
    ...(isEnabled('link_shortener') && isEnabled('nav_smart_links') ? [{ id: 'smart-links', icon: Link2, label: 'Smart Links' }] : []),
    ...(isEnabled('brand_jingle_studio') && isEnabled('nav_jingle_studio') ? [{ id: 'jingle-studio', icon: Music, label: 'Jingle Studio' }] : []),
    ...(isEnabled('marketing_apps_marketplace') && isEnabled('nav_marketplace') ? [{ id: 'marketplace', icon: Store, label: 'Marketing Tools' }] : []),
    ...(isEnabled('business_directory') && isEnabled('nav_directory') ? [{ id: 'directory', icon: Building2, label: 'Business Directory' }] : []),
    ...((isPremium || isAdmin) && isEnabled('api_keys') && isEnabled('nav_api_keys') ? [{ id: 'api-keys', icon: Key, label: 'API Keys' }] : []),
  ];

  const help = [
    ...(isEnabled('nav_support') ? [{ id: 'support', icon: Headphones, label: 'Support & Live Chat' }] : []),
    ...(isEnabled('nav_guide') ? [{ id: 'guide', icon: BookOpen, label: 'GGD Guide' }] : []),
    ...(isEnabled('nav_about') ? [{ id: 'about', icon: Info, label: 'About GGD' }] : []),
  ];

  const iconGrad: Record<string, string> = {
    support: 'from-emerald-500 to-teal-600',
    ads: 'from-orange-400 to-red-500',
    'vixora-creator': 'from-violet-500 to-fuchsia-600',
    campaigns: 'from-amber-500 to-orange-600',
    'redeem-airtime': 'from-orange-500 to-amber-500',
    growth: 'from-emerald-500 to-green-600',
    feed: 'from-pink-400 to-fuchsia-500',
    tasks: 'from-emerald-400 to-teal-500',
    profile: 'from-sky-400 to-blue-500',
    'smart-links': 'from-cyan-400 to-blue-500',
    wallet: 'from-blue-500 to-indigo-600',
    transfer: 'from-sky-500 to-cyan-600',
    inbox: 'from-teal-400 to-cyan-500',
    online: 'from-emerald-500 to-green-600',
    premium: 'from-amber-400 to-yellow-500',
    'business-tasks': 'from-purple-500 to-indigo-600',
    'my-business': 'from-indigo-400 to-blue-500',
    wizard: 'from-amber-500 to-red-500',
    upgrade: 'from-rose-400 to-red-500',
    syndicate: 'from-violet-500 to-purple-600',
    'syndicate-join': 'from-violet-500 to-purple-600',
    marketplace: 'from-emerald-400 to-green-600',
    'jingle-studio': 'from-orange-500 to-amber-600',
    'contact-gain': 'from-orange-500 to-amber-600',
    favorites: 'from-rose-500 to-pink-600',
    directory: 'from-orange-400 to-amber-500',
    promo: 'from-pink-500 to-rose-500',
    'share-earn': 'from-pink-500 to-rose-500',
    'api-keys': 'from-slate-500 to-gray-700',
    guide: 'from-indigo-400 to-purple-500',
    about: 'from-slate-400 to-slate-600',
  };

  const renderItems = (items: { id: string; icon: any; label: string }[]) =>
    items.map(item => {
      const active = activeTab === item.id;
      const grad = iconGrad[item.id] ?? 'from-orange-400 to-red-500';
      return (
        <SidebarMenuItem key={item.id} className={collapsed ? 'flex justify-center' : undefined}>
          <SidebarMenuButton
            asChild
            isActive={active}
            tooltip={item.label}
            onClick={() => handleSelect(item.id)}
            size="lg"
            className={collapsed ? 'h-11 w-11 p-0 justify-center mx-auto rounded-xl' : 'h-12 rounded-xl'}
          >
            <button
              type="button"
              className={
                collapsed
                  ? `flex items-center justify-center h-11 w-11 p-0 mx-auto rounded-xl transition-colors ${active ? 'bg-orange-500/15 text-foreground' : 'hover:bg-orange-500/10'}`
                  : `w-full flex items-center gap-3 px-2 rounded-xl transition-colors ${active ? 'bg-gradient-to-r from-orange-500/15 to-red-500/10 text-foreground' : 'hover:bg-orange-500/10'}`
              }
            >
              <span className={`relative inline-grid place-items-center h-9 w-9 rounded-xl bg-gradient-to-br ${grad} flex-shrink-0
                shadow-[0_4px_10px_-3px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.5),inset_0_-2px_4px_rgba(0,0,0,0.18)]
                ${active ? 'ring-2 ring-orange-400/80' : ''}`}>
                <span className="absolute inset-x-1 top-0.5 h-2 rounded-full bg-white/35 blur-[1.5px]" />
                <item.icon className="h-5 w-5 text-white relative drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]" strokeWidth={2.5} />
              </span>
              {!collapsed && <span className={`text-[14.5px] truncate ${active ? 'font-black' : 'font-semibold'}`}>{item.label}</span>}
            </button>
          </SidebarMenuButton>
        </SidebarMenuItem>
      );
    });

  return (
    <Sidebar collapsible="icon" className="border-r border-border bg-card text-card-foreground">
      <SidebarHeader className="border-b border-border bg-card">
        <div className={`flex items-center py-2 ${collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2'}`}>
          <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
            <img loading="lazy" src={ggdLogo} alt="GGD" className="h-8 w-8 rounded-lg flex-shrink-0 shadow-xs" />
            {!collapsed && (
              <div className="min-w-0">
                <h1 className="text-sm font-black bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent truncate">
                  GGD Network
                </h1>
                <p className="text-[10px] text-muted-foreground truncate">Ad Platform</p>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={isMobile ? 'Close navigation drawer' : 'Collapse navigation sidebar'}
              title={isMobile ? 'Close menu' : 'Collapse sidebar'}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors shrink-0 cursor-pointer"
            >
              {isMobile ? <X className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="bg-card">
        <SidebarGroup>
          {!collapsed && <SidebarGroupLabel>Main</SidebarGroupLabel>}
          <SidebarGroupContent>
            <SidebarMenu className={collapsed ? 'gap-1.5 items-center' : 'gap-1'}>{renderItems(main)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {work.length > 0 && (
          <SidebarGroup>
            {!collapsed && <SidebarGroupLabel>Work</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu className={collapsed ? 'gap-1.5 items-center' : 'gap-1'}>{renderItems(work)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        <SidebarGroup>
          {!collapsed && <SidebarGroupLabel>Discover</SidebarGroupLabel>}
          <SidebarGroupContent>
            <SidebarMenu className={collapsed ? 'gap-1.5 items-center' : 'gap-1'}>{renderItems(discover)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          {!collapsed && <SidebarGroupLabel>Help</SidebarGroupLabel>}
          <SidebarGroupContent>
            <SidebarMenu className={collapsed ? 'gap-1.5 items-center' : 'gap-1'}>{renderItems(help)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {isAdmin && (
          <SidebarGroup>
            {!collapsed && <SidebarGroupLabel>Admin</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu className={collapsed ? 'items-center' : undefined}>
                <SidebarMenuItem className={collapsed ? 'flex justify-center' : undefined}>
                  <SidebarMenuButton
                    tooltip="Admin Portal"
                    onClick={() => { navigate('/admin'); if (isMobile) setOpenMobile(false); }}
                    className={`relative overflow-hidden rounded-xl ${collapsed ? '!size-11 !p-0 mx-auto justify-center' : 'h-11 px-3'}`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-r from-pink-500 via-purple-500 to-indigo-500 opacity-95" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(255,255,255,0.25),_transparent_60%)]" />
                    <Shield className="h-4.5 w-4.5 flex-shrink-0 relative text-white drop-shadow" />
                    {!collapsed && (
                      <span className="text-sm font-bold relative text-white drop-shadow flex items-center gap-1 truncate">
                        Admin Portal
                        <Sparkles className="h-3 w-3 text-yellow-200 animate-pulse shrink-0" />
                      </span>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      {onLogout && (
        <SidebarFooter className="border-t border-border bg-card mt-auto">
          <SidebarMenu className={collapsed ? 'items-center' : undefined}>
            <SidebarMenuItem className={collapsed ? 'flex justify-center' : undefined}>
              <SidebarMenuButton
                onClick={onLogout}
                tooltip="Logout"
                className={`text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-xl ${collapsed ? '!size-11 !p-0 mx-auto justify-center' : 'h-10 px-3'}`}
              >
                <LogOut className="h-4 w-4 flex-shrink-0" />
                {!collapsed && <span className="text-sm font-medium">Logout</span>}
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      )}
    </Sidebar>
  );
};

export default SideNavMenu;
