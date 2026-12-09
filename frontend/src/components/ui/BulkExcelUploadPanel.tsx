import React, { useRef, useState } from 'react';
import type { AxiosResponse } from 'axios';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { SubmitButton } from './FormControls';

export interface BulkImportErrorRow {
  row: number;
  label: string;
  reason: string;
  type: 'duplicate' | 'validation';
}

export interface BulkImportResult {
  totalRows: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  errors: BulkImportErrorRow[];
}

interface BulkExcelUploadPanelProps {
  entityLabel: 'Vendors' | 'Employees';
  templateFilename: string;
  expectedColumns: Array<{ name: string; required?: boolean }>;
  onDownloadTemplate: () => Promise<AxiosResponse<Blob>>;
  onUpload: (file: File) => Promise<AxiosResponse<{ data: BulkImportResult }>>;
  onSuccess: (result: BulkImportResult) => void;
  onCancel?: () => void;
}

export const BulkExcelUploadPanel: React.FC<BulkExcelUploadPanelProps> = ({
  entityLabel,
  templateFilename,
  expectedColumns,
  onDownloadTemplate,
  onUpload,
  onSuccess,
  onCancel,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [result, setResult] = useState<BulkImportResult | null>(null);

  const acceptFile = (file?: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setUploadError('Please select a valid .xlsx Excel workbook or .csv spreadsheet.');
      return;
    }
    setUploadError('');
    setResult(null);
    setSelectedFile(file);
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const resp = await onDownloadTemplate();
      const blob = new Blob([resp.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = templateFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast(`${entityLabel} sample template downloaded`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to download template'), 'error');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || uploading) return;
    setUploading(true);
    setUploadError('');
    try {
      const resp = await onUpload(selectedFile);
      const summary = resp.data.data;
      setResult(summary);
      if (summary.importedCount > 0) {
        showToast(
          `Imported ${summary.importedCount} ${entityLabel.toLowerCase()} successfully`,
          'success'
        );
        onSuccess(summary);
      } else {
        showToast('No new records imported. Review row notes below.', 'info');
      }
    } catch (err) {
      const msg = extractErrorMessage(err, 'Bulk upload failed');
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <form onSubmit={handleUploadSubmit} className="space-y-4">
      {/* Step 1: Template Download & Expected Columns */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Step 1: Prepare your {entityLabel} Excel / CSV Sheet
              </p>
              <p className="text-[11px] text-slate-500">
                Download the ready-to-use .xlsx template with sample headers and formatting.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={downloadingTemplate}
            onClick={handleDownloadTemplate}
            className="btn-wave btn-wave-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            {downloadingTemplate ? 'Downloading...' : 'Download .xlsx Template'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {expectedColumns.map((col) => (
            <span
              key={col.name}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                col.required
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {col.name}
              {col.required ? ' *' : ''}
            </span>
          ))}
        </div>
      </div>

      {/* Step 2: File Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          acceptFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          dragging
            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
            : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-white dark:bg-slate-900'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          onChange={(e) => acceptFile(e.target.files?.[0])}
        />
        <Upload className="w-7 h-7 mx-auto text-emerald-600 mb-2" />
        {selectedFile ? (
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{selectedFile.name}</span>
              <span className="text-[10px] text-emerald-600">
                ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
              <button
                type="button"
                aria-label="Clear selected file"
                onClick={(ev) => {
                  ev.stopPropagation();
                  setSelectedFile(null);
                  setResult(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="p-0.5 hover:text-rose-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400">Click or drop another file to replace</p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Drag &amp; drop your Excel (.xlsx) or CSV (.csv) file here
            </p>
            <p className="text-[11px] text-slate-400">
              or click to browse from your computer (up to 1,000 rows per upload)
            </p>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
          {uploadError}
        </div>
      )}

      {/* Result Summary & Row Errors */}
      {result && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
              <p className="text-[10px] text-slate-500 uppercase">Total Rows</p>
              <p className="font-bold text-sm mt-0.5">{result.totalRows}</p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800">
              <p className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase">Imported</p>
              <p className="font-bold text-sm text-emerald-700 dark:text-emerald-300 mt-0.5 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {result.importedCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800">
              <p className="text-[10px] text-amber-700 dark:text-amber-300 uppercase">Duplicates Skipped</p>
              <p className="font-bold text-sm text-amber-700 dark:text-amber-300 mt-0.5">
                {result.skippedCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800">
              <p className="text-[10px] text-rose-700 dark:text-rose-300 uppercase">Validation Errors</p>
              <p className="font-bold text-sm text-rose-700 dark:text-rose-300 mt-0.5">
                {result.failedCount}
              </p>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                Skipped &amp; Validation Issues ({result.errors.length})
              </p>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                {result.errors.map((err, idx) => (
                  <div key={`${err.row}-${idx}`} className="px-3 py-1.5 flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        Row {err.row}
                      </span>{' '}
                      <span className="text-slate-500">({err.label})</span> —{' '}
                      <span className={err.type === 'duplicate' ? 'text-amber-600' : 'text-rose-600'}>
                        {err.reason}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="btn-wave btn-wave-secondary h-10 px-4 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors"
          >
            Close
          </button>
        )}
        <SubmitButton
          loading={uploading}
          disabled={!selectedFile}
          label={`Upload & Import ${entityLabel}`}
          loadingLabel={`Importing ${entityLabel}...`}
        />
      </div>
    </form>
  );
};
