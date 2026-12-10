export const MAX_UPLOAD_MB = 50;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
// Slight headroom below 50 MB so multipart/form-data overhead never trips Supabase's 50 MB limit
const TARGET_COMPRESSED_BYTES = Math.floor(48.5 * 1024 * 1024);

export interface CompressionProgress {
  percent: number;
  status: string;
}

export interface CompressionResult {
  file: File;
  originalSize: number;
  finalSize: number;
  compressed: boolean;
  exceedsLimit: boolean;
  reason?: string;
}

export interface BatchCompressionProgress {
  fileName: string;
  originalSize: number;
  currentIndex: number;
  totalFiles: number;
  percent: number;
  status: string;
}

export interface BatchCompressionResult {
  validFiles: File[];
  rejected: Array<{
    fileName: string;
    originalSize: number;
    finalSize: number;
    reason?: string;
  }>;
  compressedCount: number;
  totalBefore: number;
  totalAfter: number;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isCompressibleImage(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  if (type === 'image/svg+xml' || name.endsWith('.svg')) return false;
  if (type === 'image/gif' || name.endsWith('.gif')) return false;
  if (type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|bmp|avif)$/i.test(name);
}

function isPdfFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  return type === 'application/pdf' || name.endsWith('.pdf');
}

function replaceExtension(filename: string, newExt: string): string {
  const dot = filename.lastIndexOf('.');
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  return `${base}.${newExt}`;
}

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode image'));
      el.src = url;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function compressImageInBrowser(
  file: File,
  onProgress?: (p: CompressionProgress) => void,
  targetBytes: number = TARGET_COMPRESSED_BYTES,
  maxBytes: number = MAX_UPLOAD_BYTES
): Promise<CompressionResult> {
  onProgress?.({ percent: 15, status: 'Reading image in browser...' });

  let source: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  try {
    source = await decodeImageSource(file);
  } catch {
    return {
      file,
      originalSize: file.size,
      finalSize: file.size,
      compressed: false,
      exceedsLimit: file.size > maxBytes,
      reason: 'This image format could not be compressed in the browser.',
    };
  }

  try {
    const origW = source.width;
    const origH = source.height;
    const maxBrowserEdge = 8192;
    const initialScale = Math.min(1, maxBrowserEdge / Math.max(origW, origH, 1));

    const originalType = (file.type || '').toLowerCase();
    const targetMime = originalType === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const targetExt = targetMime === 'image/webp' ? 'webp' : 'jpg';

    // Progressive quality-preserving -> heavy attempts
    const attempts: Array<{ scale: number; quality: number; label: string }> = [
      { scale: initialScale, quality: 0.90, label: 'Optimizing at original resolution...' },
      { scale: initialScale, quality: 0.80, label: 'Balancing quality and file size...' },
      { scale: initialScale * 0.82, quality: 0.80, label: 'Gently resizing while preserving clarity...' },
      { scale: initialScale * 0.68, quality: 0.75, label: 'Reducing dimensions for 50 MB box limit...' },
      { scale: initialScale * 0.54, quality: 0.70, label: 'Applying deeper compression...' },
      { scale: initialScale * 0.42, quality: 0.64, label: 'Applying high compression...' },
      { scale: initialScale * 0.32, quality: 0.56, label: 'Applying heavy compression...' },
      { scale: initialScale * 0.24, quality: 0.48, label: 'Final heavy compression pass...' },
    ];

    let bestBlob: Blob | null = null;

    for (let i = 0; i < attempts.length; i++) {
      const step = attempts[i];
      const pct = Math.min(92, 22 + Math.round(((i + 1) / attempts.length) * 70));
      onProgress?.({ percent: pct, status: step.label });

      const w = Math.max(1, Math.round(origW * step.scale));
      const h = Math.max(1, Math.round(origH * step.scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      if (targetMime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      source.draw(ctx, w, h);

      const blob = await canvasToBlob(canvas, targetMime, step.quality);
      canvas.width = 0;
      canvas.height = 0;

      if (!blob) continue;
      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }

      if (blob.size <= targetBytes) {
        // Keep original if compression somehow made it larger
        if (blob.size >= file.size && file.size <= maxBytes) {
          return {
            file,
            originalSize: file.size,
            finalSize: file.size,
            compressed: false,
            exceedsLimit: false,
          };
        }
        const compressedFile = new File([blob], replaceExtension(file.name, targetExt), {
          type: targetMime,
          lastModified: Date.now(),
        });
        onProgress?.({ percent: 100, status: 'Compressed' });
        return {
          file: compressedFile,
          originalSize: file.size,
          finalSize: compressedFile.size,
          compressed: true,
          exceedsLimit: false,
        };
      }
    }

    if (bestBlob && bestBlob.size < file.size) {
      const compressedFile = new File([bestBlob], replaceExtension(file.name, targetExt), {
        type: targetMime,
        lastModified: Date.now(),
      });
      return {
        file: compressedFile,
        originalSize: file.size,
        finalSize: compressedFile.size,
        compressed: true,
        exceedsLimit: compressedFile.size > maxBytes,
        reason:
          compressedFile.size > maxBytes
            ? 'Even after heavy in-browser compression, this image still exceeds the 50 MB limit.'
            : undefined,
      };
    }

    return {
      file,
      originalSize: file.size,
      finalSize: file.size,
      compressed: false,
      exceedsLimit: file.size > maxBytes,
      reason:
        file.size > maxBytes
          ? 'Even after heavy in-browser compression, this image still exceeds 50 MB.'
          : undefined,
    };
  } finally {
    source.cleanup();
  }
}

async function compressPdfInBrowser(
  file: File,
  onProgress?: (p: CompressionProgress) => void,
  targetBytes: number = TARGET_COMPRESSED_BYTES,
  maxBytes: number = MAX_UPLOAD_BYTES
): Promise<CompressionResult> {
  onProgress?.({ percent: 8, status: 'Reading PDF in browser...' });

  let originalBytes: Uint8Array;
  try {
    originalBytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return {
      file,
      originalSize: file.size,
      finalSize: file.size,
      compressed: false,
      exceedsLimit: file.size > maxBytes,
      reason: 'Could not read this PDF file in the browser.',
    };
  }

  let bestBytes: Uint8Array | null = null;

  // Pass 1: Strictly lossless optimization via pdf-lib
  try {
    onProgress?.({ percent: 15, status: 'Optimizing PDF structure (lossless)...' });
    const { PDFDocument } = await import('pdf-lib');
    const srcDoc = await PDFDocument.load(originalBytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    const optimizedBytes = await srcDoc.save({
      useObjectStreams: true,
      addDefaultPage: false,
    });

    if (optimizedBytes.byteLength < file.size) {
      bestBytes = optimizedBytes;
    }

    if (optimizedBytes.byteLength <= targetBytes) {
      const compressedFile = new File([new Uint8Array(optimizedBytes)], file.name, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });
      onProgress?.({ percent: 100, status: 'Compressed under 50 MB (lossless)' });
      return {
        file: compressedFile,
        originalSize: file.size,
        finalSize: compressedFile.size,
        compressed: true,
        exceedsLimit: false,
      };
    }
  } catch {
    // Continue to rasterized compression passes below
  }

  // Pass 2+: Progressive visually-lossless -> heavy compression via pdfjs-dist + pdf-lib
  let pdfJsDoc: any = null;
  try {
    onProgress?.({ percent: 22, status: 'Loading PDF compression engine...' });
    const [{ PDFDocument }, pdfjsLib] = await Promise.all([
      import('pdf-lib'),
      import('pdfjs-dist'),
    ]);

    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }

    const loadingTask = pdfjsLib.getDocument({ data: originalBytes.slice() });
    pdfJsDoc = await loadingTask.promise;
    const totalPages: number = pdfJsDoc.numPages || 0;

    if (totalPages === 0) {
      throw new Error('PDF contains no readable pages.');
    }

    const passes: Array<{
      scale: number;
      maxEdge: number;
      quality: number;
      label: string;
    }> = [
      { scale: 1.8, maxEdge: 2600, quality: 0.88, label: 'High-quality PDF compression' },
      { scale: 1.4, maxEdge: 2100, quality: 0.78, label: 'Balanced PDF compression' },
      { scale: 1.1, maxEdge: 1700, quality: 0.65, label: 'Deep PDF compression' },
      { scale: 0.85, maxEdge: 1400, quality: 0.50, label: 'Heavy PDF compression' },
    ];

    for (let passIdx = 0; passIdx < passes.length; passIdx++) {
      const pass = passes[passIdx];
      const passBasePct = 24 + Math.round((passIdx / passes.length) * 70);
      const passSpanPct = Math.round(70 / passes.length);

      const outDoc = await PDFDocument.create();
      let runningBytes = 0;
      let abortedEarly = false;

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const pct = Math.min(95, passBasePct + Math.round((pageNum / totalPages) * passSpanPct));
        onProgress?.({
          percent: pct,
          status: `${pass.label} (page ${pageNum}/${totalPages})...`,
        });

        const page = await pdfJsDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const maxBaseEdge = Math.max(baseViewport.width, baseViewport.height, 1);
        const effectiveScale = Math.min(pass.scale, pass.maxEdge / maxBaseEdge);
        const viewport = page.getViewport({ scale: Math.max(0.25, effectiveScale) });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          page.cleanup();
          continue;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        const blob = await canvasToBlob(canvas, 'image/jpeg', pass.quality);

        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();

        if (!blob) continue;

        runningBytes += blob.size;
        if (runningBytes > targetBytes && passIdx < passes.length - 1) {
          abortedEarly = true;
          break;
        }

        const jpgBytes = new Uint8Array(await blob.arrayBuffer());
        const jpgImage = await outDoc.embedJpg(jpgBytes);
        const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
        outPage.drawImage(jpgImage, {
          x: 0,
          y: 0,
          width: baseViewport.width,
          height: baseViewport.height,
        });

        await new Promise((r) => setTimeout(r, 0));
      }

      if (abortedEarly) {
        continue;
      }

      const outBytes = await outDoc.save({ useObjectStreams: true });
      if (!bestBytes || outBytes.byteLength < bestBytes.byteLength) {
        bestBytes = outBytes;
      }

      if (outBytes.byteLength <= targetBytes) {
        const compressedFile = new File([new Uint8Array(outBytes)], file.name, {
          type: 'application/pdf',
          lastModified: Date.now(),
        });
        onProgress?.({ percent: 100, status: 'Compressed under 50 MB' });
        return {
          file: compressedFile,
          originalSize: file.size,
          finalSize: compressedFile.size,
          compressed: true,
          exceedsLimit: false,
        };
      }
    }

    if (bestBytes && bestBytes.byteLength < file.size) {
      const compressedFile = new File([new Uint8Array(bestBytes)], file.name, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });
      return {
        file: compressedFile,
        originalSize: file.size,
        finalSize: compressedFile.size,
        compressed: true,
        exceedsLimit: compressedFile.size > maxBytes,
        reason:
          compressedFile.size > maxBytes
            ? 'Even after heavy in-browser compression, this PDF still exceeds 50 MB. Please split or reduce the PDF under 50 MB.'
            : undefined,
      };
    }

    return {
      file,
      originalSize: file.size,
      finalSize: file.size,
      compressed: false,
      exceedsLimit: file.size > maxBytes,
      reason: 'Even after heavy in-browser compression, this PDF still exceeds 50 MB. Please split or reduce the PDF under 50 MB.',
    };
  } catch {
    const finalSize = bestBytes ? Math.min(bestBytes.byteLength, file.size) : file.size;
    return {
      file,
      originalSize: file.size,
      finalSize,
      compressed: Boolean(bestBytes && bestBytes.byteLength < file.size),
      exceedsLimit: finalSize > maxBytes,
      reason: 'This PDF could not be compressed below 50 MB in the browser (it may be password-protected or too large). Please upload a PDF under 50 MB.',
    };
  } finally {
    if (pdfJsDoc && typeof pdfJsDoc.destroy === 'function') {
      try {
        await pdfJsDoc.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

/**
 * 100% browser-side single-file check and compression (zero server / Vercel usage).
 */
export async function compressFileToLimit(
  file: File,
  onProgress?: (progress: CompressionProgress) => void,
  targetBytes: number = TARGET_COMPRESSED_BYTES,
  maxBytes: number = MAX_UPLOAD_BYTES
): Promise<CompressionResult> {
  if (file.size <= maxBytes && file.size <= targetBytes) {
    return {
      file,
      originalSize: file.size,
      finalSize: file.size,
      compressed: false,
      exceedsLimit: false,
    };
  }

  if (isCompressibleImage(file)) {
    return compressImageInBrowser(file, onProgress, targetBytes, maxBytes);
  }

  if (isPdfFile(file)) {
    return compressPdfInBrowser(file, onProgress, targetBytes, maxBytes);
  }

  onProgress?.({ percent: 45, status: 'Checking file compression options...' });
  await new Promise((r) => setTimeout(r, 200));
  onProgress?.({ percent: 100, status: 'File exceeds 50 MB limit' });

  return {
    file,
    originalSize: file.size,
    finalSize: file.size,
    compressed: false,
    exceedsLimit: file.size > maxBytes,
    reason: 'This file format exceeds 50 MB and cannot be compressed under 50 MB in the browser. Please reduce its size and upload a file under 50 MB.',
  };
}

/**
 * 100% browser-side per-box (50 MB total) batch compression.
 * - If existingBytes + sum(files) <= 50 MB, returns all files untouched (0% compression).
 * - If existingBytes + sum(files) > 50 MB, proportionally compresses images and PDFs so the entire box fits under 50 MB.
 * - Only rejects with an error if the box total still exceeds 50 MB even after heavy compression.
 */
export async function compressFilesToBoxLimit(
  files: File[],
  existingBytes: number = 0,
  onProgress?: (progress: BatchCompressionProgress) => void
): Promise<BatchCompressionResult> {
  const batchOriginalBytes = files.reduce((sum, f) => sum + f.size, 0);

  // Fast path: combined box total is already <= 50 MB — zero delay, zero compression
  if (existingBytes + batchOriginalBytes <= MAX_UPLOAD_BYTES) {
    return {
      validFiles: files,
      rejected: [],
      compressedCount: 0,
      totalBefore: batchOriginalBytes,
      totalAfter: batchOriginalBytes,
    };
  }

  const remainingHardBytes = Math.max(0, MAX_UPLOAD_BYTES - existingBytes);
  const remainingTargetBytes = Math.max(0, TARGET_COMPRESSED_BYTES - existingBytes);

  if (remainingHardBytes === 0) {
    return {
      validFiles: [],
      rejected: [
        {
          fileName: files.length === 1 ? files[0].name : `${files.length} selected files`,
          originalSize: batchOriginalBytes,
          finalSize: batchOriginalBytes,
          reason: `This upload box has already used ${formatFileSize(existingBytes)} of its ${MAX_UPLOAD_MB} MB limit. Remove existing files to add more.`,
        },
      ],
      compressedCount: 0,
      totalBefore: batchOriginalBytes,
      totalAfter: batchOriginalBytes,
    };
  }

  // Single file exceeding remaining space
  if (files.length === 1) {
    const file = files[0];
    const result = await compressFileToLimit(
      file,
      (p) =>
        onProgress?.({
          fileName: file.name,
          originalSize: file.size,
          currentIndex: 1,
          totalFiles: 1,
          percent: p.percent,
          status: p.status,
        }),
      remainingTargetBytes,
      remainingHardBytes
    );

    if (result.exceedsLimit || existingBytes + result.finalSize > MAX_UPLOAD_BYTES) {
      return {
        validFiles: [],
        rejected: [
          {
            fileName: file.name,
            originalSize: result.originalSize,
            finalSize: result.finalSize,
            reason:
              result.reason ||
              `Even after heavy compression (${formatFileSize(result.finalSize)}), this exceeds the ${formatFileSize(remainingHardBytes)} left in this box.`,
          },
        ],
        compressedCount: 0,
        totalBefore: file.size,
        totalAfter: result.finalSize,
      };
    }

    return {
      validFiles: [result.file],
      rejected: [],
      compressedCount: result.compressed ? 1 : 0,
      totalBefore: file.size,
      totalAfter: result.finalSize,
    };
  }

  // Multi-file batch exceeding remaining 50 MB box budget
  const compressibleEntries: Array<{ idx: number; file: File }> = [];
  let fixedBytes = 0;
  let compressibleOriginalBytes = 0;

  files.forEach((file, idx) => {
    if (isCompressibleImage(file) || isPdfFile(file)) {
      compressibleEntries.push({ idx, file });
      compressibleOriginalBytes += file.size;
    } else {
      fixedBytes += file.size;
    }
  });

  if (compressibleEntries.length === 0 || fixedBytes >= remainingHardBytes) {
    return {
      validFiles: [],
      rejected: [
        {
          fileName: `${files.length} selected files`,
          originalSize: batchOriginalBytes,
          finalSize: batchOriginalBytes,
          reason: `Total size (${formatFileSize(batchOriginalBytes)}) exceeds the ${formatFileSize(remainingHardBytes)} remaining in this box, and these file types cannot be compressed in the browser.`,
        },
      ],
      compressedCount: 0,
      totalBefore: batchOriginalBytes,
      totalAfter: batchOriginalBytes,
    };
  }

  const targetForCompressible = Math.max(0, remainingTargetBytes - fixedBytes);
  const ratio = targetForCompressible / Math.max(1, compressibleOriginalBytes);

  const processed: File[] = [...files];
  let compressedCount = 0;
  let totalBefore = 0;
  let totalAfter = 0;

  for (let i = 0; i < compressibleEntries.length; i++) {
    const { idx, file } = compressibleEntries[i];
    // Proportional per-file budget with a small safety margin and 15 KB minimum floor
    const perFileTarget = Math.max(15 * 1024, Math.floor(file.size * ratio * 0.94));
    const overallPct = Math.min(95, 5 + Math.round(((i + 1) / compressibleEntries.length) * 90));

    onProgress?.({
      fileName: file.name,
      originalSize: file.size,
      currentIndex: i + 1,
      totalFiles: compressibleEntries.length,
      percent: overallPct,
      status: `Compressing for ${MAX_UPLOAD_MB} MB box limit (${i + 1}/${compressibleEntries.length})...`,
    });

    const result = await compressFileToLimit(file, undefined, perFileTarget, MAX_UPLOAD_BYTES);
    processed[idx] = result.file;

    if (result.compressed) {
      compressedCount += 1;
      totalBefore += result.originalSize;
      totalAfter += result.finalSize;
    }

    // Yield briefly so the progress modal updates smoothly across large batches (e.g. 100+ photos)
    if (i % 3 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const finalBatchBytes = processed.reduce((sum, f) => sum + f.size, 0);

  if (existingBytes + finalBatchBytes <= MAX_UPLOAD_BYTES) {
    return {
      validFiles: processed,
      rejected: [],
      compressedCount,
      totalBefore: compressedCount > 0 ? batchOriginalBytes : 0,
      totalAfter: compressedCount > 0 ? finalBatchBytes : 0,
    };
  }

  // Still over 50 MB even after heavy compression across all files in this box -> show exceeded popup
  return {
    validFiles: [],
    rejected: [
      {
        fileName: `${files.length} selected files`,
        originalSize: batchOriginalBytes,
        finalSize: finalBatchBytes,
        reason: `Even after heavy compression (${formatFileSize(batchOriginalBytes)} → ${formatFileSize(finalBatchBytes)}), the total still exceeds the ${formatFileSize(remainingHardBytes)} remaining in this ${MAX_UPLOAD_MB} MB box. Please upload fewer files or smaller files.`,
      },
    ],
    compressedCount: 0,
    totalBefore: batchOriginalBytes,
    totalAfter: finalBatchBytes,
  };
}
