import { callApi } from '../apiClient';
import { PRINTER } from '../endpoints';

// ─── Types (mirror backend PrinterConfig entity) ──────────────────────────────

export type ConnectionType = 'wifi' | 'bluetooth';

export interface Printer {
  id:              number;
  ipAddress:       string;   // WiFi: IP address | Bluetooth: MAC address (AA:BB:CC:DD:EE:FF)
  port:            number;   // WiFi: TCP port (9100) | Bluetooth: ignored
  name:            string;
  active:          boolean;
  createdBy?:      number;
  createdAt?:      string;
  lastModified?:   string;
  lastUsed?:       string;
  // Frontend-only field — stored in AsyncStorage, not in backend
  connectionType?: ConnectionType;
}

export interface PrinterPayload {
  ipAddress: string;
  port:      number;
  name:      string;
  active?:   boolean;
}

// Backend wraps every response: { success, message, data: T }
interface WrappedResponse<T> {
  success: boolean;
  message: string;
  data:    T;
}

const unwrap = <T>(res: WrappedResponse<T>): T => res?.data ?? (res as unknown as T);

// ── GET /printer-config ───────────────────────────────────────────────
export const getAllPrinters = () =>
  callApi<never, WrappedResponse<Printer[]>>({ method: 'get', url: PRINTER.ALL })
    .then(unwrap);

// ── GET /printer-config/active ────────────────────────────────────────
export const getActivePrinters = () =>
  callApi<never, WrappedResponse<Printer[]>>({ method: 'get', url: PRINTER.ACTIVE })
    .then(unwrap);

// ── GET /printer-config/{id} ──────────────────────────────────────────
export const getPrinterById = (id: number) =>
  callApi<never, WrappedResponse<Printer>>({ method: 'get', url: PRINTER.BY_ID(id) })
    .then(unwrap);

// ── POST /printer-config ──────────────────────────────────────────────
export const createPrinterSetting = (data: PrinterPayload, createdBy: number) =>
  callApi<PrinterPayload, WrappedResponse<Printer>>({
    method:  'post',
    url:     PRINTER.CREATE,
    data,
    headers: { CREATEDBY: String(createdBy) },
  }).then(unwrap);

// ── PUT /printer-config/{id} ──────────────────────────────────────────
export const updatePrinterSetting = (id: number, data: PrinterPayload) =>
  callApi<PrinterPayload, WrappedResponse<Printer>>({ method: 'put', url: PRINTER.UPDATE(id), data })
    .then(unwrap);

// ── PUT /printer-config/{id}/mark-used ───────────────────────────────
export const markPrinterUsed = (id: number) =>
  callApi<never, WrappedResponse<Printer>>({ method: 'put', url: PRINTER.MARK_USED(id) })
    .then(unwrap);

// ── DELETE /printer-config/{id} ──────────────────────────────────────
export const deletePrinterSetting = (id: number) =>
  callApi<never, WrappedResponse<void>>({ method: 'delete', url: PRINTER.DELETE(id) })
    .then(unwrap);
