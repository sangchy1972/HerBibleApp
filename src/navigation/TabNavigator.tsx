import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import PrayerScreen from '../screens/PrayerScreen';
import TabBar from '../components/shared/TabBar';
import type { TabParamList } from './types';
import { tallyRender } from '../services/renderStorm';

const Tab = createBottomTabNavigator<TabParamList>();

// Only the initial home tab (PrayerScreen) is imported eagerly; BibleScreen
// (3,200+ lines), PlanScreen (700 KB plan summary), and ProfileScreen load
// lazily on first tab switch so cold start never parses/evaluates them upfront.
const getBibleScreen = () => require('../screens/BibleScreen').default;
const getPlanScreen = () => require('../screens/PlanScreen').default;
const getProfileScreen = () => require('../screens/ProfileScreen').default;

export default function TabNavigator() {
  tallyRender('TabNavigator');
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      // animation 'none' — the per-screen `useTabFocusEntrance` hook owns the
      // tab-switch animation (slide-up + fade, 600 ms). The default
      // bottom-tabs animation would compete with that and cause double
      // motion. `lazy: true` keeps non-initial tabs unmounted until tapped.
      screenOptions={{ headerShown: false, animation: 'none', lazy: true }}
    >
      <Tab.Screen name="prayer" component={PrayerScreen} />
      <Tab.Screen name="bible" getComponent={getBibleScreen} />
      <Tab.Screen name="plan" getComponent={getPlanScreen} />
      <Tab.Screen name="profile" getComponent={getProfileScreen} />
    </Tab.Navigator>
  );
}
