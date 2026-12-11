import { useCallback, useEffect, useRef, useState } from 'react';

export interface RecordingResult {
  blob: Blob;
  duration: number;
}

type Status = 'idle' | 'starting' | 'recording';

interface Options {
  video: boolean;
  maxSeconds?: number;
  onComplete: (result: RecordingResult) => void;
  onError: (message: string) => void;
}

function createRecorder(stream: MediaStream, video: boolean): MediaRecorder {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Recording is not supported in this browser.');
  }
  const candidates = video
    ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  const mimeType = candidates.find((c) => {
    try {
      return typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c);
    } catch {
      return false;
    }
  });
  try {
    // No mimeType (or none supported, e.g. iOS Safari) → browser default container
    return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch {
    return new MediaRecorder(stream);
  }
}

export function useMediaRecorder({ video, maxSeconds, onComplete, onError }: Options) {
  const [status, setStatus] = useState<Status>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const statusRef = useRef<Status>('idle');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const cancelledRef = useRef(false);
  const callbacksRef = useRef({ onComplete, onError });
  callbacksRef.current = { onComplete, onError };

  const stopTimer = () => {
    if (timerRef.current !== undefined) {
      window.clearInterval(timerRef.current);
      timerRef.current = undefined;
    }
  };

  const releaseStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
  };

  const start = useCallback(async () => {
    if (statusRef.current !== 'idle') return;
    statusRef.current = 'starting';
    setStatus('starting');
    try {
      const constraints: MediaStreamConstraints = video
        ? {
            video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
            audio: true,
          }
        : { audio: true };
      const media = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = media;
      setStream(media);

      const recorder = createRecorder(media, video);
      chunksRef.current = [];
      cancelledRef.current = false;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const duration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const type =
          recorder.mimeType ||
          (video ? 'video/webm;codecs=vp8,opus' : 'audio/webm;codecs=opus');
        const blob = new Blob(chunksRef.current, { type });
        stopTimer();
        releaseStream();
        recorderRef.current = null;
        const wasCancelled = cancelledRef.current;
        cancelledRef.current = false;
        statusRef.current = 'idle';
        setStatus('idle');
        if (wasCancelled) return;
        if (blob.size === 0) {
          callbacksRef.current.onError(
            'The recording came back empty. Please try again — if it keeps failing, your browser may not support in-app recording.'
          );
          return;
        }
        callbacksRef.current.onComplete({ blob, duration });
      };

      startedAtRef.current = Date.now();
      // Collect data every 250ms so chunks arrive even on abrupt stops
      recorder.start(250);
      recorderRef.current = recorder;
      setElapsed(0);
      stopTimer();
      timerRef.current = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(seconds);
        if (maxSeconds && seconds >= maxSeconds && recorderRef.current?.state === 'recording') {
          recorderRef.current.stop();
        }
      }, 200);
      statusRef.current = 'recording';
      setStatus('recording');
    } catch {
      releaseStream();
      statusRef.current = 'idle';
      setStatus('idle');
      callbacksRef.current.onError(
        video
          ? 'Could not access the camera. Check browser permissions and try again.'
          : 'Could not access the microphone. Check browser permissions and try again.'
      );
    }
  }, [video, maxSeconds]);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
    } else if (recorderRef.current?.state === 'inactive' && statusRef.current === 'recording') {
      statusRef.current = 'idle';
      setStatus('idle');
    }
  }, []);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
    } else {
      stopTimer();
      releaseStream();
      recorderRef.current = null;
      cancelledRef.current = false;
      statusRef.current = 'idle';
      setStatus('idle');
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      stopTimer();
      try {
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      } catch {
        // recorder already gone
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  return { status, elapsed, stream, start, stop, cancel };
}
