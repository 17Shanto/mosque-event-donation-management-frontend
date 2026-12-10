import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
import {
  BackendApiError,
  createDonationEntry,
  deleteDonationEntry,
  fetchMyEventDonations,
  updateDonationEntry,
} from '../lib/api';
import {
  exportGeneralUserDonationsPdf,
  type PdfExportMode,
} from '../lib/pdfExport';
import type {
  CreateDonationPayload,
  DonationEntry,
  DonationSummaryTotals,
  MosqueEvent,
  UpdateDonationPayload,
} from '../types/api';
import {
  DonationEntryDetailModal,
  getEffectiveDonationMetrics,
} from './DonationEntryDetailModal';
import {PdfExportMenu} from './PdfExportMenu';

interface GeneralUserDonationPanelProps {
  event: MosqueEvent;
  accessToken: string;
  collectorName?: string;
  collectorPhone?: string;
  mosqueName?: string;
  onBack: () => void;
  onSessionExpired: () => void;
}

type EntryStatusFilter = 'ALL' | 'PAID' | 'DUE';

function toAmountNumber(val: string | number | undefined | null): number {
  const num = Number(val ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function formatMoney(val: string | number | undefined | null): string {
  const num = toAmountNumber(val);
  return `BDT ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)}`;
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

export function GeneralUserDonationPanel({
  event,
  accessToken,
  collectorName,
  collectorPhone,
  mosqueName,
  onBack,
  onSessionExpired,
}: GeneralUserDonationPanelProps) {
  const [summary, setSummary] = useState<DonationSummaryTotals>({
    totalEntries: 0,
    totalAmount: '0.00',
    paidAmount: '0.00',
    dueAmount: '0.00',
  });
  const [entries, setEntries] = useState<DonationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<EntryStatusFilter>('ALL');
  const [search, setSearch] = useState('');

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [donorName, setDonorName] = useState('');
  const [donorAddress, setDonorAddress] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Selected entry modal & feedback state
  const [selectedEntry, setSelectedEntry] = useState<DonationEntry | null>(
    null,
  );
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  const loadMyEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMyEventDonations(event.id, accessToken);
      const data = res.data;
      setSummary(
        data?.summary ?? {
          totalEntries: 0,
          totalAmount: '0.00',
          paidAmount: '0.00',
          dueAmount: '0.00',
        },
      );
      setEntries(Array.isArray(data?.entries) ? data.entries : []);
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to load your donation entries for this event.');
      }
    } finally {
      setLoading(false);
    }
  }, [event.id, accessToken, onSessionExpired]);

  useEffect(() => {
    void loadMyEntries();
  }, [loadMyEntries]);

  const counts = useMemo(() => {
    let paid = 0;
    let due = 0;
    for (const entry of entries) {
      if (getEffectiveDonationMetrics(entry).status === 'PAID') {
        paid += 1;
      } else {
        due += 1;
      }
    }
    return {all: entries.length, paid, due};
  }, [entries]);

  const effectiveSummaryDue = useMemo(() => {
    const total = toAmountNumber(summary.totalAmount);
    const paid = toAmountNumber(summary.paidAmount);
    const rawDue = toAmountNumber(summary.dueAmount);
    return paid < total && rawDue === 0 ? Math.max(0, total - paid) : rawDue;
  }, [summary]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      const effectiveStatus = getEffectiveDonationMetrics(entry).status;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'PAID' && effectiveStatus === 'PAID') ||
        (statusFilter === 'DUE' && effectiveStatus === 'DUE');
      const matchesQuery =
        !q ||
        entry.name.toLowerCase().includes(q) ||
        entry.address.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [entries, statusFilter, search]);

  const previewDue = useMemo(() => {
    const total = Number(totalAmountInput);
    const paid = paidAmountInput.trim() === '' ? 0 : Number(paidAmountInput);
    if (!Number.isFinite(total) || total <= 0) return null;
    if (!Number.isFinite(paid) || paid < 0) return null;
    return Math.max(0, total - paid);
  }, [totalAmountInput, paidAmountInput]);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    const trimmedName = donorName.trim();
    const trimmedAddress = donorAddress.trim();
    const totalAmount = Number(totalAmountInput);

    if (!trimmedName || !trimmedAddress) {
      setFormError('Please enter both donor name and address.');
      return;
    }

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      setFormError('Total pledged amount must be greater than 0.');
      return;
    }

    const paidAmount =
      paidAmountInput.trim() === '' ? 0 : Number(paidAmountInput);
    if (
      !Number.isFinite(paidAmount) ||
      paidAmount < 0 ||
      paidAmount > totalAmount
    ) {
      setFormError(
        'Paid amount must be between 0 and the total pledged amount.',
      );
      return;
    }

    const payload: CreateDonationPayload = {
      name: trimmedName,
      address: trimmedAddress,
      totalAmount,
      paidAmount,
    };

    setSubmitting(true);
    try {
      const res = await createDonationEntry(event.id, payload, accessToken);
      setDonorName('');
      setDonorAddress('');
      setTotalAmountInput('');
      setPaidAmountInput('');
      setShowCreateForm(false);
      setFeedback({
        type: 'success',
        message: res.message || 'Donation entry recorded successfully.',
        detail: `${trimmedName} · ${formatMoney(totalAmount)}`,
      });
      await loadMyEntries();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to save donation entry right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleModalUpdate = async (
    donationId: string,
    payload: UpdateDonationPayload,
  ) => {
    setFeedback(null);
    try {
      const res = await updateDonationEntry(donationId, payload, accessToken);
      setSelectedEntry(null);
      setFeedback({
        type: 'success',
        message: res.message || 'Donation entry updated successfully.',
        detail: `${payload.name ?? 'Entry'} · Paid ${formatMoney(payload.paidAmount)} of ${formatMoney(payload.totalAmount)}`,
      });
      await loadMyEntries();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          setSelectedEntry(null);
          onSessionExpired();
          return;
        }
        throw new Error(err.message);
      }
      throw new Error('Unable to update this donation entry right now.');
    }
  };

  const handleModalDelete = async (entry: DonationEntry) => {
    setFeedback(null);
    try {
      const res = await deleteDonationEntry(entry.id, accessToken);
      setSelectedEntry(null);
      setFeedback({
        type: 'success',
        message: res.message || 'Donation entry deleted.',
        detail: entry.name,
      });
      await loadMyEntries();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          setSelectedEntry(null);
          onSessionExpired();
          return;
        }
        throw new Error(err.message);
      }
      throw new Error('Unable to delete donation entry right now.');
    }
  };

  const handleExportPdf = async (mode: PdfExportMode) => {
    const scopeParts: string[] = [];
    if (statusFilter !== 'ALL') {
      scopeParts.push(`Status: ${statusFilter}`);
    }
    if (search.trim()) {
      scopeParts.push(`Search: "${search.trim()}"`);
    }
    const filterNote =
      scopeParts.length > 0
        ? `${scopeParts.join(' · ')} (${filteredEntries.length} of ${entries.length} entries)`
        : undefined;

    try {
      await exportGeneralUserDonationsPdf({
        event,
        entries: filteredEntries,
        totalEventEntriesCount: entries.length,
        collectorName,
        collectorPhone,
        mosqueName,
        filterNote,
        mode,
      });
      setFeedback({
        type: 'success',
        message:
          mode === 'summary'
            ? 'Summary PDF report downloaded.'
            : 'Full donation entries & summary PDF downloaded.',
        detail: `${filteredEntries.length} ${filteredEntries.length === 1 ? 'entry' : 'entries'} included`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Unable to generate PDF report right now.',
      });
    }
  };

  return (
    <section
      id="general-user-events"
      className="mx-auto max-w-7xl px-6 py-8 lg:px-10 lg:py-12"
    >
      <div className="rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8">
        {/* Top Navigation & Event Header */}
        <div className="border-b border-[#ebe6dc] pb-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e4dfd5] bg-[#faf8f4] px-3 py-1.5 text-xs font-medium text-[#18181b] hover:border-[#b7b0a2] hover:bg-[#f0ece3] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Assigned Events</span>
          </button>

          <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wider text-[#0f5132] uppercase">
                <span>My Donation Ledger</span>
                <span aria-hidden="true">·</span>
                {event.isActive ? (
                  <span className="inline-flex items-center gap-1 text-[#0f5132]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Active Event</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#57534e]">
                    <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Closed Event</span>
                  </span>
                )}
              </div>

              <h1 className="mt-2 text-balance font-display text-2xl font-semibold tracking-tight text-[#18181b] sm:text-3xl">
                {event.title}
              </h1>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57534e]">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Calendar
                    className="h-3.5 w-3.5 text-[#78716c]"
                    aria-hidden="true"
                  />
                  <span>{formatDateTime(event.eventDate)}</span>
                </span>
              </div>

              <p className="mt-2 max-w-2xl text-sm text-[#57534e]">
                {event.description}
              </p>
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
                <p className="text-xs text-[#57534e]">My Entries</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-[#18181b]">
                  {summary.totalEntries}
                </p>
              </div>
              <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
                <p className="text-xs text-[#57534e]">Total Pledged</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-[#18181b]">
                  {formatMoney(summary.totalAmount)}
                </p>
              </div>
              <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
                <p className="text-xs text-[#57534e]">Collected</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-[#0f5132]">
                  {formatMoney(summary.paidAmount)}
                </p>
              </div>
              <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
                <p className="text-xs text-[#57534e]">Due Balance</p>
                <p
                  className={`mt-1 text-base font-semibold tabular-nums ${
                    effectiveSummaryDue > 0
                      ? 'text-[#9a6b12]'
                      : 'text-[#57534e]'
                  }`}
                >
                  {formatMoney(effectiveSummaryDue)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`mt-6 flex items-start justify-between gap-4 rounded-xl border p-4 text-sm ${
              feedback.type === 'success'
                ? 'border-[#cce3d6] bg-[#f4faf6] text-[#0f5132]'
                : 'border-[#f5c2c7] bg-[#fdf2f2] text-[#991b1b]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {feedback.type === 'success' ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div>
                <p className="font-medium">{feedback.message}</p>
                {feedback.detail && (
                  <p className="mt-0.5 text-xs opacity-85">{feedback.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Controls Bar */}
        <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {event.isActive ? (
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm((prev) => !prev);
                  setFormError(null);
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showCreateForm ? (
                  <>
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Close Entry Form</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Record Donation</span>
                  </>
                )}
              </button>
            ) : (
              <span className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#e4dfd5] bg-[#faf8f4] px-3.5 py-2 text-xs text-[#57534e]">
                <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Event is closed for new entries</span>
              </span>
            )}

            <div
              role="tablist"
              aria-label="Filter entries by payment status"
              className="grid grid-cols-3 gap-1 rounded-xl border border-[#e4dfd5] bg-[#f8f6f1] p-1 sm:inline-flex"
            >
              {(
                [
                  {key: 'ALL', label: 'All', count: counts.all},
                  {key: 'PAID', label: 'Paid', count: counts.paid},
                  {key: 'DUE', label: 'Due', count: counts.due},
                ] as const
              ).map((tab) => {
                const isSelected = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#18181b] shadow-xs'
                        : 'text-[#57534e] hover:text-[#18181b]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 tabular-nums opacity-80">
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#78716c]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search donor or address..."
                aria-label="Search my donation entries by donor name or address"
                className="min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-64 sm:text-sm"
              />
            </div>

            <PdfExportMenu
              disabled={loading || filteredEntries.length === 0}
              onExport={handleExportPdf}
              fullLabel="Entries & Summary (PDF)"
              fullHint="Summary totals plus all visible donor entries"
              summaryLabel="Summary Only (PDF)"
              summaryHint="Collection totals and Paid vs. Due breakdown"
            />

            <button
              type="button"
              onClick={loadMyEntries}
              disabled={loading}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Create Donation Entry Form */}
        {showCreateForm && event.isActive && (
          <form
            onSubmit={handleCreateSubmit}
            className="mt-6 rounded-2xl border border-[#cce3d6] bg-[#faf8f4] p-5 sm:p-6"
          >
            <div className="border-b border-[#e4dfd5] pb-4">
              <h2 className="font-display text-xl font-semibold text-[#18181b]">
                Record New Donation Entry
              </h2>
              <p className="mt-0.5 text-xs text-[#57534e]">
                Enter the donor details and total pledged amount. Leave paid
                amount blank if payment is due later.
              </p>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-3.5 text-xs text-[#991b1b]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{formError}</span>
              </div>
            )}

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="donor-name"
                  className="block text-xs font-medium text-[#18181b]"
                >
                  Donor Name
                </label>
                <input
                  id="donor-name"
                  type="text"
                  required
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="Enter donor full name"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="donor-address"
                  className="block text-xs font-medium text-[#18181b]"
                >
                  Address
                </label>
                <input
                  id="donor-address"
                  type="text"
                  required
                  value={donorAddress}
                  onChange={(e) => setDonorAddress(e.target.value)}
                  placeholder="Enter donor address"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="total-amount"
                  className="block text-xs font-medium text-[#18181b]"
                >
                  Total Pledged Amount (BDT)
                </label>
                <input
                  id="total-amount"
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={totalAmountInput}
                  onChange={(e) => setTotalAmountInput(e.target.value)}
                  placeholder="Enter total pledged amount"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base tabular-nums text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="paid-amount"
                    className="block text-xs font-medium text-[#18181b]"
                  >
                    Paid Amount Now (BDT)
                  </label>
                  {totalAmountInput && Number(totalAmountInput) > 0 && (
                    <button
                      type="button"
                      onClick={() => setPaidAmountInput(totalAmountInput)}
                      className="text-xs font-medium text-[#0f5132] hover:underline cursor-pointer"
                    >
                      Fill full amount
                    </button>
                  )}
                </div>
                <input
                  id="paid-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  placeholder="Optional (defaults to 0)"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base tabular-nums text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                />
              </div>
            </div>

            {previewDue !== null && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e4dfd5] bg-white px-4 py-2.5 text-xs">
                <span className="text-[#57534e]">
                  Calculated balance due:{' '}
                  <strong className="tabular-nums text-[#18181b]">
                    {formatMoney(previewDue)}
                  </strong>
                </span>
                <DonationStatusText status={previewDue === 0 ? 'PAID' : 'DUE'} />
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setShowCreateForm(false);
                  setFormError(null);
                }}
                className="min-h-[42px] rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0f5132] px-5 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{submitting ? 'Saving Entry...' : 'Save Donation'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Entries List */}
        {loading && entries.length === 0 ? (
          <div className="mt-6 space-y-3" aria-busy="true">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-24 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3 text-sm text-[#991b1b]">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">Unable to load your entries</p>
                <p className="mt-0.5 text-xs text-[#991b1b]/85">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadMyEntries}
              className="min-h-[40px] rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="mt-8 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-6 py-12 text-center">
            <Wallet
              className="mx-auto h-8 w-8 text-[#a8a29e]"
              aria-hidden="true"
            />
            <p className="mt-3 font-display text-xl font-semibold text-[#18181b]">
              {entries.length === 0
                ? 'No donations recorded yet'
                : 'No matching donation entries'}
            </p>
            <p className="mt-1 text-sm text-[#57534e]">
              {entries.length === 0
                ? event.isActive
                  ? 'Record your first donor pledge or payment for this event above.'
                  : 'You have not recorded any donation entries for this event.'
                : 'Try adjusting your payment status filter or donor search.'}
            </p>
          </div>
        ) : (
          <div className="mt-6 overflow-hidden rounded-xl border border-[#e4dfd5] bg-white">
            <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_88px_28px] items-center gap-4 border-b border-[#ebe6dc] bg-[#faf8f4] px-5 py-3 text-xs font-medium text-[#57534e] md:grid">
              <span>Donor</span>
              <span className="text-right">Total</span>
              <span className="text-right">Paid</span>
              <span className="text-right">Due</span>
              <span className="text-right">Status</span>
              <span className="sr-only">Open</span>
            </div>

            <div className="divide-y divide-[#ebe6dc]">
              {filteredEntries.map((entry) => {
                const metrics = getEffectiveDonationMetrics(entry);

                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    className="group flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left hover:bg-[#faf8f4] focus-visible:bg-[#faf8f4] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0f5132] transition-colors cursor-pointer md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_88px_28px] md:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 md:block">
                        <p className="truncate text-sm font-semibold text-[#18181b]">
                          {entry.name}
                        </p>
                        <div className="shrink-0 md:hidden">
                          <DonationStatusText status={metrics.status} />
                        </div>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#57534e]">
                        {entry.address}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums md:hidden">
                        <span className="text-[#18181b] font-medium">
                          Total {formatMoney(metrics.total)}
                        </span>
                        <span className="text-[#0f5132]">
                          Paid {formatMoney(metrics.paid)}
                        </span>
                        <span
                          className={
                            metrics.due > 0
                              ? 'text-[#9a6b12] font-medium'
                              : 'text-[#78716c]'
                          }
                        >
                          Due {formatMoney(metrics.due)}
                        </span>
                      </div>
                    </div>

                    <span className="hidden text-right text-sm font-medium tabular-nums text-[#18181b] md:block">
                      {formatMoney(metrics.total)}
                    </span>
                    <span className="hidden text-right text-sm font-medium tabular-nums text-[#0f5132] md:block">
                      {formatMoney(metrics.paid)}
                    </span>
                    <span
                      className={`hidden text-right text-sm font-medium tabular-nums md:block ${
                        metrics.due > 0 ? 'text-[#9a6b12]' : 'text-[#78716c]'
                      }`}
                    >
                      {formatMoney(metrics.due)}
                    </span>
                    <div className="hidden justify-end md:flex">
                      <DonationStatusText status={metrics.status} />
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#a8a29e] group-hover:text-[#0f5132] transition-colors"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <DonationEntryDetailModal
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
        onUpdate={handleModalUpdate}
        onDelete={handleModalDelete}
      />
    </section>
  );
}

function DonationStatusText({status}: {status: string}) {
  if (status.toUpperCase() === 'PAID') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0f5132]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Paid</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9a6b12]">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Due</span>
    </span>
  );
}
