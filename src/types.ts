export interface SpreadsheetMetadata {
  id: string;
  title: string;
  sheets: {
    sheetId: number;
    title: string;
    rowCount: number;
    columnCount: number;
  }[];
}

export interface ColumnMapping {
  poNumber: string;
  grnNumber?: string;
  invoiceNumber?: string;
  vendor: string;
  itemCode: string;
  itemDescription?: string;
  quantity: string;
  unitPrice: string;
  totalAmount?: string;
  date?: string;
}

export interface SheetSelection {
  spreadsheetId: string;
  spreadsheetTitle: string;
  poSheetName: string;
  grnSheetName: string;
  invoiceSheetName: string;
  poMapping: ColumnMapping;
  grnMapping: ColumnMapping;
  invoiceMapping: ColumnMapping;
}

export interface POLineItem {
  id: string;
  poNumber: string;
  vendor: string;
  itemCode: string;
  itemDescription: string;
  qtyOrdered: number;
  unitPrice: number;
  totalAmount: number;
  date?: string;
  rawRow: Record<string, any>;
}

export interface GRNLineItem {
  id: string;
  grnNumber: string;
  poNumber: string;
  vendor?: string;
  itemCode: string;
  itemDescription: string;
  qtyReceived: number;
  date?: string;
  rawRow: Record<string, any>;
}

export interface InvoiceLineItem {
  id: string;
  invoiceNumber: string;
  poNumber: string;
  vendor: string;
  itemCode: string;
  itemDescription: string;
  qtyBilled: number;
  unitPrice: number;
  totalAmount: number;
  date?: string;
  rawRow: Record<string, any>;
}

export type DiscrepancyType = 
  | 'PRICE_VARIANCE' 
  | 'QTY_MISMATCH' 
  | 'TOTAL_VARIANCE' 
  | 'MISSING_GRN' 
  | 'MISSING_PO' 
  | 'UNBILLED_GRN'
  | 'DUPLICATE_INVOICE'
  | 'DUPLICATE_PO'
  | 'DUPLICATE_GRN'
  | 'DAMAGED_GOODS';

export type MatchStatus = 'PASSED' | 'DISCREPANCY';

export interface MatchResultItem {
  id: string;
  poNumber: string;
  grnNumber: string;
  invoiceNumber: string;
  vendor: string;
  itemCode: string;
  itemDescription: string;
  
  // Quantities
  qtyOrdered: number;
  qtyReceived: number;
  qtyBilled: number;
  
  // Unit Prices
  pricePO: number;
  priceInvoice: number;
  
  // Total Amounts
  totalPO: number;
  totalInvoice: number;
  totalReceivedValue: number;
  
  // Status and Variances
  status: MatchStatus;
  discrepancyTypes: DiscrepancyType[];
  discrepancyDetails: string[];
  
  priceVariance: number; // Invoice Unit Price - PO Unit Price
  qtyVariance: number;   // Billed Qty - Received Qty
  amountVariance: number; // Invoice Total - PO Total
  
  // All Sheet Columns Raw Data
  poRawRow?: Record<string, any>;
  grnRawRow?: Record<string, any>;
  invoiceRawRow?: Record<string, any>;
  allColumns?: Record<string, any>;

  exportSelected?: boolean;

  // Approval & Override Workflow
  isApproved?: boolean;
  approvalType?: 'PASSED_APPROVAL' | 'OVERRIDE_APPROVAL';
  approvedAt?: string;
  overrideReason?: string;
}

export interface MatchSummary {
  totalCount: number;
  passedCount: number;
  discrepancyCount: number;
  
  totalBilledAmount: number;
  passedBilledAmount: number;
  discrepancyAmount: number;
  
  priceVarianceCount: number;
  qtyMismatchCount: number;
  totalVarianceCount: number;
  missingGRNCount: number;
  missingPOCount: number;
  unbilledGRNCount: number;
  duplicateInvoiceCount: number;
  duplicatePOCount: number;
  duplicateGRNCount: number;
  duplicateCount: number;
  damagedGoodsCount: number;
  
  passRatePercentage: number;
}
