import React from 'react';
import fs from 'fs';
import path from 'path';
import { compactPagerPages, stepForPage, pageForStep, STEP_VERSE, STEP_REFLECTION, STEP_PRAYER } from '../src/screens/prayerFlowSteps';

/**
 * Mirrors node_modules/react-native-pager-view/src/utils.tsx#childrenWithOverriddenStyle.
 * In React 19, `React.Children.map([el, false, el], fn)` invokes `fn(null)` for
 * boolean/null slots, so accessing `element.props` throws synchronously and
 * sends PrayerFlow straight into RootErrorBoundary on every holiday verse
 * (Thanksgiving, Advent, Christmas, etc.) that has no `contextNote`.
 */
function simulatePagerViewChildrenWithOverriddenStyle(children: React.ReactNode) {
  return React.Children.map(children, (child) => {
    const element = child as React.ReactElement<any>;
    return React.cloneElement(element, {
      ...element.props,
      style: [element.props.style, { position: 'absolute' }],
    });
  });
}

describe('PrayerFlow PagerView children (holiday crash regression)', () => {
  const mkPage = (key: string) => React.createElement('View', { key, style: { flex: 1 } });

  it('reproduces the React 19 crash when a raw falsy child is passed to PagerView', () => {
    const brokenChildren = [mkPage('verse'), false, mkPage('meditation'), mkPage('prayer')];
    expect(() => simulatePagerViewChildrenWithOverriddenStyle(brokenChildren)).toThrow();
  });

  it('produces 3 valid React elements without throwing when hasCtxPage is false (holiday verse)', () => {
    const hasCtxPage = false;
    const pages = compactPagerPages([
      mkPage('verse'),
      hasCtxPage ? mkPage('context') : null,
      mkPage('meditation'),
      mkPage('prayer'),
    ]);
    expect(pages).toHaveLength(3);
    expect(pages.map(p => p.key)).toEqual(['verse', 'meditation', 'prayer']);
    const wrapped = simulatePagerViewChildrenWithOverriddenStyle(pages);
    expect(wrapped).toHaveLength(3);

    const flowPages = { medIdx: 1, prayIdx: 2 };
    expect(stepForPage(0, flowPages)).toBe(STEP_VERSE);
    expect(stepForPage(1, flowPages)).toBe(STEP_REFLECTION);
    expect(stepForPage(2, flowPages)).toBe(STEP_PRAYER);
    expect(pageForStep(STEP_PRAYER, flowPages)).toBe(2);
  });

  it('produces 4 valid React elements without throwing when hasCtxPage is true (regular verse)', () => {
    const hasCtxPage = true;
    const pages = compactPagerPages([
      mkPage('verse'),
      hasCtxPage ? mkPage('context') : null,
      mkPage('meditation'),
      mkPage('prayer'),
    ]);
    expect(pages).toHaveLength(4);
    expect(pages.map(p => p.key)).toEqual(['verse', 'context', 'meditation', 'prayer']);
    const wrapped = simulatePagerViewChildrenWithOverriddenStyle(pages);
    expect(wrapped).toHaveLength(4);

    const flowPages = { medIdx: 2, prayIdx: 3 };
    expect(stepForPage(0, flowPages)).toBe(STEP_VERSE);
    expect(stepForPage(1, flowPages)).toBe(STEP_VERSE);
    expect(stepForPage(2, flowPages)).toBe(STEP_REFLECTION);
    expect(stepForPage(3, flowPages)).toBe(STEP_PRAYER);
    expect(pageForStep(STEP_PRAYER, flowPages)).toBe(3);
  });

  it('guards PrayerFlow.tsx against re-introducing conditional JSX inside <PagerView>', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/screens/PrayerFlow.tsx'), 'utf8');
    const match = /<PagerView\b[^>]*>([\s\S]*?)<\/PagerView>/.exec(src);
    expect(match).not.toBeNull();
    const pagerBody = match![1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(pagerBody).toContain('compactPagerPages(');
    expect(pagerBody).not.toMatch(/\{\s*hasCtxPage\s*&&/);
  });
});
