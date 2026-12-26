import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Maximize,
  MessageSquarePlus,
  Pause,
  Play,
  RotateCcw,
  Subtitles,
  Volume2,
  VolumeX
} from 'lucide-react';
import type { PlaybackInfo } from '@shared/types';
import { formatDuration } from '../../utils/format';

interface LocalVideoPlayerProps {
  videoId: string;
  playbackInfo: PlaybackInfo;
  defaultSpeed?: number;
  initialSeekSeconds?: number | null;
  onInitialSeekConsumed?: () => void;
  onAddBookmarkAt?: (seconds: number) => void;
  onAddNoteAt?: (seconds: number) => void;
  onProgressSaved?: () => void;
  onAttachSubtitle?: () => void;
  seekRequest?: { seconds: number; nonce: number } | null;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function LocalVideoPlayer({
  videoId,
  playbackInfo,
  defaultSpeed = 1,
  initialSeekSeconds = null,
  onInitialSeekConsumed,
  onAddBookmarkAt,
  onAddNoteAt,
  onProgressSaved,
  onAttachSubtitle,
  seekRequest
}: LocalVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastSavedRef = useRef<number>(0);
  const savedPosRef = useRef<number>(0);
  const durationRef = useRef<number>(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(playbackInfo.mediaFile.durationSeconds ?? 0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(defaultSpeed);
  const [codecError, setCodecError] = useState<string | null>(null);
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(Boolean(playbackInfo.subtitleUrl));

  const persistProgress = useCallback(
    async (pos: number, dur: number, force = false) => {
      if (!force && Math.abs(pos - lastSavedRef.current) < 4) return;
      lastSavedRef.current = pos;
      await window.memberVault.media.updateProgress(
        videoId,
        pos,
        Number.isFinite(dur) && dur > 0 ? dur : null
      );
      onProgressSaved?.();
    },
    [videoId, onProgressSaved]
  );

  // Show resume prompt if saved progress exists and no explicit seek was requested
  useEffect(() => {
    const saved = playbackInfo.progress?.positionSeconds ?? 0;
    const dur = playbackInfo.progress?.durationSeconds ?? playbackInfo.mediaFile.durationSeconds ?? 0;
    if (initialSeekSeconds !== null && initialSeekSeconds >= 0) {
      setShowResumePrompt(false);
    } else if (saved > 5 && (!dur || saved < dur - 5)) {
      setShowResumePrompt(true);
    } else {
      setShowResumePrompt(false);
    }
    setCodecError(null);
  }, [playbackInfo.mediaFile.id, playbackInfo.progress?.positionSeconds, playbackInfo.progress?.durationSeconds, playbackInfo.mediaFile.durationSeconds, initialSeekSeconds]);

  // Apply explicit seek request (e.g. from clicking a bookmark/note)
  useEffect(() => {
    if (!seekRequest || !videoRef.current) return;
    videoRef.current.currentTime = seekRequest.seconds;
    setCurrentTime(seekRequest.seconds);
    setShowResumePrompt(false);
    void videoRef.current.play().catch(() => {
      // Autoplay might be blocked; user can press play manually
    });
  }, [seekRequest]);

  // Sync speed & volume
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted;
    }
  }, [volume, muted]);

  // Toggle subtitle track visibility
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !el.textTracks || el.textTracks.length === 0) return;
    for (let i = 0; i < el.textTracks.length; i += 1) {
      el.textTracks[i].mode = subtitlesEnabled ? 'showing' : 'hidden';
    }
  }, [subtitlesEnabled, playbackInfo.subtitleUrl]);

  // Persist on unmount
  useEffect(() => {
    return () => {
      if (savedPosRef.current > 0) {
        void window.memberVault.media.updateProgress(
          videoId,
          savedPosRef.current,
          durationRef.current > 0 ? durationRef.current : null
        );
      }
    };
  }, [videoId]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen();
    }
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!videoRef.current) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
      e.preventDefault();
      const next = Math.min(duration || 0, videoRef.current.currentTime + 10);
      videoRef.current.currentTime = next;
      setCurrentTime(next);
    } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
      e.preventDefault();
      const next = Math.max(0, videoRef.current.currentTime - 10);
      videoRef.current.currentTime = next;
      setCurrentTime(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMuted(false);
      setVolume((v) => Math.min(1, Number((v + 0.1).toFixed(2))));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setVolume((v) => Math.max(0, Number((v - 0.1).toFixed(2))));
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      setMuted((m) => !m);
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    }
  };

  const resumePlayback = () => {
    if (!videoRef.current) return;
    const target = playbackInfo.progress?.positionSeconds ?? 0;
    videoRef.current.currentTime = target;
    setCurrentTime(target);
    setShowResumePrompt(false);
    void videoRef.current.play().catch(() => {});
  };

  const startOver = () => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = 0;
    setCurrentTime(0);
    setShowResumePrompt(false);
    void videoRef.current.play().catch(() => {});
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="overflow-hidden rounded-xl border bg-black outline-none"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          src={playbackInfo.playbackUrl}
          className="h-full w-full"
          preload="metadata"
          onClick={togglePlay}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            if (videoRef.current) {
              void persistProgress(videoRef.current.currentTime, videoRef.current.duration, true);
            }
          }}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setDuration(el.duration || 0);
            durationRef.current = el.duration || 0;
            el.playbackRate = speed;
            if (initialSeekSeconds !== null && initialSeekSeconds >= 0) {
              el.currentTime = initialSeekSeconds;
              setCurrentTime(initialSeekSeconds);
              onInitialSeekConsumed?.();
            }
            if (el.textTracks && el.textTracks.length > 0) {
              for (let i = 0; i < el.textTracks.length; i += 1) {
                el.textTracks[i].mode = subtitlesEnabled ? 'showing' : 'hidden';
              }
            }
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            setCurrentTime(el.currentTime);
            savedPosRef.current = el.currentTime;
            durationRef.current = el.duration || 0;
            void persistProgress(el.currentTime, el.duration, false);
          }}
          onSeeked={(e) => {
            const el = e.currentTarget;
            savedPosRef.current = el.currentTime;
            void persistProgress(el.currentTime, el.duration, true);
          }}
          onEnded={(e) => {
            const el = e.currentTarget;
            setPlaying(false);
            void persistProgress(el.duration, el.duration, true);
          }}
          onError={() => {
            setCodecError(
              'Unable to play this video format or codec in the built-in player. Electron supports common browser formats such as MP4 (H.264/AAC), WebM, and OGG. Try converting to H.264 MP4 if playback fails.'
            );
          }}
        >
          {playbackInfo.subtitleUrl && (
            <track
              kind="subtitles"
              src={playbackInfo.subtitleUrl}
              label={playbackInfo.subtitleFileName ?? 'Subtitles'}
              default={subtitlesEnabled}
            />
          )}
        </video>

        {showResumePrompt && !codecError && (
          <div className="absolute top-3 right-3 left-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/40 bg-slate-950/90 px-3.5 py-2.5 text-xs text-white shadow-lg backdrop-blur-sm">
            <span>
              Resume from{' '}
              <strong>{formatDuration(playbackInfo.progress?.positionSeconds)}</strong>?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startOver}
                className="inline-flex items-center gap-1 rounded-md border border-white/20 px-2.5 py-1 hover:bg-white/10"
              >
                <RotateCcw className="h-3 w-3" />
                Start over
              </button>
              <button
                type="button"
                onClick={resumePlayback}
                className="mv-btn-primary inline-flex items-center gap-1 px-2.5 py-1"
              >
                <Play className="h-3 w-3" />
                Resume
              </button>
            </div>
          </div>
        )}

        {codecError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center text-white">
            <AlertTriangle className="mb-3 h-10 w-10 text-amber-400" />
            <h3 className="text-sm font-semibold">Playback Error</h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-300">{codecError}</p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="space-y-2 bg-[#0e121b] px-3.5 py-2.5 text-slate-200">
        <div className="flex items-center gap-2.5">
          <span className="w-12 text-right font-mono text-[11px] text-slate-400">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration > 0 ? duration : 100}
            step={0.5}
            value={Math.min(currentTime, duration > 0 ? duration : 100)}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = next;
              setCurrentTime(next);
            }}
            aria-label="Seek position"
            className="h-1.5 flex-1 cursor-pointer accent-indigo-500"
          />
          <span className="w-12 font-mono text-[11px] text-slate-400">
            {formatDuration(duration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="rounded-lg bg-indigo-600 p-2 text-white transition hover:bg-indigo-500"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setMuted(false);
                setVolume(Number(e.target.value));
              }}
              aria-label="Volume"
              className="h-1 w-20 cursor-pointer accent-indigo-500"
            />

            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Playback speed"
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            {onAddBookmarkAt && (
              <button
                type="button"
                onClick={() => onAddBookmarkAt(Math.floor(currentTime))}
                title="Bookmark current timestamp"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Bookmark
              </button>
            )}
            {onAddNoteAt && (
              <button
                type="button"
                onClick={() => onAddNoteAt(Math.floor(currentTime))}
                title="Add note at current timestamp"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Note
              </button>
            )}
            {playbackInfo.subtitleUrl ? (
              <button
                type="button"
                onClick={() => setSubtitlesEnabled((s) => !s)}
                title={subtitlesEnabled ? 'Hide subtitles' : 'Show subtitles'}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
                  subtitlesEnabled
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                    : 'border-slate-700 text-slate-400 hover:bg-white/10'
                }`}
              >
                <Subtitles className="h-3.5 w-3.5" />
                CC
              </button>
            ) : (
              onAttachSubtitle && (
                <button
                  type="button"
                  onClick={onAttachSubtitle}
                  title="Attach .srt or .vtt subtitle file"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:bg-white/10"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  +CC
                </button>
              )
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="rounded-md p-1.5 text-slate-300 hover:bg-white/10"
            >
              <Maximize className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
