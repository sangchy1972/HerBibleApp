import { File } from 'expo-file-system';

// Downloads `url` into `target` if not already present. Resolves to `true`
// when the file ends up on disk (cached or freshly downloaded). Generic — used
// for BOTH the audio tracks and the background images below. The caller uses the
// result to gate cleanup so we never delete yesterday's file before today's is
// safely landed.
export async function downloadIfMissing(url: string, target: File): Promise<boolean> {
  try {
    if (target.exists) return true;
    const parent = target.parentDirectory;
    if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
    // Verified download: temp `.part` → byte-count check vs Content-Length →
    // move into the final name. Android streams straight into the destination,
    // so without this an interrupted transfer leaves a truncated file that
    // `exists` and gets served forever (music/image cut off mid-way).
    const tmp = new File(parent, `${target.name}.part`);
    try { if (tmp.exists) tmp.delete(); } catch { /* stale part from a kill */ }
    await File.downloadFileAsync(url, tmp);
    if (!tmp.exists || tmp.size === 0) return false;
    try {
      const head = await fetch(url, { method: 'HEAD' });
      const expected = Number(head.headers.get('content-length') || 0);
      if (expected > 0 && tmp.size !== expected) {
        try { tmp.delete(); } catch {}
        return false;                        // truncated body — do NOT cache
      }
    } catch { /* HEAD unavailable → trust the completed download */ }
    tmp.move(target);
    return target.exists;
  } catch {
    return false;
  }
}
