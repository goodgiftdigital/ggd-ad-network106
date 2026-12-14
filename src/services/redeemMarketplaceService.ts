import { supabase } from "@/integrations/supabase/client";
import { safeStorage } from '@/utils/safeStorage';
import { formatCreditNumber, normalizeCreditAmount } from '@/lib/redeemProgress';

const activeRedemptions = new Set<string>();
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GGD_CREDITS_UPDATED_EVENT = 'ggd-credits-updated';

export type RedeemType = 'airtime' | 'data' | 'marketing_app' | 'digital_product';
export type NetworkProvider = 'mtn' | 'airtel' | 'glo' | '9mobile' | 'all';

export interface RedeemOffer {
  id: string;
  title: string;
  description: string;
  app_link: string; // The URL/tool user accesses upon redeeming
  image_url?: string;
  credit_cost: number;
  is_free?: boolean;
  is_active: boolean;
  sort_order: number;
  type: RedeemType;
  network: NetworkProvider;
  denomination?: string; // e.g. "1GB", "Marketing App", "Digital Playbook"
  instructions?: string;
  reward_logo_url?: string; // Custom uploaded reward logo or brand crest
  created_at?: string;
}

export interface UserRedemptionRecord {
  id: string;
  offerId: string;
  offerTitle: string;
  type: RedeemType;
  network: NetworkProvider;
  creditCost: number;
  appLink: string;
  redeemedAt: string;
  userId: string;
  userEmail?: string;
}

export interface GetRedeemOffersOptions {
  includeMarketingApps?: boolean;
  includeHiddenAirtime?: boolean;
}

const REDEEM_PLACEMENT_KEY = 'airtime_data_redeem';
const REDEEM_META_SETTINGS_KEY = 'airtime_data_redeem_meta';
const REDEEM_LOGS_SETTINGS_KEY = 'airtime_data_redeem_logs';
const DIGITAL_SEED_FLAG_KEY = 'redeem_digital_products_seeded_v1';

export const NETWORK_THEMES: Record<NetworkProvider, {
  name: string;
  gradient: string;
  badgeBg: string;
  badgeText: string;
  accentBorder: string;
  lightBg: string;
  color: string;
}> = {
  mtn: {
    name: 'MTN Nigeria',
    gradient: 'from-amber-400 via-yellow-400 to-amber-500',
    badgeBg: 'bg-amber-400/20 text-amber-800 dark:text-amber-300 border-amber-400/40',
    badgeText: 'text-amber-950 dark:text-amber-200',
    accentBorder: 'hover:border-amber-400/60',
    lightBg: 'bg-amber-500/10',
    color: '#FFCC00',
  },
  airtel: {
    name: 'Airtel Nigeria',
    gradient: 'from-red-500 via-rose-500 to-red-600',
    badgeBg: 'bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/40',
    badgeText: 'text-red-700 dark:text-red-200',
    accentBorder: 'hover:border-red-500/60',
    lightBg: 'bg-red-500/10',
    color: '#E60000',
  },
  glo: {
    name: 'Glo (Globacom)',
    gradient: 'from-emerald-500 via-green-500 to-teal-600',
    badgeBg: 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40',
    badgeText: 'text-emerald-800 dark:text-emerald-200',
    accentBorder: 'hover:border-emerald-500/60',
    lightBg: 'bg-emerald-500/10',
    color: '#00A859',
  },
  '9mobile': {
    name: '9mobile',
    gradient: 'from-teal-600 via-emerald-600 to-emerald-700',
    badgeBg: 'bg-teal-500/20 text-teal-800 dark:text-teal-300 border-teal-500/40',
    badgeText: 'text-teal-800 dark:text-teal-200',
    accentBorder: 'hover:border-teal-500/60',
    lightBg: 'bg-teal-500/10',
    color: '#00693E',
  },
  all: {
    name: 'GGD Digital Hub',
    gradient: 'from-purple-500 via-indigo-500 to-blue-600',
    badgeBg: 'bg-indigo-500/20 text-indigo-800 dark:text-indigo-300 border-indigo-500/40',
    badgeText: 'text-indigo-800 dark:text-indigo-200',
    accentBorder: 'hover:border-indigo-500/60',
    lightBg: 'bg-indigo-500/10',
    color: '#6366F1',
  },
};

export const DEFAULT_DIGITAL_PRODUCT_OFFERS: RedeemOffer[] = [
  {
    id: 'seed-digital-playbook-ggd',
    title: 'Local Growth Playbook & Guide',
    description: 'Step-by-step business visibility playbook for growing WhatsApp leads and neighborhood reach.',
    app_link: '/guide',
    credit_cost: 8,
    is_active: true,
    sort_order: 10,
    type: 'digital_product',
    network: 'all',
    denomination: 'Digital Playbook',
    instructions: 'Click Launch to open your unlocked growth playbook and onboarding guide.',
  },
  {
    id: 'seed-digital-script-kit',
    title: 'Naija Ad Script & Promo Kit',
    description: 'Unlock high-converting Nigerian WhatsApp broadcast scripts and product pitch templates.',
    app_link: '/marketplace?section=naija_script',
    credit_cost: 12,
    is_active: true,
    sort_order: 11,
    type: 'digital_product',
    network: 'all',
    denomination: 'Creative Pack',
    instructions: 'Open the unlocked Naija Script & Copy studio to generate ready-to-post sales scripts.',
  },
  {
    id: 'seed-digital-shortlink-pro',
    title: 'WhatsApp Campaign Link Kit',
    description: 'Create clean tracked short URLs and click-to-chat WhatsApp ordering links for your store.',
    app_link: '/marketplace?section=link_shortener',
    credit_cost: 6,
    is_active: true,
    sort_order: 12,
    type: 'digital_product',
    network: 'all',
    denomination: 'Digital Tool',
    instructions: 'Open the Short Link & WhatsApp Generator to publish tracked campaign links.',
  },
];

// Seed initial marketplace offers (data bundles & digital products)
export const DEFAULT_REDEEM_OFFERS: RedeemOffer[] = [
  {
    id: 'seed-mtn-data-1gb',
    title: 'MTN 1GB Direct SME Data',
    description: 'Instant 30-day high-speed data for all MTN lines. Unlock to claim via instant recharge portal.',
    app_link: 'https://topup.mtn.ng',
    credit_cost: 5,
    is_active: true,
    sort_order: 1,
    type: 'data',
    network: 'mtn',
    denomination: '1GB Data',
    instructions: 'Enter your phone number in the portal to receive instant top-up within seconds.',
  },
  {
    id: 'seed-airtel-data-2gb',
    title: 'Airtel 2.5GB Super Speed Data',
    description: 'Generous 30-day data bundle for browsing, streaming, and work. Valid on all Airtel SIMs.',
    app_link: 'https://airtel.com.ng/recharge',
    credit_cost: 10,
    is_active: true,
    sort_order: 2,
    type: 'data',
    network: 'airtel',
    denomination: '2.5GB Data',
    instructions: 'Redeem now and click the claim portal to input your Airtel number.',
  },
  {
    id: 'seed-glo-data-2gb',
    title: 'Glo 2GB Super Fast Data',
    description: 'Reliable Glo data bundle with 30-day validity. Instant claim tool unlocked upon redemption.',
    app_link: 'https://hsi.glo.com',
    credit_cost: 8,
    is_active: true,
    sort_order: 3,
    type: 'data',
    network: 'glo',
    denomination: '2GB Data',
    instructions: 'Use the redeemed tool link to enter your Glo SIM number.',
  },
  ...DEFAULT_DIGITAL_PRODUCT_OFFERS,
];

// Helper to get local backup offers
function getLocalFallbackOffers(): RedeemOffer[] {
  return safeStorage.getJSON<RedeemOffer[]>('ggd_redeem_offers', DEFAULT_REDEEM_OFFERS);
}

function saveLocalFallbackOffers(offers: RedeemOffer[]) {
  safeStorage.setJSON('ggd_redeem_offers', offers);
}

function isRedeemHubPlacement(placements: string[]): boolean {
  return (
    placements.includes(REDEEM_PLACEMENT_KEY) ||
    placements.includes('redeem_marketplace') ||
    placements.includes('airtime_redeem') ||
    placements.includes('data_redeem')
  );
}

/**
 * Fetch all redeem offers from Supabase marketing_apps (Data Bundles, Digital Products,
 * and active Marketing Apps), merged with metadata from app_settings.
 */
export async function getRedeemOffers(
  options: GetRedeemOffersOptions = {}
): Promise<RedeemOffer[]> {
  const { includeMarketingApps = false, includeHiddenAirtime = true } = options;

  try {
    const [appsRes, placementsRes, metaRes, digitalSeededRes] = await Promise.all([
      supabase
        .from('marketing_apps')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'marketing_apps_placements')
        .maybeSingle(),
      supabase
        .from('app_settings')
        .select('value')
        .eq('key', REDEEM_META_SETTINGS_KEY)
        .maybeSingle(),
      supabase
        .from('app_settings')
        .select('value')
        .eq('key', DIGITAL_SEED_FLAG_KEY)
        .maybeSingle(),
    ]);

    let placementsMap: Record<string, string[]> = {};
    if (placementsRes.data?.value) {
      try {
        placementsMap = JSON.parse(placementsRes.data.value);
      } catch {}
    }

    let metaMap: Record<string, any> = {};
    if (metaRes.data?.value) {
      try {
        metaMap = JSON.parse(metaRes.data.value);
      } catch {}
    }

    const allApps = appsRes.data || [];
    const matchedOffers: RedeemOffer[] = [];
    const marketingAppOffers: RedeemOffer[] = [];

    allApps.forEach(app => {
      const placements = placementsMap[app.id] || [];
      const meta = metaMap[app.id] || {};

      if (isRedeemHubPlacement(placements)) {
        const resolvedType =
          (meta.type as RedeemType) ||
          (app.title.toLowerCase().includes('airtime') ? 'airtime' : 'data');

        matchedOffers.push({
          id: app.id,
          title: app.title,
          description: app.description || '',
          app_link: app.app_link,
          image_url: app.image_url || undefined,
          credit_cost: Number(app.credit_cost) || 0,
          is_free: app.is_free ?? false,
          is_active: app.is_active ?? true,
          sort_order: Number(app.sort_order) || 0,
          type: resolvedType,
          network: (meta.network as NetworkProvider) || (resolvedType === 'data' || resolvedType === 'airtime' ? detectNetworkFromTitle(app.title) : 'all'),
          denomination: meta.denomination || (resolvedType === 'data' || resolvedType === 'airtime' ? extractDenomination(app.title) : ''),
          instructions: meta.instructions || 'Click Launch to access your redeemed reward immediately.',
          reward_logo_url: meta.reward_logo_url || app.image_url || undefined,
          created_at: app.created_at,
        });
      } else if (includeMarketingApps && (app.is_active ?? true)) {
        const isFreeApp = Boolean(app.is_free) || Number(app.credit_cost || 0) <= 0;
        marketingAppOffers.push({
          id: app.id,
          title: app.title,
          description: app.description || 'Verified marketing application & growth tool.',
          app_link: app.app_link,
          image_url: app.image_url || undefined,
          credit_cost: isFreeApp ? 0 : (Number(app.credit_cost) || 0),
          is_free: isFreeApp,
          is_active: app.is_active ?? true,
          sort_order: Number(app.sort_order) || 0,
          type: 'marketing_app',
          network: 'all',
          denomination: meta.denomination || (isFreeApp ? 'Free App' : 'Marketing App'),
          instructions: meta.instructions || 'Click Launch App to open your marketing growth tool.',
          reward_logo_url: app.image_url || undefined,
          created_at: app.created_at,
        });
      }
    });

    let workingOffers = matchedOffers;

    if (workingOffers.length === 0) {
      // No Redeem Hub offers found in DB yet: auto-seed defaults
      const seeded = await seedDefaultRedeemOffers();
      if (seeded.length > 0) {
        workingOffers = seeded;
      }
    } else {
      // One-time backfill of default Digital Products if DB only had legacy telecom offers
      const hasDigitalProducts = workingOffers.some(o => o.type === 'digital_product');
      const alreadyBackfilled =
        digitalSeededRes.data?.value === 'true' ||
        safeStorage.getItem(DIGITAL_SEED_FLAG_KEY) === 'true';

      if (!hasDigitalProducts && !alreadyBackfilled) {
        const seededDigital = await seedOffersBatch(DEFAULT_DIGITAL_PRODUCT_OFFERS);
        if (seededDigital.length > 0) {
          workingOffers = [...workingOffers, ...seededDigital];
        }
        safeStorage.setItem(DIGITAL_SEED_FLAG_KEY, 'true');
        void supabase
          .from('app_settings')
          .upsert({ key: DIGITAL_SEED_FLAG_KEY, value: 'true' }, { onConflict: 'key' });
      }
    }

    if (workingOffers.length > 0 || marketingAppOffers.length > 0) {
      if (workingOffers.length > 0) {
        saveLocalFallbackOffers(workingOffers);
      }
      const combined = [...workingOffers, ...marketingAppOffers];
      return includeHiddenAirtime
        ? combined
        : combined.filter(o => o.type !== 'airtime');
    }
  } catch (err) {
    console.warn('Error loading redeem offers from database, using cached/defaults:', err);
  }

  const fallback = getLocalFallbackOffers();
  return includeHiddenAirtime ? fallback : fallback.filter(o => o.type !== 'airtime');
}

async function seedOffersBatch(defs: RedeemOffer[]): Promise<RedeemOffer[]> {
  const created: RedeemOffer[] = [];
  try {
    const [placementsRes, metaRes] = await Promise.all([
      supabase.from('app_settings').select('value').eq('key', 'marketing_apps_placements').maybeSingle(),
      supabase.from('app_settings').select('value').eq('key', REDEEM_META_SETTINGS_KEY).maybeSingle(),
    ]);

    let placementsMap: Record<string, string[]> = {};
    if (placementsRes.data?.value) {
      try { placementsMap = JSON.parse(placementsRes.data.value); } catch {}
    }

    let metaMap: Record<string, any> = {};
    if (metaRes.data?.value) {
      try { metaMap = JSON.parse(metaRes.data.value); } catch {}
    }

    for (const def of defs) {
      const { data, error } = await supabase
        .from('marketing_apps')
        .insert({
          title: def.title,
          description: def.description,
          app_link: def.app_link,
          image_url: def.image_url || null,
          is_free: false,
          credit_cost: def.credit_cost,
          sort_order: def.sort_order,
          is_active: true,
        })
        .select('id, created_at')
        .single();

      if (!error && data?.id) {
        placementsMap[data.id] = [REDEEM_PLACEMENT_KEY];
        metaMap[data.id] = {
          type: def.type,
          network: def.network,
          denomination: def.denomination,
          instructions: def.instructions,
        };
        created.push({
          ...def,
          id: data.id,
          created_at: data.created_at,
        });
      }
    }

    if (created.length > 0) {
      await Promise.all([
        supabase.from('app_settings').upsert({
          key: 'marketing_apps_placements',
          value: JSON.stringify(placementsMap),
        }, { onConflict: 'key' }),
        supabase.from('app_settings').upsert({
          key: REDEEM_META_SETTINGS_KEY,
          value: JSON.stringify(metaMap),
        }, { onConflict: 'key' }),
      ]);
      return created;
    }
  } catch (err) {
    console.warn('Could not seed offers batch to Supabase:', err);
  }
  return [];
}

/**
 * Seed default redeem offers into Supabase marketing_apps & app_settings
 */
export async function seedDefaultRedeemOffers(): Promise<RedeemOffer[]> {
  const created = await seedOffersBatch(DEFAULT_REDEEM_OFFERS);
  if (created.length > 0) {
    safeStorage.setItem(DIGITAL_SEED_FLAG_KEY, 'true');
    void supabase
      .from('app_settings')
      .upsert({ key: DIGITAL_SEED_FLAG_KEY, value: 'true' }, { onConflict: 'key' });
    saveLocalFallbackOffers(created);
    return created;
  }

  saveLocalFallbackOffers(DEFAULT_REDEEM_OFFERS);
  return DEFAULT_REDEEM_OFFERS;
}

/**
 * Create a new Airtime or Data Redeem Offer
 */
export async function createRedeemOffer(offerData: Omit<RedeemOffer, 'id' | 'created_at'>): Promise<RedeemOffer> {
  const numericCost = Math.max(0, Number(offerData.credit_cost) || 0);
  const isFreeOffer = Boolean(offerData.is_free) || numericCost === 0;

  // 1. Insert into marketing_apps
  const { data, error } = await supabase
    .from('marketing_apps')
    .insert({
      title: offerData.title.trim(),
      description: offerData.description.trim() || null,
      app_link: offerData.app_link.trim(),
      image_url: offerData.image_url || offerData.reward_logo_url || null,
      is_free: isFreeOffer,
      credit_cost: numericCost,
      sort_order: Number(offerData.sort_order) || 0,
      is_active: offerData.is_active ?? true,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create redeem offer');
  }

  const offerId = data.id;

  // 2. Update placements to airtime_data_redeem (so marketing app doesn't duplicate it)
  const [placementsRes, metaRes] = await Promise.all([
    supabase.from('app_settings').select('value').eq('key', 'marketing_apps_placements').maybeSingle(),
    supabase.from('app_settings').select('value').eq('key', REDEEM_META_SETTINGS_KEY).maybeSingle(),
  ]);

  let placementsMap: Record<string, string[]> = {};
  if (placementsRes.data?.value) {
    try { placementsMap = JSON.parse(placementsRes.data.value); } catch {}
  }
  placementsMap[offerId] = [REDEEM_PLACEMENT_KEY];

  let metaMap: Record<string, any> = {};
  if (metaRes.data?.value) {
    try { metaMap = JSON.parse(metaRes.data.value); } catch {}
  }
  metaMap[offerId] = {
    type: offerData.type,
    network: offerData.network,
    denomination: offerData.denomination || '',
    instructions: offerData.instructions || '',
    reward_logo_url: offerData.reward_logo_url || offerData.image_url || '',
  };

  await Promise.all([
    supabase.from('app_settings').upsert({
      key: 'marketing_apps_placements',
      value: JSON.stringify(placementsMap),
    }, { onConflict: 'key' }),
    supabase.from('app_settings').upsert({
      key: REDEEM_META_SETTINGS_KEY,
      value: JSON.stringify(metaMap),
    }, { onConflict: 'key' }),
  ]);

  const newOffer: RedeemOffer = {
    ...offerData,
    credit_cost: numericCost,
    is_free: isFreeOffer,
    id: offerId,
    created_at: data.created_at,
  };

  const cached = getLocalFallbackOffers();
  saveLocalFallbackOffers([newOffer, ...cached]);

  return newOffer;
}

/**
 * Update an existing Redeem Offer
 */
export async function updateRedeemOffer(
  id: string,
  updates: Partial<Omit<RedeemOffer, 'id' | 'created_at'>>
): Promise<void> {
  const marketingUpdates: Record<string, any> = {};
  if (updates.title !== undefined) marketingUpdates.title = updates.title.trim();
  if (updates.description !== undefined) marketingUpdates.description = updates.description.trim();
  if (updates.app_link !== undefined) marketingUpdates.app_link = updates.app_link.trim();
  if (updates.image_url !== undefined) marketingUpdates.image_url = updates.image_url || null;
  if (updates.credit_cost !== undefined) {
    const numericCost = Math.max(0, Number(updates.credit_cost) || 0);
    marketingUpdates.credit_cost = numericCost;
    marketingUpdates.is_free = numericCost === 0;
  }
  if (updates.is_free !== undefined) marketingUpdates.is_free = updates.is_free;
  if (updates.sort_order !== undefined) marketingUpdates.sort_order = Number(updates.sort_order);
  if (updates.is_active !== undefined) marketingUpdates.is_active = updates.is_active;

  if (Object.keys(marketingUpdates).length > 0) {
    const { error } = await supabase
      .from('marketing_apps')
      .update(marketingUpdates as any)
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  // Update meta in app_settings
  if (updates.type || updates.network || updates.denomination !== undefined || updates.instructions !== undefined || updates.reward_logo_url !== undefined) {
    const metaRes = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', REDEEM_META_SETTINGS_KEY)
      .maybeSingle();

    let metaMap: Record<string, any> = {};
    if (metaRes.data?.value) {
      try { metaMap = JSON.parse(metaRes.data.value); } catch {}
    }

    metaMap[id] = {
      ...(metaMap[id] || {}),
      ...(updates.type ? { type: updates.type } : {}),
      ...(updates.network ? { network: updates.network } : {}),
      ...(updates.denomination !== undefined ? { denomination: updates.denomination } : {}),
      ...(updates.instructions !== undefined ? { instructions: updates.instructions } : {}),
      ...(updates.reward_logo_url !== undefined ? { reward_logo_url: updates.reward_logo_url } : {}),
    };

    await supabase.from('app_settings').upsert({
      key: REDEEM_META_SETTINGS_KEY,
      value: JSON.stringify(metaMap),
    }, { onConflict: 'key' });
  }

  // Update local cache
  const cached = getLocalFallbackOffers().map(o => o.id === id ? { ...o, ...updates } : o);
  saveLocalFallbackOffers(cached);
}

/**
 * Toggle single offer active/deactive status instantly
 */
export async function toggleOfferActive(id: string, is_active: boolean): Promise<void> {
  const { error } = await supabase
    .from('marketing_apps')
    .update({ is_active })
    .eq('id', id);

  if (error) {
    console.warn('Failed to update active state in DB, keeping local:', error);
  }

  const cached = getLocalFallbackOffers().map(o => o.id === id ? { ...o, is_active } : o);
  saveLocalFallbackOffers(cached);
}

export const REDEEM_GLOBAL_LOGO_KEY = 'ggd_redeem_reward_logo';

/**
 * Fetch platform-wide GGD Reward Logo configured by Admin
 */
export async function getGlobalRewardLogo(): Promise<string | null> {
  try {
    const res = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', REDEEM_GLOBAL_LOGO_KEY)
      .maybeSingle();

    if (res.data?.value) {
      return res.data.value;
    }
  } catch {}

  return safeStorage.getItem(REDEEM_GLOBAL_LOGO_KEY);
}

/**
 * Save platform-wide GGD Reward Logo configured by Admin
 */
export async function setGlobalRewardLogo(logoUrl: string): Promise<void> {
  try {
    await supabase.from('app_settings').upsert({
      key: REDEEM_GLOBAL_LOGO_KEY,
      value: logoUrl,
    }, { onConflict: 'key' });
  } catch (err) {
    console.warn('Failed to save reward logo to database:', err);
  }

  safeStorage.setItem(REDEEM_GLOBAL_LOGO_KEY, logoUrl);
}

/**
 * Upload an image file for Reward Logo or Offer thumbnail
 * Uses Supabase storage with robust Data URL fallback
 */
export async function uploadRewardImage(file: File): Promise<string> {
  try {
    const ext = file.name.split('.').pop() || 'png';
    const fileName = `rewards/reward_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${ext}`;
    const { error } = await supabase.storage.from('slide-images').upload(fileName, file, { upsert: true });
    if (!error) {
      const { data } = supabase.storage.from('slide-images').getPublicUrl(fileName);
      if (data?.publicUrl) return data.publicUrl;
    }
  } catch (e) {
    console.warn('Storage upload fallback to Data URL:', e);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Delete a Redeem Offer
 */
export async function deleteRedeemOffer(id: string): Promise<void> {
  const { error } = await supabase.from('marketing_apps').delete().eq('id', id);
  if (error) throw new Error(error.message);

  const [placementsRes, metaRes] = await Promise.all([
    supabase.from('app_settings').select('value').eq('key', 'marketing_apps_placements').maybeSingle(),
    supabase.from('app_settings').select('value').eq('key', REDEEM_META_SETTINGS_KEY).maybeSingle(),
  ]);

  if (placementsRes.data?.value) {
    try {
      const map = JSON.parse(placementsRes.data.value);
      delete map[id];
      await supabase.from('app_settings').upsert({
        key: 'marketing_apps_placements',
        value: JSON.stringify(map),
      }, { onConflict: 'key' });
    } catch {}
  }

  if (metaRes.data?.value) {
    try {
      const meta = JSON.parse(metaRes.data.value);
      delete meta[id];
      await supabase.from('app_settings').upsert({
        key: REDEEM_META_SETTINGS_KEY,
        value: JSON.stringify(meta),
      }, { onConflict: 'key' });
    } catch {}
  }

  const cached = getLocalFallbackOffers().filter(o => o.id !== id);
  saveLocalFallbackOffers(cached);
}

/**
 * Fetch redeemed offer IDs for a specific user
 */
export async function getUserRedeemedOfferIds(userId: string): Promise<string[]> {
  try {
    const { data } = await supabase
      .from('user_app_redemptions')
      .select('app_id')
      .eq('user_id', userId);

    const fromDb = (data || []).map(r => r.app_id);
    
    // Also check local storage for instant responsiveness
    const local = safeStorage.getJSON<string[]>(`ggd_redeemed_${userId}`, []);
    return Array.from(new Set([...fromDb, ...local]));
  } catch (err) {
    console.error('Error fetching user redemptions:', err);
    return safeStorage.getJSON<string[]>(`ggd_redeemed_${userId}`, []);
  }
}

/**
 * Redeem a Data Bundle, Marketing App, or Digital Product with User Wallet Credits
 */
export async function redeemOfferWithCredits(
  userId: string,
  offer: RedeemOffer
): Promise<{ success: boolean; appLink: string; remainingCredits: number; alreadyUnlocked?: boolean }> {
  if (!userId || !offer?.id) {
    throw new Error('Invalid redemption request.');
  }

  const lockKey = `${userId}:${offer.id}`;
  if (activeRedemptions.has(lockKey)) {
    throw new Error('Redemption already in progress. Please wait a moment.');
  }
  activeRedemptions.add(lockKey);

  try {
    // 1. Resolve authoritative item price & status before touching wallet
    let authoritativeCost = offer.is_free ? 0 : normalizeCreditAmount(offer.credit_cost);
    let resolvedAppLink = offer.app_link;
    let resolvedTitle = offer.title;

    if (UUID_PATTERN.test(offer.id)) {
      const { data: appRow, error: appErr } = await supabase
        .from('marketing_apps')
        .select('id, title, app_link, credit_cost, is_free, is_active')
        .eq('id', offer.id)
        .maybeSingle();

      if (appErr) {
        throw new Error('Could not verify reward pricing. Please try again.');
      }
      if (!appRow || appRow.is_active === false) {
        throw new Error('This reward item is currently unavailable.');
      }

      const rowIsFree = Boolean(appRow.is_free) || normalizeCreditAmount(appRow.credit_cost) <= 0;
      authoritativeCost = rowIsFree ? 0 : normalizeCreditAmount(appRow.credit_cost);
      resolvedAppLink = appRow.app_link || offer.app_link;
      resolvedTitle = appRow.title || offer.title;
    } else {
      const seedMatch = DEFAULT_REDEEM_OFFERS.find((item) => item.id === offer.id);
      if (!seedMatch) {
        throw new Error('This reward item could not be verified.');
      }
      const seedIsFree = Boolean(seedMatch.is_free) || normalizeCreditAmount(seedMatch.credit_cost) <= 0;
      authoritativeCost = seedIsFree ? 0 : normalizeCreditAmount(seedMatch.credit_cost);
      resolvedAppLink = seedMatch.app_link;
      resolvedTitle = seedMatch.title;
    }

    // 2. Fetch current authoritative user wallet credits
    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('credits, email')
      .eq('user_id', userId)
      .single();

    if (profileErr || !profile) {
      throw new Error('User account not found');
    }

    const rawCredits = Number(profile.credits);
    if (!Number.isFinite(rawCredits) || rawCredits < 0) {
      throw new Error('Unable to verify credit balance. Please refresh and try again.');
    }
    const currentCredits = normalizeCreditAmount(rawCredits);

    // 3. Check existing unlock BEFORE deducting credits to prevent duplicate charges
    const { data: existingUnlock, error: existingErr } = await supabase
      .from('user_app_redemptions')
      .select('id')
      .eq('user_id', userId)
      .eq('app_id', offer.id)
      .maybeSingle();

    if (!existingErr && existingUnlock) {
      const localUserList = safeStorage.getJSON<string[]>(`ggd_redeemed_${userId}`, []);
      if (!localUserList.includes(offer.id)) {
        localUserList.push(offer.id);
        safeStorage.setJSON(`ggd_redeemed_${userId}`, localUserList);
      }
      return {
        success: true,
        appLink: resolvedAppLink,
        remainingCredits: currentCredits,
        alreadyUnlocked: true,
      };
    }

    // 4. Enforce authoritative credit sufficiency
    if (authoritativeCost > 0 && currentCredits < authoritativeCost) {
      throw new Error(
        `Insufficient credits! This item requires ${formatCreditNumber(authoritativeCost)} credits, but you have ${formatCreditNumber(currentCredits)} credits.`
      );
    }

    let remainingCredits = currentCredits;

    // 5. Perform conditional deduction on profiles when cost > 0 so concurrent requests cannot overdraft
    if (authoritativeCost > 0) {
      const expectedRemaining = Math.max(
        0,
        Math.round((currentCredits - authoritativeCost) * 100) / 100
      );

      const { data: updatedProfile, error: deductErr } = await supabase
        .from('profiles')
        .update({ credits: expectedRemaining })
        .eq('user_id', userId)
        .gte('credits', authoritativeCost)
        .select('credits')
        .single();

      if (deductErr || !updatedProfile) {
        throw new Error(
          'Credit deduction could not be verified. Your balance may have changed—please refresh and try again.'
        );
      }

      remainingCredits = normalizeCreditAmount(updatedProfile.credits);
    }

    // 6. Record unlock in user_app_redemptions
    const { error: insertErr } = await supabase
      .from('user_app_redemptions')
      .insert({
        user_id: userId,
        app_id: offer.id,
      });

    if (insertErr) {
      console.warn('Notice: Could not insert user_app_redemptions row:', insertErr.message);
    }

    // 7. Record detailed redemption log in app_settings & local storage (for admin & user audit)
    try {
      const logItem: UserRedemptionRecord = {
        id: `red_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        offerId: offer.id,
        offerTitle: resolvedTitle,
        type: offer.type,
        network: offer.network,
        creditCost: authoritativeCost,
        appLink: resolvedAppLink,
        redeemedAt: new Date().toISOString(),
        userId,
        userEmail: profile.email || undefined,
      };

      const localUserList = safeStorage.getJSON<string[]>(`ggd_redeemed_${userId}`, []);
      if (!localUserList.includes(offer.id)) {
        localUserList.push(offer.id);
        safeStorage.setJSON(`ggd_redeemed_${userId}`, localUserList);
      }

      const localHistory = safeStorage.getJSON<UserRedemptionRecord[]>(`ggd_redeem_history_${userId}`, []);
      safeStorage.setJSON(`ggd_redeem_history_${userId}`, [logItem, ...localHistory]);

      const currentLogsRes = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', REDEEM_LOGS_SETTINGS_KEY)
        .maybeSingle();

      let logs: UserRedemptionRecord[] = [];
      if (currentLogsRes.data?.value) {
        try { logs = JSON.parse(currentLogsRes.data.value); } catch {}
      }
      logs.unshift(logItem);
      if (logs.length > 200) logs = logs.slice(0, 200);

      await supabase.from('app_settings').upsert({
        key: REDEEM_LOGS_SETTINGS_KEY,
        value: JSON.stringify(logs),
      }, { onConflict: 'key' });
    } catch (err) {
      console.warn('Notice: Log saving completed with local sync:', err);
    }

    if (typeof window !== 'undefined' && authoritativeCost > 0) {
      window.dispatchEvent(
        new CustomEvent(GGD_CREDITS_UPDATED_EVENT, {
          detail: { userId, credits: remainingCredits },
        })
      );
    }

    return {
      success: true,
      appLink: resolvedAppLink,
      remainingCredits,
    };
  } finally {
    activeRedemptions.delete(lockKey);
  }
}

/**
 * Fetch all platform redemptions (for Admin audit)
 */
export async function getAllPlatformRedemptions(): Promise<UserRedemptionRecord[]> {
  try {
    const res = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', REDEEM_LOGS_SETTINGS_KEY)
      .maybeSingle();

    if (res.data?.value) {
      return JSON.parse(res.data.value);
    }
  } catch (err) {
    console.warn('Could not load all platform redemptions:', err);
  }
  return [];
}

/**
 * Fetch redemption history for a specific user
 */
export async function getUserRedemptionHistory(userId: string): Promise<UserRedemptionRecord[]> {
  try {
    const res = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', REDEEM_LOGS_SETTINGS_KEY)
      .maybeSingle();

    if (res.data?.value) {
      const all: UserRedemptionRecord[] = JSON.parse(res.data.value);
      const userList = all.filter(item => item.userId === userId);
      if (userList.length > 0) return userList;
    }
  } catch {}

  return safeStorage.getJSON<UserRedemptionRecord[]>(`ggd_redeem_history_${userId}`, []);
}

// Helpers
function detectNetworkFromTitle(title: string): NetworkProvider {
  const lower = title.toLowerCase();
  if (lower.includes('mtn')) return 'mtn';
  if (lower.includes('airtel')) return 'airtel';
  if (lower.includes('glo')) return 'glo';
  if (lower.includes('9mobile') || lower.includes('etisalat')) return '9mobile';
  return 'all';
}

function extractDenomination(title: string): string {
  const match = title.match(/(\d+(?:\.\d+)?\s*(?:GB|MB|TB))|(?:₦|N)(\d+(?:,\d+)?)/i);
  return match ? match[0] : '';
}
