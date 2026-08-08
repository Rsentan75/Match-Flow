import React, { useState } from 'react';
import { MatchSummary } from '../types';
import { 
  CheckCircle2, 
  AlertTriangle, 
  DollarSign, 
  PieChart as PieIcon, 
  FileCheck, 
  Layers
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';

interface MatchingSummaryProps {
  summary: MatchSummary;
  onExportClick: () => void;
  canExport: boolean;
  approvedCount?: number;
}

export const MatchingSummary: React.FC<MatchingSummaryProps> = ({
  summary,
  onExportClick,
  canExport,
  approvedCount,
}) => {
  const [chartMode, setChartMode] = useState<'flagged' | 'overall'>('overall');

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount || 0);
  };

  // Data for Flagged Categories Pie Chart with all 8 requested discrepancy categories (Red, Pink, Blue, Purple, Orange, Teal, Yellow, Light Brown)
  const allCategories = [
    { name: 'Duplicate', value: summary.duplicateCount, color: '#dc2626' }, // Red
    { name: 'Damaged Goods', value: summary.damagedGoodsCount, color: '#db2777' }, // Pink
    { name: 'Missing Goods Received Note', value: summary.missingGRNCount, color: '#2563eb' }, // Blue
    { name: 'Missing Purchase Order', value: summary.missingPOCount, color: '#9333ea' }, // Purple
    { name: 'Quantity Mismatch', value: summary.qtyMismatchCount, color: '#ea580c' }, // Orange
    { name: 'Missing Invoice', value: summary.unbilledGRNCount, color: '#0d9488' }, // Teal
    { name: 'Total Amount Mismatch', value: summary.totalVarianceCount, color: '#eab308' }, // Yellow
    { name: 'Unit Price Mismatch', value: summary.priceVarianceCount, color: '#965a27' }, // Light Brown
  ];

  const flaggedData = allCategories.filter((item) => item.value > 0);

  // Fallback if no flagged items exist
  const hasFlaggedItems = flaggedData.length > 0;

  // Data for Overall Match Status Pie Chart
  const overallData = [
    { name: 'Passed Matches', value: summary.passedCount, color: '#10b981' },
    { name: 'Flagged Discrepancies', value: summary.discrepancyCount, color: '#e11d48' },
  ].filter((item) => item.value > 0);

  return (
    <div className="space-y-6 mb-8">
      {/* Top Banner with Key Highlights & Export Button */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs text-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
              <PieIcon className="w-4 h-4" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">3-Way Matching Analysis Results</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Automated reconciliation across Purchase Orders, Goods Received Notes, and Vendor Invoices
          </p>
        </div>

        <button
          onClick={onExportClick}
          disabled={!canExport}
          className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-md transition shadow-md shadow-emerald-100 shrink-0 cursor-pointer"
        >
          <FileCheck className="w-4 h-4" />
          Export Total ({approvedCount !== undefined ? approvedCount : 0}) to Google Sheet
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Total Billed */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Total Invoiced Amount</span>
            <div className="w-7 h-7 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-800 mt-1">
            {formatCurrency(summary.totalBilledAmount)}
          </div>
          <p className="text-xs text-slate-500 mt-2">Across all submitted AP vendor invoices</p>
        </div>

        {/* Card 2: Passed Amount */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wide">Approved for Payment</span>
            <div className="w-7 h-7 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
              <FileCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-800 mt-1">
            {formatCurrency(summary.passedBilledAmount)}
          </div>
          <p className="text-xs text-slate-500 mt-2">Verified & safe to disburse funds</p>
        </div>

        {/* Card 3: Discrepancy Amount */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-rose-600 uppercase tracking-wide">Held Discrepancies</span>
            <div className="w-7 h-7 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-800 mt-1">
            {formatCurrency(summary.discrepancyAmount)}
          </div>
          <p className="text-xs text-slate-500 mt-2">Blocked pending vendor dispute draft</p>
        </div>
      </div>

      {/* Categorization Pie Chart Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-4">
          <div className="flex items-center gap-2">
            {chartMode === 'overall' ? (
              <Layers className="w-5 h-5 text-blue-500" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-500" />
            )}
            <h3 className="text-sm font-bold text-slate-800">
              {chartMode === 'overall' ? 'Overall Match Status' : 'Flagged Categorization Distribution'}
            </h3>
          </div>

          {/* Toggle buttons: Overall Status (default) first, Flagged Categories second */}
          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setChartMode('overall')}
              className={`px-3 py-1 rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                chartMode === 'overall'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-blue-500" />
              Overall Status
            </button>
            <button
              onClick={() => setChartMode('flagged')}
              className={`px-3 py-1 rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                chartMode === 'flagged'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              Flagged Categories
            </button>
          </div>
        </div>

        {chartMode === 'flagged' ? (
          hasFlaggedItems ? (
            <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-6">
              {/* Pie Chart Visualization */}
              <div className="md:col-span-7 h-64 w-full relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={flaggedData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={4}
                      dataKey="value"
                      label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      labelLine={{ strokeWidth: 1, stroke: '#94a3b8' }}
                    >
                      {flaggedData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number, name: string) => [`${val} record(s)`, name]}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '8px',
                        border: 'none',
                        color: '#ffffff',
                        fontSize: '12px',
                        padding: '8px 12px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                      }}
                      itemStyle={{ color: '#ffffff', fontWeight: 600 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Legend & Breakdown Badges */}
              <div className="md:col-span-5 space-y-2 bg-slate-50/80 p-4 rounded-xl border border-slate-200/80 max-h-[320px] overflow-y-auto">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Category Breakdown (8 Types)</h4>
                {allCategories.map((item) => (
                  <div
                    key={item.name}
                    className={`flex items-center justify-between text-xs font-medium p-2 rounded-lg border transition ${
                      item.value > 0
                        ? 'bg-white border-slate-200/80 shadow-2xs text-slate-800'
                        : 'bg-slate-50 border-slate-200/40 text-slate-400 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate font-semibold">{item.name}</span>
                    </div>
                    <span
                      className={`font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0 ${
                        item.value > 0 ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-emerald-600 bg-emerald-50/60 rounded-xl border border-emerald-200 flex flex-col items-center justify-center gap-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
              <p className="font-bold text-sm text-emerald-800">Perfect Match! No Flagged Discrepancies Found.</p>
              <p className="text-emerald-600">All purchase orders, receiving notes, and invoices match cleanly.</p>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-6">
            <div className="md:col-span-7 h-64 w-full relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={overallData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={4}
                    dataKey="value"
                    label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                    labelLine={{ strokeWidth: 1, stroke: '#94a3b8' }}
                  >
                    {overallData.map((entry, index) => (
                      <Cell key={`cell-overall-${index}`} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: number, name: string) => [`${val} record(s)`, name]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '8px',
                      border: 'none',
                      color: '#ffffff',
                      fontSize: '12px',
                      padding: '8px 12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="md:col-span-5 space-y-2.5 bg-slate-50/80 p-4 rounded-xl border border-slate-200/80">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Overall Match Ratio</h4>
              {overallData.map((item) => (
                <div key={item.name} className="flex items-center justify-between text-xs font-medium p-2 bg-white rounded-lg border border-slate-200/60 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="text-slate-700 font-semibold">{item.name}</span>
                  </div>
                  <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

