import {
  fetchProducts,
  fetchSubProducts,
  fetchBrands,
  fetchSizes,
  fetchCascade,
  fetchVendors,
} from '../services/stockLookupService';

export type {
  ProductOption,
  SubProductOption,
  BrandOption,
  SizeOption,
  CascadeItem,
  VendorOption,
} from '../services/stockLookupService';

export const useStockLookup = () => ({
  fetchProducts,
  fetchSubProducts,
  fetchBrands,
  fetchSizes,
  fetchCascade,
  fetchVendors,
});
