import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Pause, Play } from 'lucide-react';

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface Props {
  url: string;
  duration: number | null;
}

export default function VideoNotePlayer({ url, duration }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [remaining, setRemaining] = useState(duration ?? 0);
  const [errorInfo, setErrorInfo] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onEnd = () => {
      setPlaying(false);
      video.currentTime = 0;
    };
    const onMeta = () => {
      if (Number.isFinite(video.duration)) setRemaining(video.duration);
    };
    video.addEventListener('ended', onEnd);
    video.addEventListener('loadedmetadata', onMeta);
    return () => {
      video.removeEventListener('ended', onEnd);
      video.removeEventListener('loadedmetadata', onMeta);
    };
  }, []);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      video.pause();
      setPlaying(false);
    } else {
      video
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  };

  const describeVideoError = (video: HTMLVideoElement | null) => {
    if (!video?.error) return 'Playback failed (unknown error)';
    const code = video.error.code;
    const names: Record<number, string> = {
      1: 'loading aborted',
      2: 'network error while loading',
      3: 'file decoded but could not be played (format not supported)',
      4: 'format not supported by this browser',
    };
    return `Playback failed: ${names[code] ?? `error code ${code}`}`;
  };

  if (!url) {
    return (
      <div className="h-40 w-40 rounded-full bg-black/40 flex flex-col items-center justify-center gap-1 border border-white/10">
        <MicOff className="h-6 w-6 text-white/50" />
        <span className="text-[11px] text-white/50">Video note: missing URL</span>
      </div>
    );
  }

  if (errorInfo) {
    return (
      <div className="h-40 w-40 rounded-full bg-black/40 flex flex-col items-center justify-center gap-1 border border-white/10 px-4">
        <MicOff className="h-6 w-6 text-white/50 shrink-0" />
        <span className="text-[11px] text-white/50 text-center leading-snug break-words">
          {errorInfo}
        </span>
      </div>
    );
  }

  return (
    <div
      className="relative h-56 w-56 rounded-full overflow-hidden border-2 border-white/20 cursor-pointer group select-none"
      onClick={toggle}
      title={playing ? 'Tap to pause' : 'Tap to play'}
    >
      <video
        ref={videoRef}
        src={url}
        playsInline
        loop
        muted={muted}
        preload="metadata"
        className="h-full w-full object-cover"
        onError={() => setErrorInfo(describeVideoError(videoRef.current))}
      />
      {!playing && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 transition-opacity group-hover:bg-black/40">
          <div className="h-11 w-11 rounded-full bg-black/50 flex items-center justify-center">
            <Play className="h-5 w-5 text-white ml-0.5" />
          </div>
        </div>
      )}
      {playing && (
        <button
          type="button"
          onClick={toggleMute}
          title={muted ? 'Unmute' : 'Mute'}
          className="absolute top-2 right-2 h-7 w-7 flex items-center justify-center rounded-full bg-black/50 hover:bg-black/70 transition-colors"
        >
          {muted ? (
            <MicOff className="h-3.5 w-3.5 text-white" />
          ) : (
            <Mic className="h-3.5 w-3.5 text-white" />
          )}
        </button>
      )}
      {!playing && remaining > 0 && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60">
          <Pause className="h-2.5 w-2.5 text-white/70" />
          <span className="text-[10px] text-white tabular-nums">{formatDuration(remaining)}</span>
        </div>
      )}
    </div>
  );
}
