import { buildBibleReadingMap } from '../src/services/bibleReadingMap';

describe('66-Book Bible Reading Map (v1.8.0 A1.3)', () => {
  it('computes exact Protestant canon chapter totals for an empty read set', () => {
    const map = buildBibleReadingMap(new Set());
    expect(map.overall.totalBooks).toBe(66);
    expect(map.overall.totalChapters).toBe(1189);
    expect(map.overall.readChapters).toBe(0);
    expect(map.overall.percent).toBe(0);
    expect(map.overall.booksCompleted).toBe(0);
    expect(map.ot.totalBooks).toBe(39);
    expect(map.ot.totalChapters).toBe(929);
    expect(map.nt.totalBooks).toBe(27);
    expect(map.nt.totalChapters).toBe(260);
    expect(map.books).toHaveLength(66);
    expect(map.books[0].slug).toBe('genesis');
    expect(map.books[0].nextUnreadChapter).toBe(1);
    expect(map.books[65].slug).toBe('revelation-of-john');
  });

  it('tracks completed books, OT/NT split, and nextUnreadChapter accurately', () => {
    const read = new Set([
      // Complete Ruth (4 chapters, OT)
      'ruth:1', 'ruth:2', 'ruth:3', 'ruth:4',
      // Partial Genesis (ch 1, 2, 4 -> nextUnread = 3)
      'genesis:1', 'genesis:2', 'genesis:4',
      // Complete Jude (1 chapter, NT)
      'jude:1',
      // Partial John (ch 1 -> nextUnread = 2)
      'john:1',
      // Invalid entries ignored
      'genesis:999',
      'badkey',
    ]);
    const map = buildBibleReadingMap(read);

    expect(map.overall.readChapters).toBe(9);
    expect(map.overall.booksCompleted).toBe(2);
    expect(map.overall.booksTouched).toBe(4);
    expect(map.ot.readChapters).toBe(7);
    expect(map.ot.booksCompleted).toBe(1);
    expect(map.nt.readChapters).toBe(2);
    expect(map.nt.booksCompleted).toBe(1);

    const ruth = map.books.find(b => b.slug === 'ruth')!;
    expect(ruth.completed).toBe(true);
    expect(ruth.percent).toBe(100);
    expect(ruth.nextUnreadChapter).toBe(1);

    const genesis = map.books.find(b => b.slug === 'genesis')!;
    expect(genesis.completed).toBe(false);
    expect(genesis.readCount).toBe(3);
    expect(genesis.nextUnreadChapter).toBe(3);

    const john = map.books.find(b => b.slug === 'john')!;
    expect(john.readCount).toBe(1);
    expect(john.nextUnreadChapter).toBe(2);
  });
});
