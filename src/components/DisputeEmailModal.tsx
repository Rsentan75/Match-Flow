import React, { useState, useEffect } from 'react';
import { MatchResultItem } from '../types';
import { 
  Mail, 
  Copy, 
  Check, 
  X, 
  Sparkles, 
  Loader2, 
  Building2, 
  UserCheck
} from 'lucide-react';

interface DisputeEmailModalProps {
  item: MatchResultItem | null;
  onClose: () => void;
}

function extractDebtorName(item: MatchResultItem | null): string {
  if (!item) return '';
  const sources = [item.allColumns, item.invoiceRawRow, item.poRawRow, item.grnRawRow];
  const debtorKeys = ['debtor', 'debtor name', 'customer', 'customer name', 'buyer', 'buyer name', 'bill to', 'billed to', 'client', 'company name', 'purchaser', 'store name', 'store'];
  
  for (const dict of sources) {
    if (!dict) continue;
    for (const [key, val] of Object.entries(dict)) {
      if (val !== undefined && val !== null && String(val).trim()) {
        const kLower = key.toLowerCase().trim();
        if (debtorKeys.some(dk => kLower === dk || kLower.includes(dk))) {
          return String(val).trim();
        }
      }
    }
  }

  const storedCompany = localStorage.getItem('ap_company_name');
  if (storedCompany && storedCompany.trim()) {
    return storedCompany.trim();
  }

  return 'Debtor Company';
}

function extractSupplierName(item: MatchResultItem | null): string {
  if (!item) return '';
  if (item.vendor && item.vendor.trim() && item.vendor !== 'N/A' && item.vendor !== 'Hardware Vendor') {
    return item.vendor.trim();
  }

  const sources = [item.allColumns, item.invoiceRawRow, item.poRawRow, item.grnRawRow];
  const supplierKeys = ['supplier', 'supplier name', 'vendor', 'vendor name', 'payee', 'biller', 'seller'];
  
  for (const dict of sources) {
    if (!dict) continue;
    for (const [key, val] of Object.entries(dict)) {
      if (val !== undefined && val !== null && String(val).trim()) {
        const kLower = key.toLowerCase().trim();
        if (supplierKeys.some(sk => kLower === sk || kLower.includes(sk))) {
          return String(val).trim();
        }
      }
    }
  }

  return item.vendor || 'Supplier / Vendor';
}

export const DisputeEmailModal: React.FC<DisputeEmailModalProps> = ({ item, onClose }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const [debtorName, setDebtorName] = useState(() => extractDebtorName(item));
  const [supplierName, setSupplierName] = useState(() => extractSupplierName(item));

  useEffect(() => {
    if (item) {
      setDebtorName(extractDebtorName(item));
      setSupplierName(extractSupplierName(item));
      setDraft(null);
    }
  }, [item]);

  if (!item) return null;

  const generateDraft = async () => {
    setIsLoading(true);
    setDraft(null);
    try {
      const response = await fetch('/api/ai/draft-dispute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          item, 
          debtorName: debtorName.trim(), 
          supplierName: supplierName.trim() 
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to generate draft.');
      }

      const data = await response.json();
      setDraft(data.draft);
    } catch (err: any) {
      console.error(err);
      const dName = debtorName.trim() || 'Accounts Payable Team';
      const sName = supplierName.trim() || item.vendor || 'Supplier';

      setDraft(
        `Subject: Discrepancy Notice: Invoice ${item.invoiceNumber} / PO ${item.poNumber} - ${dName}\n\n` +
        `Dear ${sName} Accounts Payable Team,\n\n` +
        `We are writing on behalf of ${dName} regarding a 3-way match discrepancy identified on Invoice ${item.invoiceNumber} against PO ${item.poNumber}.\n\n` +
        `Item: ${item.itemCode} - ${item.itemDescription}\n` +
        `Discrepancy Details:\n${item.discrepancyDetails.map((d) => `- ${d}`).join('\n')}\n\n` +
        `Please review these details and issue a credit memo or revised invoice at your earliest convenience.\n\n` +
        `Thank you,\n` +
        `${dName} Accounts Payable Team`
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!draft) return;
    navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 shadow-xl text-slate-800 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="w-9 h-9 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Vendor Dispute Draft Generator</h3>
            <p className="text-xs text-slate-500">Draft AP dispute email using Debtor & Supplier details</p>
          </div>
        </div>

        {/* Debtor & Supplier Editable Fields */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-2.5 bg-blue-50/50 border border-blue-200 rounded-md">
            <label className="flex items-center gap-1.5 font-bold text-blue-900 mb-1 text-[11px]">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
              Debtor / Customer / Store:
            </label>
            <input
              type="text"
              value={debtorName}
              onChange={(e) => setDebtorName(e.target.value)}
              placeholder="e.g. Acme Hardware Store"
              className="w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded text-slate-800 font-medium text-xs focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
          </div>

          <div className="p-2.5 bg-amber-50/50 border border-amber-200 rounded-md">
            <label className="flex items-center gap-1.5 font-bold text-amber-900 mb-1 text-[11px]">
              <UserCheck className="w-3.5 h-3.5 text-amber-600" />
              Supplier / Vendor:
            </label>
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="e.g. Apex Hardware Supplies Wholesale"
              className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded text-slate-800 font-medium text-xs focus:outline-none focus:ring-1 focus:ring-amber-600"
            />
          </div>
        </div>

        {/* Item Summary */}
        <div className="my-3 p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1">
          <div className="font-bold text-slate-900">{item.itemCode} - {item.itemDescription}</div>
          <div className="text-slate-600 flex items-center gap-3">
            <span>PO: <strong className="text-blue-700">{item.poNumber}</strong></span>
            <span>Inv: <strong className="text-amber-800">{item.invoiceNumber}</strong></span>
            <span>GRN: <strong className="text-emerald-700">{item.grnNumber}</strong></span>
          </div>
          <div className="text-rose-700 font-semibold pt-1">
            Cause: {item.discrepancyDetails.join(' | ')}
          </div>
        </div>

        {!draft ? (
          <div className="py-6 text-center space-y-4">
            <p className="text-xs text-slate-600">
              Click below to generate a tailored dispute email from <strong>{debtorName || 'Debtor'}</strong> to <strong>{supplierName || 'Supplier'}</strong>.
            </p>
            <button
              onClick={generateDraft}
              disabled={isLoading || !debtorName.trim() || !supplierName.trim()}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs rounded-md transition shadow-md cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Draft...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Draft Dispute Email with AI
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">Generated Email Draft:</label>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={10}
              className="w-full bg-white border border-slate-200 rounded-md p-3 text-xs text-slate-800 font-mono focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            />
            <div className="flex items-center justify-between pt-2">
              <button
                onClick={generateDraft}
                className="text-xs text-slate-500 hover:text-blue-600 flex items-center gap-1 font-medium cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Regenerate
              </button>

              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-md transition shadow-xs cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied to Clipboard!' : 'Copy Email Text'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
