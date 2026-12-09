import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  assignUserToEvent,
  BackendApiError,
  fetchEventAssignedUsers,
  removeUserFromEvent,
} from '../lib/api';
import type {
  AssignedEventUserRecord,
  GeneralUserSummary,
  MosqueEvent,
} from '../types/api';

interface EventTeamModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: MosqueEvent | null;
  accessToken: string;
  approvedUsers: GeneralUserSummary[];
  onSessionExpired: () => void;
  onAssignedCountChanged?: (eventId: string, count: number) => void;
}

interface NormalizedAssignedUser {
  id: string;
  fullName: string;
  phoneNumber: string;
  approvalStatus?: string;
}

export function EventTeamModal({
  isOpen,
  onClose,
  event,
  accessToken,
  approvedUsers,
  onSessionExpired,
  onAssignedCountChanged,
}: EventTeamModalProps) {
  const [assignedRaw, setAssignedRaw] = useState<AssignedEventUserRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadAssignedUsers = useCallback(async () => {
    if (!event) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEventAssignedUsers(event.id, accessToken);
      const list = Array.isArray(res.data) ? res.data : [];
      setAssignedRaw(list);
      onAssignedCountChanged?.(event.id, list.length);
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to load assigned collectors for this event.');
      }
    } finally {
      setLoading(false);
    }
  }, [event, accessToken, onSessionExpired, onAssignedCountChanged]);

  useEffect(() => {
    if (!isOpen || !event) return;

    setSearch('');
    setFeedback(null);
    void loadAssignedUsers();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    const timer = window.setTimeout(() => {
      if (window.innerWidth >= 640) {
        searchInputRef.current?.focus();
      }
    }, 50);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(timer);
    };
  }, [isOpen, event, onClose, loadAssignedUsers]);

  const approvedUserById = useMemo(() => {
    const map = new Map<string, GeneralUserSummary>();
    for (const u of approvedUsers) {
      map.set(u.id, u);
    }
    return map;
  }, [approvedUsers]);

  const assignedUsers = useMemo<NormalizedAssignedUser[]>(() => {
    const seen = new Set<string>();
    const normalized: NormalizedAssignedUser[] = [];

    for (const record of assignedRaw) {
      const resolvedId = record.user?.id ?? record.userId ?? record.id;
      if (!resolvedId || seen.has(resolvedId)) continue;
      seen.add(resolvedId);

      const fallback = approvedUserById.get(resolvedId);
      normalized.push({
        id: resolvedId,
        fullName:
          record.user?.fullName ??
          record.fullName ??
          fallback?.fullName ??
          'Assigned Collector',
        phoneNumber:
          record.user?.phoneNumber ??
          record.phoneNumber ??
          fallback?.phoneNumber ??
          '',
        approvalStatus:
          record.user?.approvalStatus ??
          record.approvalStatus ??
          fallback?.approvalStatus,
      });
    }

    return normalized;
  }, [assignedRaw, approvedUserById]);

  const assignedIdSet = useMemo(
    () => new Set(assignedUsers.map((u) => u.id)),
    [assignedUsers],
  );

  const availableApprovedUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approvedUsers.filter((user) => {
      if (assignedIdSet.has(user.id)) return false;
      if (!q) return true;
      return (
        user.fullName.toLowerCase().includes(q) ||
        user.phoneNumber.toLowerCase().includes(q)
      );
    });
  }, [approvedUsers, assignedIdSet, search]);

  const handleAssign = async (user: GeneralUserSummary) => {
    if (!event) return;
    setBusyUserId(user.id);
    setFeedback(null);
    try {
      const res = await assignUserToEvent(event.id, user.id, accessToken);
      setFeedback({
        type: 'success',
        message: res.message || `${user.fullName} assigned to this event.`,
      });
      await loadAssignedUsers();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setFeedback({type: 'error', message: err.message});
      } else {
        setFeedback({
          type: 'error',
          message: 'Unable to assign user right now. Please try again.',
        });
      }
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemove = async (user: NormalizedAssignedUser) => {
    if (!event) return;
    setBusyUserId(user.id);
    setFeedback(null);
    try {
      const res = await removeUserFromEvent(event.id, user.id, accessToken);
      setFeedback({
        type: 'success',
        message: res.message || `${user.fullName} removed from this event.`,
      });
      await loadAssignedUsers();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setFeedback({type: 'error', message: err.message});
      } else {
        setFeedback({
          type: 'error',
          message: 'Unable to remove user right now. Please try again.',
        });
      }
    } finally {
      setBusyUserId(null);
    }
  };

  if (!isOpen || !event) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-team-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#e4dfd5] bg-white shadow-xl sm:max-h-[84vh] sm:max-w-2xl sm:rounded-2xl">
        {/* Mobile sheet drag indicator */}
        <div
          className="flex justify-center pt-2.5 pb-1 sm:hidden"
          aria-hidden="true"
        >
          <div className="h-1 w-10 rounded-full bg-[#d6cfc2]" />
        </div>

        {/* Modal Header */}
        <div className="border-b border-[#ebe6dc] px-5 pt-3 pb-4 sm:px-6 sm:pt-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wider text-[#0f5132] uppercase">
                Collector Assignment
              </p>
              <h2
                id="event-team-modal-title"
                className="mt-1 truncate font-display text-xl font-semibold text-[#18181b]"
              >
                {event.title}
              </h2>
              <p className="mt-0.5 text-xs text-[#57534e]">
                Assign approved general users under your mosque to record
                donations for this event.
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={loadAssignedUsers}
                disabled={loading}
                aria-label="Refresh assigned collectors"
                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-[#e4dfd5] bg-[#f8f6f1] text-[#18181b] hover:bg-[#efeae0] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close collector assignment dialog"
                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-[#e4dfd5] bg-white text-[#57534e] hover:bg-[#f8f6f1] hover:text-[#18181b] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-[#cce3d6] bg-[#f4faf6] text-[#0f5132]'
                  : 'border-[#f5c2c7] bg-[#fdf2f2] text-[#991b1b]'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="font-medium">{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Dismiss notification"
                className="rounded p-1 hover:bg-black/5 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Assigned Collectors Section */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#18181b] uppercase">
                <UserCheck
                  className="h-4 w-4 text-[#0f5132]"
                  aria-hidden="true"
                />
                <span>Currently Assigned</span>
              </div>
              <span className="text-xs font-medium tabular-nums text-[#57534e]">
                {assignedUsers.length}{' '}
                {assignedUsers.length === 1 ? 'collector' : 'collectors'}
              </span>
            </div>

            {loading && assignedRaw.length === 0 ? (
              <div className="mt-3 space-y-2" aria-busy="true">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="mt-3 flex flex-col items-start justify-between gap-3 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-4 text-xs text-[#991b1b] sm:flex-row sm:items-center">
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={loadAssignedUsers}
                  className="min-h-[36px] rounded-lg bg-[#991b1b] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : assignedUsers.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-[#d6cfc2] bg-[#faf8f4] px-4 py-5 text-center">
                <p className="text-sm font-medium text-[#18181b]">
                  No collectors assigned yet
                </p>
                <p className="mt-1 text-xs text-[#57534e]">
                  Select one or more approved mosque members below to assign
                  them to this event.
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {assignedUsers.map((assigned) => {
                  const isBusy = busyUserId === assigned.id;
                  return (
                    <li
                      key={assigned.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#cce3d6] bg-[#f4faf6] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#18181b]">
                          {assigned.fullName}
                        </p>
                        {assigned.phoneNumber && (
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-[#57534e]">
                            <Phone
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{assigned.phoneNumber}</span>
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemove(assigned)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e5b8bc] bg-white px-3 py-1.5 text-xs font-medium text-[#991b1b] hover:bg-[#fdf2f2] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <UserMinus
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                        <span>Remove</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Available Approved Members Section */}
          <div className="border-t border-[#ebe6dc] pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#18181b] uppercase">
                <Users className="h-4 w-4 text-[#57534e]" aria-hidden="true" />
                <span>Approved Mosque Members</span>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#78716c]"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search approved members..."
                  aria-label="Search approved mosque members"
                  className="min-h-[40px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-60 sm:text-xs"
                />
              </div>
            </div>

            {approvedUsers.length === 0 ? (
              <div className="mt-3 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-4 py-6 text-center">
                <p className="text-sm font-medium text-[#18181b]">
                  No approved general users available
                </p>
                <p className="mt-1 text-xs text-[#57534e]">
                  Approve pending general user registrations in the General
                  Users tab first to assign them to events.
                </p>
              </div>
            ) : availableApprovedUsers.length === 0 ? (
              <div className="mt-3 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-4 py-6 text-center">
                <p className="text-xs text-[#57534e]">
                  {search
                    ? 'No unassigned approved members match your search.'
                    : 'All approved general users under your mosque are already assigned to this event.'}
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2 pb-2">
                {availableApprovedUsers.map((member) => {
                  const isBusy = busyUserId === member.id;
                  return (
                    <li
                      key={member.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#18181b]">
                          {member.fullName}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-[#57534e]">
                          <Phone
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{member.phoneNumber}</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAssign(member)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0f5132] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <UserPlus
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                        <span>Assign</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
