import { useEffect, useRef, useState } from 'react';
import { CameraOff, RefreshCw, Send, Trash2 } from 'lucide-react';

const MAX_SECONDS = 60;

type Facing = 'user' | 'environment';
type Phase = 'starting' | 'ready' | 'recording' | 'error';

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  // MP4 first: it plays in every browser (Safari cannot play WebM video)
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate;
    } catch {
      // keep trying other candidates
    }
  }
  return undefined;
}

interface Props {
  onComplete: (blob: Blob, duration: number) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export default function VideoNoteRecorder({ onComplete, onError, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [facing, setFacing] = useState<Facing>('user');
  const [elapsed, setElapsed] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  // When true, the in-flight recording's result is thrown away (cancel/flip/unmount)
  const discardRef = useRef(false);
  const sentRef = useRef(false);
  const sessionRef = useRef(0);
  const phaseRef = useRef<Phase>('starting');
  const stopResolverRef = useRef<((blob: Blob | null) => void) | null>(null);
  const sendRef = useRef<() => void>(() => {});
  const callbacksRef = useRef({ onComplete, onError, onClose });
  callbacksRef.current = { onComplete, onError, onClose };

  const setPhaseSafe = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const clearTimer = () => {
    if (timerRef.current !== undefined) {
      window.clearInterval(timerRef.current);
      timerRef.current = undefined;
    }
  };

  const teardownStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  async function startCamera(facingMode: Facing) {
    const session = ++sessionRef.current;
    clearTimer();
    setPhaseSafe('starting');
    setErrorText(null);
    setElapsed(0);
    sentRef.current = false;

    let stream: MediaStream;
    try {
      try {
        // Simple, universally supported constraints — forcing exact square
        // dimensions makes some mobile browsers reject the call outright.
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facingMode },
          audio: true,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
    } catch (err) {
      if (session !== sessionRef.current) return;
      teardownStream();
      const reason = err instanceof Error && err.message ? ` (${err.message})` : '';
      setPhaseSafe('error');
      setErrorText(`Camera unavailable${reason}. Check permissions and try again.`);
      return;
    }
    if (session !== sessionRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    streamRef.current = stream;
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // muted + playsInline previews resolve play() late on some browsers;
        // the stream is live either way, so recording can proceed
      }
    }
    if (session !== sessionRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    // Recording starts only after the stream is attached and playing
    try {
      if (typeof MediaRecorder === 'undefined') {
        throw new Error('MediaRecorder is not supported in this browser');
      }
      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstart = () => {
        startedAtRef.current = Date.now();
        setElapsed(0);
        setPhaseSafe('recording');
        clearTimer();
        timerRef.current = window.setInterval(() => {
          const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
          setElapsed(seconds);
          const rec = recorderRef.current;
          if (seconds >= MAX_SECONDS && rec?.state === 'recording') {
            sendRef.current(); // finish: hand the note over or surface an error
          }
        }, 200);
      };
      recorder.onstop = () => {
        clearTimer();
        const wasDiscarded = discardRef.current;
        discardRef.current = false;
        const resolveStop = stopResolverRef.current;
        stopResolverRef.current = null;
        recorderRef.current = null;
        // Stop only this recording's stream — a new one may already be starting
        stream.getTracks().forEach((t) => t.stop());
        if (streamRef.current === stream) streamRef.current = null;
        if (phaseRef.current === 'recording') setPhaseSafe('ready');

        if (wasDiscarded) {
          resolveStop?.(null);
          return;
        }
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'video/webm',
        });
        chunksRef.current = [];
        if (blob.size === 0) {
          setPhaseSafe('error');
          setErrorText('The recording came back empty. Please try again.');
          resolveStop?.(null);
          return;
        }
        const duration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        resolveStop?.(blob);
        // No pending stop promise (e.g. auto-stop race) → deliver directly
        if (!resolveStop) callbacksRef.current.onComplete(blob, duration);
      };

      recorder.start(250);
    } catch (err) {
      teardownStream();
      const reason = err instanceof Error && err.message ? `: ${err.message}` : '';
      setPhaseSafe('error');
      setErrorText(`Recording is not available${reason}.`);
    }
  }

  // Resolves with the final blob once mediaRecorder.onstop has combined all chunks
  function stopAsPromise(): Promise<Blob | null> {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording') return Promise.resolve(null);
    return new Promise((resolve) => {
      stopResolverRef.current = resolve;
      rec.stop();
    });
  }

  const finishAndSend = async () => {
    if (sentRef.current) return;
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording' || elapsed < 1) return;
    sentRef.current = true;

    const blob = await stopAsPromise();
    if (!blob) {
      // Empty recording: the error is shown in the circle, stay open to retry
      if (phaseRef.current === 'error') {
        sentRef.current = false;
        return;
      }
      onClose();
      return;
    }
    const duration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    callbacksRef.current.onComplete(blob, duration);
    onClose();
  };
  sendRef.current = () => {
    void finishAndSend();
  };

  // Mount: open the camera. Unmount: discard any live take and release hardware.
  useEffect(() => {
    startCamera('user');
    return () => {
      const rec = recorderRef.current;
      if (rec && rec.state === 'recording') {
        discardRef.current = true;
        try {
          rec.stop();
        } catch {
          // recorder already gone
        }
      }
      clearTimer();
      teardownStream();
      sessionRef.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'recording') {
      discardRef.current = true;
      rec.stop(); // onstop discards and releases the stream
    } else {
      clearTimer();
      teardownStream();
    }
    onClose();
  };

  const flip = () => {
    if (phaseRef.current === 'starting') return;
    const next: Facing = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    const rec = recorderRef.current;
    if (rec && rec.state === 'recording') {
      discardRef.current = true;
      try {
        rec.stop();
      } catch {
        // recorder already gone
      }
    }
    // Stop all tracks of the current stream before opening the new one
    teardownStream();
    startCamera(next);
  };

  const progress = Math.min(1, elapsed / MAX_SECONDS);
  const ringColor = progress > 0.85 ? '#ef4444' : '#4cc2c9';
  const circumference = 2 * Math.PI * 30;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 animate-fade">
      <div className="relative">
        <svg
          className="absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)] -rotate-90 pointer-events-none"
          viewBox="0 0 64 64"
        >
          <circle cx="32" cy="32" r="30" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" />
          {phase === 'recording' && (
            <circle
              cx="32"
              cy="32"
              r="30"
              fill="none"
              stroke={ringColor}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
            />
          )}
        </svg>
        <div className="h-64 w-64 rounded-full overflow-hidden bg-black border border-white/10">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`}
          />
          {phase === 'starting' && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60">
              <div className="h-10 w-10 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            </div>
          )}
          {errorText && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 px-6 text-center">
              <CameraOff className="h-7 w-7 text-red-400 shrink-0" />
              <p className="text-xs text-white/80 leading-relaxed break-words">{errorText}</p>
            </div>
          )}
        </div>
      </div>

      {phase === 'recording' ? (
        <div className="mt-6 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10">
          <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
          <span className="text-sm text-white tabular-nums">
            {elapsed}s / {MAX_SECONDS}s
          </span>
        </div>
      ) : (
        !errorText && <p className="mt-6 text-xs text-white/50">Starting camera...</p>
      )}

      <div className="mt-6 flex items-center gap-6">
        <button
          type="button"
          onClick={cancel}
          title="Cancel"
          className="h-12 w-12 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 active:scale-90 transition-all text-white"
        >
          <Trash2 className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={flip}
          title="Flip camera"
          disabled={phase === 'starting'}
          className="h-12 w-12 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 active:scale-90 transition-all text-white disabled:opacity-40"
        >
          <RefreshCw className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => void finishAndSend()}
          disabled={phase !== 'recording' || elapsed < 1}
          title="Send video note"
          className="h-12 w-12 flex items-center justify-center rounded-full bg-tg-accentDown hover:bg-tg-accent active:scale-90 transition-all text-white disabled:opacity-40"
        >
          <Send className="h-5 w-5" />
        </button>
      </div>

      <p className="mt-6 text-xs text-white/50 text-center px-8">
        Recording a circular video note, up to {MAX_SECONDS} seconds.
      </p>
    </div>
  );
}
