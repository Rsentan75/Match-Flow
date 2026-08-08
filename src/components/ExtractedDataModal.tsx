import React, { useState } from 'react';
import { 
  POLineItem, 
  GRNLineItem, 
  InvoiceLineItem, 
  SheetSelection 
} from '../types';
import { 
  X, 
  Search, 
  FileText, 
  Table, 
  Settings2, 
  Info,
  SlidersHorizontal,
  Database
} from 'lucide-react';

interface ExtractedDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: 'po' | 'grn' | 'invoice';
  setActiveTab: (tab: 'po' | 'grn' | 'invoice') => void;
  pos: POLineItem[];
  grns: GRNLineItem[];
  invoices: InvoiceLineItem[];
  selectionInfo: SheetSelection | null;
}

export const ExtractedDataModal: React.FC<ExtractedDataModalProps> = ({
  isOpen,
  onClose,
  activeTab,
  setActiveTab,
  pos,
  grns,
  invoices,
  selectionInfo,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const filterQuery = searchQuery.toLowerCase().trim();

  // Helper to extract ALL unique header keys present in rawRow across items
  const extractAllColumnKeys = (items: { rawRow: Record<string, any> }[]): string[] => {
    const keysSet = new Set<string>();
    items.forEach((item) => {
      if (item.rawRow && typeof item.rawRow === 'object') {
        Object.keys(item.rawRow).forEach((k) => {
          if (k && k.trim()) {
            keysSet.add(k.trim());
          }
        });
      }
    });
    return Array.from(keysSet);
  };

  // Filter items based on active tab & query across ALL fields
  const filterItemMatches = (rawRow: Record<string, any>, itemStrings: (string | undefined)[]) => {
    if (!filterQuery) return true;
    
    // Check main item fields
    const matchesMain = itemStrings.some(s => (s || '').toLowerCase().includes(filterQuery));
    if (matchesMain) return true;

    // Check all raw row values
    if (rawRow && typeof rawRow === 'object') {
      return Object.values(rawRow).some(v => String(v || '').toLowerCase().includes(filterQuery));
    }

    return false;
  };

  const filteredPOs = pos.filter((item) =>
    filterItemMatches(item.rawRow, [item.poNumber, item.vendor, item.itemDescription, item.itemCode])
  );

  const filteredGRNs = grns.filter((item) =>
    filterItemMatches(item.rawRow, [item.grnNumber, item.poNumber, item.vendor, item.itemDescription, item.itemCode])
  );

  const filteredInvoices = invoices.filter((item) =>
    filterItemMatches(item.rawRow, [item.invoiceNumber, item.poNumber, item.vendor, item.itemDescription, item.itemCode])
  );

  // Active dataset & headers
  const activeItems = activeTab === 'po' ? filteredPOs : activeTab === 'grn' ? filteredGRNs : filteredInvoices;
  const rawItemsForTab = activeTab === 'po' ? pos : activeTab === 'grn' ? grns : invoices;
  
  const allDetectedHeaders = extractAllColumnKeys(rawItemsForTab);

  // Default fallback headers if rawRow keys were not present
  const defaultHeaders = activeTab === 'po' 
    ? ['PO Number', 'PO Date', 'Supplier Name', 'Item SKU', 'Item Description', 'Qty Ordered', 'Unit Price ($)', 'Total Amount ($)']
    : activeTab === 'grn'
    ? ['GRN Number', 'GRN Date', 'PO Number', 'Supplier Name', 'Item SKU', 'Item Description', 'Qty Received']
    : ['Invoice No', 'Invoice Date', 'PO Ref', 'Supplier', 'Item SKU', 'Item Description', 'Qty Billed', 'Unit Price ($)', 'Total Amount ($)'];

  const displayHeaders = allDetectedHeaders.length > 0 ? allDetectedHeaders : defaultHeaders;

  const poTotalSum = pos.reduce((acc, i) => acc + (i.totalAmount || 0), 0);
  const grnTotalQty = grns.reduce((acc, i) => acc + (i.qtyReceived || 0), 0);
  const invTotalSum = invoices.reduce((acc, i) => acc + (i.totalAmount || 0), 0);

  const renderCellValue = (val: any) => {
    if (val === undefined || val === null || val === '') {
      return <span className="text-slate-300 italic">—</span>;
    }
    if (typeof val === 'number') {
      return <span className="font-mono text-slate-800">{val.toLocaleString()}</span>;
    }
    const str = String(val);
    if (/^\$?\d+(\.\d+)?$/.test(str.trim())) {
      return <span className="font-mono text-slate-900">{str}</span>;
    }
    return <span className="text-slate-800">{str}</span>;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-6xl overflow-hidden my-4 flex flex-col max-h-[92vh]">
        
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shadow-xs">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                Extracted Worksheet Columns Inspector
                <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-400/30 rounded-full text-[10px] font-semibold">
                  Full Sheet Columns
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                All raw columns and data values extracted directly from your Google Sheet worksheets
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection Navigation & Search Controls */}
        <div className="bg-slate-100 px-6 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 shrink-0">
          {/* Worksheets Tabs */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setActiveTab('po')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-bold text-xs transition-all border-t border-x ${
                activeTab === 'po'
                  ? 'bg-white text-blue-700 border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 border-transparent'
              }`}
            >
              <FileText className="w-4 h-4 text-blue-600" />
              1. Purchase Orders
              <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                activeTab === 'po' ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-700'
              }`}>
                {pos.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('grn')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-bold text-xs transition-all border-t border-x ${
                activeTab === 'grn'
                  ? 'bg-white text-emerald-700 border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 border-transparent'
              }`}
            >
              <Table className="w-4 h-4 text-emerald-600" />
              2. Goods Received Notes
              <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                activeTab === 'grn' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
              }`}>
                {grns.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('invoice')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-bold text-xs transition-all border-t border-x ${
                activeTab === 'invoice'
                  ? 'bg-white text-amber-700 border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 border-transparent'
              }`}
            >
              <Settings2 className="w-4 h-4 text-amber-600" />
              3. Vendor Invoices
              <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                activeTab === 'invoice' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-700'
              }`}>
                {invoices.length}
              </span>
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64 mb-2 sm:mb-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search across all sheet columns..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Column Banner: Displays All Extracted Column Names Detected */}
        <div className="px-6 py-2.5 bg-slate-800 text-slate-200 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto py-0.5 max-w-full">
            <span className="font-bold text-amber-400 shrink-0 flex items-center gap-1">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Extracted Sheet Headers ({displayHeaders.length}):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {displayHeaders.map((header, hIdx) => (
                <span 
                  key={hIdx}
                  className="px-2 py-0.5 bg-slate-700/80 hover:bg-slate-700 text-slate-100 rounded text-[11px] font-mono border border-slate-600/80 whitespace-nowrap"
                >
                  {header}
                </span>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-slate-400 shrink-0 hidden lg:block">
            {activeTab === 'po' && `Sheet: ${selectionInfo?.poSheetName || 'PO Sheet'} • Total PO: ${formatCurrency(poTotalSum)}`}
            {activeTab === 'grn' && `Sheet: ${selectionInfo?.grnSheetName || 'GRN Sheet'} • Total Qty Received: ${grnTotalQty}`}
            {activeTab === 'invoice' && `Sheet: ${selectionInfo?.invoiceSheetName || 'Invoice Sheet'} • Total Invoiced: ${formatCurrency(invTotalSum)}`}
          </div>
        </div>

        {/* Extracted Data Content Area - Full Sheet Columns Table */}
        <div className="p-6 overflow-y-auto flex-1">
          {activeItems.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <Info className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">No matching line items found.</p>
              <p className="text-xs text-slate-400 mt-1">Try clearing your search query or switching tabs.</p>
            </div>
          ) : (
            /* DYNAMIC FULL SHEET COLUMNS TABLE */
            <div className="border border-slate-200 rounded-xl overflow-x-auto shadow-2xs bg-white">
              <table className="w-full text-left border-collapse text-xs min-w-max">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3 bg-slate-200/80 text-slate-900 w-10 text-center sticky left-0 z-10 border-r border-slate-300">
                      #
                    </th>
                    {displayHeaders.map((headerName, hIdx) => (
                      <th 
                        key={hIdx} 
                        className="py-2.5 px-3.5 border-r border-slate-200/80 whitespace-nowrap bg-slate-100 font-semibold text-slate-800"
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{headerName}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sans">
                  {activeItems.map((item, rowIdx) => {
                    const raw = item.rawRow || {};

                    return (
                      <tr key={item.id || rowIdx} className="hover:bg-blue-50/40 transition-colors group">
                        {/* Row Number */}
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 bg-slate-50 border-r border-slate-200 text-center font-bold sticky left-0 z-10 group-hover:bg-blue-100/50">
                          {rowIdx + 1}
                        </td>

                        {/* Dynamic Columns Cells */}
                        {displayHeaders.map((headerName, hIdx) => {
                          let cellVal = raw[headerName];
                          
                          if (cellVal === undefined) {
                            const matchingKey = Object.keys(raw).find(
                              k => k.toLowerCase().trim() === headerName.toLowerCase().trim()
                            );
                            if (matchingKey) cellVal = raw[matchingKey];
                          }

                          return (
                            <td 
                              key={hIdx} 
                              className="py-2.5 px-3.5 border-r border-slate-100 whitespace-nowrap text-xs max-w-xs truncate"
                              title={cellVal !== undefined ? String(cellVal) : ''}
                            >
                              {renderCellValue(cellVal)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between shrink-0">
          <p className="text-xs text-slate-600 font-medium">
            Displaying <strong className="text-slate-900">{activeItems.length}</strong> line items across <strong className="text-blue-700">{displayHeaders.length}</strong> extracted worksheet columns.
          </p>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-lg transition-colors shadow-xs"
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
};

