'use client';

import type { ChangeEvent, RefObject } from 'react';
import { Upload, Download, Loader2 } from 'lucide-react';
import { UploadLimitNotice } from '@/app/components/FileUploadHelper';

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  onFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onDownloadSample: () => void;
  uploading?: boolean;
};

/** "Bulk Import (.xlsx)" with its "Sample" download right next to it. */
export default function ExcelUploadButtons({ inputRef, onFileChange, onDownloadSample, uploading }: Props) {
  return (
    <div className="flex flex-col items-end gap-1">
      <UploadLimitNotice variant="compact" text="Upload document under 50 MB" />
      <div className={`inline-flex rounded-xl shadow-sm ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
        <label className="cursor-pointer">
          <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={onFileChange} disabled={uploading} className="hidden" />
          <span className="inline-flex items-center gap-2 rounded-l-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">
            {uploading ? <Loader2 size={15} className="animate-spin text-[#8ED26B]" /> : <Upload size={15} className="text-gray-400" />}
            {uploading ? 'Importing…' : 'Bulk Import (.xlsx)'}
          </span>
        </label>
        <button
          type="button"
          onClick={onDownloadSample}
          disabled={uploading}
          title="Download the sample Excel format (dates in DD-MM-YYYY)"
          className="inline-flex items-center gap-1.5 rounded-r-xl border border-l-0 border-gray-200 bg-[#8ED26B]/10 px-3.5 py-2.5 text-sm font-semibold text-[#4E9A2E] transition hover:bg-[#8ED26B]/20"
        >
          <Download size={15} /> Sample
        </button>
      </div>
    </div>
  );
}
