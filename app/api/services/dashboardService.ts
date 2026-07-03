import { callApi } from '../apiClient';
import { DASHBOARD } from '../endpoints';
import type { DashboardResponse } from '../../types/Dashboard';

export const fetchDashboard = (fromDate: string, toDate: string) =>
  callApi<never, DashboardResponse>({
    method: 'get',
    url:    DASHBOARD.GET(fromDate, toDate),
  });
