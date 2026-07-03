// ── Dashboard API types ───────────────────────────────────────────────────────

export interface DashboardEstimates {
  estimateAmount:      number;
  purchaseAmount:      number;
  salesReturnAmount:   number;
  totalDiscount:       number;
  totalTax:            number;
}

export interface DashboardMasterSummary {
  activeProducts:    number;
  activeSubProducts: number;
  employees:         number;
  nonTaggedPieces:   number;
  operators:         number;
  taggedPieces:      number;
  taggedValue:       number;
  totalBills:        number;
  uniqueCustomers:   number;
  vendors:           number;
}

export interface SalesCollectionItem {
  amount:    number;
  dispOrder: number;
  ipId:      string;
  nodeName:  string | null;
  ord:       number;
  type:      string;
}

export interface DashboardPeriod {
  fromDate: string;
  toDate:   string;
}

export interface DashboardResponse {
  billCount:       number;
  estimates:       DashboardEstimates;
  masterSummary:   DashboardMasterSummary;
  period:          DashboardPeriod;
  salesCollection: SalesCollectionItem[];
}

// ── Derived helpers ───────────────────────────────────────────────────────────

/** Sum salesCollection items by type name */
export const sumByType = (items: SalesCollectionItem[], type: string): number =>
  items.filter(i => i.type === type).reduce((acc, i) => acc + i.amount, 0);

/** Group salesCollection ord=4 payment rows and sum per type */
export const getPaymentSummary = (
  items: SalesCollectionItem[],
): Array<{ type: string; amount: number }> => {
  const payments = items.filter(i => i.ord === 4);
  const map = new Map<string, number>();
  for (const p of payments) {
    map.set(p.type, (map.get(p.type) ?? 0) + p.amount);
  }
  return Array.from(map.entries())
    .map(([type, amount]) => ({ type, amount }))
    .filter(p => p.amount > 0)
    .sort((a, b) => b.amount - a.amount);
};
