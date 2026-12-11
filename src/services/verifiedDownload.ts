import { File } from 'expo-file-system';

const inFlight = new Map<string, Promise<boolean>>();
const HEAD_TIMEOUT_MS = 8_000;

async function readHeadBytes(tmp: File, maxBytes = 32): Promise<Uint8Array | null> {
  // Prefer reading only the first 32 bytes via FileHandle so multi-MB MP3/image
  // downloads never allocate a full-file Uint8Array or block `mqt_v_js` via
  // `bytesSync()` (Play ANR 836c6d8e). Falls back to async `bytes()` when
  // `open()` is unavailable (e.g. lightweight mocks).
  if (typeof (tmp as any).open === 'function') {
    let handle: { readBytes?: (n: number) => Uint8Array; close?: () => void } | null = null;
    try {
      handle = (tmp as any).open();
      if (handle && typeof handle.readBytes === 'function') {
        return handle.readBytes(maxBytes);
      }
    } catch {
      /* fall through to async bytes() */
    } finally {
      try { handle?.close?.(); } catch {}
    }
  }
  if (typeof (tmp as any).bytes === 'function') {
    return await (tmp as any).bytes();
  }
  return tmp.bytesSync();
}

async function looksLikeHtmlErrorBody(tmp: File, targetName: string): Promise<boolean> {
  // Never let a captive-portal / CDN HTML error page masquerade as a binary
  // image or audio file on disk (causes Android libhwui SIGABRT 85c581ed).
  if (/\.(json|html?|txt)$/i.test(targetName)) return false;
  try {
    const b = await readHeadBytes(tmp, 32);
    if (!b || b.length < 4) return true;
    // Skip leading ASCII whitespace, then reject '<' (<!DOCTYPE / <html / <?xml error)
    let i = 0;
    while (i < Math.min(b.length, 32) && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0a || b[i] === 0x0d)) i++;
    return i < b.length && b[i] === 0x3c;
  } catch {
    return false;
  }
}

async function headWithTimeout(url: string): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), HEAD_TIMEOUT_MS);
  try {
    return await fetch(url, { method: 'HEAD', signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Downloads `url` into `target` if not already present. Resolves to `true`
// when the file ends up on disk (cached or freshly downloaded). Deduplicated
// per destination URI so concurrent callers never race on `.part` temp files.
export async function downloadIfMissing(url: string, target: File): Promise<boolean> {
  let key = '';
  try {
    if (target.exists) return true;
    key = target.uri || `${url}::${target.name}`;
  } catch {
    return false;
  }
  const existing = inFlight.get(key);
  if (existing) return existing;

  const job = (async (): Promise<boolean> => {
    try {
      if (target.exists) return true;
      const parent = target.parentDirectory;
      if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
      const tmp = new File(parent, `${target.name}.part`);
      try { if (tmp.exists) tmp.delete(); } catch { /* stale part from a kill */ }
      await File.downloadFileAsync(url, tmp);
      if (!tmp.exists || tmp.size === 0) return false;
      if (await looksLikeHtmlErrorBody(tmp, target.name)) {
        try { tmp.delete(); } catch {}
        return false;
      }
      try {
        const head = await headWithTimeout(url);
        const ct = (head.headers.get('content-type') || '').toLowerCase();
        if (ct.startsWith('text/html') && !/\.html?$/i.test(target.name)) {
          try { tmp.delete(); } catch {}
          return false;
        }
        const expected = Number(head.headers.get('content-length') || 0);
        if (expected > 0 && tmp.size !== expected) {
          try { tmp.delete(); } catch {}
          return false;                        // truncated body — do NOT cache
        }
      } catch { /* HEAD unavailable → trust non-HTML completed download */ }
      if (target.exists) {
        try { tmp.delete(); } catch {}
        return true;
      }
      tmp.move(target);
      return target.exists;
    } catch {
      return false;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, job);
  return job;
}
