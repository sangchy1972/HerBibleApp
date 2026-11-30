# Audio Asset License Ledger (Her Bible)

> Every notification chime and sleep ambient loop below was freshly sourced from **Mixkit** under the **Mixkit Sound Effects Free License** (`https://mixkit.co/license/#sfxFree`) on **2026-11-30**, normalized with `ffmpeg`, and verified by SHA-256. Zero assets were copied from any competitor binary.

## License Summary
- **License**: Mixkit Sound Effects Free License (`https://mixkit.co/license/#sfxFree`)
- **Permitted**: Commercial and non-commercial use in mobile apps / end products incorporating the audio as part of a larger original product; no attribution required.
- **Restrictions**: Do not redistribute standalone sound files as a sound-effect library/stock pack or claim sole copyright on the raw sound effect.

---

## 1. Notification Reminder Chimes (Bundled in `assets/sounds/`)

Encoded mono 44.1 kHz, loudness-normalized to `-16 LUFS` (`TP=-1.5`). Android uses `.mp3` copied to `res/raw/` via `plugins/withNotificationSounds.js`; iOS uses IMA4 `.caf` added to the app bundle by the same plugin; in-app preview uses `.mp3` via `expo-audio`.

| Slot ID | Mixkit Track Title | Source Category | Original Duration | Bundled Files | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `harp_gentle` | Choir harp bless (#657) | `https://mixkit.co/free-sound-effects/discover/harp/` | 2.98 s | `notif_harp_gentle.mp3` (36 KB)<br>`notif_harp_gentle.caf` (68 KB) | `e61a9336094dea35dcabdb8c658dc72dd9523c0a105a8e9372c798419f7a4116`<br>`39231aa751b4f28d7c6bc6ceaebb58c845f47a98190c05350a28c5a79e1620b0` |
| `chime_peace` | Relaxing bell chime (#3109) | `https://mixkit.co/free-sound-effects/bell/` | 1.68 s | `notif_chime_peace.mp3` (21 KB)<br>`notif_chime_peace.caf` (39 KB) | `05e5424abfdb72407864dcc65324dc074a645672b1733e86a6dbbe8f7690f7f6`<br>`40b85856a0c5f8cf28bf8a918d6e666d435e434dc006e4adf3c5b0c7e1aaec4a` |
| `piano_amen` | Magic notification ring (#2344) | `https://mixkit.co/free-sound-effects/notification/` | 3.01 s | `notif_piano_amen.mp3` (36 KB)<br>`notif_piano_amen.caf` (69 KB) | `d2d0a416d5cca16b36c625315dc8072ff856ebbc88f3c9998b68f161eb71c0ef`<br>`e24d0ec7452f4f5a47bb3be1c99cbb2660105dd706d4d67e015f140271c4927a` |

---

## 2. Night Sanctuary Sleep Ambient Loops (Staged in `_cdn_ready/night_audio/`, Target R2 `herbible-audio-7languages` → `audio.everlandapps.com/night/v1/ambient/`)

Encoded stereo 44.1 kHz, 96 kbps MP3, loudness-normalized to `-20 LUFS` (`TP=-2.0`) with smooth fade-in/fade-out for gentle looping.

| Track ID | Mixkit Track Title | Source Category | Staged Duration & Size | Target CDN Key | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `night_rain` | Light rain atmosphere (#2474) | `https://mixkit.co/free-sound-effects/rain/` | 70 s · 821 KB | `night/v1/ambient/night_rain.mp3` | `da2d571799b8a7819b0f1fa6917f37982cd46748e82fce336855b4f7cad843ca` |
| `fireplace_glow` | Campfire crackles (#1330) | `https://mixkit.co/free-sound-effects/fire/` | 45 s · 528 KB | `night/v1/ambient/fireplace_glow.mp3` | `3f4f6e371739b05304ab1e15c6e0680ab9d666b11019d26ff002854e24f08012` |
| `calm_stream` | River water flowing (#2454) | `https://mixkit.co/free-sound-effects/rivers/` | 90 s · 1.0 MB | `night/v1/ambient/calm_stream.mp3` | `94d6a87ba42b0c7fcf1caa2b95ff850ee4c6abc4fefe77d8312178e480990b07` |
| `soft_wind` | Wind in the forest (#1237) | `https://mixkit.co/free-sound-effects/wind/` | 48 s · 563 KB | `night/v1/ambient/soft_wind.mp3` | `38ff0ea1c9c8d992e018b853999effcbeb55508b6c98e5166d4cd351545a5f0b` |
