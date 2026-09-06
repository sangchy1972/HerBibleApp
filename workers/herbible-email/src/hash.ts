// FNV-1a 32-bit. Used for the subject A/B split: hash(user_id + email_id) so
// one reader always lands in the same variant of the same email (spec §5) —
// anything time- or random-based would make the open-rate attribution dirty.
export function fnv1a32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
