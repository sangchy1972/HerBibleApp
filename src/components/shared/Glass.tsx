import React from 'react';
import { View, ViewStyle, StyleProp, TouchableOpacity } from 'react-native';
import { CARD_RADIUS } from '../../constants/theme';

interface GlassProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}

export default function Glass({ children, style, onPress }: GlassProps) {
  const base: ViewStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
  };

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={[base, style]}>
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={[base, style]}>{children}</View>;
}
