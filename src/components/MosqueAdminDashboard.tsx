import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BackendApiError,
  fetchMosqueEvents,
  fetchUsersByMosqueId,
  updateGeneralUserApproval,
} from '../lib/api';
import type {
  ApprovalStatus,
  AuthenticatedUser,
  GeneralUserSummary,
  Mosque,
  MosqueEvent,
} from '../types/api';
import {MosqueEventsManager} from './MosqueEventsManager';

export type MosqueAdminSection = 'EVENTS' | 'USERS';

interface MosqueAdminDashboardProps {
  user: AuthenticatedUser;
  accessToken: string;
  mosque: Mosque | null;
  mosquesLoading: boolean;
  onRefreshMosques: () => void;
  onSessionExpired: () => void;
  activeSection?: MosqueAdminSection;
  onSectionChange?: (section: MosqueAdminSection) => void;
}

const STATUS_TABS: {key: ApprovalStatus; label: string}[] = [
  {key: 'PENDING', label: 'Pending'},
  {key: 'APPROVED', label: 'Approved'},
  {key: 'REJECTED', label: 'Rejected'},
];

export function MosqueAdminDashboard({
  user,
  accessToken,
  mosque,
  mosquesLoading,
  onRefreshMosques,
  onSessionExpired,
  activeSection: controlledSection,
  onSectionChange,
}: MosqueAdminDashboardProps) {
  const [internalSection, setInternalSection] =
    useState<MosqueAdminSection>('EVENTS');
  const activeSection = controlledSection ?? internalSection;
  const setActiveSection = (section: MosqueAdminSection) => {
    setInternalSection(section);
    onSectionChange?.(section);
  };

  const [activeStatus, setActiveStatus] = useState<ApprovalStatus>('PENDING');
  const [users, setUsers] = useState<GeneralUserSummary[]>([]);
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

  const [events, setEvents] = useState<MosqueEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const resolvedMosqueId =
    user.adminMosque?.id || user.mosqueId || mosque?.id || '';

  const loadUsers = useCallback(async () => {
    if (!resolvedMosqueId) {
      if (!mosquesLoading) {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetchUsersByMosqueId(resolvedMosqueId, accessToken);
      const rawList = Array.isArray(res.data) ? res.data : [];
      // Filter to general users under this mosque (exclude self/admin accounts if returned)
      const generalUsers = rawList.filter(
        (item) =>
          item.id !== user.id &&
          item.role !== 'MOSQUE_ADMIN' &&
          item.role !== 'SUPER_ADMIN',
      );
      setUsers(generalUsers);
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to load users for your mosque right now.');
      }
    } finally {
      setLoading(false);
    }
  }, [resolvedMosqueId, mosquesLoading, accessToken, user.id, onSessionExpired]);

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    setEventsError(null);
    try {
      const res = await fetchMosqueEvents(accessToken);
      setEvents(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setEventsError(err.message);
      } else {
        setEventsError('Unable to load mosque events right now.');
      }
    } finally {
      setEventsLoading(false);
    }
  }, [accessToken, onSessionExpired]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const recordsByStatus = useMemo(() => {
    const grouped: Record<ApprovalStatus, GeneralUserSummary[]> = {
      PENDING: [],
      APPROVED: [],
      REJECTED: [],
    };
    for (const item of users) {
      const normalized = item.approvalStatus?.toUpperCase();
      if (normalized === 'APPROVED') {
        grouped.APPROVED.push(item);
      } else if (normalized === 'REJECTED') {
        grouped.REJECTED.push(item);
      } else {
        grouped.PENDING.push(item);
      }
    }
    return grouped;
  }, [users]);

  const activeEventsCount = useMemo(
    () => events.filter((ev) => ev.isActive).length,
    [events],
  );

  const mosqueInfo = useMemo(() => {
    if (user.adminMosque) return user.adminMosque;
    if (mosque) {
      return {
        id: mosque.id,
        name: mosque.name,
        address: mosque.address,
        status: mosque.status,
      };
    }
    return users.find((u) => u.mosque)?.mosque ?? null;
  }, [user.adminMosque, mosque, users]);

  const currentList = recordsByStatus[activeStatus];

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return currentList;
    return currentList.filter(
      (item) =>
        item.fullName.toLowerCase().includes(q) ||
        item.phoneNumber.toLowerCase().includes(q) ||
        (item.mosque?.name.toLowerCase().includes(q) ?? false),
    );
  }, [currentList, search]);

  const handleDecision = async (
    generalUser: GeneralUserSummary,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    setUpdatingId(generalUser.id);
    setActionFeedback(null);
    setConfirmRejectId(null);

    try {
      const res = await updateGeneralUserApproval(
        generalUser.id,
        decision,
        accessToken,
      );
      setActionFeedback({
        type: 'success',
        message:
          res.data?.message ||
          res.message ||
          `General user ${decision === 'APPROVED' ? 'approved' : 'rejected'} successfully.`,
        detail: `${generalUser.fullName} · ${generalUser.phoneNumber}`,
      });
      await loadUsers();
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
          message: 'Unable to update general user status. Please try again.',
        });
      }
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <section
      id="mosque-admin-workspace"
      className="mx-auto max-w-7xl px-6 py-8 lg:px-10 lg:py-12"
    >
      <div className="rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 border-b border-[#ebe6dc] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wider text-[#0f5132] uppercase">
              <span>Mosque Admin Console</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeSection === 'EVENTS'
                  ? 'Events & Collector Assignment'
                  : 'Member Verification'}
              </span>
            </div>
            <h1 className="mt-2 text-balance font-display text-2xl font-semibold tracking-tight text-[#18181b] sm:text-3xl">
              {activeSection === 'EVENTS'
                ? 'Mosque Events & Collector Teams'
                : 'General User Review & Approvals'}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#57534e]">
              <span className="font-medium text-[#18181b]">{user.fullName}</span>
              <span aria-hidden="true">·</span>
              <span className="text-xs tabular-nums">
                {user.phoneNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>Mosque Admin</span>
              {mosqueInfo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#0f5132]">
                    {mosqueInfo.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3">
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Active Events</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#0f5132]">
                {activeEventsCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Total Events</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#18181b]">
                {events.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Pending Users</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#9a6b12]">
                {recordsByStatus.PENDING.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Approved Users</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#0f5132]">
                {recordsByStatus.APPROVED.length}
              </p>
            </div>
          </div>
        </div>

        {/* Top-Level Workspace Switcher */}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-[#ebe6dc] pb-5">
          <button
            type="button"
            onClick={() => setActiveSection('EVENTS')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'EVENTS'
                ? 'border-[#0f5132] bg-[#0f5132] text-white'
                : 'border-[#e4dfd5] bg-[#faf8f4] text-[#57534e] hover:border-[#b7b0a2] hover:text-[#18181b]'
            }`}
          >
            <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Events &amp; Collectors</span>
            <span className="tabular-nums opacity-85">
              ({events.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('USERS')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'USERS'
                ? 'border-[#0f5132] bg-[#0f5132] text-white'
                : 'border-[#e4dfd5] bg-[#faf8f4] text-[#57534e] hover:border-[#b7b0a2] hover:text-[#18181b]'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>General Users</span>
            <span className="tabular-nums opacity-85">
              ({users.length})
            </span>
          </button>
        </div>

        {activeSection === 'EVENTS' ? (
          <MosqueEventsManager
            accessToken={accessToken}
            mosqueName={user.adminMosque?.name || mosque?.name}
            adminName={user.fullName}
            events={events}
            loading={eventsLoading}
            error={eventsError}
            onRefreshEvents={loadEvents}
            approvedUsers={recordsByStatus.APPROVED}
            onSessionExpired={onSessionExpired}
          />
        ) : (
          <>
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

            {/* Controls Bar */}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filter general users by approval status"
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
                placeholder="Search user name or phone..."
                aria-label="Search general users by name or phone number"
                className="min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-64 sm:text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (!resolvedMosqueId) {
                  onRefreshMosques();
                } else {
                  void loadUsers();
                }
              }}
              disabled={loading || mosquesLoading}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading || mosquesLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Data States */}
        {(loading || mosquesLoading) && users.length === 0 ? (
          <div className="mt-6 space-y-3" aria-busy="true">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-24 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
              />
            ))}
          </div>
        ) : !resolvedMosqueId ? (
          <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-[#e4dfd5] bg-[#faf8f4] p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3 text-sm text-[#57534e]">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#9a6b12]"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium text-[#18181b]">
                  No mosque linked to this administrator account yet
                </p>
                <p className="mt-0.5 text-xs">
                  Ensure your mosque registration is approved by a Super Admin,
                  or refresh the mosque directory.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRefreshMosques}
              className="min-h-[40px] rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Refresh Mosque
            </button>
          </div>
        ) : error ? (
          <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3 text-sm text-[#991b1b]">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">Unable to load mosque users</p>
                <p className="mt-0.5 text-xs text-[#991b1b]/85">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadUsers}
              className="min-h-[40px] rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="mt-8 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-6 py-12 text-center">
            <Users
              className="mx-auto h-8 w-8 text-[#a8a29e]"
              aria-hidden="true"
            />
            <p className="mt-3 font-display text-xl font-semibold text-[#18181b]">
              No {activeStatus.toLowerCase()} general users
            </p>
            <p className="mt-1 text-sm text-[#57534e]">
              {search
                ? 'No users match your search query in this status view.'
                : `There are currently no general user registrations with ${activeStatus.toLowerCase()} status under your mosque.`}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="mt-5 space-y-3 md:hidden">
              {filteredList.map((generalUser) => {
                const isBusy = updatingId === generalUser.id;
                const confirmingReject = confirmRejectId === generalUser.id;
                const displayMosque = generalUser.mosque ?? mosqueInfo;
                return (
                  <div
                    key={generalUser.id}
                    className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold text-[#18181b]">
                          {generalUser.fullName}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-[#57534e]">
                          <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{generalUser.phoneNumber}</span>
                        </p>
                      </div>
                      <StatusIndicator status={generalUser.approvalStatus} />
                    </div>

                    {displayMosque && (
                      <div className="mt-3 border-t border-[#e4dfd5]/80 pt-3">
                        <p className="text-sm font-medium text-[#18181b]">
                          {displayMosque.name}
                        </p>
                        <p className="mt-0.5 flex items-start gap-1.5 text-xs text-[#57534e]">
                          <MapPin
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                            aria-hidden="true"
                          />
                          <span>{displayMosque.address}</span>
                        </p>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#e4dfd5]/80 pt-3">
                      {confirmingReject ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleDecision(generalUser, 'REJECTED')
                            }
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
                          {generalUser.approvalStatus !== 'APPROVED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleDecision(generalUser, 'APPROVED')
                              }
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
                          {generalUser.approvalStatus !== 'REJECTED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setConfirmRejectId(generalUser.id)
                              }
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
                    <th className="py-3 pr-4 font-medium">General User</th>
                    <th className="py-3 px-4 font-medium">Mosque</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 pl-4 text-right font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ece3]">
                  {filteredList.map((generalUser) => {
                    const isBusy = updatingId === generalUser.id;
                    const confirmingReject = confirmRejectId === generalUser.id;
                    const displayMosque = generalUser.mosque ?? mosqueInfo;
                    return (
                      <tr key={generalUser.id} className="hover:bg-[#faf8f4]">
                        <td className="py-4 pr-4 align-top">
                          <div className="font-medium text-[#18181b]">
                            {generalUser.fullName}
                          </div>
                          <div className="mt-0.5 text-xs tabular-nums text-[#57534e]">
                            {generalUser.phoneNumber}
                          </div>
                        </td>
                        <td className="py-4 px-4 align-top">
                          {displayMosque ? (
                            <div>
                              <div className="font-medium text-[#18181b]">
                                {displayMosque.name}
                              </div>
                              <div className="mt-0.5 flex items-start gap-1.5 text-xs text-[#57534e]">
                                <MapPin
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                                  aria-hidden="true"
                                />
                                <span>{displayMosque.address}</span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-[#78716c]">
                              Assigned mosque
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 align-top whitespace-nowrap">
                          <StatusIndicator status={generalUser.approvalStatus} />
                        </td>
                        <td className="py-4 pl-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {confirmingReject ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleDecision(generalUser, 'REJECTED')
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
                                {generalUser.approvalStatus !== 'APPROVED' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleDecision(generalUser, 'APPROVED')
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
                                {generalUser.approvalStatus !== 'REJECTED' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setConfirmRejectId(generalUser.id)
                                    }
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
