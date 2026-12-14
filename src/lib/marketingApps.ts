import { supabase } from "@/integrations/supabase/client";
import { classifyVideoUrl, normalizeUrl } from "@/utils/urlParser";

export const MARKETING_APPS_PLACEMENTS_KEY = "marketing_apps_placements";
export const MARKETING_APPS_MEDIA_META_KEY = "marketing_apps_media_meta";

export const REDEEM_ONLY_PLACEMENT_KEYS = [
  "airtime_data_redeem",
  "redeem_marketplace",
  "airtime_redeem",
  "data_redeem",
] as const;

export interface MarketingAppRow {
  id: string;
  title: string;
  description: string | null;
  app_link: string;
  image_url: string | null;
  is_free: boolean | null;
  credit_cost: number | null;
  sort_order: number | null;
  is_active: boolean | null;
  created_at?: string;
}

export interface MarketingAppMediaMeta {
  extra_images?: string[];
  youtube_url?: string;
  sales_headline?: string;
  sales_subheadline?: string;
  sales_highlights?: string[];
  sales_cta_label?: string;
  sales_guarantee?: string;
  sales_badge?: string;
}

export interface EnrichedMarketingApp extends MarketingAppRow {
  extra_images: string[];
  gallery_images: string[];
  youtube_url: string | null;
  youtube_video_id: string | null;
  youtube_embed_url: string | null;
  youtube_thumbnail_url: string | null;
  sales_headline: string;
  sales_subheadline: string;
  sales_highlights: string[];
  sales_cta_label: string;
  sales_guarantee: string;
  sales_badge: string;
  placements: string[];
}

export function getMarketingAppPath(id: string): string {
  return `/marketing-app/${encodeURIComponent(id)}`;
}

export function isRedeemOnlyPlacement(placements: string[] | undefined | null): boolean {
  if (!Array.isArray(placements) || placements.length === 0) return false;
  return placements.some((p) =>
    (REDEEM_ONLY_PLACEMENT_KEYS as readonly string[]).includes(p)
  );
}

export function parseMarketingAppsPlacements(raw?: string | null): Record<string, string[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        out[k] = v.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function parseMarketingAppsMediaMeta(raw?: string | null): Record<string, MarketingAppMediaMeta> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, MarketingAppMediaMeta> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const entry = v as Record<string, unknown>;
        out[k] = {
          extra_images: Array.isArray(entry.extra_images)
            ? entry.extra_images.filter((img): img is string => typeof img === "string" && img.trim().length > 0)
            : [],
          youtube_url: typeof entry.youtube_url === "string" ? entry.youtube_url.trim() : "",
          sales_headline: typeof entry.sales_headline === "string" ? entry.sales_headline.trim() : "",
          sales_subheadline: typeof entry.sales_subheadline === "string" ? entry.sales_subheadline.trim() : "",
          sales_highlights: Array.isArray(entry.sales_highlights)
            ? entry.sales_highlights.filter((h): h is string => typeof h === "string" && h.trim().length > 0)
            : [],
          sales_cta_label: typeof entry.sales_cta_label === "string" ? entry.sales_cta_label.trim() : "",
          sales_guarantee: typeof entry.sales_guarantee === "string" ? entry.sales_guarantee.trim() : "",
          sales_badge: typeof entry.sales_badge === "string" ? entry.sales_badge.trim() : "",
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  // Bare 11-character YouTube ID support
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  const parsed = classifyVideoUrl(trimmed);
  if (
    parsed.isVideo &&
    (parsed.provider === "youtube" || parsed.provider === "youtube_shorts") &&
    parsed.videoId
  ) {
    return parsed.videoId;
  }

  // Fallback pattern for edge formats (e.g. youtube.com/live/<id> or youtu.be/<id>)
  const normalized = normalizeUrl(trimmed);
  const match = normalized.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([a-zA-Z0-9_-]{11})/i
  );
  return match ? match[1] : null;
}

export function getYouTubeEmbedUrl(url?: string | null): string | null {
  const id = extractYouTubeVideoId(url);
  if (!id) return null;
  return `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
}

export function getYouTubeThumbnailUrl(url?: string | null): string | null {
  const id = extractYouTubeVideoId(url);
  if (!id) return null;
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function buildMarketingAppGallery(
  primaryImage?: string | null,
  extraImages?: unknown
): string[] {
  const seen = new Set<string>();
  const gallery: string[] = [];

  const pushUnique = (value: unknown) => {
    if (typeof value !== "string") return;
    const cleaned = value.trim();
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    gallery.push(cleaned);
  };

  pushUnique(primaryImage);
  if (Array.isArray(extraImages)) {
    for (const img of extraImages) {
      pushUnique(img);
    }
  }
  return gallery;
}

export function parseSalesHighlightsInput(text: string): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter((line) => line.length > 0);
}

export function formatSalesHighlightsInput(highlights?: string[] | null): string {
  if (!Array.isArray(highlights) || highlights.length === 0) return "";
  return highlights.join("\n");
}

export function splitHeadlineEmphasis(headline: string): {
  prefix: string;
  accent: string;
  suffix: string;
} {
  const clean = headline.trim();
  if (!clean) return { prefix: "", accent: "", suffix: "" };

  const words = clean.split(/\s+/);
  if (words.length <= 2) {
    return { prefix: "", accent: clean, suffix: "" };
  }
  if (words.length <= 4) {
    return {
      prefix: words.slice(0, 1).join(" "),
      accent: words.slice(1).join(" "),
      suffix: "",
    };
  }
  const splitIndex = Math.max(2, Math.floor(words.length * 0.45));
  return {
    prefix: words.slice(0, splitIndex).join(" "),
    accent: words.slice(splitIndex).join(" "),
    suffix: "",
  };
}

export function buildDefaultSalesCopy(
  app: Pick<MarketingAppRow, "title" | "description" | "is_free" | "credit_cost">
): {
  sales_headline: string;
  sales_subheadline: string;
  sales_highlights: string[];
  sales_cta_label: string;
  sales_guarantee: string;
  sales_badge: string;
} {
  const isFree = Boolean(app.is_free) || Number(app.credit_cost || 0) <= 0;
  const cost = Math.max(0, Number(app.credit_cost) || 0);
  const title = (app.title || "GGD Growth App").trim();
  const description = (app.description || "").trim();

  const sales_headline = title.length > 48
    ? title
    : `${title} — Built for Faster Business Growth`;

  const sales_subheadline =
    description ||
    "Launch a verified commercial workflow designed to help businesses attract customers, streamline campaigns, and convert attention into action.";

  const sales_highlights = isFree
    ? [
        "Instant free access — launch directly inside your browser with zero setup",
        "Optimized for mobile and desktop teams across WhatsApp and social campaigns",
        "Verified by GGD Ad Network for reliable everyday business promotion",
        "Shareable direct link so your team or clients can collaborate right away",
      ]
    : [
        `One-time unlock with ${cost.toLocaleString()} GGD Credits — no recurring surprises`,
        "Permanent access saved to your GGD account and Redeem Hub history",
        "Built for immediate campaign execution across local & digital channels",
        "Verified commercial utility tested for Nigerian businesses and promoters",
      ];

  const sales_cta_label = isFree
    ? "Launch Free App Now"
    : `Unlock Instant Access — ${cost.toLocaleString()} Credits`;

  const sales_guarantee = isFree
    ? "Verified free GGD growth utility · Instant launch with zero friction."
    : "Instant digital unlock · Permanent access saved to your GGD account.";

  const sales_badge = isFree ? "Free Growth Utility" : "Premium Marketing App";

  return {
    sales_headline,
    sales_subheadline,
    sales_highlights,
    sales_cta_label,
    sales_guarantee,
    sales_badge,
  };
}

export function enrichMarketingApp(
  row: MarketingAppRow & Partial<MarketingAppMediaMeta>,
  metaMap: Record<string, MarketingAppMediaMeta> = {},
  placementsMap: Record<string, string[]> = {}
): EnrichedMarketingApp {
  const meta = metaMap[row.id] || {};
  const mergedExtra = Array.isArray(meta.extra_images) && meta.extra_images.length > 0
    ? meta.extra_images
    : Array.isArray(row.extra_images)
    ? row.extra_images
    : [];

  const gallery = buildMarketingAppGallery(row.image_url, mergedExtra);
  const extraOnly = gallery.slice(row.image_url ? 1 : 0);

  const rawYoutube = (meta.youtube_url || row.youtube_url || "").trim();
  const youtubeId = extractYouTubeVideoId(rawYoutube);
  const youtubeEmbed = getYouTubeEmbedUrl(rawYoutube);
  const youtubeThumb = getYouTubeThumbnailUrl(rawYoutube);

  const defaults = buildDefaultSalesCopy(row);
  const customHighlights =
    meta.sales_highlights && meta.sales_highlights.length > 0
      ? meta.sales_highlights
      : Array.isArray(row.sales_highlights) && row.sales_highlights.length > 0
      ? row.sales_highlights
      : defaults.sales_highlights;

  return {
    ...row,
    is_free: Boolean(row.is_free) || Number(row.credit_cost || 0) <= 0,
    credit_cost: Number(row.credit_cost) || 0,
    extra_images: extraOnly,
    gallery_images: gallery,
    youtube_url: rawYoutube || null,
    youtube_video_id: youtubeId,
    youtube_embed_url: youtubeEmbed,
    youtube_thumbnail_url: youtubeThumb,
    sales_headline: (meta.sales_headline || row.sales_headline || "").trim() || defaults.sales_headline,
    sales_subheadline: (meta.sales_subheadline || row.sales_subheadline || "").trim() || defaults.sales_subheadline,
    sales_highlights: customHighlights,
    sales_cta_label: (meta.sales_cta_label || row.sales_cta_label || "").trim() || defaults.sales_cta_label,
    sales_guarantee: (meta.sales_guarantee || row.sales_guarantee || "").trim() || defaults.sales_guarantee,
    sales_badge: (meta.sales_badge || row.sales_badge || "").trim() || defaults.sales_badge,
    placements: placementsMap[row.id] || ["marketplace", "landing"],
  };
}

export async function fetchMarketingAppsBundle(options: { activeOnly?: boolean } = {}): Promise<{
  apps: EnrichedMarketingApp[];
  placementsMap: Record<string, string[]>;
  mediaMetaMap: Record<string, MarketingAppMediaMeta>;
}> {
  const { activeOnly = false } = options;

  let appsQuery = supabase
    .from("marketing_apps")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (activeOnly) {
    appsQuery = appsQuery.eq("is_active", true);
  }

  const [appsRes, placementsRes, mediaMetaRes] = await Promise.all([
    appsQuery,
    supabase.from("app_settings").select("value").eq("key", MARKETING_APPS_PLACEMENTS_KEY).maybeSingle(),
    supabase.from("app_settings").select("value").eq("key", MARKETING_APPS_MEDIA_META_KEY).maybeSingle(),
  ]);

  const placementsMap = parseMarketingAppsPlacements(placementsRes.data?.value);
  const mediaMetaMap = parseMarketingAppsMediaMeta(mediaMetaRes.data?.value);

  const rawApps = (appsRes.data || []) as MarketingAppRow[];
  const marketingOnly = rawApps
    .filter((app) => !isRedeemOnlyPlacement(placementsMap[app.id]))
    .map((app) => enrichMarketingApp(app, mediaMetaMap, placementsMap));

  return {
    apps: marketingOnly,
    placementsMap,
    mediaMetaMap,
  };
}

export async function fetchMarketingAppById(id: string): Promise<{
  app: EnrichedMarketingApp | null;
  relatedApps: EnrichedMarketingApp[];
}> {
  const { apps } = await fetchMarketingAppsBundle({ activeOnly: false });
  const target = apps.find((a) => a.id === id) || null;
  if (!target) {
    // Fallback direct row lookup in case placements filtered or table fetch returned partial set
    const { data: row } = await supabase
      .from("marketing_apps")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!row) {
      return { app: null, relatedApps: [] };
    }

    const [placementsRes, mediaMetaRes] = await Promise.all([
      supabase.from("app_settings").select("value").eq("key", MARKETING_APPS_PLACEMENTS_KEY).maybeSingle(),
      supabase.from("app_settings").select("value").eq("key", MARKETING_APPS_MEDIA_META_KEY).maybeSingle(),
    ]);

    const placementsMap = parseMarketingAppsPlacements(placementsRes.data?.value);
    const mediaMetaMap = parseMarketingAppsMediaMeta(mediaMetaRes.data?.value);
    return {
      app: enrichMarketingApp(row as MarketingAppRow, mediaMetaMap, placementsMap),
      relatedApps: apps.filter((a) => a.id !== id && a.is_active !== false).slice(0, 3),
    };
  }

  const relatedApps = apps
    .filter((a) => a.id !== id && a.is_active !== false)
    .slice(0, 3);

  return { app: target, relatedApps };
}

export function cleanMediaMetaForSave(meta: MarketingAppMediaMeta, primaryImage?: string | null): MarketingAppMediaMeta {
  const cleanedPrimary = (primaryImage || "").trim();
  const extraImages = (meta.extra_images || [])
    .map((img) => img.trim())
    .filter((img) => img.length > 0 && img !== cleanedPrimary);

  return {
    extra_images: Array.from(new Set(extraImages)),
    youtube_url: (meta.youtube_url || "").trim(),
    sales_headline: (meta.sales_headline || "").trim(),
    sales_subheadline: (meta.sales_subheadline || "").trim(),
    sales_highlights: (meta.sales_highlights || []).map((h) => h.trim()).filter(Boolean),
    sales_cta_label: (meta.sales_cta_label || "").trim(),
    sales_guarantee: (meta.sales_guarantee || "").trim(),
    sales_badge: (meta.sales_badge || "").trim(),
  };
}

export async function saveMarketingAppMediaMeta(
  appId: string,
  meta: MarketingAppMediaMeta,
  primaryImage?: string | null
): Promise<Record<string, MarketingAppMediaMeta>> {
  const { data: latest } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", MARKETING_APPS_MEDIA_META_KEY)
    .maybeSingle();

  const currentMap = parseMarketingAppsMediaMeta(latest?.value);
  const nextMap: Record<string, MarketingAppMediaMeta> = {
    ...currentMap,
    [appId]: cleanMediaMetaForSave(meta, primaryImage),
  };

  const { error } = await supabase.from("app_settings").upsert(
    {
      key: MARKETING_APPS_MEDIA_META_KEY,
      value: JSON.stringify(nextMap),
    },
    { onConflict: "key" }
  );

  if (error) {
    throw new Error(error.message);
  }

  return nextMap;
}

export async function removeMarketingAppMediaMeta(appId: string): Promise<void> {
  const { data: latest } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", MARKETING_APPS_MEDIA_META_KEY)
    .maybeSingle();

  const currentMap = parseMarketingAppsMediaMeta(latest?.value);
  if (!(appId in currentMap)) return;
  delete currentMap[appId];

  await supabase.from("app_settings").upsert(
    {
      key: MARKETING_APPS_MEDIA_META_KEY,
      value: JSON.stringify(currentMap),
    },
    { onConflict: "key" }
  );
}
