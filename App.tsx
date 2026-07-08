import React from 'react';
import { ToastProvider } from './app/components/common/Toast';
import AppNavigator      from './app/Navigations/AppNavigator';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function App() {
  return (
    <SafeAreaProvider>
      <ToastProvider>
        <AppNavigator />
      </ToastProvider>
    </SafeAreaProvider>
  );
}

