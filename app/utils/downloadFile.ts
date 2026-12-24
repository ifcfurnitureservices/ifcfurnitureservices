// Browser download helpers (photos, signatures, generated PDFs).

/** Saves a Blob as a file. */
export const saveBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};

/** File extension from a URL or content type, defaulting to jpg. */
const extFrom = (url: string, type?: string) => {
  const fromType = type?.split('/')[1]?.replace('jpeg', 'jpg');
  if (fromType && /^[a-z0-9]+$/.test(fromType)) return fromType;
  const m = url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
  return m ? m[1].toLowerCase() : 'jpg';
};

/** Downloads an image (or any file) by URL. Falls back to opening it in a new tab. */
export const downloadFromUrl = async (url: string, baseName: string) => {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    saveBlob(blob, `${baseName}.${extFrom(url, blob.type)}`);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
};

/** Downloads several files one after another (browsers may ask to allow multiple downloads once). */
export const downloadAllFromUrls = async (items: { url: string; name: string }[]) => {
  for (const it of items) {
    await downloadFromUrl(it.url, it.name);
    await new Promise((r) => setTimeout(r, 350));
  }
};

/** Safe file-name piece: "IFSC-DI-00010" → "IFSC-DI-00010", "a/b c" → "a-b-c". */
export const safeFileName = (s: string | null | undefined, fallback = 'order') =>
  (s || fallback).toString().trim().replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '') || fallback;
