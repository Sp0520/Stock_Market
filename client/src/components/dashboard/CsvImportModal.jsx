import React, { useState } from 'react';
import { Upload, X, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { importPortfolioCsvApi } from '../../services/api/wealth.js';

const SAMPLE_CSV = `Symbol,Qty,AvgPrice
RELIANCE,10,2480.50
TCS,5,3890.00
INFY,15,1540.25`;

export function CsvImportModal({ open, onClose, onImported, toast }) {
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setPreview(null);
      setError('');
    };
    reader.readAsText(file);
  };

  const handlePreview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await importPortfolioCsvApi({ csv: csvText, dryRun: true });
      setPreview(res.data);
    } catch (err) {
      setError(err.message || 'Could not parse CSV');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await importPortfolioCsvApi({ csv: csvText, dryRun: false });
      toast?.success(res.message || 'Holdings imported!');
      onImported?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0d1117] border border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <FileSpreadsheet className="w-4 h-4 text-cyan-400" />
            Import Holdings CSV (Zerodha / Groww / Generic)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Upload a `.csv` file or paste rows with Symbol, Qty, and AvgPrice columns.
            </span>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 hover:bg-white/10 text-cyan-300 border border-white/10 cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5" />
              Choose CSV
              <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreview(null);
            }}
            className="w-full rounded-xl bg-slate-950 border border-white/10 p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500/50"
          />

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          {preview && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1.5">
              <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Ready to import {preview.holdings?.length || 0} holding(s)
                {preview.skipped?.length ? ` (${preview.skipped.length} skipped)` : ''}
              </div>
              <div className="max-h-28 overflow-y-auto text-[11px] font-mono text-slate-300 space-y-0.5">
                {(preview.holdings || []).map((h, i) => (
                  <div key={`${h.symbol}_${i}`} className="flex justify-between">
                    <span>{h.symbol}</span>
                    <span>{h.qty} qty @ ₹{h.avgPrice}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-end gap-2 bg-white/[0.02]">
          <button
            type="button"
            onClick={handlePreview}
            disabled={loading || !csvText.trim()}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 disabled:opacity-50"
          >
            Preview Rows
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={loading || !csvText.trim()}
            className="px-4 py-1.5 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-50"
          >
            {loading ? 'Importing...' : 'Import to Portfolio'}
          </button>
        </div>
      </div>
    </div>
  );
}
