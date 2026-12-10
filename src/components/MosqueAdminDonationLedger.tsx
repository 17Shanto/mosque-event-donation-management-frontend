import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  PauseCircle,
  Phone,
  RefreshCw,
  Search,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BackendApiError,
  deleteDonationEntry,
  fetchEventDonationsByUser,
  updateDonationEntry,
} from '../lib/api';
import {
  exportMosqueAdminDonationsPdf,
  type PdfExportMode,
} from '../lib/pdfExport';
import type {
  CollectorEntriesGroup,
  DonationEntry,
  MosqueEvent,
  UpdateDonationPayload,
} from '../types/api';
import {
  DonationEntryDetailModal,
  getEffectiveDonationMetrics,
} from './DonationEntryDetailModal';
import {PdfExportMenu} from './PdfExportMenu';

interface MosqueAdminDonationLedgerProps {
  event: MosqueEvent;
  accessToken: string;
  mosqueName?: string;
  adminName?: string;
  onBack: () => void;
  onSessionExpired: () => void;
}

type StatusFilter = 'ALL' | 'PAID' | 'DUE';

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

export function MosqueAdminDonationLedger({
  event,
  accessToken,
  mosqueName,
  adminName,
  onBack,
  onSessionExpired,
}: MosqueAdminDonationLedgerProps) {
  const [groups, setGroups] = useState<CollectorEntriesGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCollectorId, setSelectedCollectorId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');

  // Selected entry modal & feedback
  const [selectedItem, setSelectedItem] = useState<{
    entry: DonationEntry;
    collectorName: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEventDonationsByUser(event.id, accessToken);
      setGroups(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to load collector donation entries right now.');
      }
    } finally {
      setLoading(false);
    }
  }, [event.id, accessToken, onSessionExpired]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const aggregateTotals = useMemo(() => {
    let entryCount = 0;
    let totalAmount = 0;
    let paidAmount = 0;
    let dueAmount = 0;
    let paidCount = 0;
    let dueCount = 0;

    for (const group of groups) {
      entryCount += Number(group.totals?.entryCount ?? group.entries.length);
      const groupTotal = toAmountNumber(group.totals?.totalAmount);
      const groupPaid = toAmountNumber(group.totals?.paidAmount);
      const groupRawDue = toAmountNumber(group.totals?.dueAmount);
      const groupDue =
        groupPaid < groupTotal && groupRawDue === 0
          ? Math.max(0, groupTotal - groupPaid)
          : groupRawDue;
      totalAmount += groupTotal;
      paidAmount += groupPaid;
      dueAmount += groupDue;
      for (const entry of group.entries) {
        if (getEffectiveDonationMetrics(entry).status === 'PAID') {
          paidCount += 1;
        } else {
          dueCount += 1;
        }
      }
    }

    return {
      collectorsCount: groups.length,
      entryCount,
      totalAmount,
      paidAmount,
      dueAmount,
      paidCount,
      dueCount,
    };
  }, [groups]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();

    return groups
      .filter(
        (group) =>
          selectedCollectorId === 'ALL' ||
          group.collector.id === selectedCollectorId,
      )
      .map((group) => {
        const collectorMatches =
          !q ||
          group.collector.fullName.toLowerCase().includes(q) ||
          group.collector.phoneNumber.toLowerCase().includes(q);

        const filteredEntries = group.entries.filter((entry) => {
          const isPaid = getEffectiveDonationMetrics(entry).status === 'PAID';
          const matchesStatus =
            statusFilter === 'ALL' ||
            (statusFilter === 'PAID' && isPaid) ||
            (statusFilter === 'DUE' && !isPaid);
          const matchesQuery =
            !q ||
            collectorMatches ||
            entry.name.toLowerCase().includes(q) ||
            entry.address.toLowerCase().includes(q);
          return matchesStatus && matchesQuery;
        });

        return {
          ...group,
          entries: filteredEntries,
        };
      })
      .filter((group) => group.entries.length > 0);
  }, [groups, selectedCollectorId, statusFilter, search]);

  const handleModalUpdate = async (
    donationId: string,
    payload: UpdateDonationPayload,
  ) => {
    setFeedback(null);
    try {
      const res = await updateDonationEntry(donationId, payload, accessToken);
      setSelectedItem(null);
      setFeedback({
        type: 'success',
        message: res.message || 'Donation entry updated successfully.',
        detail: `${payload.name ?? 'Entry'} · Paid ${formatMoney(payload.paidAmount)} of ${formatMoney(payload.totalAmount)}`,
      });
      await loadLedger();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          setSelectedItem(null);
          onSessionExpired();
          return;
        }
        throw new Error(err.message);
      }
      throw new Error('Unable to update donation entry right now.');
    }
  };

  const handleModalDelete = async (entry: DonationEntry) => {
    setFeedback(null);
    try {
      const res = await deleteDonationEntry(entry.id, accessToken);
      setSelectedItem(null);
      setFeedback({
        type: 'success',
        message: res.message || 'Donation entry deleted.',
        detail: entry.name,
      });
      await loadLedger();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          setSelectedItem(null);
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
    if (selectedCollectorId !== 'ALL') {
      const selectedGroup = groups.find(
        (g) => g.collector.id === selectedCollectorId,
      );
      if (selectedGroup) {
        scopeParts.push(`Collector: ${selectedGroup.collector.fullName}`);
      }
    }
    if (statusFilter !== 'ALL') {
      scopeParts.push(`Status: ${statusFilter}`);
    }
    if (search.trim()) {
      scopeParts.push(`Search: "${search.trim()}"`);
    }

    const exportedEntryCount = filteredGroups.reduce(
      (sum, g) => sum + g.entries.length,
      0,
    );

    const filterNote =
      scopeParts.length > 0
        ? `${scopeParts.join(' · ')} (${exportedEntryCount} of ${aggregateTotals.entryCount} entries)`
        : undefined;

    try {
      await exportMosqueAdminDonationsPdf({
        event,
        groups: filteredGroups,
        mosqueName,
        adminName,
        filterNote,
        mode,
      });
      setFeedback({
        type: 'success',
        message:
          mode === 'summary'
            ? 'Mosque donation summary PDF downloaded.'
            : 'Full mosque donation ledger & summary PDF downloaded.',
        detail: `${filteredGroups.length} ${filteredGroups.length === 1 ? 'collector' : 'collectors'} · ${exportedEntryCount} ${exportedEntryCount === 1 ? 'entry' : 'entries'}`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Unable to generate PDF report right now.',
      });
    }
  };

  return (
    <div className="mt-6">
      {/* Back & Event Header */}
      <div className="border-b border-[#ebe6dc] pb-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e4dfd5] bg-[#faf8f4] px-3 py-1.5 text-xs font-medium text-[#18181b] hover:border-[#b7b0a2] hover:bg-[#f0ece3] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Mosque Events</span>
        </button>

        <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wider text-[#0f5132] uppercase">
              <span>Event Donation Ledger</span>
              <span aria-hidden="true">·</span>
              {event.isActive ? (
                <span className="inline-flex items-center gap-1 text-[#0f5132]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Active</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#57534e]">
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Closed</span>
                </span>
              )}
            </div>

            <h2 className="mt-1.5 font-display text-xl font-semibold tracking-tight text-[#18181b] sm:text-2xl">
              {event.title}
            </h2>

            <p className="mt-1 flex items-center gap-1.5 text-xs tabular-nums text-[#57534e]">
              <Calendar
                className="h-3.5 w-3.5 text-[#78716c]"
                aria-hidden="true"
              />
              <span>{formatDateTime(event.eventDate)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {aggregateTotals.collectorsCount}{' '}
                {aggregateTotals.collectorsCount === 1
                  ? 'collector'
                  : 'collectors'}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Entries</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[#18181b]">
                {aggregateTotals.entryCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Total Pledged</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-[#18181b]">
                {formatMoney(aggregateTotals.totalAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Collected</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-[#0f5132]">
                {formatMoney(aggregateTotals.paidAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Due Balance</p>
              <p
                className={`mt-1 text-sm font-semibold tabular-nums ${
                  aggregateTotals.dueAmount > 0
                    ? 'text-[#9a6b12]'
                    : 'text-[#57534e]'
                }`}
              >
                {formatMoney(aggregateTotals.dueAmount)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`mt-5 flex items-start justify-between gap-4 rounded-xl border p-4 text-sm ${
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

      {/* Filter & Search Bar */}
      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Filter entries by payment status"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#e4dfd5] bg-[#f8f6f1] p-1 sm:inline-flex"
          >
            {(
              [
                {key: 'ALL', label: 'All', count: aggregateTotals.entryCount},
                {key: 'PAID', label: 'Paid', count: aggregateTotals.paidCount},
                {key: 'DUE', label: 'Due', count: aggregateTotals.dueCount},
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

          {groups.length > 1 && (
            <select
              value={selectedCollectorId}
              onChange={(e) => setSelectedCollectorId(e.target.value)}
              aria-label="Filter by collector"
              className="min-h-[42px] rounded-lg border border-[#d6cfc2] bg-white px-3 py-2 text-xs font-medium text-[#18181b] focus:border-[#0f5132] focus:outline-none"
            >
              <option value="ALL">All Collectors ({groups.length})</option>
              {groups.map((g) => (
                <option key={g.collector.id} value={g.collector.id}>
                  {g.collector.fullName} ({g.totals?.entryCount ?? g.entries.length})
                </option>
              ))}
            </select>
          )}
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
              placeholder="Search donor or collector..."
              aria-label="Search entries by donor name, address, or collector"
              className="min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-64 sm:text-sm"
            />
          </div>

          <PdfExportMenu
            disabled={loading || filteredGroups.length === 0}
            onExport={handleExportPdf}
            fullLabel="Entries & Summary (PDF)"
            fullHint="Collector summary plus all donor entries"
            summaryLabel="Summary Only (PDF)"
            summaryHint="Event totals and collector-wise breakdown"
          />

          <button
            type="button"
            onClick={loadLedger}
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

      {/* Content States */}
      {loading && groups.length === 0 ? (
        <div className="mt-6 space-y-3" aria-busy="true">
          {[1, 2].map((row) => (
            <div
              key={row}
              className="h-36 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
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
              <p className="font-medium">Unable to load donation entries</p>
              <p className="mt-0.5 text-xs text-[#991b1b]/85">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadLedger}
            className="min-h-[40px] rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-6 py-12 text-center">
          <Wallet
            className="mx-auto h-8 w-8 text-[#a8a29e]"
            aria-hidden="true"
          />
          <p className="mt-3 font-display text-xl font-semibold text-[#18181b]">
            {groups.length === 0
              ? 'No donation entries recorded yet'
              : 'No matching entries'}
          </p>
          <p className="mt-1 text-sm text-[#57534e]">
            {groups.length === 0
              ? 'Assigned collectors can record donor entries for this event from their General User workspace.'
              : 'Try adjusting your collector filter, status tab, or search term.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {filteredGroups.map((group) => {
            const gTotal = toAmountNumber(group.totals?.totalAmount);
            const gPaid = toAmountNumber(group.totals?.paidAmount);
            const gRawDue = toAmountNumber(group.totals?.dueAmount);
            const gDue =
              gPaid < gTotal && gRawDue === 0
                ? Math.max(0, gTotal - gPaid)
                : gRawDue;
            const entryCount =
              group.totals?.entryCount ?? group.entries.length;

            return (
              <section
                key={group.collector.id}
                className="overflow-hidden rounded-2xl border border-[#c7dfd1] bg-white shadow-xs"
              >
                {/* Highlighted Collector Header & Summary */}
                <div className="border-b border-[#cce3d6] bg-[#eef6f1] px-5 py-4 sm:px-6">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0f5132] text-white">
                        <Users className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0f5132]">
                          Collector Summary
                        </p>
                        <h3 className="font-display text-lg font-bold tracking-tight text-[#18181b]">
                          {group.collector.fullName}
                        </h3>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium tabular-nums text-[#44403c]">
                          <Phone
                            className="h-3 w-3 shrink-0 text-[#0f5132]"
                            aria-hidden="true"
                          />
                          <span>{group.collector.phoneNumber}</span>
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:min-w-[540px]">
                      <div className="rounded-xl border border-[#cce3d6] bg-white px-3.5 py-2.5">
                        <p className="text-[11px] font-medium text-[#57534e]">
                          Entries
                        </p>
                        <p className="mt-0.5 text-base font-bold tabular-nums text-[#18181b]">
                          {entryCount}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#cce3d6] bg-white px-3.5 py-2.5">
                        <p className="text-[11px] font-medium text-[#57534e]">
                          Total Pledged
                        </p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-[#18181b]">
                          {formatMoney(gTotal)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#cce3d6] bg-white px-3.5 py-2.5">
                        <p className="text-[11px] font-medium text-[#57534e]">
                          Collected
                        </p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-[#0f5132]">
                          {formatMoney(gPaid)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#cce3d6] bg-white px-3.5 py-2.5">
                        <p className="text-[11px] font-medium text-[#57534e]">
                          Due Balance
                        </p>
                        <p
                          className={`mt-0.5 text-sm font-bold tabular-nums ${
                            gDue > 0 ? 'text-[#9a6b12]' : 'text-[#57534e]'
                          }`}
                        >
                          {formatMoney(gDue)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Collector's Entries */}
                <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_88px_28px] items-center gap-4 border-b border-[#ebe6dc] bg-[#faf8f4] px-6 py-2.5 text-xs font-medium text-[#57534e] md:grid">
                  <span>Donor</span>
                  <span className="text-right">Total</span>
                  <span className="text-right">Paid</span>
                  <span className="text-right">Due</span>
                  <span className="text-right">Status</span>
                  <span className="sr-only">Open</span>
                </div>

                <div className="divide-y divide-[#ebe6dc] bg-white">
                  {group.entries.map((entry) => {
                    const metrics = getEffectiveDonationMetrics(entry);

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() =>
                          setSelectedItem({
                            entry,
                            collectorName: group.collector.fullName,
                          })
                        }
                        className="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-[#faf8f4] focus-visible:bg-[#faf8f4] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0f5132] transition-colors cursor-pointer md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_88px_28px] md:px-6"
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
                            <span className="font-medium text-[#18181b]">
                              Total {formatMoney(metrics.total)}
                            </span>
                            <span className="text-[#0f5132]">
                              Paid {formatMoney(metrics.paid)}
                            </span>
                            <span
                              className={
                                metrics.due > 0
                                  ? 'font-medium text-[#9a6b12]'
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
                            metrics.due > 0
                              ? 'text-[#9a6b12]'
                              : 'text-[#78716c]'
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
              </section>
            );
          })}
        </div>
      )}

      <DonationEntryDetailModal
        entry={selectedItem?.entry ?? null}
        collectorLabel={selectedItem?.collectorName}
        onClose={() => setSelectedItem(null)}
        onUpdate={handleModalUpdate}
        onDelete={handleModalDelete}
      />
    </div>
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
