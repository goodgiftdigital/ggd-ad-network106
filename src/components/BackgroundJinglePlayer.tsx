import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Minimize2,
  Music,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useWebRTCCall } from '@/contexts/CallContext';
import {
  BACKGROUND_JINGLE_EVENT,
  BACKGROUND_JINGLE_SETTINGS_KEY,
  BackgroundJingleConfig,
  DEFAULT_BACKGROUND_JINGLE_CONFIG,
  fetchBackgroundJingleConfig,
  getNextTrackIndex,
  parseBackgroundJingleConfig,
  resolvePlaybackQueue,
} from '@/lib/backgroundJingle';

const USER_MUTE_STORAGE_KEY = 'ggd_bg_jingle_muted_v1';

export const BackgroundJinglePlayer: React.FC = () => {
  const { callStatus } = useWebRTCCall();
  const [config, setConfig] = useState<BackgroundJingleConfig>(DEFAULT_BACKGROUND_JINGLE_CONFIG);
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [userMuted, setUserMuted] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(USER_MUTE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentSrcRef = useRef<string>('');

  const queue = useMemo(() => resolvePlaybackQueue(config), [config]);
  const safeIndex = queue.length > 0 ? Math.min(trackIndex, queue.length - 1) : 0;
  const currentTrack = queue[safeIndex] || null;

  // Keep trackIndex bounded whenever admin edits playlist
  useEffect(() => {
    if (trackIndex >= queue.length && queue.length > 0) {
      setTrackIndex(0);
    }
  }, [queue.length, trackIndex]);

  // Fetch initial config + subscribe to Admin updates (same-tab CustomEvent + cross-user Supabase Realtime)
  useEffect(() => {
    let mounted = true;
    void fetchBackgroundJingleConfig().then((cfg) => {
      if (mounted) setConfig(cfg);
    });

    const handleLocalUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<BackgroundJingleConfig>).detail;
      if (detail) {
        setConfig(detail);
      } else {
        void fetchBackgroundJingleConfig().then((cfg) => {
          if (mounted) setConfig(cfg);
        });
      }
    };
    window.addEventListener(BACKGROUND_JINGLE_EVENT, handleLocalUpdate);

    const channel = supabase
      .channel('background-jingle-config-live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings',
          filter: `key=eq.${BACKGROUND_JINGLE_SETTINGS_KEY}`,
        },
        (payload: any) => {
          const val = payload?.new?.value;
          if (typeof val === 'string') {
            setConfig(parseBackgroundJingleConfig(val));
          } else {
            void fetchBackgroundJingleConfig().then((cfg) => {
              if (mounted) setConfig(cfg);
            });
          }
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      window.removeEventListener(BACKGROUND_JINGLE_EVENT, handleLocalUpdate);
      void supabase.removeChannel(channel);
    };
  }, []);

  const advanceTrack = useCallback(() => {
    setTrackIndex((prev) => {
      const next = getNextTrackIndex(prev, queue.length, config.shuffle, config.loop);
      if (next === null) {
        setUserPaused(true);
        return prev;
      }
      if (next === prev && audioRef.current) {
        audioRef.current.currentTime = 0;
        void audioRef.current.play().catch(() => {});
      }
      return next;
    });
  }, [queue.length, config.shuffle, config.loop]);

  // Create and manage HTMLAudioElement lifecycle
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      currentSrcRef.current = '';
    };
  }, []);

  // Wire audio events dynamically to latest queue/loop/shuffle state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlay = () => {
      setIsPlaying(true);
      setAwaitingGesture(false);
    };
    const onPause = () => setIsPlaying(false);
    const onEnded = () => advanceTrack();
    const onError = () => {
      setIsPlaying(false);
      if (queue.length > 1) {
        advanceTrack();
      }
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [advanceTrack, queue.length]);

  // Sync volume immediately whenever Admin changes volume or user toggles Mute
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = userMuted ? 0 : config.volume;
    audio.muted = userMuted;
  }, [config.volume, userMuted]);

  const attemptPlayback = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack || !config.enabled || userPaused || callStatus !== 'idle') {
      return;
    }
    try {
      audio.volume = userMuted ? 0 : config.volume;
      await audio.play();
      setAwaitingGesture(false);
    } catch {
      // Browser blocked unmuted autoplay until first user gesture
      setAwaitingGesture(true);
    }
  }, [currentTrack, config.enabled, config.volume, userMuted, userPaused, callStatus]);

  // Sync track source and playback state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!config.enabled || !currentTrack || callStatus !== 'idle') {
      audio.pause();
      if (!currentTrack) {
        currentSrcRef.current = '';
        audio.src = '';
      }
      return;
    }

    if (currentSrcRef.current !== currentTrack.audioUrl) {
      currentSrcRef.current = currentTrack.audioUrl;
      audio.src = currentTrack.audioUrl;
      audio.load();
    }

    if (userPaused) {
      audio.pause();
      return;
    }

    void attemptPlayback();
  }, [config.enabled, currentTrack, userPaused, callStatus, attemptPlayback]);

  // Start playback seamlessly on first user interaction if browser blocked initial autoplay
  useEffect(() => {
    if (!awaitingGesture || !config.enabled || !currentTrack || userPaused || callStatus !== 'idle') {
      return;
    }

    const handleFirstGesture = () => {
      void attemptPlayback();
    };

    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
    };
  }, [awaitingGesture, config.enabled, currentTrack, userPaused, callStatus, attemptPlayback]);

  if (!config.enabled || !currentTrack) {
    return null;
  }

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      setUserPaused(true);
      audio.pause();
    } else {
      setUserPaused(false);
      void audio.play().catch(() => setAwaitingGesture(true));
    }
  };

  const toggleMute = () => {
    const next = !userMuted;
    setUserMuted(next);
    try {
      sessionStorage.setItem(USER_MUTE_STORAGE_KEY, next ? 'true' : 'false');
    } catch {}
  };

  if (minimized) {
    return (
      <div className="fixed bottom-20 left-3 md:bottom-4 md:left-4 z-40">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="h-10 px-3 rounded-xl border border-border bg-card/95 backdrop-blur-md shadow-lg flex items-center gap-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          aria-label="Expand background jingle player"
        >
          <Music className="h-4 w-4 text-orange-600 shrink-0" />
          <span className="truncate max-w-[120px]">
            {isPlaying ? 'Playing Jingle' : 'Jingle Paused'}
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Background jingle player"
      className="fixed bottom-20 left-3 md:bottom-4 md:left-4 z-40 max-w-[calc(100vw-5.5rem)] sm:max-w-xs"
    >
      <div className="rounded-2xl border border-border bg-card/95 backdrop-blur-md shadow-lg px-3 py-2 flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlayPause}
          className="h-9 w-9 rounded-xl bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-center shrink-0 transition-colors"
          aria-label={isPlaying ? 'Pause background jingle' : 'Play background jingle'}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-foreground truncate">
            {currentTrack.title}
          </p>
          <p className="text-[11px] text-muted-foreground truncate">
            {awaitingGesture && !isPlaying ? (
              'Tap play to listen'
            ) : (
              <>
                {currentTrack.businessName}
                {queue.length > 1 && (
                  <>
                    {' '}·{' '}
                    <span className="font-mono tabular-nums">
                      {safeIndex + 1}/{queue.length}
                    </span>
                  </>
                )}
              </>
            )}
          </p>
        </div>

        {queue.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setUserPaused(false);
              advanceTrack();
            }}
            className="h-8 w-8 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0"
            aria-label="Next jingle track"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={toggleMute}
          className="h-8 w-8 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0"
          aria-label={userMuted ? 'Unmute background jingle' : 'Mute background jingle'}
        >
          {userMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="h-8 w-8 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0"
          aria-label="Minimize background jingle player"
        >
          <Minimize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
};

export default BackgroundJinglePlayer;
