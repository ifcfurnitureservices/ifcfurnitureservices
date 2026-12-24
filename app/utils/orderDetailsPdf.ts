// Builds an "Order Details" PDF (details + before/after photos + signature) in the browser with pdf-lib.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';

export type PdfField = { label: string; value: string };
export type PdfSection = { title: string; fields: PdfField[]; notes?: PdfField[] };
export type PdfPhotoGroup = { title: string; urls: string[]; contain?: boolean };

export type OrderPdfInput = {
  title: string;          // "Order Details"
  subtitle: string;       // Job ID
  status?: string;        // "Completed"
  sections: PdfSection[];
  photoGroups: PdfPhotoGroup[];
};

const A4: [number, number] = [595.28, 841.89];
const M = 40; // margin
const BRAND = rgb(0.31, 0.6, 0.18);   // #4E9A2E
const BRAND_LIGHT = rgb(0.93, 0.98, 0.89);
const INK = rgb(0.11, 0.12, 0.14);
const MUTED = rgb(0.45, 0.47, 0.5);
const LINE = rgb(0.88, 0.9, 0.92);

// Standard PDF fonts only cover WinAnsi — replace anything else so drawing never throws.
const clean = (s: string) =>
  (s ?? '')
    .replace(/[✓✔]/g, '')
    .replace(/[●○✕]/g, '')
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\n]/g, '')
    .trim();

const wrap = (text: string, font: PDFFont, size: number, maxWidth: number): string[] => {
  const out: string[] = [];
  for (const para of clean(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) { line = test; continue; }
      if (line) out.push(line);
      // very long single word — hard break
      let rest = w;
      while (font.widthOfTextAtSize(rest, size) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    out.push(line);
  }
  return out.length ? out : [''];
};

/** Loads any image URL and re-encodes it as JPEG (pdf-lib only embeds JPG/PNG). */
const loadImageAsJpeg = async (url: string, maxSide = 1400): Promise<{ bytes: Uint8Array; w: number; h: number } | null> => {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff'; // flatten transparent signatures onto white
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
  } catch {
    return null;
  }
};

export async function buildOrderDetailsPdf(input: OrderPdfInput): Promise<Blob> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${clean(input.title)} - ${clean(input.subtitle)}`);
  doc.setCreator('INSTAFITCORE');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const [PW, PH] = A4;
  const CW = PW - M * 2;
  let page: PDFPage = doc.addPage(A4);
  let y = PH - M;

  const newPage = () => { page = doc.addPage(A4); y = PH - M; };
  const ensure = (h: number) => { if (y - h < M + 20) newPage(); };

  // ── Header band ──
  page.drawRectangle({ x: 0, y: PH - 92, width: PW, height: 92, color: BRAND_LIGHT });
  page.drawRectangle({ x: 0, y: PH - 92, width: 6, height: 92, color: BRAND });
  page.drawText('INSTAFITCORE', { x: M, y: PH - 34, size: 9, font: bold, color: BRAND });
  page.drawText(clean(input.title), { x: M, y: PH - 58, size: 20, font: bold, color: INK });
  page.drawText(clean(input.subtitle), { x: M, y: PH - 76, size: 10, font, color: MUTED });
  if (input.status) {
    const st = clean(input.status).toUpperCase();
    const tw = bold.widthOfTextAtSize(st, 9);
    page.drawRectangle({ x: PW - M - tw - 20, y: PH - 64, width: tw + 20, height: 20, color: rgb(1, 1, 1), borderColor: BRAND, borderWidth: 1 });
    page.drawText(st, { x: PW - M - tw - 10, y: PH - 57.5, size: 9, font: bold, color: BRAND });
  }
  const gen = `Generated ${new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
  page.drawText(gen, { x: PW - M - font.widthOfTextAtSize(gen, 8), y: PH - 80, size: 8, font, color: MUTED });
  y = PH - 92 - 26;

  const sectionTitle = (t: string) => {
    ensure(34);
    page.drawText(clean(t).toUpperCase(), { x: M, y, size: 9, font: bold, color: MUTED });
    y -= 7;
    page.drawLine({ start: { x: M, y }, end: { x: PW - M, y }, thickness: 0.8, color: LINE });
    y -= 16;
  };

  // ── Detail sections (two-column field grid) ──
  const colW = (CW - 20) / 2;
  for (const sec of input.sections) {
    sectionTitle(sec.title);
    const fields = sec.fields.filter((f) => f.value !== undefined);
    for (let i = 0; i < fields.length; i += 2) {
      const pair = fields.slice(i, i + 2);
      const blocks = pair.map((f) => wrap(f.value || '—', bold, 10.5, colW));
      const h = 12 + Math.max(...blocks.map((b) => b.length)) * 14 + 8;
      ensure(h);
      pair.forEach((f, k) => {
        const x = M + k * (colW + 20);
        page.drawText(clean(f.label), { x, y, size: 8.5, font, color: MUTED });
        blocks[k].forEach((ln, li) => page.drawText(ln, { x, y: y - 13 - li * 14, size: 10.5, font: bold, color: INK }));
      });
      y -= h;
    }
    for (const n of sec.notes || []) {
      if (!n.value) continue;
      const lines = wrap(n.value, font, 10, CW - 20);
      const h = 22 + lines.length * 13 + 6;
      ensure(h);
      page.drawRectangle({ x: M, y: y - h + 12, width: CW, height: h, color: rgb(0.97, 0.98, 0.98), borderColor: LINE, borderWidth: 0.8 });
      page.drawText(clean(n.label), { x: M + 10, y: y - 2, size: 8.5, font: bold, color: MUTED });
      lines.forEach((ln, li) => page.drawText(ln, { x: M + 10, y: y - 16 - li * 13, size: 10, font, color: INK }));
      y -= h + 6;
    }
    y -= 8;
  }

  // ── Photos ──
  const groups = input.photoGroups.filter((g) => g.urls.length > 0);
  if (groups.length) {
    sectionTitle('Proof of Work');
    for (const g of groups) {
      const imgs: { img: PDFImage; w: number; h: number }[] = [];
      for (const url of g.urls) {
        const loaded = await loadImageAsJpeg(url);
        if (loaded) imgs.push({ img: await doc.embedJpg(loaded.bytes), w: loaded.w, h: loaded.h });
      }
      ensure(30);
      page.drawText(`${clean(g.title)} (${g.urls.length})`, { x: M, y, size: 10.5, font: bold, color: INK });
      y -= 14;
      if (!imgs.length) {
        page.drawText('Could not load images.', { x: M, y, size: 9, font, color: MUTED });
        y -= 18;
        continue;
      }
      const cols = g.contain ? 1 : 3;
      const gap = 10;
      const cellW = g.contain ? Math.min(260, CW) : (CW - gap * (cols - 1)) / cols;
      const cellH = g.contain ? 110 : cellW * 0.75;
      for (let i = 0; i < imgs.length; i += cols) {
        ensure(cellH + gap);
        imgs.slice(i, i + cols).forEach((it, k) => {
          const x = M + k * (cellW + gap);
          const top = y;
          page.drawRectangle({ x, y: top - cellH, width: cellW, height: cellH, color: rgb(1, 1, 1), borderColor: LINE, borderWidth: 0.8 });
          const s = Math.min((cellW - 8) / it.w, (cellH - 8) / it.h);
          const dw = it.w * s, dh = it.h * s;
          page.drawImage(it.img, { x: x + (cellW - dw) / 2, y: top - cellH + (cellH - dh) / 2, width: dw, height: dh });
        });
        y -= cellH + gap;
      }
      y -= 8;
    }
  }

  // ── Footer page numbers ──
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const t = `Page ${i + 1} of ${pages.length}`;
    p.drawText(t, { x: PW - M - font.widthOfTextAtSize(t, 8), y: 22, size: 8, font, color: MUTED });
    p.drawText(clean(input.subtitle), { x: M, y: 22, size: 8, font, color: MUTED });
  });

  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
