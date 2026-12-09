import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BackendApiError,
  fetchMosqueAdminsByStatus,
  updateMosqueAdminApproval,
} from '../lib/api';
import type {
  ApprovalStatus,
  AuthenticatedUser,
  MosqueAdminSummary,
} from '../types/api';

interface SuperAdminDashboardProps {
  user: AuthenticatedUser;
  accessToken: string;
  onSessionExpired: () => void;
  onMosquesChanged: () => void;
}

const STATUS_TABS: {key: ApprovalStatus; label: string}[] = [
  {key: 'PENDING', label: 'Pending'},
  {key: 'APPROVED', label: 'Approved'},
  {key: 'REJECTED', label: 'Rejected'},
];

export function SuperAdminDashboard({
  user,
  accessToken,
  onSessionExpired,
  onMosquesChanged,
}: SuperAdminDashboardProps) {
  const [activeStatus, setActiveStatus] = useState<ApprovalStatus>('PENDING');
  const [recordsByStatus, setRecordsByStatus] = useState<
    Record<ApprovalStatus, MosqueAdminSummary[]>
  >({
    PENDING: [],
    APPROVED: [],
    REJECTED: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  const loadAllStatuses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pendingRes, approvedRes, rejectedRes] = await Promise.all([
        fetchMosqueAdminsByStatus('PENDING', accessToken),
        fetchMosqueAdminsByStatus('APPROVED', accessToken),
        fetchMosqueAdminsByStatus('REJECTED', accessToken),
      ]);

      setRecordsByStatus({
        PENDING: Array.isArray(pendingRes.data) ? pendingRes.data : [],
        APPROVED: Array.isArray(approvedRes.data) ? approvedRes.data : [],
        REJECTED: Array.isArray(rejectedRes.data) ? rejectedRes.data : [],
      });
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to load mosque admin applications right now.');
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, onSessionExpired]);

  useEffect(() => {
    void loadAllStatuses();
  }, [loadAllStatuses]);

  const currentList = recordsByStatus[activeStatus];

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return currentList;
    return currentList.filter((item) => {
      const mosqueName = item.adminMosque?.name.toLowerCase() ?? '';
      const mosqueAddress = item.adminMosque?.address.toLowerCase() ?? '';
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.phoneNumber.toLowerCase().includes(q) ||
        mosqueName.includes(q) ||
        mosqueAddress.includes(q)
      );
    });
  }, [currentList, search]);

  const handleDecision = async (
    admin: MosqueAdminSummary,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    setUpdatingId(admin.id);
    setActionFeedback(null);
    setConfirmRejectId(null);

    try {
      const res = await updateMosqueAdminApproval(
        admin.id,
        decision,
        accessToken,
      );
      setActionFeedback({
        type: 'success',
        message: res.data?.message || res.message,
        detail: `${res.data?.admin?.fullName ?? admin.fullName} · ${
          res.data?.mosque?.name ?? admin.adminMosque?.name ?? 'Mosque'
        }`,
      });
      await loadAllStatuses();
      onMosquesChanged();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setActionFeedback({
          type: 'error',
          message: err.message,
          detail: `HTTP ${err.statusCode}`,
        });
      } else {
        setActionFeedback({
          type: 'error',
          message: 'Unable to update mosque admin status. Please try again.',
        });
      }
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <section
      id="super-admin-approvals"
      className="mx-auto max-w-7xl px-6 py-8 lg:px-10 lg:py-12"
    >
      {/* Super Admin Workspace Header */}
      <div className="rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 border-b border-[#ebe6dc] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wider text-[#0f5132] uppercase">
              <span>Super Admin Console</span>
              <span aria-hidden="true">·</span>
              <span>Mosque Verification</span>
            </div>
            <h1 className="mt-2 text-balance font-display text-2xl font-semibold tracking-tight text-[#18181b] sm:text-3xl">
              Mosque Admin Review &amp; Approvals
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#57534e]">
              <span className="font-medium text-[#18181b]">{user.fullName}</span>
              <span aria-hidden="true">·</span>
              <span className="text-xs tabular-nums">
                {user.phoneNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>Super Admin</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Pending</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#9a6b12]">
                {recordsByStatus.PENDING.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Approved</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#0f5132]">
                {recordsByStatus.APPROVED.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Rejected</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#991b1b]">
                {recordsByStatus.REJECTED.length}
              </p>
            </div>
          </div>
        </div>

        {/* Action Feedback Banner */}
        {actionFeedback && (
          <div
            role="status"
            className={`mt-6 flex items-start justify-between gap-4 rounded-xl border p-4 text-sm ${
              actionFeedback.type === 'success'
                ? 'border-[#cce3d6] bg-[#f4faf6] text-[#0f5132]'
                : 'border-[#f5c2c7] bg-[#fdf2f2] text-[#991b1b]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {actionFeedback.type === 'success' ? (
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
                <p className="font-medium">{actionFeedback.message}</p>
                {actionFeedback.detail && (
                  <p className="mt-0.5 text-xs opacity-85">
                    {actionFeedback.detail}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Controls Bar: Status Tabs, Search, Refresh */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter mosque admins by approval status"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#e4dfd5] bg-[#f8f6f1] p-1 sm:inline-flex"
          >
            {STATUS_TABS.map((tab) => {
              const count = recordsByStatus[tab.key].length;
              const isActive = activeStatus === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveStatus(tab.key);
                    setConfirmRejectId(null);
                  }}
                  className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#0f5132] text-white'
                      : 'text-[#57534e] hover:text-[#18181b]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="ml-1.5 tabular-nums opacity-85">
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#78716c]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search admin or mosque..."
                aria-label="Search mosque admins by name, phone, or mosque"
                className="min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-64 sm:text-sm"
              />
            </div>

            <button
              type="button"
              onClick={loadAllStatuses}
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

        {/* Data States */}
        {loading && currentList.length === 0 ? (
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
                <p className="font-medium">Unable to load mosque admins</p>
                <p className="mt-0.5 text-xs text-[#991b1b]/85">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadAllStatuses}
              className="min-h-[40px] rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="mt-8 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-6 py-12 text-center">
            <Building2
              className="mx-auto h-8 w-8 text-[#a8a29e]"
              aria-hidden="true"
            />
            <p className="mt-3 font-display text-xl font-semibold text-[#18181b]">
              No {activeStatus.toLowerCase()} mosque admins
            </p>
            <p className="mt-1 text-sm text-[#57534e]">
              {search
                ? 'No records match your search query in this status view.'
                : `There are currently no mosque admin registrations with ${activeStatus.toLowerCase()} status.`}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="mt-5 space-y-3 md:hidden">
              {filteredList.map((admin) => {
                const isBusy = updatingId === admin.id;
                const confirmingReject = confirmRejectId === admin.id;
                return (
                  <div
                    key={admin.id}
                    className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold text-[#18181b]">
                          {admin.fullName}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-[#57534e]">
                          <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{admin.phoneNumber}</span>
                        </p>
                      </div>
                      <StatusIndicator status={admin.approvalStatus} />
                    </div>

                    {admin.adminMosque && (
                      <div className="mt-3 border-t border-[#e4dfd5]/80 pt-3">
                        <p className="text-sm font-medium text-[#18181b]">
                          {admin.adminMosque.name}
                        </p>
                        <p className="mt-0.5 flex items-start gap-1.5 text-xs text-[#57534e]">
                          <MapPin
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                            aria-hidden="true"
                          />
                          <span>{admin.adminMosque.address}</span>
                        </p>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#e4dfd5]/80 pt-3">
                      {confirmingReject ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDecision(admin, 'REJECTED')}
                            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#b91c1c] px-3 py-2 text-xs font-medium text-white hover:bg-[#991b1b] disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy && (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            )}
                            <span>Confirm Reject</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRejectId(null)}
                            className="min-h-[40px] rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2 text-xs font-medium text-[#18181b] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          {admin.approvalStatus !== 'APPROVED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDecision(admin, 'APPROVED')}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Check
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Approve</span>
                            </button>
                          )}
                          {admin.approvalStatus !== 'REJECTED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRejectId(admin.id)}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#e5b8bc] bg-white px-4 py-2 text-xs font-medium text-[#991b1b] hover:bg-[#fdf2f2] disabled:opacity-50 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Reject</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="mt-5 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#ebe6dc] text-xs font-medium text-[#57534e]">
                    <th className="py-3 pr-4 font-medium">Mosque Admin</th>
                    <th className="py-3 px-4 font-medium">Mosque &amp; Address</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 pl-4 text-right font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ece3]">
                  {filteredList.map((admin) => {
                    const isBusy = updatingId === admin.id;
                    const confirmingReject = confirmRejectId === admin.id;
                    return (
                      <tr key={admin.id} className="hover:bg-[#faf8f4]">
                        <td className="py-4 pr-4 align-top">
                          <div className="font-medium text-[#18181b]">
                            {admin.fullName}
                          </div>
                          <div className="mt-0.5 text-xs tabular-nums text-[#57534e]">
                            {admin.phoneNumber}
                          </div>
                        </td>
                        <td className="py-4 px-4 align-top">
                          {admin.adminMosque ? (
                            <div>
                              <div className="font-medium text-[#18181b]">
                                {admin.adminMosque.name}
                              </div>
                              <div className="mt-0.5 flex items-start gap-1.5 text-xs text-[#57534e]">
                                <MapPin
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                                  aria-hidden="true"
                                />
                                <span>{admin.adminMosque.address}</span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-[#78716c]">
                              No mosque record linked
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 align-top whitespace-nowrap">
                          <StatusIndicator status={admin.approvalStatus} />
                        </td>
                        <td className="py-4 pl-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {confirmingReject ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleDecision(admin, 'REJECTED')
                                  }
                                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#b91c1c] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#991b1b] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {isBusy && (
                                    <Loader2
                                      className="h-3.5 w-3.5 animate-spin"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>Confirm Reject</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmRejectId(null)}
                                  className="min-h-[34px] rounded-lg border border-[#d6cfc2] bg-white px-3 py-1.5 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                {admin.approvalStatus !== 'APPROVED' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleDecision(admin, 'APPROVED')
                                    }
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0f5132] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {isBusy ? (
                                      <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Check
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>Approve</span>
                                  </button>
                                )}
                                {admin.approvalStatus !== 'REJECTED' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmRejectId(admin.id)}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#e5b8bc] bg-white px-3.5 py-1.5 text-xs font-medium text-[#991b1b] hover:bg-[#fdf2f2] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <X
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>Reject</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function StatusIndicator({status}: {status: string}) {
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f5132]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Approved</span>
      </span>
    );
  }
  if (status === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#991b1b]">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9a6b12]">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Pending</span>
    </span>
  );
}
