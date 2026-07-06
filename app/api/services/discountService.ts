import { callApi } from '../apiClient';
import { DISCOUNT } from '../endpoints';

export interface DiscountRow {
  DISCCODE:       number;
  DISCTYPE:       string;
  DISCCALCTYPE:   string;
  DISCPER:        number;
  DISCOUNT:       number;
  PRODUCTCODE:    number;
  SUBPRODUCTCODE: number;
  PRIVILEGEID:    string;
  ACTIVE:         string;
  DISCOUNTPER:    number;
  FLATDISCOUNT:   number;
  FROMDATE:       string | null;
  TODATE:         string | null;
}

export interface DiscountResponse {
  discounts:      DiscountRow[];
  totalCount:     number;
  page:           number;
  size:           number;
  maxNextDiscId?: number | null;
}

export const fetchDiscountByProduct = (productCode: number) =>
  callApi<never, DiscountResponse>({
    method: 'get',
    url:    DISCOUNT.SEARCH(productCode),
  });

// Mirror of web resolveDiscount — picks the active row and returns discPer
export const resolveDiscount = (discounts: DiscountRow[]): number => {
  const today = new Date().toISOString().split('T')[0];
  const active = discounts.find(d => {
    if (d.ACTIVE !== 'Y') return false;
    if (d.FROMDATE && d.FROMDATE > today) return false;
    if (d.TODATE   && d.TODATE   < today) return false;
    return true;
  });
  if (!active) return 0;
  if (active.DISCOUNTPER > 0) return active.DISCOUNTPER;
  return active.FLATDISCOUNT ?? 0;   // caller checks if it's % or flat
};
