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

/** Node-wise breakdown: group by nodeName, sum Sales/Returns/Cancels */
export interface NodeBreakdownRow {
  nodeName: string;
  sales:    number;
  returns:  number;
  cancels:  number;
  net:      number;
}

export const getNodeBreakdown = (items: SalesCollectionItem[]): NodeBreakdownRow[] => {
  const map = new Map<string, NodeBreakdownRow>();
  for (const i of items) {
    const key = i.nodeName ?? 'Unknown';
    if (!map.has(key)) map.set(key, { nodeName: key, sales: 0, returns: 0, cancels: 0, net: 0 });
    const row = map.get(key)!;
    if (i.type === 'Sales Amount')        row.sales   += i.amount;
    else if (i.type === 'Sales Return Amount') row.returns += i.amount;
    else if (i.type === 'Cancel Amount')  row.cancels += i.amount;
  }
  for (const row of map.values()) row.net = row.sales - row.returns - row.cancels;
  return Array.from(map.values());
};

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
