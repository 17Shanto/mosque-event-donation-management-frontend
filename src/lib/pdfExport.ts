import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CollectorEntriesGroup,
  DonationEntry,
  MosqueEvent,
} from '../types/api';

export type PdfExportMode = 'full' | 'summary';

const COLORS = {
  emerald: [15, 81, 50] as [number, number, number],
  emeraldLight: [244, 250, 246] as [number, number, number],
  emeraldBorder: [204, 227, 214] as [number, number, number],
  charcoal: [24, 24, 27] as [number, number, number],
  stone: [87, 83, 78] as [number, number, number],
  muted: [120, 113, 108] as [number, number, number],
  limestone: [250, 248, 244] as [number, number, number],
  border: [228, 223, 213] as [number, number, number],
  amber: [154, 107, 18] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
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

  // Top emerald header band
  doc.setFillColor(...COLORS.emerald);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(...COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Masjid Amanah', margin, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(opts.subtitle, margin, 18);

  const generatedAt = `Generated ${formatDateTime(new Date().toISOString())}`;
  doc.setFontSize(8.5);
  doc.text(generatedAt, pageWidth - margin, 11.5, {align: 'right'});

  if (opts.mosqueName) {
    doc.setFont('helvetica', 'bold');
    doc.text(opts.mosqueName, pageWidth - margin, 18, {align: 'right'});
  }

  // Event info block
  let y = 34;
  doc.setTextColor(...COLORS.charcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const titleLines = doc.splitTextToSize(opts.event.title, contentWidth) as string[];
  doc.text(titleLines, margin, y);
  y += titleLines.length * 5.5 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.stone);

  const metaParts = [
    `Event Date: ${formatDateTime(opts.event.eventDate)}`,
    `Status: ${opts.event.isActive ? 'Active' : 'Closed'}`,
  ];
  if (opts.preparedBy) {
    metaParts.push(opts.preparedBy);
  }
  const metaLine = metaParts.join('   |   ');
  const metaLines = doc.splitTextToSize(metaLine, contentWidth) as string[];
  doc.text(metaLines, margin, y);
  y += metaLines.length * 4.2 + 1;

  if (opts.filterNote) {
    doc.setTextColor(...COLORS.emerald);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const filterLines = doc.splitTextToSize(
      `Scope: ${opts.filterNote}`,
      contentWidth,
    ) as string[];
    doc.text(filterLines, margin, y);
    y += filterLines.length * 4 + 1;
  }

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 1.5, pageWidth - margin, y + 1.5);

  return y + 7;
}

function drawSummaryKpiCards(
  doc: jsPDF,
  startY: number,
  cards: {
    label: string;
    value: string;
    subtext?: string;
    valueColor?: [number, number, number];
  }[],
): number {
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  const gap = 4;
  const cardWidth = (contentWidth - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 20;

  cards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + gap);
    doc.setFillColor(...COLORS.limestone);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.stone);
    doc.text(card.label, x + 3.5, startY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...(card.valueColor ?? COLORS.charcoal));
    doc.text(card.value, x + 3.5, startY + 12.2);

    if (card.subtext) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.muted);
      doc.text(card.subtext, x + 3.5, startY + 17);
    }
  });

  return startY + cardHeight + 7;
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

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(footerLabel, margin, pageHeight - 7);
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

export function exportGeneralUserDonationsPdf(params: GeneralUserPdfParams) {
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
  const collectionPct =
    totals.totalAmount > 0
      ? Math.round((totals.paidAmount / totals.totalAmount) * 100)
      : 0;

  const preparedByParts: string[] = [];
  if (collectorName) preparedByParts.push(`Collector: ${collectorName}`);
  if (collectorPhone) preparedByParts.push(collectorPhone);

  let y = drawDocumentHeader(doc, {
    subtitle:
      mode === 'summary'
        ? 'Collector Donation Summary Report'
        : 'Collector Donation Ledger (Summary & Entries)',
    event,
    mosqueName,
    preparedBy: preparedByParts.join(' · ') || undefined,
    filterNote:
      filterNote ||
      `All Entries (${entries.length}${
        entries.length !== totalEventEntriesCount
          ? ` of ${totalEventEntriesCount}`
          : ''
      })`,
  });

  y = drawSummaryKpiCards(doc, y, [
    {
      label: 'Entries',
      value: String(totals.entryCount),
      subtext: `${totals.paidCount} Paid · ${totals.dueCount} Due`,
    },
    {
      label: 'Total Pledged',
      value: formatBdt(totals.totalAmount),
      subtext: 'Recorded pledges',
    },
    {
      label: 'Collected',
      value: formatBdt(totals.paidAmount),
      subtext: `${collectionPct}% collected`,
      valueColor: COLORS.emerald,
    },
    {
      label: 'Due Balance',
      value: formatBdt(totals.dueAmount),
      subtext: totals.dueAmount > 0 ? 'Outstanding' : 'Fully settled',
      valueColor: totals.dueAmount > 0 ? COLORS.amber : COLORS.stone,
    },
  ]);

  // Summary breakdown table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Payment Status Summary', margin, y);
  y += 3;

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
    headStyles: {
      fillColor: COLORS.emerald,
      textColor: COLORS.white,
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: COLORS.charcoal,
      cellPadding: 2.5,
    },
    footStyles: {
      fillColor: COLORS.emeraldLight,
      textColor: COLORS.charcoal,
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.5,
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
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.charcoal);
    doc.text(`Donation Entries (${entries.length})`, margin, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: {left: margin, right: margin, bottom: 18},
      theme: 'striped',
      headStyles: {
        fillColor: COLORS.emerald,
        textColor: COLORS.white,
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
        fillColor: COLORS.limestone,
      },
      footStyles: {
        fillColor: COLORS.emeraldLight,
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
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 6) {
          const val = String(data.cell.raw ?? '').toUpperCase();
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor =
            val === 'PAID' ? COLORS.emerald : COLORS.amber;
        }
      },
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

export function exportMosqueAdminDonationsPdf(params: MosqueAdminPdfParams) {
  const {event, groups, mosqueName, adminName, filterNote, mode} = params;

  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const margin = 14;

  const groupSummaries = groups.map((group) => {
    const computed = computeEntriesSummary(group.entries);
    return {
      group,
      ...computed,
    };
  });

  const allEntries = groups.flatMap((g) => g.entries);
  const grandTotals = computeEntriesSummary(allEntries);
  const collectionPct =
    grandTotals.totalAmount > 0
      ? Math.round((grandTotals.paidAmount / grandTotals.totalAmount) * 100)
      : 0;

  let y = drawDocumentHeader(doc, {
    subtitle:
      mode === 'summary'
        ? 'Mosque Event Donation Summary Report'
        : 'Mosque Event Full Donation Ledger (Summary & Entries)',
    event,
    mosqueName,
    preparedBy: adminName ? `Mosque Admin: ${adminName}` : undefined,
    filterNote:
      filterNote ||
      `${groups.length} ${groups.length === 1 ? 'Collector' : 'Collectors'} · ${grandTotals.entryCount} Entries`,
  });

  y = drawSummaryKpiCards(doc, y, [
    {
      label: 'Entries & Collectors',
      value: `${grandTotals.entryCount} Entries`,
      subtext: `${groups.length} collectors · ${grandTotals.paidCount} Paid / ${grandTotals.dueCount} Due`,
    },
    {
      label: 'Total Pledged',
      value: formatBdt(grandTotals.totalAmount),
      subtext: 'Event total pledged',
    },
    {
      label: 'Total Collected',
      value: formatBdt(grandTotals.paidAmount),
      subtext: `${collectionPct}% collected`,
      valueColor: COLORS.emerald,
    },
    {
      label: 'Total Due Balance',
      value: formatBdt(grandTotals.dueAmount),
      subtext: grandTotals.dueAmount > 0 ? 'Pending collection' : 'Fully settled',
      valueColor: grandTotals.dueAmount > 0 ? COLORS.amber : COLORS.stone,
    },
  ]);

  // Collector-wise summary table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Collector-Wise Summary', margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: {left: margin, right: margin, bottom: 18},
    theme: 'grid',
    headStyles: {
      fillColor: COLORS.emerald,
      textColor: COLORS.white,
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
      fillColor: COLORS.limestone,
    },
    footStyles: {
      fillColor: COLORS.emeraldLight,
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
  });

  if (mode === 'full') {
    let currentY = getLastTableY(doc, y) + 9;
    const pageHeight = doc.internal.pageSize.getHeight();

    groupSummaries.forEach((item) => {
      if (currentY > pageHeight - 44) {
        doc.addPage();
        currentY = 18;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.emerald);
      doc.text(
        `Collector: ${item.group.collector.fullName} (${item.group.collector.phoneNumber})`,
        margin,
        currentY,
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.stone);
      doc.text(
        `Entries: ${item.entryCount}  |  Pledged: ${formatBdt(item.totalAmount)}  |  Collected: ${formatBdt(item.paidAmount)}  |  Due: ${formatBdt(item.dueAmount)}`,
        margin,
        currentY + 4.5,
      );

      autoTable(doc, {
        startY: currentY + 7,
        margin: {left: margin, right: margin, bottom: 18},
        theme: 'striped',
        headStyles: {
          fillColor: COLORS.emerald,
          textColor: COLORS.white,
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
          fillColor: COLORS.limestone,
        },
        footStyles: {
          fillColor: COLORS.emeraldLight,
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
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 6) {
            const val = String(data.cell.raw ?? '').toUpperCase();
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor =
              val === 'PAID' ? COLORS.emerald : COLORS.amber;
          }
        },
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
