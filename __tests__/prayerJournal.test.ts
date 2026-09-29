import { mergeSnapshots } from '../src/services/progressMerge';
import {
  buildPrayer, applyEdit, applyResolve, applyReopen, applyCheckIn, applyRemove, checkInDue, nextCheckIn,
  checkInSince, bySegment, latestAnswered, latestActivity, clampResolveDate, sanitizePrayers, unionPrayers, daysOpen,
  type PrayerEntry,
} from '../src/services/prayerJournal';

const j = (v: unknown) => JSON.stringify(v);
const DAY = 86_400_000;
const T0 = new Date('2026-09-24T08:00:00.000Z');

// Handoff §10.1 — the cloud merge on `prayers:v1` and the journal's own rules.
describe('prayers:v1 cloud merge (handoff §10.1)', () => {
  const entry = (over: Partial<PrayerEntry>): PrayerEntry => ({
    id: 'a', text: 'for mum', savedAt: '2026-09-01T08:00:00.000Z', status: 'praying', source: 'journal', ...over,
  });

  test('1. different ids on each side → union, newest savedAt first', () => {
    const local = { 'prayers:v1': j([entry({ id: 'a', savedAt: '2026-09-01T08:00:00.000Z' })]) };
    const remote = { 'prayers:v1': j([entry({ id: 'b', savedAt: '2026-09-10T08:00:00.000Z' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out.map(p => p.id)).toEqual(['b', 'a']);
  });

  test('2. same id, remote answered with a newer editedAt → answered', () => {
    const local = { 'prayers:v1': j([entry({ editedAt: '2026-09-02T08:00:00.000Z' })]) };
    const remote = { 'prayers:v1': j([entry({ status: 'answered', resolvedAt: '2026-09-05', editedAt: '2026-09-05T08:00:00.000Z' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out[0].status).toBe('answered');
  });

  test('3. same id, local tombstone with the newer editedAt → stays deleted (never resurrected)', () => {
    const local = { 'prayers:v1': j([entry({ text: '', deletedAt: '2026-09-06T08:00:00.000Z', editedAt: '2026-09-06T08:00:00.000Z' })]) };
    const remote = { 'prayers:v1': j([entry({ editedAt: '2026-09-03T08:00:00.000Z' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out[0].deletedAt).toBe('2026-09-06T08:00:00.000Z');
    expect(out[0].text).toBe('');
  });

  test('4. same id, remote tombstone but a newer local edit → local wins', () => {
    const local = { 'prayers:v1': j([entry({ text: 'edited here', editedAt: '2026-09-08T08:00:00.000Z' })]) };
    const remote = { 'prayers:v1': j([entry({ text: '', deletedAt: '2026-09-06T08:00:00.000Z', editedAt: '2026-09-06T08:00:00.000Z' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out[0].deletedAt).toBeUndefined();
    expect(out[0].text).toBe('edited here');
  });

  test('5. same id, equal editedAt → keep local', () => {
    const local = { 'prayers:v1': j([entry({ text: 'local', editedAt: '2026-09-08T08:00:00.000Z' })]) };
    const remote = { 'prayers:v1': j([entry({ text: 'remote', editedAt: '2026-09-08T08:00:00.000Z' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out[0].text).toBe('local');
  });

  test('6. one side corrupt JSON → the other side, no throw', () => {
    const local = { 'prayers:v1': '{not json' };
    const remote = { 'prayers:v1': j([entry({ id: 'b' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out.map(p => p.id)).toEqual(['b']);
  });

  test('7. one side not an array → treated as empty', () => {
    const local = { 'prayers:v1': j({ oops: true }) };
    const remote = { 'prayers:v1': j([entry({ id: 'b' })]) };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayers:v1']) as PrayerEntry[];
    expect(out.map(p => p.id)).toEqual(['b']);
  });
});

describe('journal rules', () => {
  test('8. a thanksgiving is born answered, dated today, and merges like a request', () => {
    const p = buildPrayer({ text: 'thank you for the call', source: 'mood', type: 'thanks', forWhom: 'ignored' }, T0, 'th1')!;
    expect(p.status).toBe('answered');
    expect(p.type).toBe('thanks');
    expect(p.resolvedAt).toBe('2026-09-24');
    expect(p.forWhom).toBeUndefined();
    const same = [p];
    expect(applyReopen(same, 'th1')).toBe(same);                     // a thanksgiving cannot be reopened
    expect(latestAnswered([p])?.id).toBe('th1');
  });

  test('9. check-ins: 30 days, then 60 more, then every 180; never for answered / deleted', () => {
    const p = buildPrayer({ text: 'x', source: 'journal' }, T0, 'p1')!;
    const t0 = T0.getTime();
    expect(checkInDue(p, t0 + 29 * DAY)).toBe(false);
    expect(checkInDue(p, t0 + 30 * DAY)).toBe(true);
    const once = applyCheckIn([p], 'p1', new Date(t0 + 31 * DAY).toISOString())[0];
    expect(once.checkIns).toHaveLength(1);
    expect(checkInDue(once, t0 + 31 * DAY + 59 * DAY)).toBe(false);
    expect(checkInDue(once, t0 + 31 * DAY + 60 * DAY)).toBe(true);
    const twice = applyCheckIn([once], 'p1', new Date(t0 + 92 * DAY).toISOString())[0];
    expect(checkInDue(twice, t0 + 92 * DAY + 179 * DAY)).toBe(false);
    expect(checkInDue(twice, t0 + 92 * DAY + 180 * DAY)).toBe(true);
    const answered = applyResolve([p], 'p1', { status: 'answered', date: '2026-10-30' }, undefined, '2026-12-01')[0];
    expect(checkInDue(answered, t0 + 400 * DAY)).toBe(false);
    const gone = applyRemove([p], 'p1')[0];
    expect(checkInDue(gone, t0 + 400 * DAY)).toBe(false);
    expect(checkInSince(p, t0 + 40 * DAY)).toBe('month');
    expect(checkInSince(p, t0 + 100 * DAY)).toBe('quarter');
    expect(checkInSince(p, t0 + 200 * DAY)).toBe('halfYear');
    expect(checkInSince(p, t0 + 400 * DAY)).toBe('year');
    const older = buildPrayer({ text: 'older', source: 'journal' }, new Date(t0 - 10 * DAY), 'p0')!;
    expect(nextCheckIn([p, older], t0 + 30 * DAY)?.id).toBe('p0');   // the oldest due one
  });

  test('every write stamps editedAt; delete is a tombstone that clears the personal fields', () => {
    const p = buildPrayer({ text: 'for the interview', forWhom: 'Anna', verse: { ref: 'Ps 23:1', text: 'The LORD…' }, source: 'journal' }, T0, 'p1')!;
    const edited = applyEdit([p], 'p1', { text: 'for the second interview' }, '2026-09-25T08:00:00.000Z')[0];
    expect(edited.editedAt).toBe('2026-09-25T08:00:00.000Z');
    const resolved = applyResolve([edited], 'p1', { status: 'answered', date: '2026-09-26', answerKind: 'differently', note: 'a different job' }, '2026-09-26T08:00:00.000Z', '2026-09-26')[0];
    expect(resolved).toMatchObject({ status: 'answered', resolvedAt: '2026-09-26', answerKind: 'differently', answerNote: 'a different job', editedAt: '2026-09-26T08:00:00.000Z' });
    const reopened = applyReopen([resolved], 'p1', '2026-09-27T08:00:00.000Z')[0];
    expect(reopened.status).toBe('praying');
    expect(reopened.resolvedAt).toBeUndefined();
    expect(reopened.answerNote).toBeUndefined();
    const removed = applyRemove([reopened], 'p1', '2026-09-28T08:00:00.000Z')[0];
    expect(removed).toMatchObject({ id: 'p1', text: '', forWhom: '', verseText: '', deletedAt: '2026-09-28T08:00:00.000Z', editedAt: '2026-09-28T08:00:00.000Z' });
    expect(bySegment([removed], 'praying')).toEqual([]);
    expect(applyEdit([removed], 'p1', { text: 'zombie' })[0].text).toBe('');   // a tombstone never comes back
  });

  test('the resolve date is clamped to [the day she wrote it, today]', () => {
    expect(clampResolveDate('2026-01-01', '2026-09-01T08:00:00.000Z', '2026-09-24')).toBe('2026-09-01');
    expect(clampResolveDate('2027-01-01', '2026-09-01T08:00:00.000Z', '2026-09-24')).toBe('2026-09-24');
    expect(clampResolveDate('2026-09-10', '2026-09-01T08:00:00.000Z', '2026-09-24')).toBe('2026-09-10');
    expect(daysOpen({ savedAt: '2026-09-01T23:00:00.000Z' } as PrayerEntry, '2026-09-10')).toBeGreaterThanOrEqual(8);
  });

  test('segments sort as the handoff says and hide tombstones', () => {
    const a = buildPrayer({ text: 'a', source: 'journal' }, new Date('2026-09-01T08:00:00.000Z'), 'a')!;
    const b = buildPrayer({ text: 'b', source: 'journal' }, new Date('2026-09-05T08:00:00.000Z'), 'b')!;
    expect(bySegment([a, b], 'praying').map(p => p.id)).toEqual(['b', 'a']);
    const ra = applyResolve([a], 'a', { status: 'entrusted', date: '2026-09-20' }, '2026-09-20T09:00:00.000Z', '2026-09-24')[0];
    const rb = applyResolve([b], 'b', { status: 'entrusted', date: '2026-09-20' }, '2026-09-20T10:00:00.000Z', '2026-09-24')[0];
    expect(bySegment([ra, rb], 'entrusted').map(p => p.id)).toEqual(['b', 'a']);   // same day → newer edit first
  });

  test('the home card shows the prayer she touched last — any status, never a tombstone', () => {
    expect(latestActivity([])).toBeNull();
    const a = buildPrayer({ text: 'a', source: 'journal' }, new Date('2026-09-01T08:00:00.000Z'), 'a')!;
    const b = buildPrayer({ text: 'b', source: 'journal' }, new Date('2026-09-05T08:00:00.000Z'), 'b')!;
    expect(latestActivity([a, b])?.id).toBe('b');                        // newest written
    const ra = applyResolve([a, b], 'a', { status: 'entrusted', date: '2026-09-20' }, '2026-09-20T09:00:00.000Z', '2026-09-24');
    expect(latestActivity(ra)?.id).toBe('a');                            // placed in His hands later → it leads
    const ca = applyCheckIn(ra, 'b', '2026-09-22T09:00:00.000Z');
    expect(latestActivity(ca)?.id).toBe('b');                            // a check-in is activity too
    const removed = applyRemove(ca, 'b', '2026-09-23T09:00:00.000Z');
    expect(latestActivity(removed)?.id).toBe('a');                       // the tombstone never surfaces
  });

  test('sanitize tolerates garbage and unionPrayers keeps the newest edit per id', () => {
    expect(sanitizePrayers('nope')).toEqual([]);
    const ok = sanitizePrayers([{ id: 'x', savedAt: '2026-09-01T00:00:00.000Z', status: 'weird', checkIns: ['a', 3] }, null, { text: 'no id' }]);
    expect(ok).toEqual([{ id: 'x', text: '', savedAt: '2026-09-01T00:00:00.000Z', status: 'praying', source: 'journal', checkIns: ['a'] }]);
    const older = { id: 'x', text: 'old', savedAt: '2026-09-01T00:00:00.000Z', status: 'praying', source: 'journal' } as PrayerEntry;
    const newer = { ...older, text: 'new', editedAt: '2026-09-02T00:00:00.000Z' };
    expect(unionPrayers([older], [newer])[0].text).toBe('new');
    expect(unionPrayers([newer], [older])[0].text).toBe('new');
  });
});
