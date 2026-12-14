import React from 'react';
import { useFeatureToggles } from '@/hooks/useFeatureToggles';

export type FeatureGroup =
  | 'Core System'
  | 'Syndicate & Channels'
  | 'Ads & Banners'
  | 'Credit & Tasks Economy'
  | 'Business & Storefronts'
  | 'Community & Messaging'
  | 'AI & Automation'
  | 'Marketplace & Growth';

export interface FeatureDefinition {
  key: string;
  label: string;
  group: FeatureGroup;
  defaultState: boolean;
  canDisable: boolean;
  description: string;
  navTabIds?: string[];
  routes?: string[];
  keywords: string[];
}

/**
 * Universal Master Feature Registry for GGD Ad Network.
 * Every platform capability is defined here with its nav tabs, routes, and scrub keywords.
 */
export const FEATURE_REGISTRY: FeatureDefinition[] = [
  // --- NON-TOGGLEABLE CORE (Never allowed to be switched off) ---
  {
    key: 'wallet_funding',
    label: 'Wallet Funding & Paystack',
    group: 'Core System',
    defaultState: true,
    canDisable: false,
    description: 'Deposit funds, Paystack gateway, and instant bank credit verification. Protected core.',
    navTabIds: ['wallet', 'fund-credits'],
    routes: [],
    keywords: [],
  },
  {
    key: 'escrow',
    label: 'Escrow Protection',
    group: 'Core System',
    defaultState: true,
    canDisable: false,
    description: 'Safe escrow verification for paid campaigns and promoter payouts. Protected core.',
    routes: [],
    keywords: [],
  },
  {
    key: 'syndicate_core',
    label: 'Syndicate Core Engine',
    group: 'Core System',
    defaultState: true,
    canDisable: false,
    description: 'Syndicate campaigns, proof submission, review, and bank payouts. Protected core.',
    navTabIds: ['syndicate', 'syndicate-join', 'syndicate-wallet', 'business-tasks', 'syndicate-payouts'],
    routes: ['/syndicate-register'],
    keywords: [],
  },
  {
    key: 'auth_system',
    label: 'Authentication & Profiles',
    group: 'Core System',
    defaultState: true,
    canDisable: false,
    description: 'User registration, sign-in, session management, and business profile. Protected core.',
    navTabIds: ['profile'],
    routes: ['/admin'],
    keywords: [],
  },
  {
    key: 'support_system',
    label: 'Help & Customer Support',
    group: 'Core System',
    defaultState: true,
    canDisable: false,
    description: 'Customer care, support tickets, and direct admin assistance. Protected core.',
    navTabIds: ['support'],
    routes: [],
    keywords: [],
  },
  {
    key: 'paystack_payments',
    label: 'Paystack Checkout & Business Payments',
    group: 'Core System',
    defaultState: true,
    canDisable: true,
    description: 'Allows businesses to configure and accept online Paystack payments on their storefronts and profile pages.',
    routes: [],
    keywords: ['Paystack Checkout', 'Online Payments', 'Storefront Checkout'],
  },

  // --- SYNDICATE CHANNELS ---
  {
    key: 'syndicate_non_whatsapp_channels',
    label: 'Syndicate Non-WhatsApp Channels',
    group: 'Syndicate & Channels',
    defaultState: true,
    canDisable: true,
    description: 'Allow social campaign distribution across Facebook, Telegram, TikTok, Instagram, and Twitter. When OFF, syndicate campaigns and filters are strictly limited to WhatsApp Status, Group, and Channel.',
    keywords: [
      'Facebook',
      'Telegram',
      'TikTok',
      'Instagram',
      'Twitter',
      'Twitter/X',
      'non-whatsapp',
    ],
  },
  {
    key: 'syndicate_portal',
    label: 'Syndicate Portal Button',
    group: 'Syndicate & Channels',
    defaultState: true,
    canDisable: true,
    description: 'Toggle on/off the "Syndicate Portal" button in sidebars, footers, and navigation menus across the platform.',
    navTabIds: ['syndicate', 'syndicate-join', 'business-tasks'],
    routes: ['/syndicate-register'],
    keywords: ['Syndicate Portal', 'Syndicate Hub', 'Syndicate Button', 'Join Syndicate'],
  },
  {
    key: 'business_pays_syndicate',
    label: 'Business Pays Syndicate Payouts',
    group: 'Syndicate & Channels',
    defaultState: true,
    canDisable: true,
    description: 'Allows businesses to fund and disburse payouts directly to verified Syndicate promoters.',
    navTabIds: ['syndicate-payouts'],
    routes: [],
    keywords: ['Syndicate Payouts', 'Promoter Payout', 'Business Pays Syndicate'],
  },
  {
    key: 'syndicate_onboarding_wizard',
    label: 'Syndicate Promoter Onboarding Wizard',
    group: 'Syndicate & Channels',
    defaultState: true,
    canDisable: true,
    description: 'Step-by-step guided onboarding walkthrough for newly approved Syndicate promoters.',
    routes: [],
    keywords: ['Syndicate Onboarding', 'Promoter Wizard'],
  },

  // --- ADS & BANNERS ---
  {
    key: 'banner_ads',
    label: 'Banner Advertisements',
    group: 'Ads & Banners',
    defaultState: true,
    canDisable: true,
    description: 'Display and commercial creation of banner ads, advertiser impressions, and click tracking across partner websites.',
    navTabIds: ['campaigns', 'ads-create', 'ads'],
    routes: ['/ads-create'],
    keywords: [
      'Banner Ad',
      'Banner Ads',
      'Banner Advert',
      'Banner Advertisement',
      'commercial Banner Ads',
      'Banner advertising',
      'banner campaign',
      'display campaign',
    ],
  },
  {
    key: 'action_center_banners',
    label: 'Action Center Banner Adverts',
    group: 'Ads & Banners',
    defaultState: true,
    canDisable: true,
    description: 'Display commercial banner advert rotators and promotional hero sliders on the Action Center (Home Dashboard).',
    keywords: [
      'Action Center Banner',
      'Action Center Ads',
      'Home Banner Ads',
      'Dashboard Banners',
      'Action Center Advert',
    ],
  },
  {
    key: 'featured_slider',
    label: 'Featured Hero Slider',
    group: 'Ads & Banners',
    defaultState: true,
    canDisable: true,
    description: 'Promotional carousel slider shown at the top of the dashboard and directory pages.',
    keywords: [
      'Featured Slider',
      'Hero Slider',
      'SlideCarousel',
      'promotional carousel',
    ],
  },
  {
    key: 'slide_manager',
    label: 'Slide Manager',
    group: 'Ads & Banners',
    defaultState: true,
    canDisable: true,
    description: 'Admin tool for managing featured banner slider slides and scheduling promotions.',
    keywords: [
      'Slide Manager',
      'Manage Slides',
    ],
  },
  {
    key: 'ad_duration_settings',
    label: 'Ad Campaign Duration Selector',
    group: 'Ads & Banners',
    defaultState: true,
    canDisable: true,
    description: 'Allows advertisers to customize campaign run duration days when publishing new banner ads.',
    keywords: ['Ad Duration', 'Campaign Duration', 'Expiry Days'],
  },

  // --- CREDIT & TASKS ECONOMY ---
  {
    key: 'credit_tasks',
    label: 'Task Page (Credit Tasks Economy)',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Task Page and community social tasks where users earn and spend GGG Credits for engagement, follows, likes, and shares.',
    navTabIds: ['tasks'],
    routes: ['/tasks'],
    keywords: [
      'Task Page',
      'Tasks Page',
      'Credit Task',
      'Credit Tasks',
      'Social Task',
      'Social Tasks',
      'GGG Credits',
      'credit economy',
      'reward tasks',
      'Earn-Task',
      'Tasks',
    ],
  },
  {
    key: 'watch_and_earn',
    label: 'Watch & Earn Video Ads',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Watch video ads to earn bonus credits on dashboard and task pages.',
    keywords: [
      'Watch & Earn',
      'Watch and Earn',
      'Watch Video Ads',
      'Watch YouTube Ads',
      'Watch & Earn YouTube',
    ],
  },
  {
    key: 'youtube_boost',
    label: 'YouTube Boost Campaigns',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Pay credits to boost YouTube video views, watch hours, and subscriber engagement.',
    keywords: [
      'YouTube Boost',
      'YouTube Views',
      'Boost YouTube',
      'video boost',
    ],
  },
  {
    key: 'credit_wallet',
    label: 'Credit Wallet Engine',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Enables the Credit Wallet alongside Naira Wallet. When OFF, system operates strictly on Naira Wallet, hiding Credit Wallet balances and options.',
    navTabIds: ['task-wallet', 'fund-credits'],
    keywords: ['Credit Wallet', 'Task Wallet', 'Credit Balance', 'GGG Credits', 'Points Wallet', 'credits balance'],
  },
  {
    key: 'task_wallet',
    label: 'Task Credit Wallet UI',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Display Task Credit Wallet balance, credit transactions, and credit funding options in dashboard headers and wallet hubs.',
    navTabIds: ['task-wallet', 'fund-credits'],
    keywords: [
      'Task Wallet',
      'Credit Wallet',
      'credits balance',
      'Credits Spent',
    ],
  },
  {
    key: 'wallet_transfer',
    label: 'Wallet & P2P Fund Transfer',
    group: 'Core System',
    defaultState: true,
    canDisable: true,
    description: 'Allows users to transfer money or GGG Credits peer-to-peer between registered members. When OFF, transfer buttons and backend transfers are blocked.',
    navTabIds: ['transfer'],
    keywords: ['Wallet Transfer', 'Credit Transfer', 'Transfer Funds', 'Send Money', 'P2P Transfer'],
  },
  {
    key: 'credit_transfer',
    label: 'P2P Credit Transfer',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Transfer GGG Credits peer-to-peer between registered members using email or user ID.',
    navTabIds: ['transfer'],
    keywords: [
      'Credit Transfer',
      'Transfer Credits',
      'P2P Transfer',
    ],
  },
  {
    key: 'credit_airtime_redeem',
    label: 'Redeem Hub Page',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Redeem Hub where users exchange earned credits for instant MTN, Airtel, Glo, and 9mobile airtime and data bundles.',
    navTabIds: ['redeem', 'redeem-airtime', 'airtime'],
    routes: ['/redeem', '/airtime', '/redeem-airtime'],
    keywords: [
      'Redeem Hub',
      'Redeem Hub Page',
      'Redeem Airtime Page',
      'Redeem Airtime',
      'Airtime & Data',
      'Airtime Marketplace',
      'Data Redeem',
      'Redeem Airtime & Data',
      'Airtime',
      'Data Bundles',
    ],
  },
  {
    key: 'eco_reward_redeem',
    label: 'ECO Reward Redeem',
    group: 'Credit & Tasks Economy',
    defaultState: true,
    canDisable: true,
    description: 'Show or hide the ECO Rewards (GGG-to-ECO) redemption tab inside the Redeem Hub.',
    keywords: [
      'ECO Reward Redeem',
      'ECO Rewards',
      'ECO Redeem',
      'Espee',
    ],
  },

  // --- BUSINESS & STOREFRONTS ---
  {
    key: 'business_directory',
    label: 'Accredited Business Directory',
    group: 'Business & Storefronts',
    defaultState: true,
    canDisable: true,
    description: 'Search-indexed public directory of verified merchants and local businesses.',
    navTabIds: ['directory'],
    routes: ['/industry/:slug'],
    keywords: [
      'Business Directory',
      'Accredited Business Directory',
      'directory listings',
      'directory',
    ],
  },
  {
    key: 'storefronts',
    label: 'Merchant Public Storefronts',
    group: 'Business & Storefronts',
    defaultState: true,
    canDisable: true,
    description: 'Custom public business storefront pages (/b/:slug and /user/:id) showing products and WhatsApp contact.',
    navTabIds: ['my-business', 'business-storefront', 'storefront'],
    routes: ['/b/:slug', '/user/:id', '/business/:id'],
    keywords: [
      'Storefront',
      'Storefronts',
      'Digital Storefront',
      'Digital Storefronts',
      'public storefront',
      'merchant storefront',
    ],
  },
  {
    key: 'featured_storefronts',
    label: 'Featured Storefront Spotlights',
    group: 'Business & Storefronts',
    defaultState: true,
    canDisable: true,
    description: 'Prominently display highlighted storefronts at the top of the directory and home explore tabs.',
    keywords: [
      'Featured Storefront',
      'Featured Storefronts',
      'Storefront Spotlight',
    ],
  },
  {
    key: 'products_services',
    label: 'Products & Services Catalog',
    group: 'Business & Storefronts',
    defaultState: true,
    canDisable: true,
    description: 'Add, edit, and display physical goods and services with dedicated detail pages.',
    routes: ['/product/:id'],
    keywords: [
      'Products & Services',
      'Product Detail',
      'Product Catalog',
    ],
  },

  // --- COMMUNITY & MESSAGING ---
  {
    key: 'community_feed',
    label: 'Community Page & Feed',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Community Page social stream for business updates, blog articles, tips, comments, likes, and community discussions.',
    navTabIds: ['feed', 'community'],
    routes: ['/feed', '/community'],
    keywords: [
      'Community Page',
      'Community Feed',
      'Community',
      'Social Feed',
      'Community Post',
      'Community Discussions',
      'Blog Articles',
    ],
  },
  {
    key: 'chat_and_calls',
    label: 'GGD Inbox, Chat & Audio Calls',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Peer-to-peer user messaging, image attachments, and WebRTC voice calls.',
    navTabIds: ['inbox'],
    routes: ['/inbox'],
    keywords: [
      'GGD Inbox',
      'P2P Chat',
      'Voice Call',
      'Audio Calls',
      'WebRTC call',
    ],
  },
  {
    key: 'global_network_chat',
    label: 'Global Network Chat Room',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Shared platform-wide community lounge chat channel inside GGD Inbox.',
    navTabIds: ['inbox'],
    routes: ['/inbox'],
    keywords: ['Global Chat', 'Network Chat', 'Community Lounge Chat'],
  },
  {
    key: 'contact_gain',
    label: 'Contact Gain Hub (VCF Drops)',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Daily WhatsApp phonebook compilation, VCF/CSV contact drops, and audience growth tasks.',
    navTabIds: ['contact-gain', 'contacts'],
    routes: ['/contact-gain'],
    keywords: [
      'Contact Gain',
      'VCF Drops',
      'WhatsApp Contacts',
      'Phonebook',
    ],
  },
  {
    key: 'referral_chat',
    label: 'Referral Promoter Direct Chat',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Direct messaging channel between referrers and their referred network members.',
    keywords: [
      'Referral Chat',
      'Promoter Chat',
    ],
  },
  {
    key: 'live_activity',
    label: 'Home Live Activity Stream',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Live activity feed drawer displayed on the user Home Dashboard.',
    keywords: [
      'Live Activity',
      'Activity Stream',
      'Dashboard Activity',
    ],
  },
  {
    key: 'save_favorite',
    label: 'Saved Items & Favorites',
    group: 'Community & Messaging',
    defaultState: true,
    canDisable: true,
    description: 'Enables saving and bookmarking favorite storefronts, ads, products, and posts. When OFF, the Save Favorite button is hidden everywhere.',
    navTabIds: ['favorites', 'saved'],
    routes: ['/favorites'],
    keywords: [
      'Saved Items',
      'Favorites',
      'Save Favorite',
      'Bookmark',
      'Wishlist',
    ],
  },

  // --- AI & AUTOMATION ---
  {
    key: 'blog_creator',
    label: 'Blog Creator & Editorial Writer',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Blog Creator and editorial article publishing suite. When OFF, blog writing and article creation are disabled platform-wide.',
    navTabIds: ['create-blog'],
    routes: [],
    keywords: ['blog creator', 'blog writer', 'blog composer', 'editorial blog', 'blog articles', 'ai content writer'],
  },
  {
    key: 'blogmate_ai',
    label: 'AI Content Writer',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'AI-powered editorial blog generator and article drafter for high-converting marketing posts.',
    keywords: [
      'AI Content Writer',
      'Content AI',
      'AI Blog Writer',
      'AI Blog Generator',
      'Blog AI Drafter',
    ],
  },
  {
    key: 'vixora_ai_studio',
    label: 'Vixora AI Chat Assistant',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Server-side AI Chat powered by free-tier Gemini and Gemma models for ad copy, products, and direct answers.',
    navTabIds: ['vixora-creator', 'vixora', 'creator', 'studio'],
    routes: [
      '/vixora',
      '/vixora-creator',
      '/creator',
      '/studio',
    ],
    keywords: [
      'Vixora AI Chat',
      'Vixora AI',
      'Vixora',
      'AI Chat Assistant',
    ],
  },
  {
    key: 'ebook_generator',
    label: 'Ebook & Lead Magnet Generator',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'AI tool to generate branded PDF guides, lead magnets, and customer acquisition ebooks.',
    keywords: [
      'Ebook Generator',
      'Lead Magnet Generator',
      'AI Ebook',
    ],
  },
  {
    key: 'web_app_generator',
    label: 'Web App & Tool Generator',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'AI tool to scaffold responsive micro-web applications and interactive customer widgets.',
    keywords: [
      'Web App Generator',
      'App Builder',
      'Micro-tool Generator',
    ],
  },
  {
    key: 'sales_funnel',
    label: 'Sales Funnel Builder',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Interactive sales funnel generator, lead capture templates, and conversion pages.',
    keywords: [
      'Sales Funnel Generator',
      'Sales Funnel',
      'Funnel Builder',
    ],
  },
  {
    key: 'naija_script_writer',
    label: 'Naija Script Writer',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'AI script generator tuned for Nigerian marketing styles, Pidgin, and local culture.',
    keywords: [
      'Naija Script Writer',
      'Naija Script',
      'Nigerian Ad Copywriter',
    ],
  },
  {
    key: 'link_shortener',
    label: 'Smart Link Shortener',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Branded short URLs (/r/:slug) with click tracking, device analytics, and geo targeting.',
    navTabIds: ['smart-links'],
    routes: ['/r/:slug', '/s/:slug'],
    keywords: [
      'Smart Links',
      'Link Shortener',
      'Short URL',
      'Branded Short Link',
    ],
  },
  {
    key: 'ggd_ai_chat',
    label: 'GGD AI Assistant & Live Copilot',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Floating AI copilot and assistant for platform navigation, tips, and copywriting.',
    keywords: [
      'GGD AI Chat',
      'AI Assistant',
      'AI Copilot',
      'Vixora Copilot',
    ],
  },
  {
    key: 'realtime_search',
    label: 'Realtime Global Search',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Interactive global search bar querying businesses, ads, tasks, and users in real time.',
    keywords: [
      'Global Search',
      'Realtime Search',
      'Search directory',
    ],
  },
  {
    key: 'vixora_business_agent',
    label: 'Vixora Business AI Agent',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'AI sales & customer service copilot embedded across merchant storefronts and Business Growth workspace.',
    navTabIds: ['business-ai-agent'],
    routes: [],
    keywords: ['Business AI Agent', 'Storefront AI', 'Vixora Agent'],
  },
  {
    key: 'blog_ai_drafter',
    label: 'Blog AI Article Drafter',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'AI article drafting assistant inside the Community Blog Composer.',
    keywords: ['Blog AI Drafter', 'Article Writer', 'Community Blog AI'],
  },
  {
    key: 'vixora_tools',
    label: 'Vixora AI Tools Marketplace Tab',
    group: 'AI & Automation',
    defaultState: true,
    canDisable: true,
    description: 'Exposes the dedicated Vixora AI Growth Tools tab inside the Marketing Apps Marketplace.',
    keywords: ['Vixora Tools', 'AI Growth Tools'],
  },
  // --- MARKETPLACE & GROWTH ---
  {
    key: 'marketing_apps_marketplace',
    label: 'Marketing Apps Marketplace',
    group: 'Marketplace & Growth',
    defaultState: true,
    canDisable: true,
    description: 'Curated marketplace for growth apps, automated tools, and business plugins.',
    navTabIds: ['marketplace'],
    keywords: [
      'Marketing Apps Marketplace',
      'Marketing Marketplace',
      'Marketing Tools',
      'Growth Apps',
    ],
  },
  {
    key: 'cpa_marketing',
    label: 'CPA Marketing Offers',
    group: 'Marketplace & Growth',
    defaultState: true,
    canDisable: true,
    description: 'Cost-per-action affiliate deals and conversion-based marketing offers.',
    keywords: [
      'CPA Marketing',
      'CPA Offers',
      'Cost Per Action',
    ],
  },
  {
    key: 'premium_vip_upgrade',
    label: 'VIP Membership & Premium Upgrade',
    group: 'Marketplace & Growth',
    defaultState: true,
    canDisable: true,
    description: 'VIP subscription tiers, verified badges, ad extension discounts, and zero fees.',
    navTabIds: ['premium'],
    keywords: [
      'VIP Membership',
      'VIP Upgrade',
      'Premium Upgrade',
      'VIP Member',
      'VIP',
    ],
  },
  {
    key: 'co_owner_upgrade',
    label: 'Platform Co-Owner Tier',
    group: 'Marketplace & Growth',
    defaultState: true,
    canDisable: true,
    description: 'Strategic co-owner membership tier offering profit share rights and master privileges.',
    navTabIds: ['upgrade'],
    keywords: [
      'Co-Owner Upgrade',
      'Co-Owner Tier',
      'Co-Owner Membership',
      'Platform Co-Owner',
    ],
  },
  {
    key: 'referral_system',
    label: 'Share & Earn Referral System',
    group: 'Marketplace & Growth',
    defaultState: true,
    canDisable: true,
    description: 'Member referral links, commission rewards, and promotional invite leaderboard.',
    navTabIds: ['share-earn', 'referrals'],
    keywords: ['Share & Earn', 'Referrals', 'Referral System', 'Affiliate'],
  },
  {
    key: 'promotional_content',
    label: 'Promotional Flyers & Content Hub',
    group: 'Marketplace & Growth',
    defaultState: true,
    canDisable: true,
    description: 'Downloadable branded marketing flyers and promotional campaign templates.',
    navTabIds: ['promo'],
    keywords: ['Promotional Content', 'Flyers', 'Marketing Flyers'],
  },
  {
    key: 'business_tasks',
    label: 'Syndicate Business Campaign Creator',
    group: 'Syndicate & Channels',
    defaultState: true,
    canDisable: true,
    description: 'Allows businesses to launch paid Syndicate promoter campaigns from the Work menu.',
    navTabIds: ['business-tasks'],
    keywords: ['Business Tasks', 'Syndicate Campaigns', 'Create Syndicate Campaign'],
  },
  {
    key: 'api_keys',
    label: 'Developer API Keys & Embeds',
    group: 'Business & Storefronts',
    defaultState: true,
    canDisable: true,
    description: 'Allows premium businesses to generate API keys and ad embed widgets for external websites.',
    navTabIds: ['api-keys'],
    keywords: ['API Keys', 'Developer API', 'Ad Embed Code'],
  },
  {
    key: 'setup_wizard',
    label: 'Onboarding Setup Wizard',
    group: 'Core System',
    defaultState: true,
    canDisable: true,
    description: 'Guided onboarding checklist for newly registered business accounts.',
    navTabIds: ['wizard'],
    keywords: ['Setup Wizard', 'Onboarding', 'Getting Started'],
  },
];

/**
 * Quick lookup dictionary by feature key
 */
export const FEATURE_REGISTRY_MAP: Record<string, FeatureDefinition> = {};
FEATURE_REGISTRY.forEach(f => {
  FEATURE_REGISTRY_MAP[f.key] = f;
});

export type MenuSection = 'Main Navigation' | 'Work & Growth' | 'Discover & Market' | 'Help & Account';

export interface MenuToggleDefinition {
  key: string;
  label: string;
  section: MenuSection;
  defaultState: boolean;
  description: string;
  navTabId: string;
}

export const MENU_TOGGLE_REGISTRY: MenuToggleDefinition[] = [
  {
    key: 'nav_home',
    label: 'Home Dashboard',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Home overview',
    navTabId: 'ads',
  },
  {
    key: 'nav_vixora_ai',
    label: 'Vixora AI Chat',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Vixora AI Chat Assistant',
    navTabId: 'vixora-creator',
  },
  {
    key: 'nav_feed',
    label: 'Community Feed',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Social Community Discussions',
    navTabId: 'feed',
  },
  {
    key: 'nav_credit_tasks',
    label: 'Credit Tasks',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Social Credit Earn Tasks',
    navTabId: 'tasks',
  },
  {
    key: 'nav_campaigns',
    label: 'Banner Ads',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Commercial Banner Ad Campaigns',
    navTabId: 'campaigns',
  },
  {
    key: 'nav_airtime_redeem',
    label: 'Redeem Hub',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Redeem Hub',
    navTabId: 'redeem-airtime',
  },
  {
    key: 'nav_wallet',
    label: 'Wallet Hub',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Cash & Credit Wallet Management',
    navTabId: 'wallet',
  },
  {
    key: 'nav_inbox',
    label: 'GGD Inbox',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for Direct Messaging & Audio Calls',
    navTabId: 'inbox',
  },
  {
    key: 'nav_profile',
    label: 'My Profile',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Main navigation item for User Profile & Account Settings',
    navTabId: 'profile',
  },
  {
    key: 'nav_my_business',
    label: 'My Business',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation item for Merchant Storefront & Business Workspace',
    navTabId: 'my-business',
  },
  {
    key: 'nav_growth',
    label: 'Business Growth',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation item for Business Analytics & Revenue Growth',
    navTabId: 'growth',
  },
  {
    key: 'syndicate_portal',
    label: 'Syndicate Portal',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Toggle on/off the Syndicate Portal button in navigation menus across the platform.',
    navTabId: 'syndicate',
  },
  {
    key: 'nav_syndicate',
    label: 'Syndicate Hub / Campaigns',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation item for Syndicate Campaigns & Promoter Hub',
    navTabId: 'syndicate',
  },
  {
    key: 'nav_favorites',
    label: 'Saved & Favorites',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for Bookmarked Ads, Storefronts & Posts',
    navTabId: 'favorites',
  },
  {
    key: 'nav_contact_gain',
    label: 'Contact Gain Hub',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for Contact Exchange & WhatsApp Audience Growth',
    navTabId: 'contact-gain',
  },
  {
    key: 'nav_share_earn',
    label: 'Share & Earn',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for Referral Network & Viral Promotion',
    navTabId: 'share-earn',
  },
  {
    key: 'nav_marketplace',
    label: 'Marketing Tools Marketplace',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for Growth Apps & Marketing Plugins',
    navTabId: 'marketplace',
  },
  {
    key: 'nav_directory',
    label: 'Business Directory',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for Accredited Business Listings',
    navTabId: 'directory',
  },
  {
    key: 'nav_api_keys',
    label: 'API Keys',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for Developer Integration API Keys',
    navTabId: 'api-keys',
  },
  {
    key: 'nav_guide',
    label: 'GGD User Guide',
    section: 'Help & Account',
    defaultState: true,
    description: 'Help navigation item for Step-by-Step Guides & Manuals',
    navTabId: 'guide',
  },
  {
    key: 'nav_support',
    label: 'Support & Live Chat',
    section: 'Help & Account',
    defaultState: true,
    description: 'Help navigation item for Customer Care & Live Support',
    navTabId: 'support',
  },
  {
    key: 'nav_about',
    label: 'About GGD',
    section: 'Help & Account',
    defaultState: true,
    description: 'Help navigation item for Platform Info & Legal Terms',
    navTabId: 'about',
  },
  {
    key: 'create_fab',
    label: 'Create Quick FAB Button',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Floating action create button shown in lower navigation bar',
    navTabId: 'create-fab',
  },
  {
    key: 'nav_premium',
    label: 'VIP Membership Button',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Navigation menu item for VIP Membership & Premium perks in sidebars & headers',
    navTabId: 'premium',
  },
  {
    key: 'nav_business_tasks',
    label: 'Syndicate Campaigns (Work Menu)',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation item for launching and managing Syndicate Campaigns',
    navTabId: 'business-tasks',
  },
  {
    key: 'nav_syndicate_join',
    label: 'Join Syndicate Button',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation button for non-promoters to apply and join the Syndicate team',
    navTabId: 'syndicate-join',
  },
  {
    key: 'nav_upgrade',
    label: 'Upgrade Tier / Co-Owner Button',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation item for Co-Owner profit share upgrade tier',
    navTabId: 'upgrade',
  },
  {
    key: 'nav_social_tasks',
    label: 'Social Tasks (Top/Mobile Bar)',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Tasks shortcut button in top navigation and mobile bottom bar',
    navTabId: 'tasks',
  },
  {
    key: 'nav_mobile_admin',
    label: 'Mobile Bottom Admin Button',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Admin button shown on the mobile bottom navigation bar for administrator accounts',
    navTabId: 'admin',
  },
  {
    key: 'action_center_banners',
    label: 'Action Center Hero Banners',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Commercial & promotional banner ad rotator displayed on Home Action Center',
    navTabId: 'ads',
  },
  {
    key: 'nav_notifications',
    label: 'Notification Bell & Alerts',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Top header notification bell icon button and activity drawer',
    navTabId: 'notifications',
  },
  {
    key: 'nav_global_search',
    label: 'Global Realtime Search Bar',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Header global realtime search input across all platform items',
    navTabId: 'search',
  },
  {
    key: 'create_post',
    label: 'FAB: Community Post Option',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Quick create option in floating button to post to community feed',
    navTabId: 'create-post',
  },
  {
    key: 'create_blog',
    label: 'FAB: Editorial Blog Option',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Quick create option in floating button to write VIP blog article',
    navTabId: 'create-blog',
  },
  {
    key: 'create_credit_task',
    label: 'FAB: Credit Task Option',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Quick create option in floating button to launch paid credit earn tasks',
    navTabId: 'create-task',
  },
  {
    key: 'create_banner_ad',
    label: 'FAB: Banner Ad Option',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Quick create option in floating button to create commercial banner ads',
    navTabId: 'create-ad',
  },
  {
    key: 'create_syndicate_campaign',
    label: 'FAB: Syndicate Campaign Option',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Quick create option in floating button to launch social syndicate campaigns',
    navTabId: 'create-syndicate',
  },
  {
    key: 'nav_transfer',
    label: 'Send & Transfer Wallet Shortcut',
    section: 'Main Navigation',
    defaultState: true,
    description: 'Navigation item for direct peer-to-peer wallet & credit transfers',
    navTabId: 'transfer',
  },
  {
    key: 'nav_wizard',
    label: 'Setup Onboarding Wizard',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Work navigation item for the interactive business onboarding setup wizard',
    navTabId: 'wizard',
  },
  {
    key: 'nav_business_ai_agent',
    label: 'Vixora Business AI Agent Button',
    section: 'Work & Growth',
    defaultState: true,
    description: 'Controls visibility of the Business AI Agent floating button and storefront copilot entry point',
    navTabId: 'business-ai-agent',
  },
  {
    key: 'nav_promo',
    label: 'Promotional Flyers Hub',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for downloadable GGD promotional flyers and marketing kits',
    navTabId: 'promo',
  },
  {
    key: 'nav_smart_links',
    label: 'Smart Links Shortener',
    section: 'Discover & Market',
    defaultState: true,
    description: 'Discover navigation item for branded tracked short links (/r/:slug)',
    navTabId: 'smart-links',
  },
];

export const MENU_TOGGLE_MAP: Record<string, MenuToggleDefinition> = {};
MENU_TOGGLE_REGISTRY.forEach(m => {
  MENU_TOGGLE_MAP[m.key] = m;
});

/**
 * WhatsApp Syndicate Focus Preset:
 * Turns OFF everything EXCEPT:
 * - Syndicate Core & WhatsApp channels (Status, Group, Channel)
 * - Business profile & verification
 * - Wallet funding & Paystack
 * - Escrow
 * - Referrals
 * - Notifications
 * - Support
 */
export const WHATSAPP_SYNDICATE_FOCUS_PRESET: Record<string, boolean> = {
  // WhatsApp only for syndicate
  syndicate_non_whatsapp_channels: false,

  // Turn off all other non-core features
  banner_ads: false,
  action_center_banners: false,
  featured_slider: false,
  slide_manager: false,
  credit_tasks: false,
  watch_and_earn: false,
  youtube_boost: false,
  task_wallet: false,
  credit_wallet: false,
  wallet_transfer: false,
  credit_transfer: false,
  credit_airtime_redeem: false,
  eco_reward_redeem: false,
  business_directory: false,
  storefronts: false,
  featured_storefronts: false,
  products_services: false,
  community_feed: false,
  chat_and_calls: false,
  referral_chat: false,
  save_favorite: false,
  blogmate_ai: false,
  blog_creator: false,
  vixora_ai_studio: false,
  ebook_generator: false,
  web_app_generator: false,
  sales_funnel: false,
  naija_script_writer: false,
  link_shortener: false,
  ggd_ai_chat: false,
  realtime_search: false,
  marketing_apps_marketplace: false,
  cpa_marketing: false,
  premium_vip_upgrade: false,
  co_owner_upgrade: false,

  // Keep these strictly ON
  wallet_funding: true,
  escrow: true,
  syndicate_core: true,
  auth_system: true,
  support_system: true,
  referral_system: true,
};

/**
 * Canonical <-> Legacy alias mapping for consistent feature resolution & persistence.
 */
export const FEATURE_LEGACY_ALIASES: Record<string, string[]> = {
  banner_ads: ['ads'],
  credit_tasks: ['tasks'],
  community_feed: ['community'],
  business_directory: ['directory'],
  marketing_apps_marketplace: ['marketplace', 'marketing_apps'],
  credit_airtime_redeem: ['airtime_redeem'],
  eco_reward_redeem: ['eco_rewards', 'eco_redeem'],
  vixora_ai_studio: ['vixora_ai'],
  chat_and_calls: ['p2p_chat'],
  premium_vip_upgrade: ['premium_upgrade'],
  save_favorite: ['favorites'],
  wallet_transfer: ['credit_transfer'],
  credit_wallet: ['task_wallet'],
  storefronts: ['business_sites'],
  syndicate_portal: ['nav_syndicate', 'syndicate'],
  featured_slider: ['slides'],
  blog_creator: ['blogmate_ai', 'create_blog', 'blog'],
};

/**
 * Navigation menu toggle keys associated with each canonical feature.
 * Re-enabled automatically when restoring a feature ON so pages and links both appear.
 */
export const FEATURE_NAV_KEYS: Record<string, string[]> = {
  community_feed: ['nav_feed'],
  credit_tasks: ['nav_credit_tasks', 'nav_social_tasks'],
  credit_airtime_redeem: ['nav_airtime_redeem'],
  banner_ads: ['nav_campaigns'],
  business_directory: ['nav_directory'],
  marketing_apps_marketplace: ['nav_marketplace'],
  vixora_ai_studio: ['nav_vixora_ai'],
  ggd_ai_chat: ['nav_vixora_ai'],
  chat_and_calls: ['nav_inbox'],
  premium_vip_upgrade: ['nav_premium'],
  save_favorite: ['nav_favorites'],
  storefronts: ['nav_my_business'],
  contact_gain: ['nav_contact_gain'],
  business_tasks: ['nav_business_tasks'],
  referral_system: ['nav_share_earn'],
  api_keys: ['nav_api_keys'],
  link_shortener: ['nav_smart_links'],
  promotional_content: ['nav_promo'],
  setup_wizard: ['nav_wizard'],
  wallet_transfer: ['nav_transfer'],
  vixora_business_agent: ['nav_business_ai_agent'],
  blog_creator: ['create_blog', 'nav_blog'],
};

const LEGACY_TO_CANONICAL: Record<string, string> = {};
Object.entries(FEATURE_LEGACY_ALIASES).forEach(([canonical, aliases]) => {
  aliases.forEach(alias => {
    if (!LEGACY_TO_CANONICAL[alias]) {
      LEGACY_TO_CANONICAL[alias] = canonical;
    }
  });
});

export const getRelatedFeatureKeys = (key: string): string[] => {
  const canonical = LEGACY_TO_CANONICAL[key] || key;
  const aliases = FEATURE_LEGACY_ALIASES[canonical] || [];
  return Array.from(new Set([canonical, key, ...aliases]));
};

/**
 * Helper to check if a feature is enabled (bidirectional canonical <-> legacy lookup,
 * with canonical key taking precedence when explicitly set).
 */
export const isFeatureEnabled = (
  key: string,
  toggles: Record<string, boolean>
): boolean => {
  const canonicalKey = LEGACY_TO_CANONICAL[key] || key;
  const def = FEATURE_REGISTRY_MAP[canonicalKey] || FEATURE_REGISTRY_MAP[key];
  if (def && !def.canDisable) {
    return true; // Protected core features cannot be disabled
  }

  // Canonical key takes precedence if present
  if (toggles[canonicalKey] !== undefined) {
    return Boolean(toggles[canonicalKey]);
  }

  // Direct key check
  if (toggles[key] !== undefined) {
    return Boolean(toggles[key]);
  }

  // Fallback to any paired legacy aliases
  const aliases = FEATURE_LEGACY_ALIASES[canonicalKey] || [];
  for (const alias of aliases) {
    if (toggles[alias] !== undefined) {
      return Boolean(toggles[alias]);
    }
  }

  const menuDef = MENU_TOGGLE_MAP[key];
  if (menuDef) return menuDef.defaultState;
  return def ? def.defaultState : true;
};

export const AI_CHAT_FEATURE_KEYS = ['vixora_ai_studio', 'vixora_ai', 'ggd_ai_chat'] as const;

/**
 * Returns true only when Vixora AI Chat / GGD AI Chat is enabled across all
 * canonical, legacy, and paired chat toggle keys. Disabling ANY of them hides
 * the AI chat across Dashboard Home, navigation menus, marketplace, and routes.
 */
export const isAiChatEnabled = (
  toggles: Record<string, boolean>
): boolean => {
  if (
    toggles.vixora_ai_studio === false ||
    toggles.vixora_ai === false ||
    toggles.ggd_ai_chat === false
  ) {
    return false;
  }
  return (
    isFeatureEnabled('vixora_ai_studio', toggles) &&
    isFeatureEnabled('ggd_ai_chat', toggles)
  );
};

/**
 * Filter an array of items by feature toggle
 */
export function filterByFeature<T>(
  items: T[],
  featureKeyGetter: (item: T) => string | undefined,
  isEnabled: (key: string) => boolean
): T[] {
  return items.filter(item => {
    const key = featureKeyGetter(item);
    if (!key) return true;
    return isEnabled(key);
  });
}

/**
 * Scrub copy of any disabled feature keywords and clean grammar
 */
export function scrubFeatureCopy(
  text: string,
  isEnabled: (key: string) => boolean
): string {
  if (!text) return '';
  let result = text;

  for (const def of FEATURE_REGISTRY) {
    if (!isEnabled(def.key)) {
      for (const kw of def.keywords) {
        if (!kw) continue;
        // Case-insensitive replacement
        const regex = new RegExp(`\\b${kw}\\b`, 'gi');
        result = result.replace(regex, '');
      }
    }
  }

  // Clean double commas, leading/trailing whitespace and punctuation anomalies
  result = result
    .replace(/\s*,\s*,\s*/g, ', ')
    .replace(/\s*,\s*\./g, '.')
    .replace(/,\s*and\s*,/g, ' and ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return result;
}

/**
 * React Component to conditionally render content based on a feature toggle
 */
export const Feature: React.FC<{
  name: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ name, fallback = null, children }) => {
  const { isEnabled, loading } = useFeatureToggles();
  // While loading, do not flash content for gated features
  if (loading) return null;
  if (!isEnabled(name)) return React.createElement(React.Fragment, null, fallback);
  return React.createElement(React.Fragment, null, children);
};

/**
 * Custom React Hook to check a single feature toggle
 */
export const useFeature = (key: string): boolean => {
  const { isEnabled } = useFeatureToggles();
  return isEnabled(key);
};
