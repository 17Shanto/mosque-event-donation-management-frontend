import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Pencil,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {type FormEvent, useEffect, useMemo, useState} from 'react';
import type {DonationEntry, UpdateDonationPayload} from '../types/api';

interface DonationEntryDetailModalProps {
  entry: DonationEntry | null;
  collectorLabel?: string;
  onClose: () => void;
  onUpdate: (
    donationId: string,
    payload: UpdateDonationPayload,
  ) => Promise<void>;
  onDelete: (entry: DonationEntry) => Promise<void>;
}

type ModalMode = 'VIEW' | 'EDIT' | 'CONFIRM_DELETE';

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

export function getEffectiveDonationMetrics(entry: DonationEntry) {
  const total = toAmountNumber(entry.totalAmount);
  const paid = toAmountNumber(entry.paidAmount);
  const rawDue = toAmountNumber(entry.dueAmount);
  const due = paid < total && rawDue === 0 ? Math.max(0, total - paid) : rawDue;
  const status: 'PAID' | 'DUE' = due > 0 || paid < total ? 'DUE' : 'PAID';
  return {total, paid, due, status};
}

export function DonationEntryDetailModal({
  entry,
  collectorLabel,
  onClose,
  onUpdate,
  onDelete,
}: DonationEntryDetailModalProps) {
  const [mode, setMode] = useState<ModalMode>('VIEW');
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editTotalAmount, setEditTotalAmount] = useState('');
  const [editPaidAmount, setEditPaidAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setMode('VIEW');
    setEditName(entry.name);
    setEditAddress(entry.address);
    setEditTotalAmount(String(toAmountNumber(entry.totalAmount)));
    setEditPaidAmount(String(toAmountNumber(entry.paidAmount)));
    setSubmitting(false);
    setActionError(null);
  }, [entry]);

  useEffect(() => {
    if (!entry) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [entry, submitting, onClose]);

  const previewDue = useMemo(() => {
    const total = Number(editTotalAmount);
    const paid = editPaidAmount.trim() === '' ? 0 : Number(editPaidAmount);
    if (!Number.isFinite(total) || total <= 0) return null;
    if (!Number.isFinite(paid) || paid < 0) return null;
    return Math.max(0, total - paid);
  }, [editTotalAmount, editPaidAmount]);

  if (!entry) return null;

  const metrics = getEffectiveDonationMetrics(entry);

  const handleOpenEdit = () => {
    setEditName(entry.name);
    setEditAddress(entry.address);
    setEditTotalAmount(String(toAmountNumber(entry.totalAmount)));
    setEditPaidAmount(String(toAmountNumber(entry.paidAmount)));
    setActionError(null);
    setMode('EDIT');
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const trimmedName = editName.trim();
    const trimmedAddress = editAddress.trim();
    const totalAmount = Number(editTotalAmount);
    const paidAmount =
      editPaidAmount.trim() === '' ? 0 : Number(editPaidAmount);

    if (!trimmedName || !trimmedAddress) {
      setActionError('Donor name and address cannot be empty.');
      return;
    }

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      setActionError('Total amount must be greater than 0.');
      return;
    }

    if (
      !Number.isFinite(paidAmount) ||
      paidAmount < 0 ||
      paidAmount > totalAmount
    ) {
      setActionError('Paid amount must be between 0 and total amount.');
      return;
    }

    setSubmitting(true);
    try {
      await onUpdate(entry.id, {
        name: trimmedName,
        address: trimmedAddress,
        totalAmount,
        paidAmount,
      });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to update this donation entry right now.',
      );
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    setActionError(null);
    setSubmitting(true);
    try {
      await onDelete(entry);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to delete this donation entry right now.',
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="donation-detail-title"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e4dfd5] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#ebe6dc] px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-[#57534e]">
                {mode === 'EDIT'
                  ? 'Edit Donation Entry'
                  : mode === 'CONFIRM_DELETE'
                    ? 'Delete Donation Entry'
                    : 'Donation Entry'}
              </span>
              <span aria-hidden="true" className="text-[#c7c0b3]">
                ·
              </span>
              {metrics.status === 'PAID' ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0f5132]">
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Paid</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9a6b12]">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Due</span>
                </span>
              )}
            </div>
            <h2
              id="donation-detail-title"
              className="mt-1 truncate font-display text-xl font-semibold text-[#18181b]"
            >
              {entry.name}
            </h2>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close donation details"
            className="rounded-lg p-1.5 text-[#57534e] hover:bg-[#f4f0e8] hover:text-[#18181b] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {actionError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-3.5 text-xs text-[#991b1b]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{actionError}</span>
            </div>
          )}

          {mode === 'EDIT' ? (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label
                  htmlFor="modal-donor-name"
                  className="block text-xs font-medium text-[#18181b]"
                >
                  Donor Name
                </label>
                <input
                  id="modal-donor-name"
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2 text-base text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-donor-address"
                  className="block text-xs font-medium text-[#18181b]"
                >
                  Address
                </label>
                <input
                  id="modal-donor-address"
                  type="text"
                  required
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2 text-base text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="modal-total-amount"
                    className="block text-xs font-medium text-[#18181b]"
                  >
                    Total Amount (BDT)
                  </label>
                  <input
                    id="modal-total-amount"
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={editTotalAmount}
                    onChange={(e) => setEditTotalAmount(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2 text-base tabular-nums text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="modal-paid-amount"
                      className="block text-xs font-medium text-[#18181b]"
                    >
                      Paid Amount (BDT)
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditPaidAmount(editTotalAmount)}
                      className="text-xs font-medium text-[#0f5132] hover:underline cursor-pointer"
                    >
                      Mark Fully Paid
                    </button>
                  </div>
                  <input
                    id="modal-paid-amount"
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={editPaidAmount}
                    onChange={(e) => setEditPaidAmount(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2 text-base tabular-nums text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              {previewDue !== null && (
                <div className="flex items-center justify-between rounded-xl bg-[#faf8f4] px-4 py-2.5 text-xs">
                  <span className="text-[#57534e]">Updated balance due</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      previewDue > 0 ? 'text-[#9a6b12]' : 'text-[#0f5132]'
                    }`}
                  >
                    {formatMoney(previewDue)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#ebe6dc] pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setActionError(null);
                    setMode('VIEW');
                  }}
                  className="min-h-[40px] rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{submitting ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          ) : mode === 'CONFIRM_DELETE' ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-4 text-sm text-[#7f1d1d]">
                <p className="font-medium">
                  Delete donation from {entry.name}?
                </p>
                <p className="mt-1 text-xs text-[#991b1b]">
                  This will permanently remove this record (
                  {formatMoney(metrics.total)} pledged, {formatMoney(metrics.paid)}{' '}
                  paid).
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#ebe6dc] pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setActionError(null);
                    setMode('VIEW');
                  }}
                  className="min-h-[40px] rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmDelete}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#b91c1c] px-4 py-2 text-xs font-medium text-white hover:bg-[#991b1b] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{submitting ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3 border-b border-[#ebe6dc] pb-5">
                <div>
                  <p className="text-xs text-[#57534e]">Total Pledged</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-[#18181b]">
                    {formatMoney(metrics.total)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534e]">Paid</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-[#0f5132]">
                    {formatMoney(metrics.paid)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534e]">Due Balance</p>
                  <p
                    className={`mt-1 text-base font-semibold tabular-nums ${
                      metrics.due > 0 ? 'text-[#9a6b12]' : 'text-[#57534e]'
                    }`}
                  >
                    {formatMoney(metrics.due)}
                  </p>
                </div>
              </div>

              <dl className="space-y-3 text-sm">
                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#78716c]"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="text-xs text-[#57534e]">Address</dt>
                    <dd className="mt-0.5 text-sm text-[#18181b]">
                      {entry.address}
                    </dd>
                  </div>
                </div>

                {collectorLabel && (
                  <div className="flex items-start gap-2.5">
                    <User
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#78716c]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-xs text-[#57534e]">Collected By</dt>
                      <dd className="mt-0.5 text-sm text-[#18181b]">
                        {collectorLabel}
                      </dd>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-2.5">
                  <Calendar
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#78716c]"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="text-xs text-[#57534e]">Recorded</dt>
                    <dd className="mt-0.5 text-sm tabular-nums text-[#18181b]">
                      {formatDateTime(entry.createdAt)}
                    </dd>
                  </div>
                </div>
              </dl>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebe6dc] pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setMode('CONFIRM_DELETE');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#e5b8bc] bg-white px-3.5 py-2 text-xs font-medium text-[#991b1b] hover:bg-[#fdf2f2] transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] transition-colors cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit Entry</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
