import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const { storageMock, fromBucketMock, upsertMock, maybeSingleMock } = vi.hoisted(() => {
  const storageMock = {
    upload: vi.fn(),
    getPublicUrl: vi.fn(),
    remove: vi.fn(),
  };
  return {
    storageMock,
    fromBucketMock: vi.fn(() => storageMock),
    upsertMock: vi.fn(),
    maybeSingleMock: vi.fn(),
  };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    storage: {
      from: fromBucketMock,
    },
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: maybeSingleMock,
        }),
      }),
      upsert: upsertMock,
    })),
  },
}));

import {
  COMMUNITY_STORAGE_BUCKET,
  COMMUNITY_STORAGE_FALLBACK_BUCKET,
  DEFAULT_BACKGROUND_JINGLE_CONFIG,
  clampVolume,
  getNextTrackIndex,
  parseBackgroundJingleConfig,
  resolvePlaybackQueue,
  saveBackgroundJingleConfig,
  uploadJingleAudioToCommunityStorage,
} from './backgroundJingle';

describe('Background Jingle Config, Playlist, Volume & Community Storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('clamps admin background volume safely between 0 and 1', () => {
    expect(clampVolume(0.45)).toBe(0.45);
    expect(clampVolume(-0.3)).toBe(0);
    expect(clampVolume(1.8)).toBe(1);
    expect(clampVolume('not-a-number', 0.35)).toBe(0.35);
  });

  it('parses and normalizes general jingle and playlist configs cleanly', () => {
    const raw = JSON.stringify({
      enabled: true,
      playbackMode: 'playlist',
      generalTrackId: 't2',
      playlistTrackIds: ['t2', 'missing-id', 't1', 't2'],
      volume: 0.52,
      shuffle: true,
      loop: false,
      tracks: [
        {
          id: 't1',
          title: 'Lagos Hustle Spot',
          businessName: 'Zobo Co',
          audioUrl: 'https://cdn.example.com/t1.wav',
          storageBucket: 'community-posts',
          storagePath: 'u1/brand-jingles/t1.wav',
          styleId: 'afrobeats',
          durationSec: 22,
        },
        {
          id: 't2',
          title: 'Amapiano Promo',
          businessName: 'PaySwift',
          audioUrl: 'https://cdn.example.com/t2.wav',
          storageBucket: 'community-posts',
          storagePath: 'u1/brand-jingles/t2.wav',
          styleId: 'amapiano',
          durationSec: 18,
        },
      ],
    });

    const cfg = parseBackgroundJingleConfig(raw);
    expect(cfg.enabled).toBe(true);
    expect(cfg.playbackMode).toBe('playlist');
    expect(cfg.generalTrackId).toBe('t2');
    expect(cfg.playlistTrackIds).toEqual(['t2', 't1']);
    expect(cfg.volume).toBe(0.52);
    expect(cfg.shuffle).toBe(true);
    expect(cfg.loop).toBe(false);

    // Playlist mode resolves ordered playlist
    expect(resolvePlaybackQueue(cfg).map((t) => t.id)).toEqual(['t2', 't1']);

    // Single general track mode resolves only the general track
    expect(resolvePlaybackQueue({ ...cfg, playbackMode: 'single' }).map((t) => t.id)).toEqual(['t2']);

    // Disabled config returns empty queue
    expect(resolvePlaybackQueue({ ...cfg, enabled: false })).toEqual([]);
  });

  it('advances playlist indices for sequential, looping, non-looping, and shuffle modes', () => {
    expect(getNextTrackIndex(0, 3, false, true)).toBe(1);
    expect(getNextTrackIndex(2, 3, false, true)).toBe(0);
    expect(getNextTrackIndex(2, 3, false, false)).toBeNull();
    expect(getNextTrackIndex(0, 1, false, true)).toBe(0);
    expect(getNextTrackIndex(0, 1, false, false)).toBeNull();

    const shuffled = getNextTrackIndex(1, 3, true, true, () => 0.9);
    expect(shuffled).not.toBe(1);
    expect([0, 2]).toContain(shuffled);
  });

  it('uploads audio blobs to existing Supabase community storage (community-posts) scoped under userId', async () => {
    storageMock.upload.mockResolvedValueOnce({ error: null });
    storageMock.getPublicUrl.mockReturnValueOnce({
      data: { publicUrl: 'https://proj.supabase.co/storage/v1/object/public/community-posts/admin-1/brand-jingles/test.wav' },
    });

    const blob = new Blob(['wav-bytes'], { type: 'audio/wav' });
    const result = await uploadJingleAudioToCommunityStorage({
      blob,
      userId: 'admin-1',
      title: 'GGD Weekend Promo',
      variant: 'mix',
    });

    expect(fromBucketMock).toHaveBeenCalledWith(COMMUNITY_STORAGE_BUCKET);
    const [uploadedPath] = storageMock.upload.mock.calls[0];
    expect(uploadedPath).toMatch(/^admin-1\/brand-jingles\/ggd-weekend-promo-mix-\d+\.wav$/);
    expect(result.storageBucket).toBe(COMMUNITY_STORAGE_BUCKET);
    expect(result.audioUrl).toContain('community-posts');
  });

  it('falls back to community_media bucket if primary community-posts upload fails', async () => {
    storageMock.upload
      .mockResolvedValueOnce({ error: { message: 'Bucket not found' } })
      .mockResolvedValueOnce({ error: null });
    storageMock.getPublicUrl.mockReturnValueOnce({
      data: { publicUrl: 'https://proj.supabase.co/storage/v1/object/public/community_media/brand-jingles/admin-1/test.wav' },
    });

    const blob = new Blob(['wav-bytes'], { type: 'audio/wav' });
    const result = await uploadJingleAudioToCommunityStorage({
      blob,
      userId: 'admin-1',
      title: 'Fallback Spot',
    });

    expect(fromBucketMock).toHaveBeenNthCalledWith(1, COMMUNITY_STORAGE_BUCKET);
    expect(fromBucketMock).toHaveBeenNthCalledWith(2, COMMUNITY_STORAGE_FALLBACK_BUCKET);
    expect(result.storageBucket).toBe(COMMUNITY_STORAGE_FALLBACK_BUCKET);
  });

  it('persists config via app_settings upsert cleanly', async () => {
    upsertMock.mockResolvedValueOnce({ error: null });
    const saved = await saveBackgroundJingleConfig({
      ...DEFAULT_BACKGROUND_JINGLE_CONFIG,
      enabled: true,
      volume: 0.42,
    });

    expect(upsertMock).toHaveBeenCalledTimes(1);
    const [payload] = upsertMock.mock.calls[0];
    expect(payload.key).toBe('background_jingle_config');
    expect(JSON.parse(payload.value).volume).toBe(0.42);
    expect(saved.volume).toBe(0.42);
  });

  it('renders BackgroundJinglePlayer globally inside App.tsx', () => {
    const appCode = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appCode).toContain('<BackgroundJinglePlayer />');
  });
});
