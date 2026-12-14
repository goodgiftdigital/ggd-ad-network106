import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, Shield, Users, Wallet, Sparkles, Store, BarChart2, CheckSquare, MessageCircle, Smartphone } from "lucide-react";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { useScrollNavVisibility } from "@/hooks/useScrollNavVisibility";

interface MobileFooterMenuProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  isAdmin: boolean;
  isBusiness?: boolean;
  isSyndicate?: boolean;
  isVisible?: boolean;
}

/**
 * Mobile Bottom Navigation:
 * - YouTube-style dynamic scrolling: disappears when scrolling down, reappears when scrolling up.
 * - High-priority, clearly separated mobile destinations.
 * - Complies with >= 48px mobile touch target standards.
 * - Bold, easily legible typography (>= 11px font size).
 * - Tactile 3D gradient icon badges with active state indicators.
 */
const MobileFooterMenu = ({ activeTab, onTabChange, isAdmin, isSyndicate, isVisible: controlledVisible }: MobileFooterMenuProps) => {
  const navigate = useNavigate();
  const { isEnabled } = useFeatureToggles();
  const { isVisible: internalVisible } = useScrollNavVisibility({ resetOnDeps: [activeTab] });
  const isNavVisible = controlledVisible !== undefined ? controlledVisible : internalVisible;

  // Define primary mobile destinations
  const baseItems = [
    ...(isEnabled('nav_home') ? [{
      id: 'ads',
      icon: LayoutDashboard,
      label: 'Home',
      grad: 'from-orange-500 via-orange-600 to-red-600',
      matches: ['ads']
    }] : []),
    ...(isEnabled('community_feed') && isEnabled('nav_feed') ? [{
      id: 'feed',
      icon: Sparkles,
      label: 'Community',
      grad: 'from-pink-500 via-fuchsia-500 to-purple-600',
      matches: ['feed', 'community']
    }] : []),
    ...(isEnabled('credit_tasks') && (isEnabled('nav_credit_tasks') || isEnabled('nav_social_tasks')) ? [{
      id: 'tasks',
      icon: CheckSquare,
      label: 'Tasks',
      grad: 'from-emerald-500 via-green-500 to-teal-600',
      matches: ['tasks']
    }] : []),
    ...(isEnabled('credit_airtime_redeem') && isEnabled('nav_airtime_redeem') ? [{
      id: 'redeem-airtime',
      icon: Smartphone,
      label: 'Redeem Hub',
      grad: 'from-amber-500 via-orange-500 to-yellow-600',
      matches: ['redeem', 'redeem-airtime', 'airtime']
    }] : []),
    ...(isEnabled('banner_ads') && isEnabled('nav_campaigns') ? [{
      id: 'campaigns',
      icon: BarChart2,
      label: 'Ads',
      grad: 'from-amber-500 via-orange-500 to-red-500',
      matches: ['campaigns', 'ads-create']
    }] : []),
    ...(isEnabled('syndicate_core') && isEnabled('syndicate_portal') && isEnabled('nav_syndicate') ? [{
      id: isSyndicate ? 'syndicate' : 'business-tasks',
      icon: Users,
      label: 'Syndicate',
      grad: 'from-violet-500 via-purple-600 to-indigo-600',
      matches: ['business-tasks', 'syndicate', 'syndicate-wallet', 'syndicate-join']
    }] : []),
    ...(isEnabled('storefronts') && isEnabled('nav_my_business') ? [{
      id: 'my-business',
      icon: Store,
      label: 'My Biz',
      grad: 'from-blue-500 via-indigo-500 to-violet-600',
      matches: ['my-business', 'business', 'growth']
    }] : []),
    ...(isEnabled('nav_wallet') ? [{
      id: 'wallet',
      icon: Wallet,
      label: 'Wallet',
      grad: 'from-sky-500 via-blue-600 to-indigo-700',
      matches: ['wallet', 'fund-credits', 'transfer', 'task-wallet', 'syndicate-wallet']
    }] : []),
  ];

  // If user is admin, add admin destination (respects nav_mobile_admin toggle)
  const items = [
    ...baseItems,
    ...(isAdmin && isEnabled('nav_mobile_admin') ? [{
      id: 'admin',
      icon: Shield,
      label: 'Admin',
      grad: 'from-rose-600 via-pink-600 to-purple-600',
      matches: ['admin']
    }] : [])
  ];

  const handleClick = (id: string) => {
    if (id === 'admin') {
      navigate('/admin');
    } else {
      onTabChange(id);
    }
  };

  const isScrollable = items.length > 5;

  return (
    <nav
      aria-label="Mobile Navigation"
      className={`fixed left-0 right-0 z-50 md:hidden px-2.5 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
        isNavVisible
          ? 'translate-y-0 opacity-100 pointer-events-none'
          : 'translate-y-[calc(100%+3rem)] opacity-0 pointer-events-none'
      }`}
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 0.5rem)' }}
    >
      <div className={`mx-auto max-w-lg w-full flex items-center gap-1 px-2 py-2
        rounded-[1.75rem] bg-card/95 backdrop-blur-2xl border border-border/80
        console-dock-3d overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-2
        ${isScrollable ? 'justify-start sm:justify-around' : 'justify-around'}
        ${isNavVisible ? 'pointer-events-auto' : 'pointer-events-none'}`}>
        {items.map(item => {
          const active = item.matches ? item.matches.includes(activeTab) : activeTab === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleClick(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-1 px-1 rounded-2xl transition-all duration-200 snap-start active:translate-y-[1.5px] ${
                isScrollable
                  ? 'shrink-0 w-[62px] min-w-[58px]'
                  : 'flex-1 min-w-[50px] max-w-[78px]'
              } ${active ? '-translate-y-0.5 scale-[1.03]' : 'opacity-85 hover:opacity-100'}`}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
            >
              {/* 3D Gradient Icon Badge with gloss reflection */}
              <span
                className={`relative inline-grid place-items-center rounded-2xl h-10 w-10 bg-gradient-to-br ${item.grad} console-pill-3d shrink-0
                  ${active ? 'ring-2 ring-orange-400 ring-offset-2 ring-offset-card shadow-lg' : ''}`}
              >
                <span className="absolute inset-x-1 top-0.5 h-2.5 rounded-full bg-white/35 blur-[1px] pointer-events-none" />
                <Icon className="h-5 w-5 text-white relative drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]" strokeWidth={2.4} />
                {item.id === 'admin' && (
                  <Sparkles className="absolute -top-1 -right-1 h-3 w-3 text-yellow-300 drop-shadow" />
                )}
              </span>

              {/* Text Label: Crisp, legible, minimum 11px font */}
              <span
                className={`text-[11px] leading-tight truncate w-full text-center tracking-tight
                  ${active ? 'font-black text-foreground' : 'font-semibold text-muted-foreground'}`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileFooterMenu;
