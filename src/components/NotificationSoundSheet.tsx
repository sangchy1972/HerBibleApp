import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { useAudioPlayer } from 'expo-audio';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from './shared/sheetPan';
import { useSheetSurface } from '../state/promptSurface';
import {
  NOTIFICATION_SOUNDS,
  soundOptionFor,
  type NotificationSoundId,
} from '../constants/notificationSounds';
import { ROSE, ROSE_WASH, TXT, TXTSUB, FONTS, CARD_RADIUS, INK_06 } from '../constants/theme';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';

// Swipe-dismissible reminder sound picker with instant chime preview.
// Obeys dev-guide §2: useSheetSurface, useSheetPan, insets.bottom, pointerEvents="box-none".

interface Props {
  selected: NotificationSoundId;
  onSelect: (id: NotificationSoundId) => void;
  onClose: () => void;
}

export default function NotificationSoundSheet({ selected, onSelect, onClose }: Props) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const pan = useSheetPan(onClose, true);
  const [previewId, setPreviewId] = useState<NotificationSoundId | null>(null);

  const previewSource = previewId ? soundOptionFor(previewId).previewAsset : null;
  const player = useAudioPlayer(previewSource);

  useEffect(() => {
    if (!previewSource) return;
    try {
      player.seekTo(0);
      player.play();
    } catch { /* audio preview best-effort */ }
  }, [previewId, previewSource, player]);

  const handlePick = (id: NotificationSoundId) => {
    onSelect(id);
    logEvent('notif_sound_selected', { sound: id });
    if (soundOptionFor(id).previewAsset) {
      setPreviewId(id);
      logEvent('notif_sound_preview', { sound: id });
    }
  };

  return (
    <View style={styles.root} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <Text style={styles.title}>{t('notifSound.sheet.title')}</Text>
          <Text style={styles.sub}>{t('notifSound.sheet.sub')}</Text>

          <View style={styles.list}>
            {NOTIFICATION_SOUNDS.map((opt) => {
              const active = opt.id === selected;
              return (
                <TouchableOpacity
                  key={opt.id}
                  activeOpacity={0.82}
                  onPress={() => handlePick(opt.id)}
                  style={[styles.row, active && styles.rowActive]}
                >
                  <View style={[styles.iconWrap, active && styles.iconWrapActive]}>
                    <Feather
                      name={opt.previewAsset ? 'music' : 'bell'}
                      size={18}
                      color={active ? ROSE : TXT}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, active && styles.rowTitleActive]}>
                      {t(opt.labelKey)}
                    </Text>
                    <Text style={styles.rowDesc} numberOfLines={1}>
                      {t(opt.descKey)}
                    </Text>
                  </View>
                  {opt.previewAsset && (
                    <TouchableOpacity
                      hitSlop={8}
                      onPress={() => {
                        setPreviewId(null);
                        setTimeout(() => setPreviewId(opt.id), 20);
                        logEvent('notif_sound_preview', { sound: opt.id });
                      }}
                      style={styles.playBtn}
                    >
                      <Feather name="volume-2" size={16} color={ROSE} />
                    </TouchableOpacity>
                  )}
                  <View style={[styles.radio, active && styles.radioActive]}>
                    {active && <View style={styles.radioDot} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 70, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FBF7F6',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    width: 48,
    height: 4.5,
    borderRadius: 4,
    backgroundColor: 'rgba(30,27,46,0.18)',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  sub: {
    marginTop: 4,
    fontSize: 13.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    marginBottom: 16,
  },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingVertical: 13,
    paddingHorizontal: 14,
    gap: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rowActive: {
    borderColor: ROSE,
    backgroundColor: '#FFFFFF',
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: INK_06,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    backgroundColor: ROSE_WASH,
  },
  rowTitle: {
    fontSize: 15.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  rowTitleActive: { color: ROSE },
  rowDesc: {
    marginTop: 2,
    fontSize: 12.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(30,27,46,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: ROSE },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: ROSE },
});
