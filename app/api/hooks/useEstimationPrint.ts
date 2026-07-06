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
/**
 * @param processorRef  Optional ref to an <ImageBitmapProcessor> component.
 *                      When provided the hook renders the receipt as a canvas
 *                      image and sends ESC/POS raster bytes over TCP.
 *                      When omitted it falls back to the legacy text-based path.
 */
export const useEstimationPrint = (
  processorRef?: RefObject<ImageBitmapProcessorHandle | null>,
) => {
  const [activePrinter,  setActivePrinter]  = useState<Printer | null>(null);
  const [printing,       setPrinting]       = useState(false);
  const [loadingPrinter, setLoadingPrinter] = useState(true);
  const isMounted      = useRef(true);
  const printerService = usePrinterService();

  // ── Load active printer ──────────────────────────────────────────
  const loadActivePrinter = useCallback(async () => {
    try {
      setLoadingPrinter(true);

      const all = await printerService.getAllPrinters();
      console.log('[useEstimationPrint] getAllPrinters raw:', JSON.stringify(all));
      console.log('[useEstimationPrint] isArray:', Array.isArray(all), 'type:', typeof all);
      const active = Array.isArray(all) ? (all.find(p => p.active === true) ?? null) : null;
      console.log('[useEstimationPrint] activePrinter:', JSON.stringify(active));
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

  // ── Core send (shared by normal + retry paths) ───────────────────
  const doPrint = useCallback(async (params: PrintParams, printer: Printer) => {
    if (processorRef?.current) {
      // ── Image-based path (canvas → 1-bit → ESC/POS raster) ──────
      const result = await processorRef.current.process(
        {
          estNo:        params.estNo,
          billDate:     params.billDate,
          billTime:     params.billTime,
          items:        params.items,
          customerInfo: params.customerInfo ?? null,
          salesman:     params.salesman     ?? '',
        },
        576, // 80 mm @ 203 DPI
      );
      const cmd = buildFullPrintCommand(
        result.data, result.widthBytes, result.heightLines, params.estNo,
      );
      await printEscPosBuffer(printer, cmd);
    } else {
      // ── Legacy ESC/POS text fallback ─────────────────────────────
      const content = buildReceiptContent(params);
      await printEstimation(printer, content);
    }
  }, [processorRef]);

  // ── Execute print (entry point for screens) ──────────────────────
  const executePrint = useCallback(async (params: PrintParams) => {
    if (printing) return;

    if (!activePrinter) {
      Alert.alert(
        'No Printer',
        'No active printer configured. Go to Printer Settings to add one.',
      );
      return;
    }

    setPrinting(true);
    try {
      const status = await checkPrinterConnection(activePrinter);
      if (!status.connected) {
        Alert.alert(
          'Printer Offline',
          `Cannot reach "${activePrinter.name}" (${activePrinter.ipAddress}) on port ${activePrinter.port}.\n\n` +
          `${status.error ?? 'Network unreachable'}\n\n` +
          'Check: printer is ON, on Wi-Fi, and IP is correct.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Retry',
              onPress: async () => {
                if (!isMounted.current) return;
                setPrinting(true);
                try {
                  const retry = await checkPrinterConnection(activePrinter);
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
  }, [activePrinter, printing, doPrint]);

  return {
    activePrinter,
    printing,
    loadingPrinter,
    executePrint,
    refreshPrinter: loadActivePrinter,
  };
};
