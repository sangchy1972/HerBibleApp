import { classifyStoredAvatar, avatarFileName } from '../src/services/avatarStore';

// The stored value behind the profile photo: a file NAME under
// Documents/avatar/ from now on; the old code stored the picker's absolute
// cache path, which died on cache purges and app updates.
describe('avatarStore', () => {
  it('tells our token from a legacy absolute path and a provider URL', () => {
    expect(classifyStoredAvatar(null)).toEqual({ kind: 'none' });
    expect(classifyStoredAvatar('')).toEqual({ kind: 'none' });
    expect(classifyStoredAvatar('avatar-1727000000000.jpg')).toEqual({ kind: 'token', name: 'avatar-1727000000000.jpg' });
    expect(classifyStoredAvatar('file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/ImagePicker/x.jpg').kind).toBe('legacy');
    expect(classifyStoredAvatar('/data/user/0/com.holy.bible.kjv.audio.prayer/cache/ImagePicker/x.jpeg').kind).toBe('legacy');
    expect(classifyStoredAvatar('content://media/external/images/1').kind).toBe('legacy');
    expect(classifyStoredAvatar('https://lh3.googleusercontent.com/a/photo')).toEqual({ kind: 'remote', uri: 'https://lh3.googleusercontent.com/a/photo' });
  });

  it('names each pick differently so the image cache never shows the last photo', () => {
    expect(avatarFileName(1727000000000)).toBe('avatar-1727000000000.jpg');
    expect(avatarFileName(1727000000001)).not.toBe(avatarFileName(1727000000000));
    expect(classifyStoredAvatar(avatarFileName()).kind).toBe('token');
  });
});
