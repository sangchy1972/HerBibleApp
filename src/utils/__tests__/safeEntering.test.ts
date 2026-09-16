const platform = { OS: 'android' };
jest.mock('react-native', () => ({ Platform: platform }));
import { safeEntering } from '../safeEntering';

describe('safeEntering', () => {
  it('drops the layout animation on Android (the crash family) and keeps it elsewhere', () => {
    const anim = { duration: () => anim };
    platform.OS = 'android';
    expect(safeEntering(anim)).toBeUndefined();
    platform.OS = 'ios';
    expect(safeEntering(anim)).toBe(anim);
  });
});
