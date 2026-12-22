/**
 * Dates in Excel uploads and sample files use DD-MM-YYYY.
 * Uploaded values are converted to ISO (YYYY-MM-DD) for the database.
 */

export const EXCEL_DATE_FORMAT = 'DD-MM-YYYY';

const pad = (n: number) => String(n).padStart(2, '0');

const isoIfValid = (y: number, m: number, d: number): string => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
};

/**
 * Accepts DD-MM-YYYY (also "/" or "." separators, 2-digit years), YYYY-MM-DD,
 * real Excel date cells (Date objects) and Excel serial numbers.
 * Returns "YYYY-MM-DD", or "" when the value is empty or not a real date.
 */
export const parseExcelDate = (val: unknown): string => {
  if (val === null || val === undefined || val === '') return '';

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    // Excel date cells come through as local-midnight dates
    return isoIfValid(val.getFullYear(), val.getMonth() + 1, val.getDate());
  }

  const str = String(val).trim();
  if (!str) return '';

  // Excel serial number (days since 1899-12-30)
  if (/^\d+(\.\d+)?$/.test(str)) {
    const serial = Math.floor(Number(str));
    if (serial < 1 || serial > 2958465) return '';
    const dt = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    return isoIfValid(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  // YYYY-MM-DD (or YYYY/MM/DD)
  let m = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return isoIfValid(+m[1], +m[2], +m[3]);

  // DD-MM-YYYY (or DD/MM/YYYY, DD.MM.YYYY, 2-digit year)
  m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return isoIfValid(year, +m[2], +m[1]);
  }

  return '';
};

/** True when the cell is empty or holds a date we can read. */
export const isReadableExcelDate = (val: unknown) =>
  val === null || val === undefined || String(val).trim() === '' || parseExcelDate(val) !== '';

/** Formats a Date (default: today) as DD-MM-YYYY for sample files. */
export const toDDMMYYYY = (d: Date = new Date()) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;

/** Normalises an uploaded header: drops "*", hints like "(DD-MM-YYYY)" and extra spaces. */
export const normalizeExcelHeader = (h: string) =>
  h.replace(/\(.*?\)/g, '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
