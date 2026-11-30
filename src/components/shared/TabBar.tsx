import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSpring, withSequence, Easing, useReducedMotion } from 'react-native-reanimated';
import { useTabBarHidden, useTabBarCollapsed, setTabBarCollapsed } from '../../state/immersiveReading';
import { usePlanGuide } from '../../state/PlanGuideContext';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { ROSE, LAV, TXTSUB } from '../../constants/theme';
import { useT } from '../../i18n/useT';
import type { TabId } from '../../navigation/types';

function PrayerTabIcon({ active }: { active: boolean }) {
  const color = active ? ROSE : TXTSUB;
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M12 2C12 2 7 7.5 7 12.5C7 15.538 9.239 18 12 18C14.761 18 17 15.538 17 12.5C17 10.5 15.5 8.5 15.5 8.5C15.5 8.5 15 11 13 11C13 11 14 7 12 2Z" fill={color} />
      <Path d="M8 19C8 21.2 9.8 22 12 22C14.2 22 16 21.2 16 19" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

function BibleTabIcon({ active }: { active: boolean }) {
  const color = active ? ROSE : TXTSUB;
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M4 4C4 3 5 2 6 2H18C19 2 20 3 20 4V20C20 21 19 22 18 22H6C5 22 4 21 4 20V4Z" stroke={color} strokeWidth="1.6" />
      <Path d="M9 2V22" stroke={color} strokeWidth="1.6" />
      <Path d="M12 7H17M12 11H17M12 15H15" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    </Svg>
  );
}

function PlanTabIcon({ active }: { active: boolean }) {
  const color = active ? ROSE : TXTSUB;
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={4} width={18} height={17} rx={3} stroke={color} strokeWidth="1.6" />
      <Path d="M3 9H21" stroke={color} strokeWidth="1.6" />
      <Path d="M8 2V6M16 2V6" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      <Path d="M7 14H10M7 18H13" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <Circle cx={16} cy={16} r={3.5} fill={active ? `${ROSE}33` : 'transparent'} stroke={color} strokeWidth="1.4" />
      <Path d="M15 16L16 17L17.5 15" stroke={color} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ProfileTabIcon({ active }: { active: boolean }) {
  const color = active ? ROSE : TXTSUB;
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth="1.6" />
      <Path d="M4 20C4 16.686 7.582 14 12 14C16.418 14 20 16.686 20 20" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    </Svg>
  );
}

function BouncyTabIcon({ active, Icon }: { active: boolean; Icon: React.FC<{ active: boolean }> }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(active ? 1.12 : 1);
  const prevRef = useRef(active);
  useEffect(() => {
    if (active && !prevRef.current && !reduceMotion) {
      scale.value = withSequence(
        withSpring(1.24, { damping: 8, stiffness: 360 }),
        withSpring(1.12, { damping: 12, stiffness: 240 }),
      );
    } else {
      scale.value = withTiming(active ? 1.12 : 1, { duration: 160 });
    }
    prevRef.current = active;
  }, [active, reduceMotion, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={style} pointerEvents="none">
      <Icon active={active} />
    </Animated.View>
  );
}

// Labels resolved at render time so they react to the UI language toggle.
const TABS: { id: TabId; labelKey: string; Icon: React.FC<{ active: boolean }> }[] = [
  { id: 'prayer',  labelKey: 'nav.tab.prayer',  Icon: PrayerTabIcon  },
  { id: 'bible',   labelKey: 'nav.tab.bible',   Icon: BibleTabIcon   },
  { id: 'plan',    labelKey: 'nav.tab.plan',    Icon: PlanTabIcon    },
  { id: 'profile', labelKey: 'nav.tab.profile', Icon: ProfileTabIcon },
];

export default function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const active = state.routes[state.index].name as TabId;

  // The plan-discovery guide spotlights the Plan tab item; the bar owns that
  // anchor (icon + label, the whole touch target).
  const guide = usePlanGuide();
  const planItemRef = useRef<View>(null);
  useEffect(() => {
    guide.registerPlanTabMeasurer(planItemRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Immersive reading (Bible tab): slide the bar down out of view while the user
  // reads. Height is measured rather than assumed so the travel is exact on
  // every device (inset-less phones, tall gesture bars). Once the slide is
  // done the bar also gives up its LAYOUT space (`collapsed`, height 0), so the
  // page really is all text — it used to keep a blank band where the bar had
  // been (owner 2026-09-24). Coming back: the space returns first, then the
  // bar slides into it. The reader pads its bottom by the safe-area inset
  // while the bar is away (BibleScreen), since the window edge is then bare.
  const hidden = useTabBarHidden();
  const collapsed = useTabBarCollapsed();
  const [barH, setBarH] = useState(0);
  const slide = useSharedValue(0);
  useEffect(() => {
    if (hidden) {
      slide.value = withTiming(1, { duration: 260, easing: Easing.in(Easing.quad) });
      const tm = setTimeout(() => setTabBarCollapsed(true), 260);
      return () => clearTimeout(tm);
    }
    setTabBarCollapsed(false);
    slide.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
    return undefined;
  }, [hidden, slide]);
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: slide.value * (barH || 90) }],
    opacity: 1 - slide.value * 0.35,
  }));

  return (
    <Animated.View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 11) }, collapsed && styles.collapsed, slideStyle]}
      onLayout={(e) => {
        // Only the OPEN height is the travel: collapsed, Yoga still reports
        // the border's 1 px, which used to become the slide distance and
        // flash the whole bar in place for a frame on the way back.
        const h = Math.round(e.nativeEvent.layout.height);
        if (!collapsed && h > 0 && h !== barH) setBarH(h);
      }}
      // Hidden bar must not eat taps aimed at the text underneath it — nor be
      // announced: while slid away it stayed in the a11y tree, so a screen
      // reader still offered five tabs that could not be activated.
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    >
      {TABS.map(({ id, labelKey, Icon }) => {
        const label = t(labelKey);
        const isActive = id === active;
        return (
          <TouchableOpacity
            key={id}
            ref={id === 'plan' ? planItemRef : undefined}
            onPress={() => navigation.navigate(id)}
            style={styles.tab}
            activeOpacity={0.7}
          >
            {/* Fixed-size icon slot decouples per-icon SVG dimensions
                (prayer is 30×27, bible 26×25, etc.) from the row's layout.
                The 1.12 scale on active is a visual-only transform, so it
                doesn't bleed into measured height. */}
            <View style={styles.iconSlot}>
              <BouncyTabIcon active={isActive} Icon={Icon} />
            </View>
            <Text
              style={[styles.label, { color: isActive ? ROSE : TXTSUB, fontWeight: isActive ? '700' : '500' }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={1}
            >
              {label}
            </Text>
            {/* The bar is always rendered; opacity hides it on inactive
                tabs. Conditional render previously left the inactive tabs
                5 px shorter, so the bar height changed when switching. */}
            <LinearGradient
              colors={[ROSE, LAV]}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={[styles.activeBar, !isActive && { opacity: 0 }]}
            />
          </TouchableOpacity>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.95)',
    flexDirection: 'row',
    paddingTop: 6,
  },
  collapsed: { height: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0, overflow: 'hidden' },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  // Fixed-size icon container so per-icon SVG dimensions don't shift row
  // layout. 30 covers the tallest icon (prayer 27 + the 1.12 active scale).
  iconSlot: {
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12, // +10 % per user (was 10) → 12: the app-wide floor (owner 2026-09-29)
    letterSpacing: 0.3,
    // Fill the cell width + shrink-to-fit on one line so long translations
    // (es "Oración" / pt "Oração" / de "Profil") never wrap or overflow —
    // adjustsFontSizeToFit on the Text scales them down only when needed.
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  activeBar: {
    width: 18,
    height: 2.5,
    borderRadius: 2,
    marginTop: 1,
  },
});
