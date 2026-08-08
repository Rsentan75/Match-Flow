import React, { useState } from 'react';
import { MatchResultItem, DiscrepancyType } from '../types';
import { 
  Search, 
  CheckCircle2, 
  AlertTriangle, 
  Mail, 
  X,
  Building2,
  FileText,
  Package,
  DollarSign,
  ChevronDown,
  ListFilter,
  Eye,
  Database,
  Trash2,
  Check,
  CheckCheck,
  ShieldAlert,
  ShieldCheck,
  AlertOctagon
} from 'lucide-react';

interface MatchTableProps {
  items: MatchResultItem[];
  onDraftDispute: (item: MatchResultItem) => void;
  onViewExtractedSheetData?: (tab?: 'po' | 'grn' | 'invoice') => void;
  onToggleApprove?: (itemId: string) => void;
  onOverrideApprove?: (itemId: string) => void;
  onBulkApprovePassed?: () => void;
  onUnapproveAll?: () => void;
  onDeleteItem?: (item: MatchResultItem) => void;
  onDeleteAllItems?: () => void;
}

type FilterTab = 
  | 'ALL' 
  | 'APPROVED'
  | 'UNAPPROVED'
  | 'PASSED' 
  | 'DISCREPANCY' 
  | 'OVERRIDDEN'
  | 'QTY_MISMATCH' 
  | 'PRICE_VARIANCE' 
  | 'TOTAL_VARIANCE' 
  | 'DUPLICATE_INVOICE' 
  | 'MISSING_PO' 
  | 'MISSING_GRN' 
  | 'MISSING_INVOICE' 
  | 'DAMAGED_GOODS';

const getDiscrepancyCategoryInfo = (detail: string) => {
  const d = detail.toLowerCase();
  
  // 1. Damaged Goods -> Pink
  if (d.includes('damaged') || d.includes('defect') || d.includes('broken') || d.includes('reject')) {
    return {
      bgStyle: 'bg-pink-100/90 border-pink-300 text-pink-950',
      badgeBg: 'bg-pink-200 text-pink-900 border-pink-400',
      label: 'Damaged Goods',
    };
  }

  // 2. Quantity Mismatch -> Vivid Orange
  if (
    d.includes('billed quantity') ||
    d.includes('received quantity') ||
    d.includes('quantity exceeds') ||
    d.includes('overbilled') ||
    d.includes('shortage') ||
    d.includes('qty mismatch')
  ) {
    return {
      bgStyle: 'bg-orange-100/90 border-orange-300 text-orange-950',
      badgeBg: 'bg-orange-200 text-orange-900 border-orange-400',
      label: 'Quantity Mismatch',
    };
  }

  // 3. Unit Price Mismatch -> Light Brown
  if (d.includes('unit price') || d.includes('overcharge') || d.includes('price variance')) {
    return {
      bgStyle: 'bg-[#f7ece1] border-[#d8b48f] text-[#4a2e1b]',
      badgeBg: 'bg-[#ebd5c1] text-[#3e2307] border-[#cba37b]',
      label: 'Unit Price Mismatch',
    };
  }
  
  // 4. Total Amount Mismatch -> Yellow
  if (d.includes('total amount mismatch') || d.includes('total mismatch') || d.includes('expected po total')) {
    return {
      bgStyle: 'bg-yellow-100/90 border-yellow-300 text-yellow-950',
      badgeBg: 'bg-yellow-200 text-yellow-900 border-yellow-400',
      label: 'Total Amount Mismatch',
    };
  }
  
  // 5. Duplicate Entries -> Crimson Red
  if (d.includes('duplicate') || d.includes('re-billing') || d.includes('re-uses') || d.includes('already billed') || d.includes('conflict')) {
    return {
      bgStyle: 'bg-red-100/90 border-red-300 text-red-950',
      badgeBg: 'bg-red-200 text-red-900 border-red-400',
      label: 'Duplicate',
    };
  }
  
  // 6. Missing Purchase Order -> Deep Purple
  if (
    d.includes('purchase order') ||
    d.includes('po reference') ||
    d.includes('missing po') ||
    d.includes('lacks a valid purchase order')
  ) {
    return {
      bgStyle: 'bg-purple-100/90 border-purple-300 text-purple-950',
      badgeBg: 'bg-purple-200 text-purple-900 border-purple-400',
      label: 'Missing Purchase Order',
    };
  }
  
  // 7. Missing Goods Received Note -> Royal Blue
  if (
    d.includes('goods received note') ||
    d.includes('missing grn') ||
    d.includes('no grn') ||
    d.includes('no goods received note')
  ) {
    return {
      bgStyle: 'bg-blue-100/90 border-blue-300 text-blue-950',
      badgeBg: 'bg-blue-200 text-blue-900 border-blue-400',
      label: 'Missing Goods Received Note',
    };
  }
  
  // 8. Missing Invoice -> Dark Teal
  if (
    d.includes('vendor invoice') ||
    d.includes('unbilled') ||
    d.includes('missing invoice') ||
    d.includes('no vendor invoice')
  ) {
    return {
      bgStyle: 'bg-teal-100/90 border-teal-300 text-teal-950',
      badgeBg: 'bg-teal-200 text-teal-900 border-teal-400',
      label: 'Missing Invoice',
    };
  }

  // 9. Column / Vendor / Item Mismatch -> Amber / Warm Neutral
  if (
    d.includes('column mismatch') ||
    d.includes('vendor mismatch') ||
    d.includes('item mismatch') ||
    d.includes('specification mismatch')
  ) {
    return {
      bgStyle: 'bg-amber-100/90 border-amber-300 text-amber-950',
      badgeBg: 'bg-amber-200 text-amber-900 border-amber-400',
      label: 'Column Mismatch',
    };
  }
  
  return {
    bgStyle: 'bg-rose-100/90 border-rose-300 text-rose-950',
    badgeBg: 'bg-rose-200 text-rose-900 border-rose-400',
    label: 'Discrepancy',
  };
};

export const MatchTable: React.FC<MatchTableProps> = ({ 
  items, 
  onDraftDispute, 
  onViewExtractedSheetData,
  onToggleApprove,
  onOverrideApprove,
  onBulkApprovePassed,
  onUnapproveAll,
  onDeleteItem,
  onDeleteAllItems
}) => {
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState<MatchResultItem | null>(null);
  const [isDeletingAll, setIsDeletingAll] = useState(false);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val || 0);
  };

  const approvedCount = items.filter((i) => i.isApproved).length;
  const passedCount = items.filter((i) => i.status === 'PASSED').length;
  const unapprovedPassedCount = items.filter((i) => i.status === 'PASSED' && !i.isApproved).length;
  const discrepancyCount = items.filter((i) => i.status === 'DISCREPANCY').length;
  const overriddenCount = items.filter((i) => i.status === 'DISCREPANCY' && i.isApproved).length;

  const qtyMismatchCount = items.filter((i) => i.discrepancyTypes.includes('QTY_MISMATCH')).length;
  const priceVarianceCount = items.filter((i) => i.discrepancyTypes.includes('PRICE_VARIANCE')).length;
  const totalVarianceCount = items.filter((i) => i.discrepancyTypes.includes('TOTAL_VARIANCE')).length;
  const duplicateInvoiceCount = items.filter((i) =>
    i.discrepancyTypes.includes('DUPLICATE_INVOICE') ||
    i.discrepancyTypes.includes('DUPLICATE_PO') ||
    i.discrepancyTypes.includes('DUPLICATE_GRN')
  ).length;
  const missingPoCount = items.filter((i) => i.discrepancyTypes.includes('MISSING_PO')).length;
  const missingGrnCount = items.filter((i) => i.discrepancyTypes.includes('MISSING_GRN')).length;
  const missingInvoiceCount = items.filter((i) => i.discrepancyTypes.includes('UNBILLED_GRN')).length;
  const damagedGoodsCount = items.filter((i) => i.discrepancyTypes.includes('DAMAGED_GOODS')).length;

  // Filter items
  const filteredItems = items.filter((item) => {
    // Search match
    const query = searchTerm.toLowerCase();
    const matchesSearch =
      item.poNumber.toLowerCase().includes(query) ||
      item.invoiceNumber.toLowerCase().includes(query) ||
      item.grnNumber.toLowerCase().includes(query) ||
      item.vendor.toLowerCase().includes(query) ||
      item.itemCode.toLowerCase().includes(query) ||
      item.itemDescription.toLowerCase().includes(query);

    if (!matchesSearch) return false;

    if (activeTab === 'APPROVED') return item.isApproved === true;
    if (activeTab === 'UNAPPROVED') return !item.isApproved;
    if (activeTab === 'PASSED') return item.status === 'PASSED';
    if (activeTab === 'DISCREPANCY') return item.status === 'DISCREPANCY';
    if (activeTab === 'OVERRIDDEN') return item.status === 'DISCREPANCY' && item.isApproved;
    if (activeTab === 'QTY_MISMATCH') return item.discrepancyTypes.includes('QTY_MISMATCH');
    if (activeTab === 'PRICE_VARIANCE') return item.discrepancyTypes.includes('PRICE_VARIANCE');
    if (activeTab === 'TOTAL_VARIANCE') return item.discrepancyTypes.includes('TOTAL_VARIANCE');
    if (activeTab === 'DUPLICATE_INVOICE') {
      return (
        item.discrepancyTypes.includes('DUPLICATE_INVOICE') ||
        item.discrepancyTypes.includes('DUPLICATE_PO') ||
        item.discrepancyTypes.includes('DUPLICATE_GRN')
      );
    }
    if (activeTab === 'MISSING_PO') return item.discrepancyTypes.includes('MISSING_PO');
    if (activeTab === 'MISSING_GRN') return item.discrepancyTypes.includes('MISSING_GRN');
    if (activeTab === 'MISSING_INVOICE') return item.discrepancyTypes.includes('UNBILLED_GRN');
    if (activeTab === 'DAMAGED_GOODS') return item.discrepancyTypes.includes('DAMAGED_GOODS');

    return true;
  });

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden text-slate-800 mb-8">
      {/* Controls Header: Drop Bar Filter, Search & Bulk Actions */}
      <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-slate-50/60">
        
        {/* Drop Bar Selector */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1.5 shadow-2xs">
            <ListFilter className="w-4 h-4 text-blue-600 shrink-0 ml-1" />
            <label htmlFor="filter-dropbar" className="text-xs font-bold text-slate-700 whitespace-nowrap pr-1">
              Filter View:
            </label>
            <div className="relative min-w-[220px] sm:min-w-[250px]">
              <select
                id="filter-dropbar"
                value={activeTab}
                onChange={(e) => setActiveTab(e.target.value as FilterTab)}
                className="w-full pl-3 pr-8 py-1.5 bg-slate-50 border border-slate-200 hover:border-blue-400 rounded-md text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 appearance-none cursor-pointer transition"
              >
                <optgroup label="── Main Statuses ──">
                  <option value="ALL">All Items ({items.length})</option>
                  <option value="APPROVED">Ready for Export / Approved ({approvedCount})</option>
                  <option value="UNAPPROVED">Pending Approval ({items.length - approvedCount})</option>
                  <option value="PASSED">Passed Matches ({passedCount})</option>
                  <option value="DISCREPANCY">All Discrepancies ({discrepancyCount})</option>
                  <option value="OVERRIDDEN">Overridden Discrepancies ({overriddenCount})</option>
                </optgroup>
                <optgroup label="── Flagged Categories ──">
                  <option value="QTY_MISMATCH">📦 Quantity Mismatch ({qtyMismatchCount})</option>
                  <option value="PRICE_VARIANCE">💵 Unit Price Mismatch ({priceVarianceCount})</option>
                  <option value="TOTAL_VARIANCE">💰 Total Amount Mismatch ({totalVarianceCount})</option>
                  <option value="DUPLICATE_INVOICE">🚨 Duplicate Invoice ({duplicateInvoiceCount})</option>
                  <option value="MISSING_PO">📝 Missing Purchase Order ({missingPoCount})</option>
                  <option value="MISSING_GRN">📋 Missing Goods Received Note ({missingGrnCount})</option>
                  <option value="MISSING_INVOICE">📑 Missing Invoice ({missingInvoiceCount})</option>
                  <option value="DAMAGED_GOODS">⚠️ Damaged Goods ({damagedGoodsCount})</option>
                </optgroup>
              </select>
              <ChevronDown className="w-4 h-4 text-slate-500 absolute right-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Toolbar: Search & Bulk Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Search Input */}
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search PO #, Invoice #, Vendor..."
              className="w-full pl-9 pr-8 py-1.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Bulk Approve All Passed Button */}
          {onBulkApprovePassed && (
            <button
              onClick={onBulkApprovePassed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold rounded-md text-xs transition shadow-2xs cursor-pointer shrink-0"
              title="Approve all 3-Way Passed items for export"
            >
              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Approve All Passed ({passedCount})</span>
            </button>
          )}

          {/* Unapprove All Button */}
          {onUnapproveAll && approvedCount > 0 && (
            <button
              onClick={onUnapproveAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold rounded-md text-xs transition shadow-2xs cursor-pointer shrink-0"
              title="Unapprove all items (clear export approvals)"
            >
              <X className="w-3.5 h-3.5 text-slate-500" />
              <span>Unapprove All ({approvedCount})</span>
            </button>
          )}

          {/* Delete All Button */}
          {onDeleteAllItems && items.length > 0 && (
            <button
              onClick={() => setIsDeletingAll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-bold rounded-md text-xs transition shadow-2xs cursor-pointer shrink-0"
              title="Delete all match records (Requires confirmation)"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
              <span>Delete All ({items.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Unapproved Matched Items Prompt Banner */}
      {unapprovedPassedCount > 0 && (
        <div className="mx-4 my-3 p-3 bg-emerald-50/90 border border-emerald-200 rounded-lg text-emerald-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <strong className="font-bold">{unapprovedPassedCount} Matched Item{unapprovedPassedCount > 1 ? 's' : ''} Pending Export Approval</strong>
              <p className="text-[11px] text-emerald-800">
                Items are not approved by default. Click "Approve All Matched" or manually approve individual rows before exporting.
              </p>
            </div>
          </div>
          {onBulkApprovePassed && (
            <button
              onClick={onBulkApprovePassed}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-md transition shadow-2xs shrink-0 cursor-pointer text-xs"
            >
              Approve All Matched ({passedCount})
            </button>
          )}
        </div>
      )}

      {/* Table List */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px] tracking-wider">
            <tr>
              <th className="py-3 px-4">Item & Vendor Details</th>
              <th className="py-3 px-4 text-blue-700">1. Purchase Order</th>
              <th className="py-3 px-4 text-emerald-700">2. Goods Received (GRN)</th>
              <th className="py-3 px-4 text-amber-700">3. Vendor Invoice</th>
              <th className="py-3 px-4">3-Way Match Result</th>
              <th className="py-3 px-4 text-center">Export Approval</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400">
                  No matching records found for the selected filter.
                </td>
              </tr>
            ) : (
              filteredItems.flatMap((item) => {
                const isPassed = item.status === 'PASSED';
                const isExpanded = expandedRowId === item.id;
                const isApproved = item.isApproved;

                const mainRow = (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50/80 transition ${
                      isExpanded
                        ? 'bg-blue-50/20 ring-1 ring-blue-500/30'
                        : isApproved
                        ? 'bg-emerald-50/10'
                        : !isPassed
                        ? 'bg-amber-50/10'
                        : ''
                    }`}
                  >
                    {/* Column 1: Item & Vendor */}
                    <td className="py-3.5 px-4 align-top max-w-[220px]">
                      <div className="font-bold text-slate-900 text-xs truncate">
                        {item.itemCode}
                      </div>
                      <div className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                        {item.itemDescription}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-1">
                        <Building2 className="w-3 h-3 text-slate-400" />
                        <span className="truncate">{item.vendor}</span>
                      </div>
                    </td>

                    {/* Column 2: PO Details */}
                    <td className="py-3.5 px-4 align-top bg-slate-50/40">
                      {item.poNumber && item.poNumber !== 'N/A' ? (
                        <>
                          <div className="font-bold text-blue-700 text-xs">
                            {item.poNumber}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-1 space-y-0.5">
                            <div>Qty: <strong>{item.qtyOrdered}</strong></div>
                            <div>Price: <strong>{formatCurrency(item.pricePO)}</strong></div>
                            <div className="text-[10px] text-slate-400">Total: {formatCurrency(item.totalPO)}</div>
                          </div>
                        </>
                      ) : (
                        <div>
                          <span className="inline-block px-2 py-0.5 bg-slate-200 text-slate-600 font-mono font-bold text-[10px] rounded">
                            N/A
                          </span>
                          <div className="text-[11px] text-slate-400 italic mt-1">No PO Linked</div>
                        </div>
                      )}
                    </td>

                    {/* Column 3: GRN Details */}
                    <td className="py-3.5 px-4 align-top bg-slate-50/40">
                      {item.grnNumber && item.grnNumber !== 'N/A' ? (
                        <>
                          <div className="font-bold text-emerald-700 text-xs">
                            {item.grnNumber}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-1 space-y-0.5">
                            <div>
                              Received Qty:{' '}
                              <strong className={item.qtyReceived !== item.qtyBilled && item.qtyBilled > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700'}>
                                {item.qtyReceived}
                              </strong>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Rec Value: {formatCurrency(item.totalReceivedValue)}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div>
                          <span className="inline-block px-2 py-0.5 bg-slate-200 text-slate-600 font-mono font-bold text-[10px] rounded">
                            N/A
                          </span>
                          <div className="text-[11px] text-slate-400 italic mt-1">No GRN Linked</div>
                        </div>
                      )}
                    </td>

                    {/* Column 4: Invoice Details */}
                    <td className="py-3.5 px-4 align-top bg-slate-50/40">
                      {item.invoiceNumber && item.invoiceNumber !== 'N/A' && item.invoiceNumber !== 'NO INVOICE YET' ? (
                        <>
                          <div className="font-bold text-amber-800 text-xs">
                            {item.invoiceNumber}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-1 space-y-0.5">
                            <div>
                              Billed Qty:{' '}
                              <strong className={item.qtyBilled !== item.qtyReceived ? 'text-rose-600 font-bold' : ''}>
                                {item.qtyBilled}
                              </strong>
                            </div>
                            <div>
                              Billed Price:{' '}
                              <strong className={item.priceInvoice !== item.pricePO ? 'text-rose-600 font-bold' : ''}>
                                {formatCurrency(item.priceInvoice)}
                              </strong>
                            </div>
                            <div className="text-[10px] font-semibold text-slate-700">
                              Invoice Total: {formatCurrency(item.totalInvoice)}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div>
                          <span className="inline-block px-2 py-0.5 bg-slate-200 text-slate-600 font-mono font-bold text-[10px] rounded">
                            N/A
                          </span>
                          <div className="text-[11px] text-slate-400 italic mt-1">No Invoice Linked</div>
                        </div>
                      )}
                    </td>

                    {/* Column 5: Status Badge & Discrepancies */}
                    <td className="py-3.5 px-4 align-top">
                      {isPassed ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          3-Way Match Passed
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-bold">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                            Discrepancy Found
                          </div>
                          {(() => {
                            const groups: Array<{ info: ReturnType<typeof getDiscrepancyCategoryInfo>; details: string[] }> = [];
                            item.discrepancyDetails.forEach((detail) => {
                              const info = getDiscrepancyCategoryInfo(detail);
                              const existing = groups.find((g) => g.info.label === info.label);
                              if (existing) {
                                existing.details.push(detail);
                              } else {
                                groups.push({ info, details: [detail] });
                              }
                            });

                            return groups.map((group, idx) => (
                              <div
                                key={idx}
                                className={`text-[10px] border p-2 rounded-md leading-relaxed shadow-2xs space-y-1 ${group.info.bgStyle}`}
                              >
                                <div className="flex items-center gap-1">
                                  <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${group.info.badgeBg}`}>
                                    {group.info.label}
                                  </span>
                                </div>
                                {group.details.length === 1 ? (
                                  <p className="font-semibold">{group.details[0]}</p>
                                ) : (
                                  <ul className="list-disc list-inside space-y-1 font-semibold pl-0.5">
                                    {group.details.map((d, dIdx) => (
                                      <li key={dIdx} className="leading-snug">{d}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            ));
                          })()}
                        </div>
                      )}
                    </td>

                    {/* Column 6: Approval / Override Action */}
                    <td className="py-3.5 px-4 align-top text-center">
                      {isPassed ? (
                        isApproved ? (
                          <button
                            onClick={() => onToggleApprove && onToggleApprove(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-100/80 hover:bg-rose-50 text-emerald-900 hover:text-rose-700 border border-emerald-300 hover:border-rose-300 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer group"
                            title="3-Way Match Passed & Approved. Click to unapprove."
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 group-hover:hidden" />
                            <X className="w-4 h-4 text-rose-600 hidden group-hover:inline-block" />
                            <span className="group-hover:hidden">Approved</span>
                            <span className="hidden group-hover:inline-block">Unapprove</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => onToggleApprove && onToggleApprove(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-300 hover:border-emerald-300 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
                            title="Click to approve for export"
                          >
                            <Check className="w-4 h-4 text-slate-500" />
                            <span>Approve</span>
                          </button>
                        )
                      ) : (
                        isApproved ? (
                          <button
                            onClick={() => onToggleApprove && onToggleApprove(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-100/90 hover:bg-rose-50 text-purple-950 hover:text-rose-700 border border-purple-300 hover:border-rose-300 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer group"
                            title="Discrepancy overridden & approved for export. Click to revoke override."
                          >
                            <ShieldCheck className="w-4 h-4 text-purple-700 group-hover:hidden" />
                            <X className="w-4 h-4 text-rose-600 hidden group-hover:inline-block" />
                            <span className="group-hover:hidden">Overridden</span>
                            <span className="hidden group-hover:inline-block">Revoke</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => onOverrideApprove && onOverrideApprove(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-purple-100 text-amber-900 hover:text-purple-950 border border-amber-300 hover:border-purple-300 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
                            title="Override discrepancy and approve item for Google Sheet export"
                          >
                            <ShieldAlert className="w-4 h-4 text-amber-600" />
                            <span>Override</span>
                          </button>
                        )
                      )}
                    </td>

                    {/* Column 7: Actions */}
                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Dispute Email Modal Trigger for Discrepancy Items */}
                        {!isPassed && (
                          <button
                            onClick={() => onDraftDispute(item)}
                            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-amber-700 hover:bg-amber-50 hover:border-amber-300 transition shadow-2xs flex items-center justify-center"
                            title="Draft Vendor Dispute Email"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                        )}

                        {/* Inspect Raw Sheet Data Drawer Button */}
                        <button
                          onClick={() => setExpandedRowId(isExpanded ? null : item.id)}
                          className={`p-2 rounded-lg border transition-all shadow-2xs flex items-center justify-center ${
                            isExpanded
                              ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-200'
                              : 'bg-white text-slate-600 hover:text-blue-700 hover:bg-blue-50 border-slate-200 hover:border-blue-300'
                          }`}
                          title={isExpanded ? "Hide Extracted Data" : "View Extracted Data"}
                          aria-label={isExpanded ? "Hide Extracted Data" : "View Extracted Data"}
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {/* Delete Single Item Button */}
                        {onDeleteItem && (
                          <button
                            onClick={() => setDeletingItem(item)}
                            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition shadow-2xs flex items-center justify-center"
                            title="Delete this match record (Requires confirmation)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );

                // Expanded Data Drawer Sub-Row
                if (!isExpanded) return [mainRow];

                const expandedRow = (
                  <tr key={`expanded-${item.id}`} className="bg-slate-900/5">
                    <td colSpan={7} className="p-4 bg-slate-100/90 border-t border-b border-slate-300">
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-lg space-y-5 animate-fade-in">
                        
                        {/* Drawer Header */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                              <Eye className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                                Extracted Data Inspector — SKU: <span className="font-mono text-blue-700">{item.itemCode}</span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  item.status === 'PASSED' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                }`}>
                                  {item.status === 'PASSED' ? 'Match Passed' : 'Discrepancy Flagged'}
                                </span>
                                {item.isApproved && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-200">
                                    Approved for Export
                                  </span>
                                )}
                              </h4>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Raw values extracted directly from Google Sheet worksheets for Purchase Order, Goods Received Note (GRN), and Vendor Invoice
                              </p>
                            </div>
                          </div>

                          <button
                            onClick={() => setExpandedRowId(null)}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors flex items-center gap-1 text-xs font-medium"
                            title="Close Data Inspector"
                          >
                            <span className="text-[11px]">Close</span>
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Raw Google Sheet Key-Value Columns Drawer Content */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h5 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                              <Database className="w-3.5 h-3.5 text-blue-600" />
                              Raw Extracted Column Headers & Values
                            </h5>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                            {/* Card 1: Purchase Order Raw Columns */}
                            <div className="bg-blue-50/30 border border-blue-200/80 rounded-xl p-3.5 space-y-2.5">
                              <div className="flex items-center justify-between border-b border-blue-200/60 pb-2">
                                <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                                  <FileText className="w-4 h-4 text-blue-600" />
                                  1. Purchase Order
                                </span>
                                <span className="text-[10px] font-mono text-blue-800 font-bold bg-blue-100/80 px-2 py-0.5 rounded-md">
                                  {item.poRawRow ? `${Object.keys(item.poRawRow).length} fields` : '0 fields'}
                                </span>
                              </div>
                              {item.poRawRow && Object.keys(item.poRawRow).length > 0 ? (
                                <div className="space-y-1">
                                  {Object.entries(item.poRawRow).map(([key, val], idx) => (
                                    <div key={idx} className="flex items-center justify-between gap-2 px-2 py-1 rounded text-xs odd:bg-blue-100/30 even:bg-transparent">
                                      <span className="text-slate-600 text-[11px] font-medium shrink-0">{key}:</span>
                                      <span className="font-mono font-bold text-slate-900 text-right text-xs break-all">
                                        {val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : <span className="text-slate-300 italic">—</span>}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-slate-400 italic text-xs py-4 text-center">No raw Purchase Order row data found</div>
                              )}
                            </div>

                            {/* Card 2: GRN Raw Columns */}
                            <div className="bg-emerald-50/30 border border-emerald-200/80 rounded-xl p-3.5 space-y-2.5">
                              <div className="flex items-center justify-between border-b border-emerald-200/60 pb-2">
                                <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                                  <Package className="w-4 h-4 text-emerald-600" />
                                  2. Goods Received (GRN)
                                </span>
                                <span className="text-[10px] font-mono text-emerald-800 font-bold bg-emerald-100/80 px-2 py-0.5 rounded-md">
                                  {item.grnRawRow ? `${Object.keys(item.grnRawRow).length} fields` : '0 fields'}
                                </span>
                              </div>
                              {item.grnRawRow && Object.keys(item.grnRawRow).length > 0 ? (
                                <div className="space-y-1">
                                  {Object.entries(item.grnRawRow).map(([key, val], idx) => (
                                    <div key={idx} className="flex items-center justify-between gap-2 px-2 py-1 rounded text-xs odd:bg-emerald-100/30 even:bg-transparent">
                                      <span className="text-slate-600 text-[11px] font-medium shrink-0">{key}:</span>
                                      <span className="font-mono font-bold text-slate-900 text-right text-xs break-all">
                                        {val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : <span className="text-slate-300 italic">—</span>}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-slate-400 italic text-xs py-4 text-center">No raw Goods Received Note row data found</div>
                              )}
                            </div>

                            {/* Card 3: Vendor Invoice Raw Columns */}
                            <div className="bg-amber-50/30 border border-amber-200/80 rounded-xl p-3.5 space-y-2.5">
                              <div className="flex items-center justify-between border-b border-amber-200/60 pb-2">
                                <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                                  <DollarSign className="w-4 h-4 text-amber-700" />
                                  3. Vendor Invoice
                                </span>
                                <span className="text-[10px] font-mono text-amber-800 font-bold bg-amber-100/80 px-2 py-0.5 rounded-md">
                                  {item.invoiceRawRow ? `${Object.keys(item.invoiceRawRow).length} fields` : '0 fields'}
                                </span>
                              </div>
                              {item.invoiceRawRow && Object.keys(item.invoiceRawRow).length > 0 ? (
                                <div className="space-y-1">
                                  {Object.entries(item.invoiceRawRow).map(([key, val], idx) => (
                                    <div key={idx} className="flex items-center justify-between gap-2 px-2 py-1 rounded text-xs odd:bg-amber-100/30 even:bg-transparent">
                                      <span className="text-slate-600 text-[11px] font-medium shrink-0">{key}:</span>
                                      <span className="font-mono font-bold text-slate-900 text-right text-xs break-all">
                                        {val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : <span className="text-slate-300 italic">—</span>}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-slate-400 italic text-xs py-4 text-center">No raw Vendor Invoice row data found</div>
                              )}
                            </div>
                          </div>
                        </div>

                      </div>
                    </td>
                  </tr>
                );

                return [mainRow, expandedRow];
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Confirmation Modal: Delete Single Item */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-2xl text-slate-800 relative space-y-4">
            <button
              onClick={() => setDeletingItem(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Match Record?</h3>
                <p className="text-xs text-rose-600 font-semibold">Requires confirmation</p>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <p>Are you sure you want to delete this 3-way match line item from your audit results?</p>
              <div className="font-mono text-[11px] text-slate-800 bg-white p-2.5 rounded border border-slate-200 space-y-1">
                <div><strong className="text-slate-600">SKU / Code:</strong> {deletingItem.itemCode}</div>
                <div><strong className="text-slate-600">Description:</strong> {deletingItem.itemDescription}</div>
                <div><strong className="text-slate-600">PO #:</strong> {deletingItem.poNumber} | <strong className="text-slate-600">Inv #:</strong> {deletingItem.invoiceNumber}</div>
              </div>
              <p className="text-[11px] text-rose-600 font-bold">This item will be permanently removed from this analysis session.</p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-md text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onDeleteItem) onDeleteItem(deletingItem);
                  setDeletingItem(null);
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-md text-xs transition shadow-sm cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete All Items */}
      {isDeletingAll && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-2xl text-slate-800 relative space-y-4">
            <button
              onClick={() => setIsDeletingAll(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 border border-rose-300 text-rose-600 flex items-center justify-center shrink-0">
                <AlertOctagon className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete All Match Records?</h3>
                <p className="text-xs text-rose-600 font-extrabold">Action requires confirmation</p>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-2 bg-rose-50/60 p-4 rounded-lg border border-rose-200 text-rose-950">
              <p className="font-semibold text-slate-900">
                You are about to delete all <strong className="text-rose-700 font-bold">{items.length}</strong> 3-way match line items from the workspace.
              </p>
              <p className="text-[11px] text-slate-600">
                All calculated reconciliation line items, discrepancy flags, and approval states will be cleared.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsDeletingAll(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-md text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onDeleteAllItems) onDeleteAllItems();
                  setIsDeletingAll(false);
                }}
                className="flex items-center gap-1.5 px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-md text-xs transition shadow-md cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Yes, Delete All ({items.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

