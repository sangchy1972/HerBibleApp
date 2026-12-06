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

## 2. Night Sanctuary Sleep Ambient Loops (Staged in `_cdn_ready/night_audio/`, Target R2 `herbible-audio-7languages` → `audio.everlandapps.com/night/v2/ambient/`)

Encoded stereo 44.1 kHz, 96 kbps MP3, balanced around `-20` to `-23.5 dB` mean loudness with smooth fade-in/fade-out for gentle looping.

| Track ID | Mixkit Track Title | Source Category | Staged Duration & Size | Target CDN Key | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `night_rain` | Light rain atmosphere (#2474) | `https://mixkit.co/free-sound-effects/rain/` | 70 s · 821 KB | `night/v2/ambient/night_rain.mp3` | `da2d571799b8a7819b0f1fa6917f37982cd46748e82fce336855b4f7cad843ca` |
| `fireplace_glow` | Campfire crackles (#1330) | `https://mixkit.co/free-sound-effects/fire/` | 45 s · 528 KB | `night/v2/ambient/fireplace_glow.mp3` | `5e5e918ba7540a10c6e9e779fbd62457f8d1495c8f9eb55b1f171676ebafd110` |
| `calm_stream` | River water flowing (#2454) | `https://mixkit.co/free-sound-effects/rivers/` | 90 s · 1.0 MB | `night/v2/ambient/calm_stream.mp3` | `68e3ff84a74457c7fabd642a4800bd8115e34f1acb962c2ccaa4580d5c9206c2` |
| `soft_wind` | Wind in the forest (#1237) | `https://mixkit.co/free-sound-effects/wind/` | 48 s · 563 KB | `night/v2/ambient/soft_wind.mp3` | `38ff0ea1c9c8d992e018b853999effcbeb55508b6c98e5166d4cd351545a5f0b` |

---

## 3. Daily Prayer Background Music (12 New Gentle Instrumental Loops · CDN `covers.everlandapps.com/backgrounds/audio/`)

Freshly sourced on **2026-12-04** from verified **CC0 1.0 Universal** and **Public Domain (U.S. Federal Government / Musopen PDM)** studio recordings on Wikimedia Commons — zero white noise, zero vocals/lyrics, zero attribution or mobile-app restrictions. Trimmed to ~62–64 s serene musical phrases, loudness-normalized to `-18 LUFS` with silky 2.5 s fade-in and 3.5 s fade-out for seamless `audioPlayer.loop = true` playback, encoded stereo 44.1 kHz 96 kbps AAC-LC (`.m4a`, `+faststart`), and uploaded to R2 bucket `herbible-plans-7languages`.

| Slot | CDN Filename | Piece & Performer | License | Duration & Size | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `morning` | `morning-amazing-grace-strings.m4a` | Amazing Grace (Strolling Strings) — *United States Air Force Band — Strolling Strings (2004)* | Public Domain (US Federal Government Work) | 62 s · 740 KB | `d9b25102851a38816a9c0d752252992265f693d3375888407d95720bbd6fcd46` |
| `morning` | `morning-canon-strings.m4a` | Pachelbel — Canon in D (Strings) — *United States Air Force Band — Strolling Strings (2004)* | Public Domain (US Federal Government Work) | 64 s · 764 KB | `6d4cd8b28b9f7832235e2a7c53cd27be968a8566771c94c1c583ff2805f0890a` |
| `morning` | `morning-air-strings.m4a` | J.S. Bach — Air on the G String (BWV 1068) — *United States Air Force Band — Air Force Strings (2000)* | Public Domain (US Federal Government Work) | 64 s · 764 KB | `9345a107db3b6866d0097abe6524a1913a60b276aeb6cbe108c6d4fa421a8811` |
| `morning` | `morning-bach-prelude-c.m4a` | J.S. Bach — Prelude No. 1 in C Major (BWV 846) — *Kimiko Ishizaka (2015, Open Well-Tempered Clavier)* | CC0 1.0 Universal (Public Domain Dedication) | 62 s · 740 KB | `8a707cd31671d0b45666334a712b76ff4ec94ce68385f9002f88035d76ca423d` |
| `morning` | `morning-goldberg-aria.m4a` | J.S. Bach — Goldberg Variations, BWV 988: Aria — *Kimiko Ishizaka (2012, Open Goldberg Variations)* | CC0 1.0 Universal (Public Domain Dedication) | 64 s · 764 KB | `67d20d76ce56d636c00f5895c040a854211d65e4a74161a6d6e4e3655ffaf54b` |
| `morning` | `morning-bach-prelude-e.m4a` | J.S. Bach — Prelude No. 9 in E Major (BWV 854) — *Kimiko Ishizaka (2015, Open Well-Tempered Clavier)* | CC0 1.0 Universal (Public Domain Dedication) | 62 s · 742 KB | `784b1dd51a2b6267d408ee0877b95003b7295ff833adb7543ca0d1f78eaca884` |
| `evening` | `evening-clair-de-lune.m4a` | Claude Debussy — Clair de Lune — *Laurens Goedhart (2011, solo piano)* | Public Domain | 64 s · 764 KB | `0f10b76633630e10d6785c1d6da91b15bac0b9ecdcb6c8c15bbf801c4e08171b` |
| `evening` | `evening-gymnopedie-1.m4a` | Erik Satie — Gymnopédie No. 1 (Lent et douloureux) — *Robin Alciatore (~2008, solo piano)* | Public Domain | 64 s · 764 KB | `2811f47cd3083c4b637ec439c424010bb7bca5ad53e9cd9820209573b2f1ab0f` |
| `evening` | `evening-traumerei.m4a` | Robert Schumann — Kinderszenen Op. 15 No. 7 (Träumerei) — *Musopen Solo Piano* | Public Domain (Musopen PDM) | 62 s · 740 KB | `c2d78c9eee5749e0ba1b41b06f893e2c76724fd2fb3e6a70d8c301eb3fcbdfba` |
| `evening` | `evening-chopin-nocturne-f.m4a` | Frédéric Chopin — Nocturne in F Major, Op. 15 No. 1 (Andante cantabile) — *Musopen Solo Piano* | CC0 1.0 Universal (Public Domain Dedication) | 62 s · 742 KB | `d82870df85a861029dfb8a61674fe02afcdacbcc69c05be5a0ca701d494f8f1c` |
| `evening` | `evening-chopin-berceuse.m4a` | Frédéric Chopin — Berceuse in D-flat Major, Op. 57 — *Veronica van der Knaap (2002, solo piano)* | Public Domain | 64 s · 765 KB | `ed6de3fd54e67655829c6e224b1350a59cf404024ac0426bc9bcff5dc993ceee` |
| `evening` | `evening-bach-prelude-fminor.m4a` | J.S. Bach — Prelude No. 12 in F Minor (BWV 857) — *Kimiko Ishizaka (2015, Open Well-Tempered Clavier)* | CC0 1.0 Universal (Public Domain Dedication) | 62 s · 740 KB | `df28198ba5aa6dee2aa0cfe2ec4ee911829d5e1f3c348093a25bf1ae8703ed4c` |

---

## 4. Bible Story Background Music (6 New CC0/Public-Domain Loops · CDN `covers.everlandapps.com/story-bgm/v1/`)

Freshly sourced on **2026-12-05** from verified **CC0 1.0 Universal** and **Public Domain (`PD-USGov` / `PD-self` / Musopen PDM)** studio recordings on Wikimedia Commons — raw wikitext license templates individually audited (two initial candidates with mixed `CC-BY` / `CC-BY-SA` soundfont provenance were excluded before upload). Zero overlap with the 12 Daily Prayer BGM tracks above, zero vocals/lyrics, zero white noise. Mastered with `ffmpeg` to 72 s seamless loops (`-18 LUFS`, 2.5 s `qsin` fade-in, 3.5 s `qsin` fade-out, 72 kbps stereo AAC-LC `.m4a`, `+faststart`, **3.78 MB total**) and hosted on R2 bucket `herbible-plans-7languages`.

| Track ID | Piece & Instrument | Verified License & Provenance | Duration & Size | SHA-256 |
| --- | --- | --- | --- | --- |
| `story-harp-orlando` | Ottorino Respighi (d. 1936) — *Ancient Airs and Dances, Suite 1: Balletto "Il Conte Orlando"* (*U.S. Marine Band, 2010*) | Public Domain (`PD-USGov-Military-Navy` + expired composition) | 72 s · 648 KB | `f2aab0095db6f9f31f181fd88a8c62d041a651eb31a9303ca5ffcf5671dd87a6` |
| `story-guitar-lullaby` | Traditional Catalan — *El Noi de la Mare* (Solo Classical Guitar, *Jujutacular*) | Public Domain (`PD-self` + 16th-c. traditional folk) | 72 s · 648 KB | `4dfb60e07b01181dd46dd81514806555effb9ff850d5f00bd268c7c5114dc0b3` |
| `story-cello-prelude` | J.S. Bach — *Cello Suite No. 1 in G Major, BWV 1007: I. Prelude* (Solo Cello, *Chris / Fopseh, 2024*) | CC0 1.0 Universal (`{{self|cc-zero}}`) | 72 s · 648 KB | `f959949ffd918f6659b8501c5a8b8ce55f9709935e180bc08961e7d1dc0f564b` |
| `story-flute-morning` | Edvard Grieg — *Peer Gynt Suite No. 1: I. Morning Mood* (*Czech National Symphony / Musopen Symphony*) | Public Domain (Musopen Kickstarter PD dedication) | 72 s · 648 KB | `f126a3c6e36cc5d20c76cfd1e4b817f415360ce8b9214ee8551fbe23209636a3` |
| `story-piano-gnossienne` | Erik Satie — *Gnossienne No. 1* (Solo Piano, *La Pianista, 2010*) | Public Domain (`PD-self` + Satie d. 1925) | 72 s · 648 KB | `2df248f15970609652b1d0fdf9a22f65e093b3f9cfec7db738fc44e163a6c54c` |
| `story-piano-moonlight` | Ludwig van Beethoven — *Piano Sonata No. 14 "Moonlight", Op. 27 No. 2: I. Adagio sostenuto* (*Paul Pitman for Musopen*) | Public Domain (Musopen PDM) | 72 s · 633 KB | `24fd3f1f6f99881e999e20ebaf18f4a1e1ebb6d342d4e5176bbcb96cb713bd52` |
