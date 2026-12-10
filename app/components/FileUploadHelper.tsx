'use client';

import React, { useCallback, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileWarning, Loader2, Minimize2, X } from 'lucide-react';
import {
  compressFilesToBoxLimit,
  formatFileSize,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
} from '@/app/utils/fileCompression';

export interface OversizedFileError {
  fileName: string;
  originalSize: number;
  finalSize: number;
  reason?: string;
}

interface CompressionState {
  active: boolean;
  fileName: string;
  originalSize: number;
  currentIndex: number;
  totalFiles: number;
  percent: number;
  status: string;
  completedInfo?: {
    compressedCount: number;
    savedSummary: string;
  };
}

/**
 * Compact, non-intrusive notice placed at the top of image/document upload sections.
 */
export function UploadLimitNotice({
  text = `Upload images or documents under ${MAX_UPLOAD_MB} MB`,
  variant = 'banner',
  className = '',
}: {
  text?: string;
  variant?: 'banner' | 'compact';
  className?: string;
}) {
  if (variant === 'compact') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md ${className}`}
      >
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{text}</span>
      </span>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium ${className}`}
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
      <span>{text}</span>
    </div>
  );
}

/**
 * Compact label-side badge showing how much size is left (out of 50 MB)
 * for an upload box based on currently selected files.
 */
export function UploadRemainingBadge({
  files,
  className = '',
}: {
  files: Array<File | null | undefined>;
  className?: string;
}) {
  const usedBytes = files.reduce((sum, f) => sum + (f?.size || 0), 0);

  if (usedBytes === 0) {
    return (
      <span
        className={`inline-flex items-center text-[10px] font-semibold text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${className}`}
      >
        {MAX_UPLOAD_MB} MB left
      </span>
    );
  }

  if (usedBytes <= MAX_UPLOAD_BYTES) {
    const remainingBytes = MAX_UPLOAD_BYTES - usedBytes;
    const isLow = remainingBytes < 10 * 1024 * 1024;
    return (
      <span
        className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
          isLow
            ? 'text-amber-700 bg-amber-50 border-amber-200'
            : 'text-emerald-700 bg-emerald-50 border-emerald-200'
        } ${className}`}
      >
        {formatFileSize(remainingBytes)} left
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${className}`}
    >
      {formatFileSize(usedBytes)} added
    </span>
  );
}

/**
 * Hook providing inbuilt client-side auto-compression (for files > 50 MB)
 * and a popup error modal when a file still exceeds 50 MB after compression.
 */
export function useFileUploadGuard() {
  const [compressionState, setCompressionState] = useState<CompressionState | null>(null);
  const [oversizedErrors, setOversizedErrors] = useState<OversizedFileError[]>([]);

  const clearErrors = useCallback(() => {
    setOversizedErrors([]);
  }, []);

  const processFiles = useCallback(
    async (
      input: FileList | File[] | null | undefined,
      existingFiles?: Array<File | null | undefined>
    ): Promise<File[]> => {
      if (!input) return [];
      const files = Array.from(input);
      if (files.length === 0) return [];

      const existingBytes = (existingFiles || []).reduce((sum, f) => sum + (f?.size || 0), 0);
      const incomingBytes = files.reduce((sum, f) => sum + f.size, 0);

      // Fast path: combined box total is already under 50 MB — zero delay, zero modal
      if (existingBytes + incomingBytes <= MAX_UPLOAD_BYTES) {
        return files;
      }

      setCompressionState({
        active: true,
        fileName: files.length === 1 ? files[0].name : `${files.length} files selected`,
        originalSize: incomingBytes,
        currentIndex: 1,
        totalFiles: files.length,
        percent: 5,
        status: 'Starting inbuilt browser compression...',
      });

      const result = await compressFilesToBoxLimit(files, existingBytes, (progress) => {
        setCompressionState({
          active: true,
          fileName: progress.fileName,
          originalSize: progress.originalSize,
          currentIndex: progress.currentIndex,
          totalFiles: progress.totalFiles,
          percent: progress.percent,
          status: progress.status,
        });
      });

      if (result.compressedCount > 0 && result.rejected.length === 0) {
        setCompressionState({
          active: true,
          fileName: '',
          originalSize: result.totalBefore,
          currentIndex: files.length,
          totalFiles: files.length,
          percent: 100,
          status: 'Ready to upload',
          completedInfo: {
            compressedCount: result.compressedCount,
            savedSummary: `${formatFileSize(result.totalBefore)} → ${formatFileSize(result.totalAfter)}`,
          },
        });
        await new Promise((r) => setTimeout(r, 900));
      }

      setCompressionState(null);

      if (result.rejected.length > 0) {
        setOversizedErrors(result.rejected);
      }

      return result.validFiles;
    },
    []
  );

  const processSingleFile = useCallback(
    async (file: File | null | undefined): Promise<File | null> => {
      if (!file) return null;
      const valid = await processFiles([file]);
      return valid[0] ?? null;
    },
    [processFiles]
  );

  const FileUploadModals = (
    <FileUploadGuardModals
      compressionState={compressionState}
      oversizedErrors={oversizedErrors}
      onCloseError={clearErrors}
    />
  );

  return {
    processFiles,
    processSingleFile,
    isCompressing: Boolean(compressionState?.active),
    FileUploadModals,
  };
}

export function FileUploadGuardModals({
  compressionState,
  oversizedErrors,
  onCloseError,
}: {
  compressionState: CompressionState | null;
  oversizedErrors: OversizedFileError[];
  onCloseError: () => void;
}) {
  return (
    <>
      {/* Inbuilt Browser Compression Modal */}
      {compressionState?.active && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  compressionState.completedInfo
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-blue-50 text-blue-600'
                }`}
              >
                {compressionState.completedInfo ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Minimize2 className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-slate-900">
                  {compressionState.completedInfo
                    ? 'Compression Complete'
                    : `Compressing File Under ${MAX_UPLOAD_MB} MB`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {compressionState.completedInfo
                    ? `${compressionState.completedInfo.compressedCount} file(s) optimized (${compressionState.completedInfo.savedSummary})`
                    : 'Auto-compressing directly in your browser while preserving quality.'}
                </p>
              </div>
            </div>

            {!compressionState.completedInfo && (
              <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 truncate">{compressionState.fileName}</span>
                  <span className="text-slate-500 shrink-0 font-mono">
                    {formatFileSize(compressionState.originalSize)}
                  </span>
                </div>
                {compressionState.totalFiles > 1 && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    File {compressionState.currentIndex} of {compressionState.totalFiles}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-slate-600 flex items-center gap-1.5">
                  {!compressionState.completedInfo && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  )}
                  {compressionState.status}
                </span>
                <span className="font-semibold text-slate-700">{compressionState.percent}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 rounded-full ${
                    compressionState.completedInfo ? 'bg-emerald-500' : 'bg-blue-600'
                  }`}
                  style={{ width: `${compressionState.percent}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup Error Modal when file still exceeds 50 MB after compression */}
      {oversizedErrors.length > 0 && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-red-200 max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-red-50 border-b border-red-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <FileWarning className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-red-900">
                    File Exceeds {MAX_UPLOAD_MB} MB Limit
                  </h3>
                  <p className="text-xs text-red-700">
                    Please upload a file under {MAX_UPLOAD_MB} MB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseError}
                className="p-1.5 rounded-lg text-red-500 hover:bg-red-100 transition-colors"
                aria-label="Close error popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                The following file{oversizedErrors.length > 1 ? 's' : ''} could not be compressed below{' '}
                <span className="font-semibold text-slate-900">{MAX_UPLOAD_MB} MB</span> and{' '}
                {oversizedErrors.length > 1 ? 'were' : 'was'} not added. Please reduce the file size and upload below{' '}
                {MAX_UPLOAD_MB} MB.
              </p>

              <div className="max-h-48 overflow-y-auto space-y-2">
                {oversizedErrors.map((err, idx) => (
                  <div
                    key={`${err.fileName}-${idx}`}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 truncate">{err.fileName}</span>
                      <span className="shrink-0 font-mono text-red-600 font-semibold">
                        {formatFileSize(err.finalSize)}
                      </span>
                    </div>
                    {err.reason && <p className="text-[11px] text-slate-500 mt-1">{err.reason}</p>}
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onCloseError}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                >
                  Upload Below {MAX_UPLOAD_MB} MB
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
