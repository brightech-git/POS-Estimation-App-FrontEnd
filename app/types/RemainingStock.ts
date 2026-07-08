export interface RemainingStockItem {
  [key: string]: unknown;
  ProductCode:    number;
  ProductName:    string;
  SubProductCode: number | null;
  SubProductName: string | null;
  TagNo:          string;
  sellingRate:    number;
  SizeCode:       number | null;
  SizeName:       string | null;
  BrandCode:      number | null;
  BrandName:      string | null;
  VendorCode:     string | null;
  VendorName:     string | null;
  TagedPCS:       number;
  SalePCS:        number;
  BalancePCS:     number;
  TagedWT:        number;
  SaleWT:         number;
  BalanceWT:      number;
}

export interface RemainingStockSummary {
  TagedPCS:   number;
  SalePCS:    number;
  BalancePCS: number;
  TagedWT:    number;
  SaleWT:     number;
  BalanceWT:  number;
}

export interface RemainingStockResponse {
  fromDate: string | null;
  toDate:   string | null;
  summary:  RemainingStockSummary;
  data:     RemainingStockItem[];
  count:    number;
  tagNo:    string | null;
  groupBy:  string;
  status:   string;
}

export interface RemainingStockParams {
  tagNo?:          string;
  fromDate?:       string;
  toDate?:         string;
  productCode?:    string;   // numeric code of the selected product
  subProductCode?: string;
  sizeCode?:       string;
  brandCode?:      string;
  vendorCode?:     string;
  groupBy?:        string;
}

export const GROUP_BY_OPTIONS = [
  { value: 'PRODUCTNAME',    label: 'Product Name' },
  { value: 'SUBPRODUCTNAME', label: 'Sub Product'  },
  { value: 'BRANDNAME',      label: 'Brand'        },
  { value: 'SIZENAME',       label: 'Size'         },
];
