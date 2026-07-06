import { callApi }                   from '../apiClient';
import { ESTIMATE, PRODUCT }          from '../endpoints';
import type { EstimationItem }        from '../../types/estimation';

// ─── Last bills response ──────────────────────────────────────────────────────

export interface LastBills {
  EstLastBill:         number;
  InvoiceLastBill:     number;
  SalesLastBill:       number;
  SalesReturnLastBill: number;
  PurchaseLastBill:    number;
}

// ─── Duplicate-print row (one row per item) ───────────────────────────────────

export interface DuplicatePrintRow {
  productName?:    string;
  subProductName?: string;
  pieces?:         number;
  weight?:         number;
  rate?:           number;
  discPer?:        number;
  discount?:       number;
  amount?:         number;
  totalAmount?:    number;
  taxAmount?:      number;
  taxPer?:         number;
  tagNo?:          string;
  orionBarcode?:   string;
  productCode?:    number;
  subProductCode?: number;
  saleManCode?:    string;
  customername?:   string;
  mobileNo?:       string;
  empname?:        string;
}

// ─── API calls ────────────────────────────────────────────────────────────────

export const fetchLastBills = () =>
  callApi<never, LastBills>({ method: 'get', url: PRODUCT.LAST_BILLS });

export const fetchDuplicatePrintRows = (estNo: number, estDate: string) =>
  callApi<never, DuplicatePrintRow[]>({
    method: 'get',
    url:    ESTIMATE.DUPLICATE_PRINT(estNo, estDate),
  });

// ─── Map API rows → EstimationItem[] ─────────────────────────────────────────

export const mapRowsToItems = (rows: DuplicatePrintRow[]): EstimationItem[] =>
  rows.map((d, idx) => ({
    sno:            idx + 1,
    tagNo:          d.tagNo          || d.orionBarcode   || '',
    productName:    d.productName    || '',
    subProductName: d.subProductName || '',
    qty:            d.pieces         ?? 1,
    uom:            '',
    rate:           d.rate           ?? 0,
    weight:         d.weight         ?? 0,
    discPer:        d.discPer        ?? 0,
    discount:       d.discount       ?? 0,
    amount:         d.amount         ?? 0,
    gst:            d.taxAmount      ?? 0,
    total:          d.totalAmount    ?? 0,
    TAXPER:         d.taxPer         ?? 0,
    CGSTPER:        0, CGSTAMOUNT:    0,
    SGSTPER:        0, SGSTAMOUNT:    0,
    IGSTPER:        0, IGSTAMOUNT:    0,
    PRODUCTCODE:    d.productCode    ?? 0,
    SUBPRODUCTCODE: d.subProductCode ?? 0,
    ORIONBARCODE:   d.orionBarcode   || '',
    MRP:            0,
    HSNCODE:        '',
    HSNTAXCODE:     0,
    SALEMANCODE:    d.saleManCode    || '',
    UNIQUEKEY:      '',
    CGSTTAXCODE:    0,
    SGSTTAXCODE:    0,
    IGSTTAXCODE:    0,
    BRANDCODE:      0,
    SIZECODE:       0,
  }));
