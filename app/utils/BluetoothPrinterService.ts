/**
 * BluetoothPrinterService
 *
 * Wraps react-native-bluetooth-classic for Classic BT (SPP profile) thermal printing.
 * Usage is identical to the TCP path — caller passes the same ESC/POS Buffer.
 *
 * Install: npm install react-native-bluetooth-classic
 * Android: BT permissions already added to app.json
 */

import { Buffer } from 'buffer';

// Lazy import — module may not be linked yet (requires native rebuild)
let RNBluetoothClassic: any = null;
try {
  RNBluetoothClassic = require('react-native-bluetooth-classic').default;
} catch (_) {
  RNBluetoothClassic = null;
}

export interface BluetoothDevice {
  address: string;
  name:    string;
  bonded?: boolean;
  [key: string]: any;
}

const MODULE_ERROR = 'Bluetooth module not available. Run: npm install react-native-bluetooth-classic  then rebuild the app (npx expo run:android).';

const requireModule = () => {
  if (!RNBluetoothClassic) throw new Error(MODULE_ERROR);
  return RNBluetoothClassic;
};

// ── Check / enable ────────────────────────────────────────────────────────────

export const isBluetoothEnabled = async (): Promise<boolean> => {
  try { return await requireModule().isBluetoothEnabled(); }
  catch (e: any) { if (e.message === MODULE_ERROR) throw e; return false; }
};

export const requestBluetoothEnable = async (): Promise<boolean> => {
  try { return await requireModule().requestBluetoothEnabled(); }
  catch (e: any) { if (e.message === MODULE_ERROR) throw e; return false; }
};

// ── Paired device list ────────────────────────────────────────────────────────

export const getPairedDevices = async (): Promise<BluetoothDevice[]> => {
  const mod = requireModule();
  const devices = await mod.getBondedDevices();
  return (devices ?? []) as BluetoothDevice[];
};

// ── Print — connect → send → disconnect ──────────────────────────────────────

// Standard SPP (Serial Port Profile) UUID — works for all ESC/POS Bluetooth printers
const SPP_UUID = '00001101-0000-1000-8000-00805F9B34FB';

export const printEscPosBufferBluetooth = async (
  macAddress: string,
  data:       Buffer,
): Promise<void> => {
  const mod = requireModule();
  let device: any = null;

  try {
    console.log('[BT Print] Connecting to', macAddress);

    // connectToDevice with no options uses the default SPP UUID.
    // Some write-only printers throw on connect because the library
    // tries to read — we catch that and still attempt the write.
    try {
      device = await mod.connectToDevice(macAddress);
    } catch (connErr: any) {
      // If already connected, getConnectedDevice may return it
      console.warn('[BT Print] connectToDevice threw, trying getConnectedDevice:', connErr?.message);
      try { device = await mod.getConnectedDevice(macAddress); } catch (_) {}
    }

    if (!device) throw new Error(`Could not connect to Bluetooth device ${macAddress}`);
    console.log('[BT Print] Connected — writing', data.length, 'bytes in chunks');

    const CHUNK_SIZE = 512;
    let offset = 0;
    let chunkIndex = 0;
    while (offset < data.length) {
      const chunk  = data.slice(offset, offset + CHUNK_SIZE);
      const latin1 = Array.from(chunk).map(b => String.fromCharCode(b)).join('');
      await device.write(latin1);
      offset += CHUNK_SIZE;
      chunkIndex++;
      console.log(`[BT Print] Chunk ${chunkIndex} sent (${Math.min(offset, data.length)}/${data.length} bytes)`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    console.log('[BT Print] All chunks sent — waiting for printer to finish');
    await new Promise(resolve => setTimeout(resolve, 2000));
  } finally {
    if (device) {
      try { await device.disconnect(); console.log('[BT Print] Disconnected'); } catch (_) {}
    }
  }
};

// ── Test BT connection ────────────────────────────────────────────────────────
// Thermal printers are write-only — they never send data back, so a full
// socket connect+read always fails with "read ret: -1".
// Instead, just confirm the device is paired and BT is on.

export const checkBluetoothConnection = async (
  macAddress: string,
): Promise<{ connected: boolean; error?: string }> => {
  try {
    const mod = requireModule();

    const enabled = await mod.isBluetoothEnabled();
    if (!enabled) return { connected: false, error: 'Bluetooth is turned off' };

    const paired: any[] = await mod.getBondedDevices();
    const found = paired?.some(
      d => d.address?.toUpperCase() === macAddress.toUpperCase(),
    );

    if (found) return { connected: true };
    return { connected: false, error: `Device ${macAddress} is not paired. Pair it in Android Bluetooth settings.` };
  } catch (e: any) {
    return { connected: false, error: e?.message ?? 'Cannot check Bluetooth' };
  }
};
