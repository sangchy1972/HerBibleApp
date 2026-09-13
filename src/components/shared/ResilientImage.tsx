import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, type ImageProps, type ImageSourcePropType } from 'react-native';

// An <Image> that does not give up on the first failed fetch.
//
// Owner report 2026-09-13: the puzzle painting sat blank in the app while the
// same file saved fine from the completion screen. Every one of the 66 puzzle
// files (and every painting/background probed) is on the CDN; what fails on a
// phone is the ONE request RN's <Image> makes — a proxy that is still coming
// up after a cold start, a Cloudflare edge miss that takes longer than
// OkHttp's timeout, a network hand-off. The ad SDK survives those because it
// retries and keeps its own cache; our images did not retry at all, and the
// board's `failed` flag then stuck until the painting changed.
//
// This wrapper retries a remote source on error with a short back-off, and
// once more the moment the app returns to the foreground; from the third try
// it appends a `retry=` query so a poisoned edge or on-device cache entry
// cannot serve the same failure again. Bundled (require()) sources never
// fail and are passed straight through. `onFinalError` fires only when every
// attempt is spent.
const BACKOFF_MS = [1200, 3500, 8000];

type Props = Omit<ImageProps, 'source' | 'onError'> & {
  source: ImageSourcePropType;
  /** Fires after the last retry failed — callers keep their own fallback UI. */
  onFinalError?: () => void;
  /** Extra attempts after the first failure. Default: BACKOFF_MS.length. */
  retries?: number;
};

function withRetryParam(uri: string, attempt: number): string {
  if (attempt < 2) return uri;
  return `${uri}${uri.includes('?') ? '&' : '?'}retry=${attempt}`;
}

export default function ResilientImage({ source, onFinalError, onLoad, retries = BACKOFF_MS.length, ...rest }: Props) {
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exhausted = useRef(false);
  const loadedRef = useRef(false);
  const uri = typeof source === 'object' && source !== null && !Array.isArray(source) ? (source as { uri?: string }).uri : undefined;

  // A new source starts a fresh set of attempts.
  useEffect(() => {
    setAttempt(0);
    exhausted.current = false;
    loadedRef.current = false;
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [uri]);

  const handleError = useCallback(() => {
    if (!uri || exhausted.current) return;
    setAttempt(prev => {
      if (prev >= retries) {
        exhausted.current = true;
        onFinalError?.();
        return prev;
      }
      const delay = BACKOFF_MS[Math.min(prev, BACKOFF_MS.length - 1)];
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setAttempt(a => (a === prev ? prev + 1 : a)), delay);
      return prev;
    });
  }, [uri, retries, onFinalError]);

  // Coming back to the foreground is the moment a proxy/VPN is up again: one
  // more try, even after the schedule ran out, as long as nothing has loaded.
  useEffect(() => {
    if (!uri) return undefined;
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active' || loadedRef.current) return;
      if (exhausted.current) { exhausted.current = false; setAttempt(a => a + 1); }
    });
    return () => sub.remove();
  }, [uri]);

  const handleLoad = useCallback((e: Parameters<NonNullable<ImageProps['onLoad']>>[0]) => {
    loadedRef.current = true;
    onLoad?.(e);
  }, [onLoad]);

  const resolved: ImageSourcePropType = uri
    ? { ...(source as object), uri: withRetryParam(uri, attempt) }
    : source;

  return (
    <Image
      key={uri ? `${uri}#${attempt}` : undefined}
      {...rest}
      source={resolved}
      onLoad={handleLoad}
      onError={handleError}
    />
  );
}
