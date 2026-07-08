import { useState, useEffect, useCallback, useRef } from 'react';
import type { RefObject }                            from 'react';
import { Alert }                                     from 'react-native';
import { AsyncStorageHelper }                        from '../../utils/AsyncStorageHelper';
import type { Printer }                              from './usePrinter';
import { usePrinterService }                         from './usePrinter';
import {
  checkPrinterConnection,
  buildReceiptContent,
  printEstimation,
  buildFullPrintCommand,
  printEscPosBuffer,
} from '../../utils/EstimationPrinterService';
import {
  printEscPosBufferBluetooth,
  checkBluetoothConnection,
} from '../../utils/BluetoothPrinterService';
import type { ImageBitmapProcessorHandle }           from '../../utils/ImageBitmapProcessor';
import type { EstimationItem }                       from '../../types/estimation';
import type { CustomerInfo }                         from '../../types/customer';

// ─── Print params ─────────────────────────────────────────────────────────────

export interface PrintParams {
  estNo:        string;
  billDate:     string;
  billTime:     string;
  items:        EstimationItem[];
  customerInfo?: CustomerInfo | null;
  salesman?:    string;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export const useEstimationPrint = (
  processorRef?: RefObject<ImageBitmapProcessorHandle | null>,
) => {
  const [activePrinter,  setActivePrinter]  = useState<Printer | null>(null);
  const [printing,       setPrinting]       = useState(false);
  const [loadingPrinter, setLoadingPrinter] = useState(true);
  const isMounted      = useRef(true);
  const printerService = usePrinterService();

  // ── Load active printer + its stored connectionType ──────────────
  const loadActivePrinter = useCallback(async () => {
    try {
      setLoadingPrinter(true);
      const all    = await printerService.getAllPrinters();
      const active = Array.isArray(all) ? (all.find(p => p.active === true) ?? null) : null;

      if (active) {
        // Hydrate connectionType from local AsyncStorage
        const connType = await AsyncStorageHelper.getPrinterConnectionType(active.id);
        active.connectionType = connType;
      }

      if (isMounted.current) setActivePrinter(active);
    } catch (e) {
      console.warn('[useEstimationPrint] loadActivePrinter error:', e);
    } finally {
      if (isMounted.current) setLoadingPrinter(false);
    }
  }, []);

  useEffect(() => {
    isMounted.current = true;
    loadActivePrinter();
    return () => { isMounted.current = false; };
  }, []);

  // ── Build ESC/POS buffer ─────────────────────────────────────────
  const buildPrintBuffer = useCallback(async (params: PrintParams) => {
    if (processorRef?.current) {
      const result = await processorRef.current.process(
        {
          estNo:        params.estNo,
          billDate:     params.billDate,
          billTime:     params.billTime,
          items:        params.items,
          customerInfo: params.customerInfo ?? null,
          salesman:     params.salesman     ?? '',
        },
        576,
      );
      return buildFullPrintCommand(result.data, result.widthBytes, result.heightLines, params.estNo);
    }
    return null; // fall back to text
  }, [processorRef]);

  // ── Core send ────────────────────────────────────────────────────
  const doPrint = useCallback(async (params: PrintParams, printer: Printer) => {
    const isBluetooth = printer.connectionType === 'bluetooth';

    if (processorRef?.current) {
      const cmd = await buildPrintBuffer(params);
      if (!cmd) throw new Error('Failed to build print command');

      if (isBluetooth) {
        await printEscPosBufferBluetooth(printer.ipAddress, cmd);  // ipAddress = MAC
      } else {
        await printEscPosBuffer(printer, cmd);
      }
    } else {
      // Legacy text fallback (WiFi only)
      const content = buildReceiptContent(params);
      await printEstimation(printer, content);
    }
  }, [processorRef, buildPrintBuffer]);

  // ── Connection check (WiFi or BT) ────────────────────────────────
  const checkConnection = useCallback(async (printer: Printer) => {
    if (printer.connectionType === 'bluetooth') {
      return checkBluetoothConnection(printer.ipAddress);
    }
    return checkPrinterConnection(printer);
  }, []);

  // ── Execute print ────────────────────────────────────────────────
  const executePrint = useCallback(async (params: PrintParams) => {
    if (printing) return;

    if (!activePrinter) {
      Alert.alert('No Printer', 'No active printer configured. Go to Printer Settings to add one.');
      return;
    }

    const isBluetooth = activePrinter.connectionType === 'bluetooth';
    setPrinting(true);

    try {
      const status = await checkConnection(activePrinter);
      if (!status.connected) {
        Alert.alert(
          'Printer Offline',
          isBluetooth
            ? `Cannot connect to Bluetooth printer "${activePrinter.name}" (${activePrinter.ipAddress}).\n\n${status.error ?? 'Make sure printer is ON and paired.'}`
            : `Cannot reach "${activePrinter.name}" (${activePrinter.ipAddress}) on port ${activePrinter.port}.\n\n${status.error ?? 'Network unreachable'}\n\nCheck: printer is ON and on Wi-Fi.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Retry',
              onPress: async () => {
                if (!isMounted.current) return;
                setPrinting(true);
                try {
                  const retry = await checkConnection(activePrinter);
                  if (!retry.connected) {
                    Alert.alert('Still Offline', retry.error ?? 'Cannot connect');
                    return;
                  }
                  await doPrint(params, activePrinter);
                } catch (e2: any) {
                  Alert.alert('Print Error', e2?.message ?? 'Failed to print');
                } finally {
                  if (isMounted.current) setPrinting(false);
                }
              },
            },
          ],
        );
        return;
      }

      await doPrint(params, activePrinter);
    } catch (e: any) {
      Alert.alert('Print Error', e?.message ?? 'Failed to print');
    } finally {
      if (isMounted.current) setPrinting(false);
    }
  }, [activePrinter, printing, doPrint, checkConnection]);

  return {
    activePrinter,
    printing,
    loadingPrinter,
    executePrint,
    refreshPrinter: loadActivePrinter,
  };
};
