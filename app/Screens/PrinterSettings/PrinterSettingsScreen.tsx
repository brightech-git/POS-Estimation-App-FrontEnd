import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  FlatList, Alert, ActivityIndicator, StyleSheet, RefreshControl, Modal,
  PermissionsAndroid, Platform, Linking,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AsyncStorageHelper } from '../../utils/AsyncStorageHelper';

import Header from '../../components/common/Header';
import { useToast } from '../../components/common/Toast';
import { Colors, Typography, Spacing, Radius, Shadow } from '../../components/common/theme';
import { usePrinterService, type Printer, type ConnectionType } from '../../api/hooks/usePrinter';
import { checkPrinterConnection } from '../../utils/EstimationPrinterService';
import {
  getPairedDevices,
  isBluetoothEnabled,
  requestBluetoothEnable,
  checkBluetoothConnection,
  printEscPosBufferBluetooth,
  type BluetoothDevice,
} from '../../utils/BluetoothPrinterService';
import type { RootStackParamList } from '../../Navigations/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'PrinterSettings'>;

const IP_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;
const MAC_REGEX = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

const isValidIP  = (ip: string) =>
  IP_REGEX.test(ip) && ip.split('.').every(o => { const n = parseInt(o); return n >= 0 && n <= 255; });
const isValidMAC = (mac: string) => MAC_REGEX.test(mac);

const PrinterSettingsScreen: React.FC<Props> = ({ navigation }) => {
  const toast          = useToast();
  const printerService = usePrinterService();
  const isMounted      = useRef(true);

  const [printers,       setPrinters]       = useState<Printer[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [refreshing,     setRefreshing]     = useState(false);
  const [saving,         setSaving]         = useState(false);
  const [testing,        setTesting]        = useState<number | null>(null);
  const [editingId,      setEditingId]      = useState<number | null>(null);
  const [operCode,       setOperCode]       = useState('');

  // ── Form fields ──
  const [connectionType, setConnectionType] = useState<ConnectionType>('wifi');
  const [ipAddress,      setIpAddress]      = useState('');
  const [port,           setPort]           = useState('9100');
  const [name,           setName]           = useState('');
  const [formActive,     setFormActive]     = useState(true);

  // ── Bluetooth device picker ──
  const [showBtPicker,   setShowBtPicker]   = useState(false);
  const [btDevices,      setBtDevices]      = useState<BluetoothDevice[]>([]);
  const [scanningBt,     setScanningBt]     = useState(false);

  useEffect(() => {
    isMounted.current = true;
    AsyncStorageHelper.getOperCode().then(code => {
      if (code && isMounted.current) setOperCode(code);
    });
    loadPrinters();
    return () => { isMounted.current = false; };
  }, []);

  const loadPrinters = useCallback(async () => {
    try {
      const list = await printerService.getAllPrinters();
      // Hydrate connectionType from AsyncStorage for each printer
      const hydrated = await Promise.all(
        (list ?? []).map(async p => ({
          ...p,
          connectionType: await AsyncStorageHelper.getPrinterConnectionType(p.id),
        })),
      );
      if (isMounted.current) setPrinters(hydrated);
    } catch {
      toast.show({ message: 'Failed to load printers', type: 'error' });
    } finally {
      if (isMounted.current) { setLoading(false); setRefreshing(false); }
    }
  }, []);

  const resetForm = () => {
    setConnectionType('wifi');
    setIpAddress('');
    setPort('9100');
    setName('');
    setFormActive(true);
    setEditingId(null);
  };

  const validate = () => {
    if (connectionType === 'wifi') {
      if (!ipAddress.trim()) {
        toast.show({ message: 'Enter printer IP address', type: 'warning' }); return false;
      }
      if (!isValidIP(ipAddress.trim())) {
        toast.show({ message: 'Invalid IP address (e.g. 192.168.1.100)', type: 'warning' }); return false;
      }
      const portNum = parseInt(port);
      if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
        toast.show({ message: 'Invalid port (1–65535)', type: 'warning' }); return false;
      }
    } else {
      if (!ipAddress.trim()) {
        toast.show({ message: 'Select a Bluetooth device', type: 'warning' }); return false;
      }
      if (!isValidMAC(ipAddress.trim())) {
        toast.show({ message: 'Invalid Bluetooth MAC address', type: 'warning' }); return false;
      }
    }
    return true;
  };

  const handleSave = async () => {
    if (!validate() || saving) return;
    setSaving(true);
    try {
      const payload = {
        ipAddress: ipAddress.trim(),
        port:      connectionType === 'wifi' ? parseInt(port) : 0,
        name:      name.trim() || ipAddress.trim(),
        active:    formActive,
      };
      let savedId: number;
      if (editingId) {
        const updated = await printerService.updatePrinterSetting(editingId, payload);
        savedId = updated.id;
        toast.show({ message: 'Printer updated', type: 'success' });
      } else {
        const created = await printerService.createPrinterSetting(payload, parseInt(operCode) || 0);
        savedId = created.id;
        toast.show({ message: 'Printer added', type: 'success' });
      }
      // Save connectionType locally
      await AsyncStorageHelper.setPrinterConnectionType(savedId, connectionType);
      resetForm();
      await loadPrinters();
    } catch (e: any) {
      toast.show({ message: e?.message ?? 'Failed to save', type: 'error' });
    } finally {
      if (isMounted.current) setSaving(false);
    }
  };

  const handleToggleActive = async (printer: Printer) => {
    try {
      await printerService.updatePrinterSetting(printer.id, {
        ipAddress: printer.ipAddress,
        port:      printer.port,
        name:      printer.name,
        active:    !printer.active,
      });
      toast.show({
        message: printer.active ? 'Printer deactivated' : `"${printer.name}" set as active`,
        type:    'success',
      });
      await loadPrinters();
    } catch (e: any) {
      toast.show({ message: e?.message ?? 'Failed to update', type: 'error' });
    }
  };

  const handleDelete = (printer: Printer) => {
    Alert.alert('Delete Printer', `Delete "${printer.name || printer.ipAddress}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await printerService.deletePrinterSetting(printer.id);
            await AsyncStorageHelper.removePrinterConnectionType(printer.id);
            toast.show({ message: 'Printer deleted', type: 'success' });
            await loadPrinters();
          } catch (e: any) {
            toast.show({ message: e?.message ?? 'Failed to delete', type: 'error' });
          }
        },
      },
    ]);
  };

  const handleTest = async (printer: Printer) => {
    setTesting(printer.id);
    try {
      const isBt = printer.connectionType === 'bluetooth';
      const result = isBt
        ? await checkBluetoothConnection(printer.ipAddress)
        : await checkPrinterConnection(printer);
      if (result.connected) {
        Alert.alert('✅ Connected', `${printer.name || printer.ipAddress} is online.`);
      } else {
        Alert.alert('❌ Offline', `${printer.ipAddress}\n${result.error ?? 'Cannot connect'}`);
      }
    } finally {
      if (isMounted.current) setTesting(null);
    }
  };

  const handleTestPrint = async (printer: Printer) => {
    setTesting(printer.id);
    try {
      console.log('[TestPrint] Starting test print on', printer.ipAddress);

      // Simple ESC/POS text-only test — no raster image
      const ESC = 0x1B;
      const GS  = 0x1D;
      const LF  = 0x0A;

      const toBytes = (str: string): number[] =>
        str.split('').map(c => c.charCodeAt(0) & 0xFF);

      const bytes: number[] = [
        // Init printer
        ESC, 0x40,
        // Center align
        ESC, 0x61, 0x01,
        // Bold ON
        ESC, 0x45, 0x01,
        ...toBytes('*** TEST PRINT ***\n'),
        // Bold OFF
        ESC, 0x45, 0x00,
        ...toBytes('Printer: ' + printer.name + '\n'),
        ...toBytes('MAC: ' + printer.ipAddress + '\n'),
        ...toBytes('BT SPP Connected OK\n'),
        LF, LF, LF,
        // Cut
        GS, 0x56, 0x41, 0x03,
      ];

      console.log('[TestPrint] Bytes size:', bytes.length);

      if (printer.connectionType === 'bluetooth') {
        const { Buffer } = require('buffer');
        await printEscPosBufferBluetooth(printer.ipAddress, Buffer.from(bytes));
        Alert.alert('Test Print Sent', 'Check if anything printed.');
      } else {
        // WiFi test print
        const net = require('react-native-tcp-socket');
        const latin1 = bytes.map((b: number) => String.fromCharCode(b)).join('');
        const client = net.createConnection({ host: printer.ipAddress, port: printer.port }, () => {
          console.log('[TestPrint] WiFi connected');
          client.write(latin1);
          setTimeout(() => client.destroy(), 2000);
        });
        client.on('error', (e: any) => console.error('[TestPrint] WiFi error:', e?.message));
        Alert.alert('Test Print Sent', 'Check if anything printed on the WiFi printer.');
      }
    } catch (e: any) {
      console.error('[TestPrint] ERROR:', e?.message, e);
      Alert.alert('Test Print Failed', e?.message ?? 'Unknown error');
    } finally {
      if (isMounted.current) setTesting(null);
    }
  };

  const handleEdit = (printer: Printer) => {
    setEditingId(printer.id);
    setConnectionType(printer.connectionType ?? 'wifi');
    setIpAddress(printer.ipAddress);
    setPort(String(printer.port || 9100));
    setName(printer.name ?? '');
    setFormActive(printer.active === true);
  };

  // ── Bluetooth device scanner ──────────────────────────────────────
  const handleOpenBtPicker = async () => {
    console.log('[BT Scan] Starting Bluetooth scan...');

    // ── Step 1: Request Android runtime permissions ──────────────────
    if (Platform.OS === 'android') {
      try {
        const perms = Platform.Version >= 31
          ? [
              PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
              PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            ]
          : [
              PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            ];

        console.log('[BT Scan] Requesting permissions:', perms);
        const results = await PermissionsAndroid.requestMultiple(perms as any);
        console.log('[BT Scan] Permission results:', JSON.stringify(results));
        console.log('[BT Scan] Android version:', Platform.Version);

        const neverAsk = Object.values(results).some(
          r => r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
        );
        const allGranted = Object.values(results).every(
          r => r === PermissionsAndroid.RESULTS.GRANTED,
        );

        if (neverAsk || !allGranted) {
          Alert.alert(
            'Bluetooth Permission Blocked',
            'Bluetooth permissions were denied.\n\nGo to:\nApp Settings → Permissions → Nearby devices → Allow',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open App Settings', onPress: () => Linking.openSettings() },
            ],
          );
          return;
        }
      } catch (permErr: any) {
        console.warn('[BT Scan] Permission request error:', permErr?.message);
      }
    }

    // ── Step 2: Check BT enabled ─────────────────────────────────────
    console.log('[BT Scan] Checking if Bluetooth is enabled...');
    const enabled = await isBluetoothEnabled();
    console.log('[BT Scan] isBluetoothEnabled:', enabled);

    if (!enabled) {
      Alert.alert(
        'Bluetooth is Off',
        'Please turn on Bluetooth to scan for paired devices.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Bluetooth Settings',
            onPress: () => Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS'),
          },
        ],
      );
      return;
    }

    // ── Step 3: Fetch paired devices ─────────────────────────────────
    setScanningBt(true);
    setShowBtPicker(true);
    try {
      console.log('[BT Scan] Fetching bonded/paired devices...');
      const devices = await getPairedDevices();
      console.log('[BT Scan] Paired devices raw:', JSON.stringify(devices, null, 2));
      console.log('[BT Scan] Device count:', devices?.length ?? 0);
      devices?.forEach((d, i) => console.log(`[BT Scan] Device[${i}] name=${d.name} address=${d.address}`));
      if (isMounted.current) setBtDevices(devices ?? []);
    } catch (e: any) {
      console.error('[BT Scan] ERROR:', e?.message, e);
      toast.show({ message: e?.message ?? 'Failed to scan Bluetooth devices', type: 'error' });
      setShowBtPicker(false);
    } finally {
      if (isMounted.current) setScanningBt(false);
    }
  };

  const handleSelectBtDevice = (device: BluetoothDevice) => {
    setIpAddress(device.address);
    setName(name || device.name || device.address);
    setShowBtPicker(false);
  };

  // ── Render printer card ───────────────────────────────────────────
  const renderItem = ({ item }: { item: Printer }) => {
    const isActive = item.active === true;
    const isBt     = item.connectionType === 'bluetooth';
    return (
      <View style={[styles.printerCard, isActive && styles.activeCard]}>
        <View style={styles.printerInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.printerName}>{item.name || item.ipAddress}</Text>
            {isActive && (
              <View style={styles.activeBadge}>
                <View style={styles.activeDot} />
                <Text style={styles.activeBadgeText}>ACTIVE</Text>
              </View>
            )}
            <View style={[styles.connBadge, isBt ? styles.connBadgeBt : styles.connBadgeWifi]}>
              <Text style={styles.connBadgeTxt}>{isBt ? '🔵 BT' : '📶 WiFi'}</Text>
            </View>
          </View>
          <Text style={styles.printerMeta}>
            {isBt ? `MAC: ${item.ipAddress}` : `${item.ipAddress} · Port ${item.port}`}
          </Text>
          {item.lastUsed && (
            <Text style={styles.printerMeta}>
              Last used: {new Date(item.lastUsed).toLocaleString('en-IN')}
            </Text>
          )}
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.btn, isActive ? styles.btnDeactivate : styles.btnSet]}
            onPress={() => handleToggleActive(item)}
          >
            <Text style={styles.btnTxt}>{isActive ? '●' : '✓'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.btnTest]}
            onPress={() => handleTest(item)}
            disabled={testing === item.id}
          >
            {testing === item.id
              ? <ActivityIndicator size="small" color={Colors.white} />
              : <Text style={styles.btnTxt}>📡</Text>}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.btnTestPrint]}
            onPress={() => handleTestPrint(item)}
            disabled={testing === item.id}
          >
            <Text style={styles.btnTxt}>🖨</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.btnEdit]} onPress={() => handleEdit(item)}>
            <Text style={styles.btnTxt}>✎</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.btnDel]} onPress={() => handleDelete(item)}>
            <Text style={styles.btnTxt}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Colors.primary} /></View>;
  }

  return (
    <View style={styles.root}>
      <Header title="Printer Settings" showMenu onMenu={() => (navigation as any).openDrawer()} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); loadPrinters(); }}
            colors={[Colors.primary]}
          />
        }
      >
        {/* ── Form ── */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>{editingId ? 'EDIT PRINTER' : 'ADD PRINTER'}</Text>

          {/* Connection type toggle */}
          <Text style={styles.fieldLabel}>Connection Type</Text>
          <View style={styles.connTypeRow}>
            <TouchableOpacity
              style={[styles.connTypeBtn, connectionType === 'wifi' && styles.connTypeBtnActive]}
              onPress={() => { setConnectionType('wifi'); setIpAddress(''); setPort('9100'); }}
            >
              <Text style={[styles.connTypeTxt, connectionType === 'wifi' && styles.connTypeTxtActive]}>
                📶 Wi-Fi
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.connTypeBtn, connectionType === 'bluetooth' && styles.connTypeBtnActive]}
              onPress={() => { setConnectionType('bluetooth'); setIpAddress(''); setPort('0'); }}
            >
              <Text style={[styles.connTypeTxt, connectionType === 'bluetooth' && styles.connTypeTxtActive]}>
                🔵 Bluetooth
              </Text>
            </TouchableOpacity>
          </View>

          {/* Printer Name */}
          <Text style={styles.fieldLabel}>Printer Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Counter Printer"
            placeholderTextColor={Colors.textDisabled}
            autoCapitalize="words"
          />

          {/* WiFi fields */}
          {connectionType === 'wifi' ? (
            <>
              <Text style={styles.fieldLabel}>IP Address <Text style={styles.req}>*</Text></Text>
              <TextInput
                style={styles.input}
                value={ipAddress}
                onChangeText={setIpAddress}
                placeholder="192.168.1.100"
                placeholderTextColor={Colors.textDisabled}
                keyboardType="numeric"
                autoCapitalize="none"
              />
              <Text style={styles.fieldLabel}>Port <Text style={styles.req}>*</Text></Text>
              <TextInput
                style={styles.input}
                value={port}
                onChangeText={setPort}
                placeholder="9100"
                placeholderTextColor={Colors.textDisabled}
                keyboardType="numeric"
              />
            </>
          ) : (
            <>
              <Text style={styles.fieldLabel}>Bluetooth Device <Text style={styles.req}>*</Text></Text>
              <View style={styles.btRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={ipAddress}
                  onChangeText={setIpAddress}
                  placeholder="AA:BB:CC:DD:EE:FF"
                  placeholderTextColor={Colors.textDisabled}
                  autoCapitalize="characters"
                />
                <TouchableOpacity style={styles.btScanBtn} onPress={handleOpenBtPicker}>
                  <Text style={styles.btScanTxt}>Scan</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.hint}>Tap Scan to pick a paired Bluetooth device.</Text>
            </>
          )}

          {/* Active toggle */}
          <TouchableOpacity
            style={styles.toggleRow}
            onPress={() => setFormActive(v => !v)}
            activeOpacity={0.7}
          >
            <Text style={styles.fieldLabel}>Status</Text>
            <View style={[styles.toggleTrack, formActive && styles.toggleTrackOn]}>
              <View style={[styles.toggleThumb, formActive && styles.toggleThumbOn]} />
            </View>
            <Text style={[styles.toggleLabel, { color: formActive ? Colors.success : Colors.textSecondary }]}>
              {formActive ? 'Active' : 'Inactive'}
            </Text>
          </TouchableOpacity>

          <View style={styles.formBtns}>
            {editingId && (
              <TouchableOpacity style={styles.cancelBtn} onPress={resetForm}>
                <Text style={styles.cancelBtnTxt}>Cancel</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.saveBtnDisabled, { flex: 1 }]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving
                ? <ActivityIndicator color={Colors.white} />
                : <Text style={styles.saveBtnTxt}>{editingId ? '💾 Update' : '+ Add Printer'}</Text>}
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Printer list ── */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>YOUR PRINTERS ({printers.length})</Text>
          {printers.length === 0
            ? <Text style={styles.emptyTxt}>No printers yet. Add one above.</Text>
            : <FlatList
                data={printers}
                keyExtractor={item => String(item.id)}
                renderItem={renderItem}
                scrollEnabled={false}
              />}
        </View>
      </ScrollView>

      {/* ── Bluetooth device picker modal ── */}
      <Modal visible={showBtPicker} transparent animationType="slide" onRequestClose={() => setShowBtPicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Paired Bluetooth Devices</Text>
              <TouchableOpacity onPress={() => setShowBtPicker(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            {scanningBt ? (
              <View style={styles.centered}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.hint}>Scanning for devices…</Text>
              </View>
            ) : btDevices.length === 0 ? (
              <Text style={styles.emptyTxt}>
                No paired devices found.{'\n'}Pair your printer in Android Bluetooth settings first.
              </Text>
            ) : (
              <FlatList
                data={btDevices}
                keyExtractor={d => d.address}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.btDeviceRow} onPress={() => handleSelectBtDevice(item)}>
                    <Text style={styles.btDeviceName}>{item.name || 'Unknown Device'}</Text>
                    <Text style={styles.btDeviceMac}>{item.address}</Text>
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root:          { flex: 1, backgroundColor: Colors.background },
  scroll:        { flex: 1 },
  scrollContent: { padding: Spacing.lg },
  centered:      { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },

  card: {
    backgroundColor: Colors.white, borderRadius: Radius.lg,
    padding: Spacing.lg, marginBottom: Spacing.lg, ...Shadow.sm,
  },
  sectionLabel: {
    fontSize: Typography.fontSizeXS, fontWeight: Typography.fontWeightBold,
    color: Colors.textSecondary, letterSpacing: 0.8, marginBottom: Spacing.md,
  },
  fieldLabel: {
    fontSize: Typography.fontSizeSM, fontWeight: Typography.fontWeightSemiBold,
    color: Colors.textPrimary, marginBottom: 4, marginTop: Spacing.sm,
  },
  req:  { color: Colors.error },
  hint: { fontSize: Typography.fontSizeXS, color: Colors.textSecondary, marginTop: 4, marginBottom: Spacing.sm },
  input: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    fontSize: Typography.fontSizeMD, color: Colors.textPrimary,
    backgroundColor: Colors.white, minHeight: 44, marginBottom: Spacing.sm,
  },

  // Connection type toggle
  connTypeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  connTypeBtn: {
    flex: 1, paddingVertical: Spacing.sm, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center',
  },
  connTypeBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryBg },
  connTypeTxt:       { fontSize: Typography.fontSizeSM, color: Colors.textSecondary, fontWeight: '600' },
  connTypeTxtActive: { color: Colors.primary },

  // BT row
  btRow:     { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.xs },
  btScanBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, minHeight: 44, justifyContent: 'center',
  },
  btScanTxt: { color: Colors.white, fontWeight: Typography.fontWeightBold, fontSize: Typography.fontSizeSM },

  // Active toggle
  toggleRow:    { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, marginTop: 4 },
  toggleTrack:  { width: 44, height: 24, borderRadius: 12, backgroundColor: Colors.border, justifyContent: 'center', padding: 2 },
  toggleTrackOn:{ backgroundColor: Colors.success },
  toggleThumb:  { width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.white, alignSelf: 'flex-start' },
  toggleThumbOn:{ alignSelf: 'flex-end' },
  toggleLabel:  { fontSize: Typography.fontSizeSM, fontWeight: Typography.fontWeightSemiBold },

  formBtns:     { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  cancelBtn:    { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, alignItems: 'center' },
  cancelBtnTxt: { color: Colors.textSecondary, fontWeight: Typography.fontWeightSemiBold },
  saveBtn:      { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center', ...Shadow.sm },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnTxt:   { color: Colors.white, fontWeight: Typography.fontWeightBold, fontSize: Typography.fontSizeMD },
  emptyTxt:     { textAlign: 'center', color: Colors.textSecondary, paddingVertical: Spacing.lg, lineHeight: 22 },

  // Printer card
  printerCard:  { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.background, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm, borderWidth: 1, borderColor: Colors.border },
  activeCard:   { borderColor: Colors.primary, backgroundColor: Colors.primaryBg },
  printerInfo:  { flex: 1 },
  nameRow:      { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  printerName:  { fontSize: Typography.fontSizeMD, fontWeight: Typography.fontWeightBold, color: Colors.textPrimary },
  printerMeta:  { fontSize: Typography.fontSizeSM, color: Colors.textSecondary, marginTop: 2 },

  activeBadge:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  activeDot:       { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.white },
  activeBadgeText: { color: Colors.white, fontSize: 10, fontWeight: Typography.fontWeightBold },

  connBadge:     { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  connBadgeWifi: { backgroundColor: '#e0f2fe' },
  connBadgeBt:   { backgroundColor: '#ede9fe' },
  connBadgeTxt:  { fontSize: 10, fontWeight: '700' },

  actions:       { flexDirection: 'row', gap: Spacing.xs },
  btn:           { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  btnTxt:        { color: Colors.white, fontSize: 14, fontWeight: '700' },
  btnSet:        { backgroundColor: Colors.success },
  btnDeactivate: { backgroundColor: Colors.textSecondary },
  btnTest:       { backgroundColor: Colors.info },
  btnTestPrint:  { backgroundColor: '#7c3aed' },
  btnEdit:       { backgroundColor: Colors.warning },
  btnDel:        { backgroundColor: Colors.error },

  // BT modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet:   { backgroundColor: Colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.lg, maxHeight: '70%' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.lg },
  modalTitle:   { fontSize: Typography.fontSizeLG, fontWeight: Typography.fontWeightBold, color: Colors.textPrimary },
  modalClose:   { fontSize: 18, color: Colors.textSecondary, padding: 4 },
  btDeviceRow:  { paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  btDeviceName: { fontSize: Typography.fontSizeMD, fontWeight: Typography.fontWeightSemiBold, color: Colors.textPrimary },
  btDeviceMac:  { fontSize: Typography.fontSizeSM, color: Colors.textSecondary, marginTop: 2 },
});

export default PrinterSettingsScreen;
