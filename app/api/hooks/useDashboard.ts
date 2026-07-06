import { useState, useCallback } from 'react';
import { fetchDashboard } from '../services/dashboardService';
import type { DashboardResponse } from '../../types/Dashboard';

interface UseDashboardResult {
  data:    DashboardResponse | null;
  loading: boolean;
  error:   string;
  fetch:   (fromDate: string, toDate: string) => Promise<void>;
}

export const useDashboard = (): UseDashboardResult => {
  const [data,    setData]    = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');

  const fetch = useCallback(async (fromDate: string, toDate: string) => {
    setLoading(true);
    setError('');
    setData(null);
    try {
      const res = await fetchDashboard(fromDate, toDate);
      setData(res);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, fetch };
};
