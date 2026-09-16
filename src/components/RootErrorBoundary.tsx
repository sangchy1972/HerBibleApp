import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BG, ROSE, TXT, TXTSUB, BTN_RADIUS, FONTS } from '../constants/theme';
import { lookupString } from '../i18n/lookup';
import { detectDeviceLanguage } from '../i18n/detectDeviceLanguage';
import { recordError, stampCrashKey } from '../services/firebase';
import Logo from './shared/Logo';

// The app-wide error boundary (owner 2026-09-16: "no more of this"). Until now
// a render error anywhere below the providers had no boundary above it, so RN
// reported it as a fatal and the process died. This catches it, records it to
// Crashlytics (non-fatal, full stack, key `js_boundary`), and shows a calm
// branded screen whose one button remounts the whole tree through App's
// `treeEpoch` (`onReset`) — every context re-hydrates from storage, so she
// lands back where she was with nothing lost.
//
// The fallback must depend on NOTHING that could itself have failed: no
// contexts, no hooks, no navigation — plain RN views, theme tokens and the
// pure string lookup with the device language.
interface Props { onReset: () => void; children: React.ReactNode }
interface State { error: Error | null }

export default class RootErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    try {
      stampCrashKey('js_boundary', String(error?.message ?? error).slice(0, 140));
      recordError(error, `root_boundary ${String(info?.componentStack ?? '').slice(0, 300)}`);
    } catch { /* reporting must never re-throw inside the boundary */ }
  }

  private retry = () => {
    this.props.onReset();
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    const lang = detectDeviceLanguage();
    return (
      <View style={styles.root}>
        <Logo size={72} style={styles.logo} />
        <Text style={styles.title}>{lookupString('error.boundary.title', lang)}</Text>
        <Text style={styles.body}>{lookupString('error.boundary.body', lang)}</Text>
        <TouchableOpacity style={styles.btn} onPress={this.retry} activeOpacity={0.85} accessibilityRole="button">
          <Text style={styles.btnText}>{lookupString('common.retry', lang)}</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  logo: { marginBottom: 22 },
  title: { fontSize: 22, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, textAlign: 'center', marginBottom: 10 },   // loraBold + 600 (project rule)
  body: { fontSize: 15, lineHeight: 22, color: TXTSUB, textAlign: 'center', marginBottom: 28 },
  btn: { height: 48, paddingHorizontal: 28, borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
