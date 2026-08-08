import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { 
  initAuth, 
  googleSignIn, 
  logout, 
  getAccessToken 
} from './lib/firebase';
import { 
  fetchSpreadsheetMetadata, 
  fetchWorksheetRows, 
  parseRowsWithMapping, 
  exportPassedResultsToSheet, 
  createSampleHardwareSheet,
  extractSpreadsheetId 
} from './lib/sheets';
import { perform3WayMatch, calculateSummaryFromResults } from './lib/matchingEngine';
import { 
  SpreadsheetMetadata, 
  SheetSelection, 
  MatchResultItem, 
  MatchSummary,
  ColumnMapping,
  POLineItem,
  GRNLineItem,
  InvoiceLineItem
} from './types';

import { Navbar } from './components/Navbar';
import { SheetUrlInput } from './components/SheetUrlInput';
import { MatchingSummary } from './components/MatchingSummary';
import { MatchTable } from './components/MatchTable';
import { ExportModal } from './components/ExportModal';
import { DisputeEmailModal } from './components/DisputeEmailModal';
import { ExtractedDataModal } from './components/ExtractedDataModal';

import { 
  Sparkles, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  Building2,
  FileSpreadsheet,
  Loader2,
  Check,
  Brain,
  Layers,
  ArrowRight,
  FileText,
  Table,
  Settings2,
  Eye
} from 'lucide-react';

export default function App() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Sheet Data state
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [worksheetRowsMap, setWorksheetRowsMap] = useState<Record<string, string[][]>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isCreatingSampleSheet, setIsCreatingSampleSheet] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // AI Matching state
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [selectionInfo, setSelectionInfo] = useState<SheetSelection | null>(null);

  // Matching Results
  const [matchResults, setMatchResults] = useState<MatchResultItem[]>([]);
  const [matchSummary, setMatchSummary] = useState<MatchSummary | null>(null);

  // Modals
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccessUrl, setExportSuccessUrl] = useState<string | null>(null);
  const [disputeModalItem, setDisputeModalItem] = useState<MatchResultItem | null>(null);

  // Extracted Data Modal State
  const [extractedData, setExtractedData] = useState<{
    pos: POLineItem[];
    grns: GRNLineItem[];
    invoices: InvoiceLineItem[];
  }>({ pos: [], grns: [], invoices: [] });
  const [isExtractedModalOpen, setIsExtractedModalOpen] = useState(false);
  const [extractedActiveTab, setExtractedActiveTab] = useState<'po' | 'grn' | 'invoice'>('po');

  // Saved Sheet URL state
  const [savedUrl, setSavedUrl] = useState(() => {
    return localStorage.getItem('ap_assistant_saved_sheet_url') || '';
  });

  // Initialize Auth & Auto-load saved Google Sheet on startup if present
  useEffect(() => {
    initAuth(
      (u) => {
        setUser(u);
        setNeedsAuth(false);
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
      }
    );
  }, []);

  // On App Start, set saved URL if present in localStorage (no auto-trigger)
  useEffect(() => {
    const saved = localStorage.getItem('ap_assistant_saved_sheet_url');
    if (saved) {
      setSavedUrl(saved);
    }
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setErrorMessage(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setNeedsAuth(false);
      }
    } catch (err: any) {
      console.error('Sign in failed:', err);
      setErrorMessage(`Google Sign-In failed: ${err.message}`);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
  };

  // Heuristic auto-mapper for instant client fallback
  const autoDetectMapping = (sheets: { title: string; headers: string[] }[]) => {
    const findSheet = (keywords: string[]) => {
      const found = sheets.find((s) => keywords.some((kw) => s.title.toLowerCase().includes(kw)));
      return found || sheets[0] || { title: '', headers: [] };
    };

    const poSheet = findSheet(['purchase', 'po', 'order']);
    const grnSheet = findSheet(['goods', 'grn', 'receive', 'receipt', 'warehouse']);
    const invSheet = findSheet(['invoice', 'inv', 'bill', 'ap']);

    const findHeader = (headers: string[], keywords: string[]) => {
      if (!headers || headers.length === 0) return '';
      for (const kw of keywords) {
        const found = headers.find((h) => {
          const cleanH = h.toLowerCase().trim();
          const cleanKW = kw.toLowerCase().trim();
          return cleanH === cleanKW || cleanH.includes(cleanKW) || cleanKW.includes(cleanH);
        });
        if (found) return found;
      }
      return '';
    };

    const poMapping: ColumnMapping = {
      poNumber: findHeader(poSheet.headers, ['po number', 'po ref', 'po reference', 'po #', 'po no', 'purchase order', 'order #', 'order no', 'po']),
      vendor: findHeader(poSheet.headers, ['supplier name', 'supplier', 'vendor name', 'vendor', 'company', 'payee']),
      itemCode: findHeader(poSheet.headers, ['item sku', 'item code', 'sku', 'part #', 'part no', 'code', 'item description', 'description', 'item']),
      itemDescription: findHeader(poSheet.headers, ['item description', 'description', 'item desc', 'product', 'item name', 'particulars']),
      quantity: findHeader(poSheet.headers, ['qty ordered', 'ordered qty', 'qty', 'quantity', 'ordered']),
      unitPrice: findHeader(poSheet.headers, ['unit price ($)', 'unit price', 'price ($)', 'price', 'rate', 'cost']),
      totalAmount: findHeader(poSheet.headers, ['total amount ($)', 'total amount', 'total ($)', 'total', 'line total', 'amount']),
      date: findHeader(poSheet.headers, ['po date', 'order date', 'date']),
    };

    const grnMapping: ColumnMapping = {
      poNumber: findHeader(grnSheet.headers, ['po number', 'po ref', 'po reference', 'po #', 'po no', 'purchase order', 'order #', 'order no', 'po']),
      grnNumber: findHeader(grnSheet.headers, ['grn number', 'grn #', 'grn no', 'receipt #', 'receipt no', 'receipt', 'grn', 'delivery note', 'do number', 'do #']),
      vendor: findHeader(grnSheet.headers, ['supplier name', 'supplier', 'vendor name', 'vendor', 'company']),
      itemCode: findHeader(grnSheet.headers, ['item sku', 'item code', 'sku', 'part #', 'part no', 'item description', 'description', 'item']),
      itemDescription: findHeader(grnSheet.headers, ['item description', 'description', 'item desc', 'product', 'item name']),
      quantity: findHeader(grnSheet.headers, ['qty received', 'received qty', 'qty', 'quantity', 'received']),
      unitPrice: findHeader(grnSheet.headers, ['unit price ($)', 'unit price', 'price', 'cost']),
      totalAmount: findHeader(grnSheet.headers, ['total amount ($)', 'total amount', 'total', 'amount']),
      date: findHeader(grnSheet.headers, ['grn date', 'date received', 'received date', 'receipt date', 'date']),
    };

    const invoiceMapping: ColumnMapping = {
      poNumber: findHeader(invSheet.headers, ['po ref', 'po reference', 'po number', 'po #', 'po no', 'purchase order', 'order #', 'order no', 'po']),
      invoiceNumber: findHeader(invSheet.headers, ['invoice no', 'invoice number', 'invoice #', 'inv no', 'inv #', 'bill no', 'bill #', 'invoice ref', 'invoice']),
      vendor: findHeader(invSheet.headers, ['supplier name', 'supplier', 'vendor name', 'vendor', 'payee', 'biller', 'company']),
      itemCode: findHeader(invSheet.headers, ['item sku', 'item code', 'sku', 'part #', 'part no', 'item description', 'description', 'item']),
      itemDescription: findHeader(invSheet.headers, ['item description', 'description', 'item desc', 'product', 'item name']),
      quantity: findHeader(invSheet.headers, ['qty billed', 'billed qty', 'qty', 'quantity', 'billed']),
      unitPrice: findHeader(invSheet.headers, ['unit price ($)', 'unit price', 'price ($)', 'price', 'rate', 'cost']),
      totalAmount: findHeader(invSheet.headers, ['total amount ($)', 'total amount', 'total billed', 'total ($)', 'total', 'amount']),
      date: findHeader(invSheet.headers, ['invoice date', 'bill date', 'date']),
    };

    return {
      poSheetName: poSheet.title,
      grnSheetName: grnSheet.title,
      invoiceSheetName: invSheet.title,
      poMapping,
      grnMapping,
      invoiceMapping,
    };
  };

  // Process 3-way matching via Gemini AI
  const runGemini3WayMatch = async (
    meta: SpreadsheetMetadata,
    rowsMap: Record<string, string[][]>
  ) => {
    setIsAiProcessing(true);

    try {
      const sheetMetadata = meta.sheets.map((s) => ({
        title: s.title,
        headers: (rowsMap[s.title] && rowsMap[s.title][0]) || [],
        sampleRow: (rowsMap[s.title] && rowsMap[s.title][1]) || [],
      }));

      // Call Gemini 3.6 AI server endpoint
      let sel: SheetSelection | null = null;
      try {
        const res = await fetch('/api/ai/auto-map', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sheetMetadata }),
        });

        if (res.ok) {
          const aiMapping = await res.json();
          if (aiMapping.poSheetName) {
            sel = {
              spreadsheetId: meta.id,
              spreadsheetTitle: meta.title,
              poSheetName: aiMapping.poSheetName || meta.sheets[0]?.title || '',
              grnSheetName: aiMapping.grnSheetName || meta.sheets[0]?.title || '',
              invoiceSheetName: aiMapping.invoiceSheetName || meta.sheets[0]?.title || '',
              poMapping: aiMapping.poMapping,
              grnMapping: aiMapping.grnMapping,
              invoiceMapping: aiMapping.invoiceMapping,
            };
          }
        }
      } catch (e) {
        console.warn('Gemini API call warning, using fallback auto-detection:', e);
      }

      // Fallback if AI server response was incomplete
      if (!sel) {
        const fallback = autoDetectMapping(sheetMetadata);
        sel = {
          spreadsheetId: meta.id,
          spreadsheetTitle: meta.title,
          ...fallback,
        };
      }

      setSelectionInfo(sel);

      const poRows = rowsMap[sel.poSheetName] || [];
      const grnRows = rowsMap[sel.grnSheetName] || [];
      const invRows = rowsMap[sel.invoiceSheetName] || [];

      const parsedPO = parseRowsWithMapping(poRows, sel.poMapping).pos;
      const parsedGRN = parseRowsWithMapping(grnRows, sel.grnMapping).grns;
      const parsedINV = parseRowsWithMapping(invRows, sel.invoiceMapping).invoices;

      setExtractedData({
        pos: parsedPO,
        grns: parsedGRN,
        invoices: parsedINV,
      });

      const { results, summary } = perform3WayMatch(
        parsedPO,
        parsedGRN,
        parsedINV
      );

      setMatchResults(results);
      setMatchSummary(summary);
    } catch (err: any) {
      console.error('Error running 3-way match:', err);
      setErrorMessage(`3-way matching failed: ${err.message}`);
    } finally {
      setIsAiProcessing(false);
    }
  };

  // Load user's Google Sheet and run 3-way matching directly
  const handleLoadSheet = async (
    id: string, 
    customUrl?: string
  ) => {
    setIsLoading(true);
    setErrorMessage(null);

    // Persist sheet link to localStorage so it survives page reloads
    const urlToSave = customUrl || `https://docs.google.com/spreadsheets/d/${id}/edit`;
    localStorage.setItem('ap_assistant_saved_sheet_url', urlToSave);
    setSavedUrl(urlToSave);

    let token = await getAccessToken();
    if (!token && !user) {
      setErrorMessage('Please sign in with Google to access Google Sheets.');
      setIsLoading(false);
      return;
    }

    try {
      if (!token) {
        const signRes = await googleSignIn();
        token = signRes?.accessToken || null;
      }

      if (!token) {
        throw new Error('Access token unavailable.');
      }

      const meta = await fetchSpreadsheetMetadata(id, token);
      setMetadata(meta);
      setSpreadsheetId(id);

      // Fetch row content for all worksheets in parallel
      const rowsMap: Record<string, string[][]> = {};
      await Promise.all(
        meta.sheets.map(async (sheet) => {
          const rows = await fetchWorksheetRows(id, sheet.title, token!);
          rowsMap[sheet.title] = rows;
        })
      );

      setWorksheetRowsMap(rowsMap);

      // Directly run 3-way matching with Gemini AI!
      await runGemini3WayMatch(meta, rowsMap);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Failed to load spreadsheet.');
    } finally {
      setIsLoading(false);
    }
  };

  // Create live sheet in Google Drive via OAuth
  const handleCreateDriveSampleSheet = async () => {
    setIsCreatingSampleSheet(true);
    setErrorMessage(null);

    let token = await getAccessToken();
    if (!token) {
      try {
        const signRes = await googleSignIn();
        token = signRes?.accessToken || null;
      } catch (e: any) {
        setErrorMessage('Google Sign-In is required to create a sheet in your Google Drive.');
        setIsCreatingSampleSheet(false);
        return;
      }
    }

    if (!token) {
      setIsCreatingSampleSheet(false);
      return;
    }

    try {
      const { spreadsheetId: newId } = await createSampleHardwareSheet(token);
      const newUrl = `https://docs.google.com/spreadsheets/d/${newId}/edit`;
      await handleLoadSheet(newId, newUrl);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(`Failed to create sample sheet in Drive: ${err.message}`);
    } finally {
      setIsCreatingSampleSheet(false);
    }
  };

  // Approval & Override Handlers
  const handleToggleApprove = (itemId: string) => {
    setMatchResults((prev) => {
      const next = prev.map((item) => {
        if (item.id === itemId) {
          const newApproved = !item.isApproved;
          return {
            ...item,
            isApproved: newApproved,
            approvalType: newApproved ? (item.status === 'PASSED' ? '3WAY_PASSED' : 'OVERRIDE_APPROVAL') : undefined,
            approvedAt: newApproved ? new Date().toISOString() : undefined,
          };
        }
        return item;
      });
      setMatchSummary(calculateSummaryFromResults(next));
      return next;
    });
  };

  const handleOverrideApprove = (itemId: string, reason?: string) => {
    setMatchResults((prev) => {
      const next = prev.map((item) => {
        if (item.id === itemId) {
          return {
            ...item,
            isApproved: true,
            approvalType: 'OVERRIDE_APPROVAL',
            approvedAt: new Date().toISOString(),
            overrideReason: reason || item.overrideReason || 'Manually overridden discrepancy',
          };
        }
        return item;
      });
      setMatchSummary(calculateSummaryFromResults(next));
      return next;
    });
  };

  const handleBulkApprovePassed = () => {
    setMatchResults((prev) => {
      const next = prev.map((item) => {
        if (item.status === 'PASSED') {
          return {
            ...item,
            isApproved: true,
            approvalType: '3WAY_PASSED',
            approvedAt: item.approvedAt || new Date().toISOString(),
          };
        }
        return item;
      });
      setMatchSummary(calculateSummaryFromResults(next));
      return next;
    });
  };

  const handleUnapproveAll = () => {
    setMatchResults((prev) => {
      const next = prev.map((item) => ({
        ...item,
        isApproved: false,
        approvalType: undefined,
      }));
      setMatchSummary(calculateSummaryFromResults(next));
      return next;
    });
  };

  // Delete Handlers
  const handleDeleteItem = (itemId: string) => {
    setMatchResults((prev) => {
      const next = prev.filter((item) => item.id !== itemId);
      setMatchSummary(calculateSummaryFromResults(next));
      return next;
    });
  };

  const handleDeleteAllItems = () => {
    const emptyResults: MatchResultItem[] = [];
    setMatchResults(emptyResults);
    setMatchSummary(calculateSummaryFromResults(emptyResults));
  };

  // Export Approved Matches
  const handleConfirmExportToSheet = async (tabName: string) => {
    if (!spreadsheetId) return;

    if (spreadsheetId === 'demo-sample-hardware-sheet') {
      alert('You are currently viewing demo data. To write back to a live Google Sheet, please load a real Google Sheet or click "Create Sample Sheet in My Drive"!');
      return;
    }

    setIsExporting(true);
    setExportSuccessUrl(null);

    const token = await getAccessToken();
    if (!token) {
      setErrorMessage('Google Sign-In is required to export back to Google Sheet.');
      setIsExporting(false);
      return;
    }

    const approvedItems = matchResults.filter((r) => r.isApproved);

    try {
      const { sheetTitle } = await exportPassedResultsToSheet(
        spreadsheetId,
        approvedItems,
        matchResults,
        token,
        tabName,
        selectionInfo
      );

      const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
      setExportSuccessUrl(url);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(`Export failed: ${err.message}`);
    } finally {
      setIsExporting(false);
    }
  };

  const approvedCount = matchResults.filter((r) => r.isApproved).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans selection:bg-blue-600 selection:text-white">
      {/* Navigation Header */}
      <Navbar
        user={user}
        needsAuth={needsAuth}
        onLogin={handleLogin}
        onLogout={handleLogout}
        isLoggingIn={isLoggingIn}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Google Sheet Link & Quick Action Section */}
        <SheetUrlInput
          onLoadSheet={(id, customUrl) => handleLoadSheet(id, customUrl)}
          isLoading={isLoading || isAiProcessing}
          errorMessage={errorMessage}
          activeSheetTitle={metadata?.title}
          savedUrl={savedUrl}
        />

        {/* Clean Fresh State when no sheet is loaded */}
        {!metadata && !isLoading && !isAiProcessing && (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center shadow-2xs">
            <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 mx-auto mb-3">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">No Google Sheet Loaded Yet</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Paste your Google Sheet link in the box above and click <strong className="text-slate-800">Match</strong> to begin automated 3-Way Matching across Purchase Orders, Goods Received Notes, and Invoices.
            </p>
          </div>
        )}

        {/* Gemini AI Processing Status Banner */}
        {isAiProcessing && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 flex items-center gap-4 text-blue-900 shadow-xs">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 animate-pulse">
              <Brain className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2 text-blue-950">
                Gemini 3.6 AI Performing 3-Way Match...
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              </h3>
              <p className="text-xs text-blue-700 mt-0.5">
                Automatically scanning worksheet tabs, detecting Purchase Orders, Goods Received Notes, and Vendor Invoices, and executing line-item price & quantity verification.
              </p>
            </div>
          </div>
        )}

        {/* AI Sheet Audit Info Bar */}
        {metadata && selectionInfo && !isAiProcessing && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0 shadow-2xs">
                <Brain className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                  Gemini AI Auto-Match Active
                  <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[10px] font-semibold">
                    100% Automated
                  </span>
                </div>
                <div className="text-slate-500 text-[11px] mt-0.5 flex flex-wrap items-center gap-2">
                  <span>PO Sheet: <strong className="text-slate-800">{selectionInfo.poSheetName}</strong></span>
                  <span>•</span>
                  <span>GRN Sheet: <strong className="text-slate-800">{selectionInfo.grnSheetName}</strong></span>
                  <span>•</span>
                  <span>Invoice Sheet: <strong className="text-slate-800">{selectionInfo.invoiceSheetName}</strong></span>
                </div>
              </div>
            </div>

            {/* Extracted Data Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => { setExtractedActiveTab('po'); setIsExtractedModalOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100/80 text-blue-800 border border-blue-200 font-bold rounded-lg transition-colors text-xs shadow-2xs"
                title="Inspect Purchase Orders"
              >
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>POs ({extractedData.pos.length})</span>
              </button>

              <button
                onClick={() => { setExtractedActiveTab('grn'); setIsExtractedModalOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 border border-emerald-200 font-bold rounded-lg transition-colors text-xs shadow-2xs"
                title="Inspect Goods Received Notes"
              >
                <Table className="w-3.5 h-3.5 text-emerald-600" />
                <span>GRNs ({extractedData.grns.length})</span>
              </button>

              <button
                onClick={() => { setExtractedActiveTab('invoice'); setIsExtractedModalOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100/80 text-amber-800 border border-amber-200 font-bold rounded-lg transition-colors text-xs shadow-2xs"
                title="Inspect Vendor Invoices"
              >
                <Settings2 className="w-3.5 h-3.5 text-amber-600" />
                <span>Invoices ({extractedData.invoices.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Executive Audit Summary Metrics */}
        {matchSummary && !isAiProcessing && (
          <MatchingSummary
            summary={matchSummary}
            onExportClick={() => {
              setExportSuccessUrl(null);
              setIsExportModalOpen(true);
            }}
            canExport={approvedCount > 0}
            approvedCount={approvedCount}
          />
        )}

        {/* Detailed 3-Way Match Line Items Table */}
        {matchResults.length > 0 && !isAiProcessing && (
          <MatchTable
            items={matchResults}
            onDraftDispute={(item) => setDisputeModalItem(item)}
            onViewExtractedSheetData={(tab) => {
              if (tab) setExtractedActiveTab(tab);
              setIsExtractedModalOpen(true);
            }}
            onToggleApprove={handleToggleApprove}
            onOverrideApprove={handleOverrideApprove}
            onBulkApprovePassed={handleBulkApprovePassed}
            onUnapproveAll={handleUnapproveAll}
            onDeleteItem={handleDeleteItem}
            onDeleteAllItems={handleDeleteAllItems}
          />
        )}
      </main>

      {/* Export to Google Sheet Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        approvedItems={matchResults.filter((r) => r.isApproved)}
        spreadsheetTitle={metadata?.title || 'Google Sheet'}
        spreadsheetId={spreadsheetId || ''}
        onConfirmExport={handleConfirmExportToSheet}
        isExporting={isExporting}
        exportSuccessUrl={exportSuccessUrl}
        passedCount={matchResults.filter((r) => r.status === 'PASSED').length}
        onBulkApprovePassed={handleBulkApprovePassed}
      />

      {/* Vendor Dispute Email Generator Modal */}
      <DisputeEmailModal
        item={disputeModalItem}
        onClose={() => setDisputeModalItem(null)}
      />

      {/* Extracted Data Inspector Modal */}
      <ExtractedDataModal
        isOpen={isExtractedModalOpen}
        onClose={() => setIsExtractedModalOpen(false)}
        activeTab={extractedActiveTab}
        setActiveTab={setExtractedActiveTab}
        pos={extractedData.pos}
        grns={extractedData.grns}
        invoices={extractedData.invoices}
        selectionInfo={selectionInfo}
      />
    </div>
  );
}

