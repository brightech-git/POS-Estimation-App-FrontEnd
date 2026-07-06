import { useState, useCallback } from 'react';
import { Alert }                  from 'react-native';
import {
  fetchLastBills,
  fetchDuplicatePrintRows,
  mapRowsToItems,
} from '../services/rePrintService';

// ─── Re-print hook ────────────────────────────────────────────────────────────
// Provides:
//   lastEstNo       – last saved estimate number from /product/last-bills
//   loadLastEst()   – refreshes lastEstNo (call on screen focus)
//   fetchParams()   – fetches /estimate/DuplicatePrint and returns print params
//   fetching        – loading state

export interface RePrintParams {
  estNo:         string;
  billDate:      string;
  billTime:      string;
  items:         ReturnType<typeof mapRowsToItems>;
  customerInfo:  { PNAME: string; MOBILE: string } | null;
  salesman:      string;
}

export const useRePrint = () => {
  const [lastEstNo, setLastEstNo] = useState<number | null>(null);
  const [fetching,  setFetching]  = useState(false);

  // ── Load last estimate number ─────────────────────────────────────
  const loadLastEst = useCallback(async () => {
    try {
      const data = await fetchLastBills();
      setLastEstNo(data?.EstLastBill ?? null);
    } catch (e) {
      console.warn('[useRePrint] loadLastEst error:', e);
    }
  }, []);

  // ── Fetch data + build print params for a given estNo ─────────────
  const fetchParams = useCallback(async (
    estNo: number,
  ): Promise<RePrintParams | null> => {
    if (!estNo || isNaN(estNo)) {
      Alert.alert('Invalid', 'Please enter a valid Estimation No.');
      return null;
    }

    setFetching(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const rows  = await fetchDuplicatePrintRows(estNo, today);

      const list = Array.isArray(rows)
        ? rows
        : (rows as any)?.data ?? (rows as any)?.content ?? [];

      if (!list.length) {
        Alert.alert('Not Found', `No estimation found for Est No: ${estNo}`);
        return null;
      }

      const items   = mapRowsToItems(list);
      const first   = list[0];
      const now     = new Date();
      const h       = now.getHours();
      const billTime = `${String(h % 12 || 12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;

      return {
        estNo:    String(estNo),
        billDate: now.toLocaleDateString('en-IN'),
        billTime,
        items,
        customerInfo: (first.customername || first.mobileNo)
          ? { PNAME: first.customername || '', MOBILE: first.mobileNo || '' }
          : null,
        salesman: first.empname || first.saleManCode || '',
      };
    } catch (e: any) {
      Alert.alert('Error', e?.message ?? 'Failed to fetch estimation data');
      return null;
    } finally {
      setFetching(false);
    }
  }, []);

  return { lastEstNo, fetching, loadLastEst, fetchParams };
};
