// Where the self-chosen profile photo lives (owner bug 2026-09-24: "头像经常在
// 下次登录的时候就显示为空").
//
// The picker hands back a file in the app's CACHES directory — iOS purges
// Caches under storage pressure, and every update or reinstall changes the
// container UUID that the absolute `file://` path is baked with. The old code
// stored that absolute path in AsyncStorage and rendered it blindly, so the
// avatar went blank as soon as the file (or the path) died. Now the picked
// image is COPIED into Documents/avatar/ (persistent, migrated by the OS) and
// only the FILE NAME is stored; the URI is rebuilt from Paths.document at read
// time, so a container move cannot break it, and a missing file resolves to
// "no photo" (initials) instead of an empty circle. A name change per pick
// also keeps RN's Image cache from showing the previous photo.
import { Directory, File, Paths } from 'expo-file-system';

const DIR_NAME = 'avatar';
const PREFIX = 'avatar-';

export type StoredAvatar =
  | { kind: 'none' }
  | { kind: 'token'; name: string }        // our file name under Documents/avatar/
  | { kind: 'remote'; uri: string }        // an http(s) provider photo
  | { kind: 'legacy'; uri: string };       // a raw absolute / content URI from the old code

/** Pure: what a value read from storage means. */
export function classifyStoredAvatar(v: string | null | undefined): StoredAvatar {
  if (!v) return { kind: 'none' };
  if (/^https?:\/\//i.test(v)) return { kind: 'remote', uri: v };
  if (v.includes('/') || v.includes(':')) return { kind: 'legacy', uri: v };
  return { kind: 'token', name: v };
}

export function avatarFileName(now: number = Date.now()): string {
  return `${PREFIX}${now}.jpg`;
}

function dir(): Directory | null {
  try { return new Directory(Paths.document, DIR_NAME); } catch { return null; }
}

/** The renderable URI for a stored value, or undefined when there is none.
 *  Never touches the disk — the hydrate path validates separately. */
export function resolveAvatarUri(stored: string | null | undefined): string | undefined {
  const c = classifyStoredAvatar(stored);
  if (c.kind === 'none') return undefined;
  if (c.kind === 'token') {
    const d = dir();
    if (!d) return undefined;
    try { return new File(d, c.name).uri; } catch { return undefined; }
  }
  return c.uri;
}

/** Copy a picked image into Documents/avatar/ and return the new token, or
 *  null when the copy failed (caller keeps the raw URI for this session). */
export async function importAvatar(sourceUri: string): Promise<string | null> {
  try {
    const d = dir();
    if (!d) return null;
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    const src = new File(sourceUri);
    if (!src.exists) return null;
    const name = avatarFileName();
    const dest = new File(d, name);
    src.copy(dest);
    if (!dest.exists) return null;
    // One photo at a time: drop the previous files.
    for (const entry of d.list()) {
      try {
        if (entry instanceof File && entry.name !== name && entry.name.startsWith(PREFIX)) entry.delete();
      } catch { /* a stale file is not worth failing the import */ }
    }
    return name;
  } catch {
    return null;
  }
}

/** Hydrate-time check. Returns what should be STORED from now on:
 *  - token whose file exists → unchanged;
 *  - legacy absolute URI whose file still exists → imported (new token);
 *  - anything whose file is gone → null (the initials show, not a blank);
 *  - a remote URL → unchanged. */
export async function migrateStoredAvatar(stored: string | null | undefined): Promise<string | null> {
  const c = classifyStoredAvatar(stored);
  if (c.kind === 'none') return null;
  if (c.kind === 'remote') return c.uri;
  if (c.kind === 'token') {
    try {
      const d = dir();
      return d && new File(d, c.name).exists ? c.name : null;
    } catch { return null; }
  }
  return importAvatar(c.uri);
}

export async function clearAvatarFiles(): Promise<void> {
  try {
    const d = dir();
    if (d && d.exists) d.delete();
  } catch { /* best effort */ }
}
