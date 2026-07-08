import {
  getAllPrinters,
  getActivePrinters,
  getPrinterById,
  createPrinterSetting,
  updatePrinterSetting,
  markPrinterUsed,
  deletePrinterSetting,
} from '../services/printerService';

export type { Printer, PrinterPayload, ConnectionType } from '../services/printerService';

export const usePrinterService = () => ({
  getAllPrinters,
  getActivePrinters,
  getPrinterById,
  createPrinterSetting,
  updatePrinterSetting,
  markPrinterUsed,
  deletePrinterSetting,
});
