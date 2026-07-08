import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Alert, StatusBar, Platform,
} from 'react-native';
import { DrawerContentScrollView } from '@react-navigation/drawer';
import type { DrawerContentComponentProps } from '@react-navigation/drawer';
import { AsyncStorageHelper } from '../../utils/AsyncStorageHelper';
import { Colors, Typography, Spacing, Radius } from './theme';

const STATUSBAR_HEIGHT = Platform.OS === 'ios' ? 44 : StatusBar.currentHeight ?? 0;

interface MenuItem {
  key:   string;
  label: string;
  icon:  string;
  route: string;
}

const MENU_ITEMS: MenuItem[] = [
  { key: 'home',           label: 'Dashboard',       icon: '📊', route: 'Home'           },
  { key: 'estimation',     label: 'Estimation',       icon: '🧾', route: 'Estimation'     },
  { key: 'stock',          label: 'Remaining Stock',  icon: '📦', route: 'RemainingStock' },
  { key: 'printerSettings',label: 'Printer Settings', icon: '🖨️', route: 'PrinterSettings'},
];

const DrawerContent: React.FC<DrawerContentComponentProps> = (props) => {
  const { navigation, state } = props;
  const currentRoute = state.routeNames[state.index];

  const [operName,     setOperName]     = useState('');
  const [companyName,  setCompanyName]  = useState('');
  const [costName,     setCostName]     = useState('');

  useEffect(() => {
    AsyncStorageHelper.getOperName().then(n  => { if (n) setOperName(n); });
    AsyncStorageHelper.getCompanyName().then(c => { if (c) setCompanyName(c); });
    AsyncStorageHelper.getCostName().then(c   => { if (c) setCostName(c); });
  }, []);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout', style: 'destructive', onPress: async () => {
          await AsyncStorageHelper.clearSession();
          navigation.reset({ index: 0, routes: [{ name: 'Login' as any }] });
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      {/* ── Header ── */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarTxt}>
            {operName ? operName.charAt(0).toUpperCase() : '?'}
          </Text>
        </View>
        <Text style={styles.userName} numberOfLines={1}>{operName || 'User'}</Text>
        {companyName ? <Text style={styles.company} numberOfLines={1}>{companyName}</Text> : null}
        {costName    ? <Text style={styles.cost}    numberOfLines={1}>📍 {costName}</Text>  : null}
      </View>

      {/* ── Menu items ── */}
      <ScrollView style={styles.menu} showsVerticalScrollIndicator={false}>
        {MENU_ITEMS.map(item => {
          const active = currentRoute === item.route;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.menuItem, active && styles.menuItemActive]}
              onPress={() => navigation.navigate(item.route as any)}
              activeOpacity={0.7}
            >
              <Text style={styles.menuIcon}>{item.icon}</Text>
              <Text style={[styles.menuLabel, active && styles.menuLabelActive]}>
                {item.label}
              </Text>
              {active && <View style={styles.activePill} />}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* ── Footer / Logout ── */}
      <View style={styles.footer}>
        <View style={styles.divider} />
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.7}>
          <Text style={styles.logoutIcon}>⎋</Text>
          <Text style={styles.logoutLabel}>Logout</Text>
        </TouchableOpacity>
        <Text style={styles.version}>RTM POS v1.0</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.white },

  header: {
    backgroundColor: Colors.primary,
    paddingTop:      STATUSBAR_HEIGHT + Spacing.lg,
    paddingBottom:   Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  avatar: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  avatarTxt:  { color: Colors.white, fontSize: 24, fontWeight: '800' },
  userName:   { color: Colors.white, fontSize: Typography.fontSizeLG, fontWeight: Typography.fontWeightBold },
  company:    { color: 'rgba(255,255,255,0.8)', fontSize: Typography.fontSizeSM, marginTop: 2 },
  cost:       { color: 'rgba(255,255,255,0.65)', fontSize: Typography.fontSizeXS, marginTop: 2 },

  menu: { flex: 1, paddingTop: Spacing.sm },

  menuItem: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg,
    marginHorizontal: Spacing.sm, borderRadius: Radius.md,
    marginBottom: 2, position: 'relative',
  },
  menuItemActive: { backgroundColor: Colors.primaryBg },
  menuIcon:       { fontSize: 20, width: 32 },
  menuLabel:      { fontSize: Typography.fontSizeMD, color: Colors.textSecondary, fontWeight: '500', flex: 1 },
  menuLabelActive:{ color: Colors.primary, fontWeight: Typography.fontWeightBold },
  activePill: {
    width: 4, height: 24, borderRadius: 2,
    backgroundColor: Colors.primary,
    position: 'absolute', right: 0,
  },

  footer:     { paddingBottom: Spacing.xl },
  divider:    { height: 1, backgroundColor: Colors.border, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  logoutBtn:  {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg,
    marginHorizontal: Spacing.sm, borderRadius: Radius.md,
  },
  logoutIcon:  { fontSize: 20, width: 32, color: Colors.error },
  logoutLabel: { fontSize: Typography.fontSizeMD, color: Colors.error, fontWeight: '600' },
  version:     { textAlign: 'center', color: Colors.textSecondary, fontSize: Typography.fontSizeXS, marginTop: Spacing.sm },
});

export default DrawerContent;
