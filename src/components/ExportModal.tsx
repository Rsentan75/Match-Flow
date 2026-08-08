import React, { useState } from 'react';
import { MatchResultItem } from '../types';
import { 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertTriangle, 
  ExternalLink, 
  Loader2, 
  X,
  FileCheck,
  ShieldAlert
} from 'lucide-react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  approvedItems: MatchResultItem[];
  spreadsheetTitle: string;
  spreadsheetId: string;
  onConfirmExport: (tabName: string) => Promise<void>;
  isExporting: boolean;
  exportSuccessUrl?: string | null;
  passedCount?: number;
  onBulkApprovePassed?: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  approvedItems,
  spreadsheetTitle,
  spreadsheetId,
  onConfirmExport,
  isExporting,
  exportSuccessUrl,
  passedCount,
  onBulkApprovePassed,
}) => {
  const [tabName, setTabName] = useState(() => {
    const stored = localStorage.getItem('ap_target_export_tab_name');
    if (!stored || stored === '3-Way Match Results') {
      return 'Approved 3-Way Matches';
    }
    return stored;
  });
  const [hasConfirmed, setHasConfirmed] = useState(false);

  if (!isOpen) return null;

  const handleExport = async () => {
    await onConfirmExport(tabName);
  };

  const handleTabNameChange = (val: string) => {
    setTabName(val);
    localStorage.setItem('ap_target_export_tab_name', val);
  };

  const passedApprovedCount = approvedItems.filter((i) => i.status === 'PASSED').length;
  const overrideApprovedCount = approvedItems.filter((i) => i.status === 'DISCREPANCY').length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-xl text-slate-800 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="w-9 h-9 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <FileCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Export Approved Matches to Google Sheet</h3>
            <p className="text-xs text-slate-500">Syncs only approved 3-way matches and overridden items</p>
          </div>
        </div>

        {exportSuccessUrl ? (
          <div className="py-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h4 className="text-base font-bold text-slate-900">Export & Status Sync Complete!</h4>
            <p className="text-xs text-slate-600">
              Successfully exported <strong>{approvedItems.length}</strong> approved items ({passedApprovedCount} 3-Way Matches + {overrideApprovedCount} Overrides) into tab <strong>"{tabName}"</strong> in spreadsheet <strong>"{spreadsheetTitle}"</strong>, and updated original worksheet match statuses.
            </p>

            <a
              href={exportSuccessUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-md transition shadow-md mt-2"
            >
              <ExternalLink className="w-4 h-4" />
              Open Google Sheet
            </a>
          </div>
        ) : (
          <div className="py-5 space-y-4 text-xs">
            {/* Approved Items Badge Count Summary */}
            <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-lg text-emerald-950 space-y-1">
              <div className="font-bold flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Ready to Export: <strong>{approvedItems.length} Total Items</strong>
                </span>
              </div>
              <p className="text-[11px] text-emerald-800">
                Includes <strong>{passedApprovedCount}</strong> 3-way matched items and <strong>{overrideApprovedCount}</strong> manual discrepancy overrides.
              </p>
            </div>

            {approvedItems.length === 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs space-y-2">
                <div>
                  <strong>No Items Currently Approved!</strong>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    Matched items are not approved by default. Please approve matched items or click "Override" on flagged items in the match table.
                  </p>
                </div>
                {onBulkApprovePassed && passedCount && passedCount > 0 ? (
                  <button
                    type="button"
                    onClick={onBulkApprovePassed}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-md text-xs transition cursor-pointer shadow-2xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve All {passedCount} Matched Items Now
                  </button>
                ) : null}
              </div>
            )}

            {/* Confirmation Banner */}
            <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-md text-amber-900 flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong className="text-amber-800 font-semibold block text-xs mb-1">Export Target Spreadsheet</strong>
                Target Google Sheet: <strong>"{spreadsheetTitle}"</strong> (ID: {spreadsheetId.slice(0, 8)}...).
              </div>
            </div>

            {/* Custom Worksheet Tab Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Worksheet Tab Name:
              </label>
              <input
                type="text"
                value={tabName}
                onChange={(e) => handleTabNameChange(e.target.value)}
                placeholder="e.g. Approved 3-Way Matches"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 font-medium"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Searches for tab <strong>"{tabName || 'Sheet Name'}"</strong>. Clears existing items if found, or creates a new tab if not found.
              </p>
            </div>

            {/* Checkbox Explicit Confirmation */}
            <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={hasConfirmed}
                onChange={(e) => setHasConfirmed(e.target.checked)}
                className="mt-0.5 accent-blue-600 rounded"
              />
              <span className="text-slate-700 text-xs">
                I confirm export of <strong>{approvedItems.length}</strong> total items to tab <strong>"{tabName}"</strong> in <strong>"{spreadsheetTitle}"</strong>.
              </span>
            </label>

            {/* Actions */}
            <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-md text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExport}
                disabled={!hasConfirmed || isExporting || !tabName.trim() || approvedItems.length === 0}
                className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-md transition shadow-md cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Writing to Sheet...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Confirm & Export to Google Sheet
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
