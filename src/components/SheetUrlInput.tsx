import React, { useState } from 'react';
import { 
  FileSpreadsheet, 
  Link2, 
  ArrowRight, 
  Sparkles, 
  CheckCircle2,
  AlertCircle,
  Loader2,
  X
} from 'lucide-react';
import { extractSpreadsheetId } from '../lib/sheets';

interface SheetUrlInputProps {
  onLoadSheet: (spreadsheetId: string, customUrl?: string) => void;
  isLoading: boolean;
  errorMessage?: string | null;
  activeSheetTitle?: string | null;
  savedUrl?: string;
}

export const SheetUrlInput: React.FC<SheetUrlInputProps> = ({
  onLoadSheet,
  isLoading,
  errorMessage,
  activeSheetTitle,
  savedUrl,
}) => {
  const [urlInput, setUrlInput] = useState(() => {
    return savedUrl || localStorage.getItem('ap_assistant_saved_sheet_url') || '';
  });
  const [inputError, setInputError] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [pendingSpreadsheetId, setPendingSpreadsheetId] = useState<string | null>(null);

  // Sync urlInput if savedUrl changes from parent
  React.useEffect(() => {
    if (savedUrl) {
      setUrlInput(savedUrl);
    }
  }, [savedUrl]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setInputError(null);
    if (!urlInput.trim()) {
      setInputError('Please enter a Google Sheet URL or ID.');
      return;
    }

    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      setInputError('Invalid Google Sheet link. Example: https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit');
      return;
    }

    setPendingSpreadsheetId(id);
    setShowConfirmModal(true);
  };

  const handleConfirmExtraction = () => {
    if (!pendingSpreadsheetId) return;
    
    // Persist saved URL to localStorage
    localStorage.setItem('ap_assistant_saved_sheet_url', urlInput.trim());
    
    setShowConfirmModal(false);
    onLoadSheet(pendingSpreadsheetId, urlInput.trim());
  };

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs text-slate-800 mb-8">
        <div className="pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Source Configuration & Connection</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Provide a Google Sheet containing Purchase Orders, Goods Received Notes, and Invoices.
          </p>
        </div>

        {/* Main Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Google Sheet Link or Spreadsheet ID:
          </label>
          
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Link2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-md text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 focus:bg-white transition"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="flex items-center justify-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-sm rounded-md transition shadow-xs disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Fetching Sheets...
                </>
              ) : (
                <>
                  Match
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

          {/* Validation Errors or Connection Status */}
          {(inputError || errorMessage) && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{inputError || errorMessage}</span>
            </div>
          )}

          {activeSheetTitle && !errorMessage && !inputError && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 mt-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>Active Sheet Loaded: <strong className="font-bold text-emerald-900">{activeSheetTitle}</strong></span>
            </div>
          )}
        </form>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-800 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                </div>
                <h3 className="text-base font-bold text-slate-900">Confirm 3-Way Match</h3>
              </div>
              <button
                onClick={() => setShowConfirmModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-4 space-y-3.5 text-xs text-slate-600">
              <p className="text-slate-700 font-medium text-sm">
                Are you sure you want to process 3-Way Matching for this Google Sheet?
              </p>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-800 break-all flex items-start gap-2">
                <Link2 className="w-3.5 h-3.5 shrink-0 text-blue-600 mt-0.5" />
                <span>{urlInput.trim()}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmExtraction}
                className="flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold rounded-lg text-xs transition-colors shadow-xs cursor-pointer"
              >
                <span>Confirm & Match</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};


