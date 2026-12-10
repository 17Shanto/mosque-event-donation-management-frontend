import {jsPDF} from 'jspdf';
import autoTable, {type CellHookData} from 'jspdf-autotable';
import type {
  CollectorEntriesGroup,
  DonationEntry,
  MosqueEvent,
} from '../types/api';

export type PdfExportMode = 'full' | 'summary';

const PT_TO_MM = 25.4 / 72;
const MM_TO_CSS_PX = 96 / 25.4;
const CANVAS_SCALE = 4;
const CANVAS_FONT_FAMILY =
  '"Noto Sans Bengali", "Plus Jakarta Sans", "Inter", system-ui, sans-serif';

const COLORS = {
  emerald: [15, 81, 50] as [number, number, number],
  headerBg: [242, 245, 243] as [number, number, number],
  footBg: [245, 247, 246] as [number, number, number],
  charcoal: [24, 24, 27] as [number, number, number],
  stone: [87, 83, 78] as [number, number, number],
  muted: [120, 113, 108] as [number, number, number],
  zebra: [250, 250, 249] as [number, number, number],
  border: [220, 220, 216] as [number, number, number],
  amber: [154, 107, 18] as [number, number, number],
};

function toNum(val: string | number | undefined | null): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatAmount(val: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

function formatBdt(val: number): string {
  return `BDT ${formatAmount(val)}`;
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

function formatShortDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

function slugifyFilename(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'mosque-event';
}

function containsNonLatin1(text: string): boolean {
  return /[^\u0000-\u00FF]/.test(text);
}

async function ensureBengaliFontReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      Promise.allSettled([
        document.fonts.ready,
        document.fonts.load('400 14px "Noto Sans Bengali"'),
        document.fonts.load('600 14px "Noto Sans Bengali"'),
        document.fonts.load('700 14px "Noto Sans Bengali"'),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1800)),
    ]);
  } catch {
    // Proceed cleanly with system fallback fonts if font loading times out
  }
}

function splitGraphemes(text: string): string[] {
  const intlWithSegmenter = Intl as typeof Intl & {
    Segmenter?: new (
      locale?: string,
      options?: {granularity: 'grapheme' | 'word' | 'sentence'},
    ) => {segment: (input: string) => Iterable<{segment: string}>};
  };
  if (typeof intlWithSegmenter.Segmenter === 'function') {
    const segmenter = new intlWithSegmenter.Segmenter('bn', {
      granularity: 'grapheme',
    });
    return Array.from(segmenter.segment(text), (item) => item.segment);
  }
  return Array.from(text);
}

let sharedMeasureCanvas: HTMLCanvasElement | null = null;
function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!sharedMeasureCanvas) {
    sharedMeasureCanvas = document.createElement('canvas');
  }
  return sharedMeasureCanvas.getContext('2d');
}

function buildCanvasFont(
  fontSizeCssPx: number,
  fontWeight: 'normal' | 'bold',
): string {
  return `${fontWeight === 'bold' ? '600' : '400'} ${fontSizeCssPx}px ${CANVAS_FONT_FAMILY}`;
}

function wrapCanvasText(
  text: string,
  maxWidthMm: number,
  fontSizePt: number,
  fontWeight: 'normal' | 'bold',
): string[] {
  const ctx = getMeasureContext();
  if (!ctx) return text.split('\n');

  const fontSizeCssPx = fontSizePt * (96 / 72);
  const maxWidthCssPx = Math.max(12, maxWidthMm * MM_TO_CSS_PX);
  ctx.font = buildCanvasFont(fontSizeCssPx, fontWeight);

  const paragraphs = text.split('\n');
  const wrappedLines: string[] = [];

  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) {
      wrappedLines.push('');
      continue;
    }

    const words = trimmedPara.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidthCssPx) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        wrappedLines.push(currentLine);
        currentLine = '';
      }

      if (ctx.measureText(word).width <= maxWidthCssPx) {
        currentLine = word;
      } else {
        // Break single ultra-long token along grapheme boundaries so Bengali clusters stay intact
        let chunk = '';
        for (const grapheme of splitGraphemes(word)) {
          const nextChunk = chunk + grapheme;
          if (chunk && ctx.measureText(nextChunk).width > maxWidthCssPx) {
            wrappedLines.push(chunk);
            chunk = grapheme;
          } else {
            chunk = nextChunk;
          }
        }
        currentLine = chunk;
      }
    }

    if (currentLine) {
      wrappedLines.push(currentLine);
    }
  }

  return wrappedLines.length > 0 ? wrappedLines : [''];
}

function renderCanvasTextImage(
  lines: string[],
  widthMm: number,
  fontSizePt: number,
  fontWeight: 'normal' | 'bold',
  colorRgb: [number, number, number],
  align: 'left' | 'right' | 'center',
): {dataUrl: string; widthMm: number; heightMm: number} | null {
  if (typeof document === 'undefined') return null;

  const fontSizeCssPx = fontSizePt * (96 / 72);
  const lineHeightCssPx = fontSizeCssPx * 1.48;
  const widthCssPx = Math.max(12, widthMm * MM_TO_CSS_PX);
  const heightCssPx = Math.max(1, lines.length) * lineHeightCssPx;

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(widthCssPx * CANVAS_SCALE);
  canvas.height = Math.ceil(heightCssPx * CANVAS_SCALE);

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
  ctx.font = buildCanvasFont(fontSizeCssPx, fontWeight);
  ctx.fillStyle = `rgb(${colorRgb[0]}, ${colorRgb[1]}, ${colorRgb[2]})`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;

  const xPx =
    align === 'right'
      ? widthCssPx
      : align === 'center'
        ? widthCssPx / 2
        : 0;

  lines.forEach((line, idx) => {
    ctx.fillText(line, xPx, (idx + 0.5) * lineHeightCssPx);
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm,
    heightMm: heightCssPx / MM_TO_CSS_PX,
  };
}

function drawSmartText(
  doc: jsPDF,
  text: string,
  x: number,
  baselineY: number,
  opts: {
    maxWidthMm: number;
    fontSizePt: number;
    fontWeight?: 'normal' | 'bold';
    colorRgb: [number, number, number];
    align?: 'left' | 'right' | 'center';
  },
): number {
  const fontWeight = opts.fontWeight ?? 'normal';
  const align = opts.align ?? 'left';

  if (!containsNonLatin1(text)) {
    doc.setFont('helvetica', fontWeight);
    doc.setFontSize(opts.fontSizePt);
    doc.setTextColor(...opts.colorRgb);
    const lines = doc.splitTextToSize(text, opts.maxWidthMm) as string[];
    doc.text(lines, x, baselineY, {align});
    return lines.length * (opts.fontSizePt * PT_TO_MM * 1.25);
  }

  const lines = wrapCanvasText(
    text,
    opts.maxWidthMm,
    opts.fontSizePt,
    fontWeight,
  );
  const rendered = renderCanvasTextImage(
    lines,
    opts.maxWidthMm,
    opts.fontSizePt,
    fontWeight,
    opts.colorRgb,
    align,
  );

  if (!rendered) {
    doc.setFont('helvetica', fontWeight);
    doc.setFontSize(opts.fontSizePt);
    doc.setTextColor(...opts.colorRgb);
    doc.text(text, x, baselineY, {align});
    return opts.fontSizePt * PT_TO_MM * 1.25;
  }

  const leftX =
    align === 'right'
      ? x - opts.maxWidthMm
      : align === 'center'
        ? x - opts.maxWidthMm / 2
        : x;
  const topY = baselineY - opts.fontSizePt * PT_TO_MM * 1.02;

  doc.addImage(
    rendered.dataUrl,
    'PNG',
    leftX,
    topY,
    rendered.widthMm,
    rendered.heightMm,
    undefined,
    'FAST',
  );

  return rendered.heightMm;
}

function normalizeRgbColor(
  raw: unknown,
  fallback: [number, number, number],
): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [Number(raw[0]) || 0, Number(raw[1]) || 0, Number(raw[2]) || 0];
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return [raw, raw, raw];
  }
  return fallback;
}

interface UnicodeCellPayload {
  rawText: string;
  fontSizePt: number;
  fontWeight: 'normal' | 'bold';
  colorRgb: [number, number, number];
  align: 'left' | 'right' | 'center';
  valign: 'top' | 'middle' | 'bottom';
}

function createUnicodeAutoTableHooks(
  doc: jsPDF,
  extraDidParseCell?: (data: CellHookData) => void,
) {
  const unicodeCells = new Map<object, UnicodeCellPayload>();

  return {
    didParseCell: (data: CellHookData) => {
      extraDidParseCell?.(data);

      const rawText = Array.isArray(data.cell.text)
        ? data.cell.text.join('\n')
        : String(data.cell.raw ?? '');
      if (!rawText || !containsNonLatin1(rawText)) return;

      const styles = data.cell.styles;
      const cellWidthMm =
        typeof styles.cellWidth === 'number'
          ? styles.cellWidth
          : typeof data.column.width === 'number' && data.column.width > 0
            ? data.column.width
            : 40;
      const padH = data.cell.padding('left') + data.cell.padding('right');
      const padV = data.cell.padding('top') + data.cell.padding('bottom');
      const innerWidthMm = Math.max(8, cellWidthMm - padH);

      const fontSizePt = styles.fontSize || 8;
      const fontWeight: 'normal' | 'bold' =
        styles.fontStyle === 'bold' ? 'bold' : 'normal';
      const lines = wrapCanvasText(rawText, innerWidthMm, fontSizePt, fontWeight);
      const lineHeightMm = fontSizePt * PT_TO_MM * 1.48;
      const neededHeightMm = lines.length * lineHeightMm + padV;

      styles.minCellHeight = Math.max(
        styles.minCellHeight || 0,
        neededHeightMm,
      );

      const align =
        styles.halign === 'right' || styles.halign === 'center'
          ? styles.halign
          : 'left';
      const valign =
        styles.valign === 'top' || styles.valign === 'bottom'
          ? styles.valign
          : 'middle';

      unicodeCells.set(data.cell, {
        rawText,
        fontSizePt,
        fontWeight,
        colorRgb: normalizeRgbColor(styles.textColor, COLORS.charcoal),
        align,
        valign,
      });

      data.cell.text = [''];
    },
    didDrawCell: (data: CellHookData) => {
      const info = unicodeCells.get(data.cell);
      if (!info) return;

      const padLeft = data.cell.padding('left');
      const padRight = data.cell.padding('right');
      const padTop = data.cell.padding('top');
      const padBottom = data.cell.padding('bottom');

      const innerW = Math.max(4, data.cell.width - padLeft - padRight);
      const innerH = Math.max(4, data.cell.height - padTop - padBottom);

      const lines = wrapCanvasText(
        info.rawText,
        innerW,
        info.fontSizePt,
        info.fontWeight,
      );
      const rendered = renderCanvasTextImage(
        lines,
        innerW,
        info.fontSizePt,
        info.fontWeight,
        info.colorRgb,
        info.align,
      );
      if (!rendered) return;

      let y = data.cell.y + padTop;
      if (info.valign === 'middle') {
        y = data.cell.y + padTop + Math.max(0, (innerH - rendered.heightMm) / 2);
      } else if (info.valign === 'bottom') {
        y = data.cell.y + padTop + Math.max(0, innerH - rendered.heightMm);
      }

      doc.addImage(
        rendered.dataUrl,
        'PNG',
        data.cell.x + padLeft,
        y,
        rendered.widthMm,
        rendered.heightMm,
        undefined,
        'FAST',
      );
    },
  };
}

function getEffectiveEntryMetrics(entry: DonationEntry) {
  const total = toNum(entry.totalAmount);
  const paid = toNum(entry.paidAmount);
  const rawDue = toNum(entry.dueAmount);
  const due = paid < total && rawDue === 0 ? Math.max(0, total - paid) : rawDue;
  const status: 'PAID' | 'DUE' = due > 0 || paid < total ? 'DUE' : 'PAID';
  return {total, paid, due, status};
}

function computeEntriesSummary(entries: DonationEntry[]) {
  let totalAmount = 0;
  let paidAmount = 0;
  let dueAmount = 0;
  let paidCount = 0;
  let dueCount = 0;

  for (const entry of entries) {
    const m = getEffectiveEntryMetrics(entry);
    totalAmount += m.total;
    paidAmount += m.paid;
    dueAmount += m.due;
    if (m.status === 'PAID') {
      paidCount += 1;
    } else {
      dueCount += 1;
    }
  }

  return {
    entryCount: entries.length,
    totalAmount,
    paidAmount,
    dueAmount,
    paidCount,
    dueCount,
  };
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const docWithTable = doc as jsPDF & {lastAutoTable?: {finalY?: number}};
  return docWithTable.lastAutoTable?.finalY ?? fallbackY;
}

function drawDocumentHeader(
  doc: jsPDF,
  opts: {
    subtitle: string;
    event: MosqueEvent;
    mosqueName?: string;
    preparedBy?: string;
    filterNote?: string;
  },
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Clean top accent rule
  doc.setDrawColor(...COLORS.emerald);
  doc.setLineWidth(0.8);
  doc.line(margin, 11, pageWidth - margin, 11);

  doc.setTextColor(...COLORS.emerald);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Masjid Amanah', margin, 18);

  doc.setTextColor(...COLORS.stone);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(opts.subtitle, margin, 23);

  const generatedAt = `Generated ${formatDateTime(new Date().toISOString())}`;
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  doc.text(generatedAt, pageWidth - margin, 23, {align: 'right'});

  if (opts.mosqueName) {
    drawSmartText(doc, opts.mosqueName, pageWidth - margin, 18, {
      maxWidthMm: contentWidth * 0.48,
      fontSizePt: 9,
      fontWeight: 'bold',
      colorRgb: COLORS.charcoal,
      align: 'right',
    });
  }

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.line(margin, 26.5, pageWidth - margin, 26.5);

  // Event info block
  let y = 33;
  const titleHeight = drawSmartText(doc, opts.event.title, margin, y, {
    maxWidthMm: contentWidth,
    fontSizePt: 12.5,
    fontWeight: 'bold',
    colorRgb: COLORS.charcoal,
  });
  y += titleHeight + 1.2;

  const metaParts = [
    `Date: ${formatDateTime(opts.event.eventDate)}`,
    `Status: ${opts.event.isActive ? 'Active' : 'Closed'}`,
  ];
  if (opts.preparedBy) {
    metaParts.push(opts.preparedBy);
  }
  if (opts.filterNote) {
    metaParts.push(opts.filterNote);
  }
  const metaLine = metaParts.join('  |  ');
  const metaHeight = drawSmartText(doc, metaLine, margin, y, {
    maxWidthMm: contentWidth,
    fontSizePt: 8.5,
    fontWeight: 'normal',
    colorRgb: COLORS.stone,
  });
  y += metaHeight + 1;

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.line(margin, y + 1, pageWidth - margin, y + 1);

  return y + 7;
}

function addPageFooters(doc: jsPDF, footerLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

    drawSmartText(doc, footerLabel, margin, pageHeight - 7, {
      maxWidthMm: pageWidth - margin * 2 - 28,
      fontSizePt: 8,
      fontWeight: 'normal',
      colorRgb: COLORS.muted,
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, {
      align: 'right',
    });
  }
}

export interface GeneralUserPdfParams {
  event: MosqueEvent;
  entries: DonationEntry[];
  totalEventEntriesCount: number;
  collectorName?: string;
  collectorPhone?: string;
  mosqueName?: string;
  filterNote?: string;
  mode: PdfExportMode;
}

export async function exportGeneralUserDonationsPdf(
  params: GeneralUserPdfParams,
): Promise<void> {
  await ensureBengaliFontReady();

  const {
    event,
    entries,
    totalEventEntriesCount,
    collectorName,
    collectorPhone,
    mosqueName,
    filterNote,
    mode,
  } = params;

  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const margin = 14;
  const totals = computeEntriesSummary(entries);

  const preparedByParts: string[] = [];
  if (collectorName) preparedByParts.push(`Collector: ${collectorName}`);
  if (collectorPhone) preparedByParts.push(collectorPhone);

  let y = drawDocumentHeader(doc, {
    subtitle:
      mode === 'summary'
        ? 'Collector Donation Summary'
        : 'Collector Donation Ledger',
    event,
    mosqueName,
    preparedBy: preparedByParts.join(' · ') || undefined,
    filterNote:
      filterNote ||
      `${entries.length}${
        entries.length !== totalEventEntriesCount
          ? ` of ${totalEventEntriesCount}`
          : ''
      } Entries`,
  });

  // Summary breakdown table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Summary', margin, y);
  y += 2.5;

  const paidEntries = entries.filter(
    (entry) => getEffectiveEntryMetrics(entry).status === 'PAID',
  );
  const dueEntries = entries.filter(
    (entry) => getEffectiveEntryMetrics(entry).status === 'DUE',
  );
  const paidTotals = computeEntriesSummary(paidEntries);
  const dueTotals = computeEntriesSummary(dueEntries);

  autoTable(doc, {
    startY: y,
    margin: {left: margin, right: margin},
    theme: 'grid',
    styles: {
      lineColor: COLORS.border,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: COLORS.headerBg,
      textColor: COLORS.charcoal,
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.4,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: COLORS.charcoal,
      cellPadding: 2.4,
    },
    footStyles: {
      fillColor: COLORS.footBg,
      textColor: COLORS.charcoal,
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.4,
    },
    head: [
      ['Category', 'Entries', 'Pledged (BDT)', 'Collected (BDT)', 'Due (BDT)'],
    ],
    body: [
      [
        'Fully Paid Entries',
        String(paidTotals.entryCount),
        formatAmount(paidTotals.totalAmount),
        formatAmount(paidTotals.paidAmount),
        formatAmount(paidTotals.dueAmount),
      ],
      [
        'Due / Partial Entries',
        String(dueTotals.entryCount),
        formatAmount(dueTotals.totalAmount),
        formatAmount(dueTotals.paidAmount),
        formatAmount(dueTotals.dueAmount),
      ],
    ],
    foot: [
      [
        'Total',
        String(totals.entryCount),
        formatAmount(totals.totalAmount),
        formatAmount(totals.paidAmount),
        formatAmount(totals.dueAmount),
      ],
    ],
    columnStyles: {
      0: {cellWidth: 58},
      1: {cellWidth: 22, halign: 'right'},
      2: {cellWidth: 34, halign: 'right'},
      3: {cellWidth: 34, halign: 'right'},
      4: {cellWidth: 34, halign: 'right'},
    },
  });

  y = getLastTableY(doc, y) + 8;

  if (mode === 'full') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.charcoal);
    doc.text(`Donation Entries (${entries.length})`, margin, y);
    y += 2.5;

    const entryHooks = createUnicodeAutoTableHooks(doc, (data) => {
      if (data.section === 'body' && data.column.index === 6) {
        const val = String(data.cell.raw ?? '').toUpperCase();
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor =
          val === 'PAID' ? COLORS.emerald : COLORS.amber;
      }
    });

    autoTable(doc, {
      startY: y,
      margin: {left: margin, right: margin, bottom: 18},
      theme: 'grid',
      styles: {
        lineColor: COLORS.border,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: COLORS.headerBg,
        textColor: COLORS.charcoal,
        fontStyle: 'bold',
        fontSize: 8,
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: COLORS.charcoal,
        cellPadding: 2.2,
        valign: 'middle',
      },
      alternateRowStyles: {
        fillColor: COLORS.zebra,
      },
      footStyles: {
        fillColor: COLORS.footBg,
        textColor: COLORS.charcoal,
        fontStyle: 'bold',
        fontSize: 8,
        cellPadding: 2.2,
      },
      head: [
        [
          '#',
          'Donor Name',
          'Address',
          'Total (BDT)',
          'Paid (BDT)',
          'Due (BDT)',
          'Status',
          'Recorded',
        ],
      ],
      body: entries.map((entry, idx) => {
        const m = getEffectiveEntryMetrics(entry);
        return [
          String(idx + 1),
          entry.name,
          entry.address,
          formatAmount(m.total),
          formatAmount(m.paid),
          formatAmount(m.due),
          m.status,
          formatShortDate(entry.createdAt),
        ];
      }),
      foot: [
        [
          '',
          `Total (${totals.entryCount} entries)`,
          '',
          formatAmount(totals.totalAmount),
          formatAmount(totals.paidAmount),
          formatAmount(totals.dueAmount),
          '',
          '',
        ],
      ],
      columnStyles: {
        0: {cellWidth: 8, halign: 'center'},
        1: {cellWidth: 32},
        2: {cellWidth: 38},
        3: {cellWidth: 22, halign: 'right'},
        4: {cellWidth: 22, halign: 'right'},
        5: {cellWidth: 22, halign: 'right'},
        6: {cellWidth: 14, halign: 'center'},
        7: {cellWidth: 24},
      },
      ...entryHooks,
    });
  }

  addPageFooters(
    doc,
    `Masjid Amanah · ${event.title} · Collector Donation Report`,
  );

  const suffix = mode === 'summary' ? 'summary' : 'full-report';
  doc.save(`${slugifyFilename(event.title)}-my-donations-${suffix}.pdf`);
}

export interface MosqueAdminPdfParams {
  event: MosqueEvent;
  groups: CollectorEntriesGroup[];
  mosqueName?: string;
  adminName?: string;
  filterNote?: string;
  mode: PdfExportMode;
}

export async function exportMosqueAdminDonationsPdf(
  params: MosqueAdminPdfParams,
): Promise<void> {
  await ensureBengaliFontReady();

  const {event, groups, mosqueName, adminName, filterNote, mode} = params;

  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;

  const groupSummaries = groups.map((group) => {
    const computed = computeEntriesSummary(group.entries);
    return {
      group,
      ...computed,
    };
  });

  const allEntries = groups.flatMap((g) => g.entries);
  const grandTotals = computeEntriesSummary(allEntries);

  let y = drawDocumentHeader(doc, {
    subtitle:
      mode === 'summary'
        ? 'Mosque Donation Summary'
        : 'Mosque Donation Ledger',
    event,
    mosqueName,
    preparedBy: adminName ? `Admin: ${adminName}` : undefined,
    filterNote:
      filterNote ||
      `${groups.length} ${groups.length === 1 ? 'Collector' : 'Collectors'} · ${grandTotals.entryCount} Entries`,
  });

  // Collector-wise summary table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Collector Summary', margin, y);
  y += 2.5;

  const collectorSummaryHooks = createUnicodeAutoTableHooks(doc);

  autoTable(doc, {
    startY: y,
    margin: {left: margin, right: margin, bottom: 18},
    theme: 'grid',
    styles: {
      lineColor: COLORS.border,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: COLORS.headerBg,
      textColor: COLORS.charcoal,
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.2,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: COLORS.charcoal,
      cellPadding: 2.2,
    },
    alternateRowStyles: {
      fillColor: COLORS.zebra,
    },
    footStyles: {
      fillColor: COLORS.footBg,
      textColor: COLORS.charcoal,
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.2,
    },
    head: [
      [
        '#',
        'Collector Name',
        'Phone Number',
        'Entries',
        'Paid / Due',
        'Pledged (BDT)',
        'Collected (BDT)',
        'Due (BDT)',
      ],
    ],
    body: groupSummaries.map((item, idx) => [
      String(idx + 1),
      item.group.collector.fullName,
      item.group.collector.phoneNumber,
      String(item.entryCount),
      `${item.paidCount} / ${item.dueCount}`,
      formatAmount(item.totalAmount),
      formatAmount(item.paidAmount),
      formatAmount(item.dueAmount),
    ]),
    foot: [
      [
        '',
        `Grand Total (${groups.length} collectors)`,
        '',
        String(grandTotals.entryCount),
        `${grandTotals.paidCount} / ${grandTotals.dueCount}`,
        formatAmount(grandTotals.totalAmount),
        formatAmount(grandTotals.paidAmount),
        formatAmount(grandTotals.dueAmount),
      ],
    ],
    columnStyles: {
      0: {cellWidth: 8, halign: 'center'},
      1: {cellWidth: 42},
      2: {cellWidth: 28},
      3: {cellWidth: 15, halign: 'right'},
      4: {cellWidth: 20, halign: 'center'},
      5: {cellWidth: 23, halign: 'right'},
      6: {cellWidth: 23, halign: 'right'},
      7: {cellWidth: 23, halign: 'right'},
    },
    ...collectorSummaryHooks,
  });

  if (mode === 'full') {
    let currentY = getLastTableY(doc, y) + 9;
    const pageHeight = doc.internal.pageSize.getHeight();

    groupSummaries.forEach((item) => {
      if (currentY > pageHeight - 44) {
        doc.addPage();
        currentY = 18;
      }

      const collectorHeadingHeight = drawSmartText(
        doc,
        `Collector: ${item.group.collector.fullName} (${item.group.collector.phoneNumber})`,
        margin,
        currentY,
        {
          maxWidthMm: contentWidth,
          fontSizePt: 10,
          fontWeight: 'bold',
          colorRgb: COLORS.emerald,
        },
      );

      const sublineY = currentY + collectorHeadingHeight + 0.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.stone);
      doc.text(
        `Entries: ${item.entryCount}  |  Pledged: ${formatBdt(item.totalAmount)}  |  Collected: ${formatBdt(item.paidAmount)}  |  Due: ${formatBdt(item.dueAmount)}`,
        margin,
        sublineY,
      );

      const groupHooks = createUnicodeAutoTableHooks(doc, (data) => {
        if (data.section === 'body' && data.column.index === 6) {
          const val = String(data.cell.raw ?? '').toUpperCase();
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor =
            val === 'PAID' ? COLORS.emerald : COLORS.amber;
        }
      });

      autoTable(doc, {
        startY: sublineY + 2.5,
        margin: {left: margin, right: margin, bottom: 18},
        theme: 'grid',
        styles: {
          lineColor: COLORS.border,
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: COLORS.headerBg,
          textColor: COLORS.charcoal,
          fontStyle: 'bold',
          fontSize: 8,
          cellPadding: 2,
        },
        bodyStyles: {
          fontSize: 8,
          textColor: COLORS.charcoal,
          cellPadding: 2,
          valign: 'middle',
        },
        alternateRowStyles: {
          fillColor: COLORS.zebra,
        },
        footStyles: {
          fillColor: COLORS.footBg,
          textColor: COLORS.charcoal,
          fontStyle: 'bold',
          fontSize: 8,
          cellPadding: 2,
        },
        head: [
          [
            '#',
            'Donor Name',
            'Address',
            'Total (BDT)',
            'Paid (BDT)',
            'Due (BDT)',
            'Status',
            'Recorded',
          ],
        ],
        body: item.group.entries.map((entry, idx) => {
          const m = getEffectiveEntryMetrics(entry);
          return [
            String(idx + 1),
            entry.name,
            entry.address,
            formatAmount(m.total),
            formatAmount(m.paid),
            formatAmount(m.due),
            m.status,
            formatShortDate(entry.createdAt),
          ];
        }),
        foot: [
          [
            '',
            `Subtotal (${item.entryCount} entries)`,
            '',
            formatAmount(item.totalAmount),
            formatAmount(item.paidAmount),
            formatAmount(item.dueAmount),
            '',
            '',
          ],
        ],
        columnStyles: {
          0: {cellWidth: 8, halign: 'center'},
          1: {cellWidth: 32},
          2: {cellWidth: 38},
          3: {cellWidth: 22, halign: 'right'},
          4: {cellWidth: 22, halign: 'right'},
          5: {cellWidth: 22, halign: 'right'},
          6: {cellWidth: 14, halign: 'center'},
          7: {cellWidth: 24},
        },
        ...groupHooks,
      });

      currentY = getLastTableY(doc, currentY + 25) + 9;
    });
  }

  addPageFooters(
    doc,
    `Masjid Amanah · ${event.title} · Mosque Donation Ledger`,
  );

  const suffix = mode === 'summary' ? 'summary' : 'full-ledger';
  doc.save(`${slugifyFilename(event.title)}-mosque-donations-${suffix}.pdf`);
}
