import {ChevronDown, FileDown, FileSpreadsheet, FileText} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {PdfExportMode} from '../lib/pdfExport';

interface PdfExportMenuProps {
  disabled?: boolean;
  onExport: (mode: PdfExportMode) => void;
  fullLabel?: string;
  fullHint?: string;
  summaryLabel?: string;
  summaryHint?: string;
}

export function PdfExportMenu({
  disabled = false,
  onExport,
  fullLabel = 'Summary & Entries (PDF)',
  fullHint = 'Complete ledger with totals and donor table',
  summaryLabel = 'Summary Report Only (PDF)',
  summaryHint = 'Totals and status breakdown without line items',
}: PdfExportMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (mode: PdfExportMode) => {
    setOpen(false);
    onExport(mode);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#0f5132]/30 bg-[#f4faf6] px-3.5 py-2 text-xs font-medium text-[#0f5132] hover:border-[#0f5132] hover:bg-[#e5f3eb] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <FileDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Download PDF</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Download PDF options"
          className="absolute left-0 z-30 mt-2 w-72 rounded-xl border border-[#e4dfd5] bg-white p-1.5 shadow-lg sm:left-auto sm:right-0"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('full')}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-[#f4faf6] transition-colors cursor-pointer"
          >
            <FileSpreadsheet
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0f5132]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#18181b]">
                {fullLabel}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#57534e]">
                {fullHint}
              </p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('summary')}
            className="mt-0.5 flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-[#f4faf6] transition-colors cursor-pointer"
          >
            <FileText
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0f5132]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#18181b]">
                {summaryLabel}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#57534e]">
                {summaryHint}
              </p>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
