import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { NavigationContainer }        from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createDrawerNavigator }      from '@react-navigation/drawer';

import { AsyncStorageHelper }         from '../utils/AsyncStorageHelper';
import { setAuthHeaders }             from '../api/axiosInstance';
import DrawerContent                  from '../components/common/DrawerContent';

import LoginScreen                    from '../Screens/Auth/LoginScreen';
import HomeScreen                     from '../Screens/Home/HomeScreen';
import EstimationScreen               from '../Screens/Estimation/EstimationScreen';
import PrinterSettingsScreen          from '../Screens/PrinterSettings/PrinterSettingsScreen';
import RemainingStockScreen           from '../Screens/RemainingStock/RemainingStockScreen';
import { Colors, Spacing }            from '../components/common/theme';

// ── Route types ───────────────────────────────────────────────────

export type DrawerParamList = {
  Home:            undefined;
  Estimation:      undefined;
  RemainingStock:  undefined;
  PrinterSettings: undefined;
};

export type RootStackParamList = {
  Login:           undefined;
  Main:            undefined;
  // aliases so existing navigation.navigate() calls still compile
  Home:            undefined;
  Estimation:      undefined;
  RemainingStock:  undefined;
  PrinterSettings: undefined;
};

const Stack  = createNativeStackNavigator<RootStackParamList>();
const Drawer = createDrawerNavigator<DrawerParamList>();

// ── Splash ────────────────────────────────────────────────────────

const SplashScreen = () => (
  <View style={splash.root}>
    <Text style={splash.logo}>POS</Text>
    <ActivityIndicator color={Colors.white} style={{ marginTop: Spacing.lg }} />
  </View>
);

const splash = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  logo: { color: Colors.white, fontSize: 48, fontWeight: '900', letterSpacing: 6 },
});

// ── Drawer (all main screens) ─────────────────────────────────────

const MainDrawer: React.FC = () => (
  <Drawer.Navigator
    drawerContent={props => <DrawerContent {...props} />}
    screenOptions={{
      headerShown:    false,
      drawerType:     'slide',
      drawerStyle:    { width: 280 },
      overlayColor:   'rgba(0,0,0,0.45)',
      swipeEdgeWidth: 40,
    }}
  >
    <Drawer.Screen name="Home"            component={HomeScreen}            />
    <Drawer.Screen name="Estimation"      component={EstimationScreen}      />
    <Drawer.Screen name="RemainingStock"  component={RemainingStockScreen}  />
    <Drawer.Screen name="PrinterSettings" component={PrinterSettingsScreen} />
  </Drawer.Navigator>
);

// ── Root navigator ────────────────────────────────────────────────

const AppNavigator: React.FC = () => {
  const [booting,      setBooting]      = useState(true);
  const [initialRoute, setInitialRoute] = useState<'Login' | 'Main'>('Login');

  useEffect(() => {
    (async () => {
      try {
        const operator = await AsyncStorageHelper.getOperator();
        const costName = await AsyncStorageHelper.getCostName();
        if (operator?.OPER_CODE) {
          setAuthHeaders(String(operator.OPER_CODE), costName ?? '');
          setInitialRoute('Main');
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  if (booting) return <SplashScreen />;

  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{ headerShown: false, animation: 'fade' }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Main"  component={MainDrawer}  options={{ animation: 'none' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default AppNavigator;
