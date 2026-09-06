import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

// The silk ground the home's featured cards share (owner: "苹果丝绸质感",
// pink/orange/yellow): a base wash plus two low-alpha sheens crossing it,
// which is what reads as folded fabric rather than a flat tint. Rendered
// absolute-fill inside any `overflow: 'hidden'` card. Extracted from
// TouchPointsCard on 2026-09-06 when the Gospel & Psalm cards adopted it.
const SILK_BASE = ['#FFDCE7', '#FFC3D3', '#FFCFB6', '#FFE6BF'] as const;
const SILK_SHEEN = ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.32)', 'rgba(255,255,255,0)'] as const;
const SILK_WARM = ['rgba(255,176,105,0.34)', 'rgba(255,176,105,0)'] as const;

export default function SilkGround() {
  return (
    <>
      <LinearGradient colors={[...SILK_BASE]} locations={[0, 0.42, 0.74, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFillObject} />
      <LinearGradient colors={[...SILK_SHEEN]} locations={[0, 0.38, 0.62, 1]} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFillObject} />
      <LinearGradient colors={[...SILK_WARM]} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.9 }} style={StyleSheet.absoluteFillObject} />
    </>
  );
}
