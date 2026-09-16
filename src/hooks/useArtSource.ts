import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { FIRST_ART_ID, FIRST_ART_LOCAL, type QuizArtwork } from '../constants/quizArt';
import { artRemoteUrl, cachedArtUri, ensureArtCached, subscribeArtCache, type ArtKind } from '../services/puzzleArtCache';

// The image source for a puzzle painting: the bundled first painting, else the
// cached file:// when it is on disk, else the CDN URL while the download this
// hook kicks off is still landing — at which point the source flips to the
// file. Every painting surface (board, collection, share art, activity rows)
// goes through here, so the disk cache is the one path that has to work.
export function useArtSource(art: QuizArtwork, kind: ArtKind): ImageSourcePropType {
  const bundled = art.id === FIRST_ART_ID;
  const [fileUri, setFileUri] = useState<string | null>(() => (bundled ? null : cachedArtUri(kind, art)));

  useEffect(() => {
    if (bundled) return undefined;
    const cached = cachedArtUri(kind, art);
    setFileUri(cached);
    if (cached) return undefined;
    let alive = true;
    const key = `${kind}/${art.id}`;
    // Either our own download or a prefetch already in flight can land it.
    const unsub = subscribeArtCache(k => {
      if (!alive || k !== key) return;
      const uri = cachedArtUri(kind, art);
      if (uri) setFileUri(uri);
    });
    ensureArtCached(kind, art).then(uri => { if (alive && uri) setFileUri(uri); });
    return () => { alive = false; unsub(); };
  }, [art.id, kind, bundled]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (bundled) return FIRST_ART_LOCAL;
  return { uri: fileUri ?? artRemoteUrl(kind, art) };
}
