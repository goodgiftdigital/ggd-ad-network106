import { supabase } from '@/integrations/supabase/client';

export const BACKGROUND_JINGLE_SETTINGS_KEY = 'background_jingle_config';
export const BACKGROUND_JINGLE_EVENT = 'ggd-background-jingle-updated';
export const COMMUNITY_STORAGE_BUCKET = 'community-posts';
export const COMMUNITY_STORAGE_FALLBACK_BUCKET = 'community_media';

export type BackgroundPlaybackMode = 'single' | 'playlist';

export interface BackgroundJingleTrack {
  id: string;
  title: string;
  businessName: string;
  audioUrl: string;
  storageBucket: string;
  storagePath: string;
  styleId: string;
  durationSec: number;
  createdAt: string;
  trackVariant?: 'mix' | 'instrumental' | 'vocal';
}

export interface BackgroundJingleConfig {
  enabled: boolean;
  playbackMode: BackgroundPlaybackMode;
  generalTrackId: string | null;
  playlistTrackIds: string[];
  tracks: BackgroundJingleTrack[];
  volume: number; // 0..1
  shuffle: boolean;
  loop: boolean;
  updatedAt: string;
}

export const DEFAULT_BACKGROUND_JINGLE_CONFIG: BackgroundJingleConfig = {
  enabled: false,
  playbackMode: 'single',
  generalTrackId: null,
  playlistTrackIds: [],
  tracks: [],
  volume: 0.35,
  shuffle: false,
  loop: true,
  updatedAt: '',
};

export function clampVolume(value: unknown, fallback = 0.35): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, Number(num.toFixed(2))));
}

function sanitizeTrack(raw: any): BackgroundJingleTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const audioUrl = String(raw.audioUrl || '').trim();
  if (!id || !audioUrl) return null;

  const variant =
    raw.trackVariant === 'instrumental' || raw.trackVariant === 'vocal'
      ? raw.trackVariant
      : 'mix';

  return {
    id,
    title: String(raw.title || 'GGD Brand Jingle').trim().slice(0, 120),
    businessName: String(raw.businessName || 'GGD Ad Network').trim().slice(0, 120),
    audioUrl,
    storageBucket: String(raw.storageBucket || COMMUNITY_STORAGE_BUCKET).trim(),
    storagePath: String(raw.storagePath || '').trim(),
    styleId: String(raw.styleId || 'afrobeats').trim(),
    durationSec: Math.max(0, Number(raw.durationSec || 0)),
    createdAt: String(raw.createdAt || new Date().toISOString()),
    trackVariant: variant,
  };
}

export function normalizeBackgroundJingleConfig(
  input: Partial<BackgroundJingleConfig> | null | undefined
): BackgroundJingleConfig {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_BACKGROUND_JINGLE_CONFIG };
  }

  const rawTracks = Array.isArray(input.tracks) ? input.tracks : [];
  const seenIds = new Set<string>();
  const tracks: BackgroundJingleTrack[] = [];
  for (const item of rawTracks) {
    const clean = sanitizeTrack(item);
    if (clean && !seenIds.has(clean.id)) {
      seenIds.add(clean.id);
      tracks.push(clean);
    }
  }

  const validTrackIds = new Set(tracks.map((t) => t.id));
  const rawPlaylist = Array.isArray(input.playlistTrackIds) ? input.playlistTrackIds : [];
  const playlistSet = new Set<string>();
  const playlistTrackIds: string[] = [];
  for (const id of rawPlaylist) {
    const cleanId = String(id || '').trim();
    if (cleanId && validTrackIds.has(cleanId) && !playlistSet.has(cleanId)) {
      playlistSet.add(cleanId);
      playlistTrackIds.push(cleanId);
    }
  }

  const candidateGeneral =
    typeof input.generalTrackId === 'string' ? input.generalTrackId.trim() : null;
  const generalTrackId =
    candidateGeneral && validTrackIds.has(candidateGeneral)
      ? candidateGeneral
      : tracks[0]?.id ?? null;

  const playbackMode: BackgroundPlaybackMode =
    input.playbackMode === 'playlist' ? 'playlist' : 'single';

  return {
    enabled: Boolean(input.enabled),
    playbackMode,
    generalTrackId,
    playlistTrackIds,
    tracks,
    volume: clampVolume(input.volume, DEFAULT_BACKGROUND_JINGLE_CONFIG.volume),
    shuffle: Boolean(input.shuffle),
    loop: input.loop !== false,
    updatedAt: String(input.updatedAt || ''),
  };
}

export function parseBackgroundJingleConfig(raw: string | null | undefined): BackgroundJingleConfig {
  if (!raw) return { ...DEFAULT_BACKGROUND_JINGLE_CONFIG };
  try {
    const parsed = JSON.parse(raw);
    return normalizeBackgroundJingleConfig(parsed);
  } catch {
    return { ...DEFAULT_BACKGROUND_JINGLE_CONFIG };
  }
}

export function resolvePlaybackQueue(config: BackgroundJingleConfig): BackgroundJingleTrack[] {
  if (!config.enabled || config.tracks.length === 0) return [];

  const trackMap = new Map(config.tracks.map((t) => [t.id, t]));

  if (config.playbackMode === 'playlist') {
    const playlistTracks = config.playlistTrackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is BackgroundJingleTrack => Boolean(t));
    if (playlistTracks.length > 0) return playlistTracks;
  }

  if (config.generalTrackId && trackMap.has(config.generalTrackId)) {
    return [trackMap.get(config.generalTrackId)!];
  }

  return config.tracks[0] ? [config.tracks[0]] : [];
}

export function getNextTrackIndex(
  currentIndex: number,
  queueLength: number,
  shuffle: boolean,
  loop: boolean,
  randomFn: () => number = Math.random
): number | null {
  if (queueLength <= 0) return null;
  if (queueLength === 1) return loop ? 0 : null;

  if (shuffle) {
    const candidates: number[] = [];
    for (let i = 0; i < queueLength; i++) {
      if (i !== currentIndex) candidates.push(i);
    }
    const pick = Math.floor(randomFn() * candidates.length);
    return candidates[Math.max(0, Math.min(candidates.length - 1, pick))];
  }

  const next = currentIndex + 1;
  if (next < queueLength) return next;
  return loop ? 0 : null;
}

export async function uploadJingleAudioToCommunityStorage(params: {
  blob: Blob;
  userId: string;
  title: string;
  variant?: 'mix' | 'instrumental' | 'vocal';
  fileExt?: string;
  contentType?: string;
}): Promise<{
  audioUrl: string;
  storageBucket: string;
  storagePath: string;
}> {
  const {
    blob,
    userId,
    title,
    variant = 'mix',
    fileExt = 'wav',
    contentType = 'audio/wav',
  } = params;

  if (!userId) {
    throw new Error('Sign in as Admin before uploading audio to community storage.');
  }

  const safeSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'brand-jingle';
  const uniqueName = `${safeSlug}-${variant}-${Date.now()}.${fileExt}`;

  // Primary: community-posts bucket (RLS requires first path folder == auth.uid())
  const primaryPath = `${userId}/brand-jingles/${uniqueName}`;
  const { error: primaryErr } = await supabase.storage
    .from(COMMUNITY_STORAGE_BUCKET)
    .upload(primaryPath, blob, {
      contentType,
      upsert: true,
    });

  if (!primaryErr) {
    const {
      data: { publicUrl },
    } = supabase.storage.from(COMMUNITY_STORAGE_BUCKET).getPublicUrl(primaryPath);
    return {
      audioUrl: publicUrl,
      storageBucket: COMMUNITY_STORAGE_BUCKET,
      storagePath: primaryPath,
    };
  }

  // Fallback: community_media bucket if configured in the environment
  const fallbackPath = `brand-jingles/${userId}/${uniqueName}`;
  const { error: fallbackErr } = await supabase.storage
    .from(COMMUNITY_STORAGE_FALLBACK_BUCKET)
    .upload(fallbackPath, blob, {
      contentType,
      upsert: true,
    });

  if (!fallbackErr) {
    const {
      data: { publicUrl },
    } = supabase.storage.from(COMMUNITY_STORAGE_FALLBACK_BUCKET).getPublicUrl(fallbackPath);
    return {
      audioUrl: publicUrl,
      storageBucket: COMMUNITY_STORAGE_FALLBACK_BUCKET,
      storagePath: fallbackPath,
    };
  }

  throw new Error(
    primaryErr?.message ||
      fallbackErr?.message ||
      'Unable to upload jingle audio to Supabase community storage.'
  );
}

export async function removeJingleAudioFromCommunityStorage(
  storageBucket: string,
  storagePath: string
): Promise<void> {
  if (!storageBucket || !storagePath) return;
  try {
    await supabase.storage.from(storageBucket).remove([storagePath]);
  } catch {
    // Best-effort cleanup; metadata deletion still succeeds cleanly
  }
}

export async function fetchBackgroundJingleConfig(): Promise<BackgroundJingleConfig> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', BACKGROUND_JINGLE_SETTINGS_KEY)
    .maybeSingle();

  if (error || !data?.value) {
    return { ...DEFAULT_BACKGROUND_JINGLE_CONFIG };
  }

  return parseBackgroundJingleConfig(data.value);
}

export async function saveBackgroundJingleConfig(
  nextConfig: BackgroundJingleConfig
): Promise<BackgroundJingleConfig> {
  const normalized: BackgroundJingleConfig = {
    ...normalizeBackgroundJingleConfig(nextConfig),
    updatedAt: new Date().toISOString(),
  };

  const { error } = await supabase.from('app_settings').upsert(
    {
      key: BACKGROUND_JINGLE_SETTINGS_KEY,
      value: JSON.stringify(normalized),
      description: 'Global background brand jingle, playlist, and volume settings configured by Admin.',
      updated_at: normalized.updatedAt,
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error(error.message || 'Failed to save background jingle configuration.');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BACKGROUND_JINGLE_EVENT, { detail: normalized }));
  }

  return normalized;
}
