import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  PauseCircle,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {type FormEvent, useCallback, useMemo, useState} from 'react';
import {
  activateMosqueEvent,
  BackendApiError,
  closeMosqueEvent,
  createMosqueEvent,
  deleteMosqueEvent,
  updateMosqueEvent,
} from '../lib/api';
import type {GeneralUserSummary, MosqueEvent} from '../types/api';
import {EventTeamModal} from './EventTeamModal';
import {MosqueAdminDonationLedger} from './MosqueAdminDonationLedger';

interface MosqueEventsManagerProps {
  accessToken: string;
  mosqueName?: string;
  adminName?: string;
  events: MosqueEvent[];
  loading: boolean;
  error: string | null;
  onRefreshEvents: () => void | Promise<void>;
  approvedUsers: GeneralUserSummary[];
  onSessionExpired: () => void;
}

type EventFilter = 'ALL' | 'ACTIVE' | 'CLOSED';

function formatEventDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

export function MosqueEventsManager({
  accessToken,
  mosqueName,
  adminName,
  events,
  loading,
  error,
  onRefreshEvents,
  approvedUsers,
  onSessionExpired,
}: MosqueEventsManagerProps) {
  const [filter, setFilter] = useState<EventFilter>('ACTIVE');
  const [search, setSearch] = useState('');

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newEventDate, setNewEventDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Inline edit state
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Per-event actions state
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [teamModalEvent, setTeamModalEvent] = useState<MosqueEvent | null>(
    null,
  );
  const [ledgerEventId, setLedgerEventId] = useState<string | null>(null);
  const [assignedCounts, setAssignedCounts] = useState<Record<string, number>>(
    {},
  );

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  const handleAssignedCountChanged = useCallback(
    (eventId: string, count: number) => {
      setAssignedCounts((prev) => ({...prev, [eventId]: count}));
    },
    [],
  );

  const counts = useMemo(() => {
    let active = 0;
    let closed = 0;
    for (const ev of events) {
      if (ev.isActive) {
        active += 1;
      } else {
        closed += 1;
      }
    }
    return {all: events.length, active, closed};
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      const matchesStatus =
        filter === 'ALL' ||
        (filter === 'ACTIVE' && ev.isActive) ||
        (filter === 'CLOSED' && !ev.isActive);
      const matchesQuery =
        !q ||
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [events, filter, search]);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setFeedback(null);

    const trimmedTitle = newTitle.trim();
    const trimmedDescription = newDescription.trim();
    if (!trimmedTitle || !trimmedDescription || !newEventDate) {
      setCreateError(
        'Please provide an event title, date and time, and description.',
      );
      return;
    }

    const parsedDate = new Date(newEventDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setCreateError('Please enter a valid date and time for this event.');
      return;
    }

    setCreating(true);
    try {
      const res = await createMosqueEvent(
        {
          title: trimmedTitle,
          description: trimmedDescription,
          eventDate: parsedDate.toISOString(),
        },
        accessToken,
      );
      setNewTitle('');
      setNewDescription('');
      setNewEventDate('');
      setShowCreateForm(false);
      setFeedback({
        type: 'success',
        message: res.message || 'Event created successfully.',
        detail: res.data?.title || trimmedTitle,
      });
      await onRefreshEvents();
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setCreateError(err.message);
      } else {
        setCreateError('Unable to create the event right now.');
      }
    } finally {
      setCreating(false);
    }
  };

  const startEditing = (ev: MosqueEvent) => {
    setEditingEventId(ev.id);
    setEditTitle(ev.title);
    setEditDescription(ev.description);
    setConfirmDeleteId(null);
    setFeedback(null);
  };

  const handleSaveEdit = async (e: FormEvent, eventId: string) => {
    e.preventDefault();
    const trimmedTitle = editTitle.trim();
    const trimmedDescription = editDescription.trim();
    if (!trimmedTitle || !trimmedDescription) {
      setFeedback({
        type: 'error',
        message: 'Event title and description cannot be empty.',
      });
      return;
    }

    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await updateMosqueEvent(
        eventId,
        {title: trimmedTitle, description: trimmedDescription},
        accessToken,
      );
      setEditingEventId(null);
      setFeedback({
        type: 'success',
        message: res.message || 'Event updated successfully.',
        detail: trimmedTitle,
      });
      await onRefreshEvents();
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
          message: 'Unable to save event changes right now.',
        });
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (ev: MosqueEvent) => {
    setBusyEventId(ev.id);
    setFeedback(null);
    setConfirmDeleteId(null);
    try {
      const res = ev.isActive
        ? await closeMosqueEvent(ev.id, accessToken)
        : await activateMosqueEvent(ev.id, accessToken);
      setFeedback({
        type: 'success',
        message:
          res.message ||
          (ev.isActive
            ? 'Event closed successfully.'
            : 'Event activated successfully.'),
        detail: ev.title,
      });
      await onRefreshEvents();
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
          message: 'Unable to update event status right now.',
        });
      }
    } finally {
      setBusyEventId(null);
    }
  };

  const handleDelete = async (ev: MosqueEvent) => {
    setBusyEventId(ev.id);
    setFeedback(null);
    setConfirmDeleteId(null);
    try {
      const res = await deleteMosqueEvent(ev.id, accessToken);
      if (editingEventId === ev.id) {
        setEditingEventId(null);
      }
      setFeedback({
        type: 'success',
        message: res.message || 'Event deleted successfully.',
        detail: ev.title,
      });
      await onRefreshEvents();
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
          message: 'Unable to delete this event right now.',
        });
      }
    } finally {
      setBusyEventId(null);
    }
  };

  const ledgerEvent = useMemo(
    () => events.find((ev) => ev.id === ledgerEventId) ?? null,
    [events, ledgerEventId],
  );

  if (ledgerEvent) {
    return (
      <MosqueAdminDonationLedger
        event={ledgerEvent}
        accessToken={accessToken}
        mosqueName={mosqueName}
        adminName={adminName}
        onBack={() => setLedgerEventId(null)}
        onSessionExpired={onSessionExpired}
      />
    );
  }

  return (
    <div>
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
          <button
            type="button"
            onClick={() => {
              setShowCreateForm((prev) => !prev);
              setCreateError(null);
            }}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showCreateForm ? (
              <>
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Cancel New Event</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Event</span>
              </>
            )}
          </button>

          <div
            role="tablist"
            aria-label="Filter events by active status"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#e4dfd5] bg-[#f8f6f1] p-1 sm:inline-flex"
          >
            {(
              [
                {key: 'ACTIVE', label: 'Active', count: counts.active},
                {key: 'CLOSED', label: 'Closed', count: counts.closed},
                {key: 'ALL', label: 'All', count: counts.all},
              ] as const
            ).map((tab) => {
              const isSelected = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setFilter(tab.key)}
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
              placeholder="Search events..."
              aria-label="Search mosque events by title or description"
              className="min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-64 sm:text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => void onRefreshEvents()}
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

      {/* Create Event Drawer / Card */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="mt-6 rounded-2xl border border-[#cce3d6] bg-[#faf8f4] p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-4 border-b border-[#e4dfd5] pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#18181b]">
                Create New Mosque Event
              </h2>
              <p className="mt-0.5 text-xs text-[#57534e]">
                Set up a fundraising drive or gathering, then assign approved
                collectors.
              </p>
            </div>
          </div>

          {createError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-3.5 text-xs text-[#991b1b]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{createError}</span>
            </div>
          )}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-event-title"
                className="block text-xs font-medium text-[#18181b]"
              >
                Event Title
              </label>
              <input
                id="new-event-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Enter event title"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="new-event-date"
                className="block text-xs font-medium text-[#18181b]"
              >
                Event Date &amp; Time
              </label>
              <input
                id="new-event-date"
                type="datetime-local"
                required
                value={newEventDate}
                onChange={(e) => setNewEventDate(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base tabular-nums text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-event-description"
                className="block text-xs font-medium text-[#18181b]"
              >
                Description
              </label>
              <textarea
                id="new-event-description"
                required
                rows={3}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Describe the program, schedule, and collection scope"
                className="mt-1.5 w-full rounded-xl border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={creating}
              onClick={() => {
                setShowCreateForm(false);
                setCreateError(null);
              }}
              className="min-h-[42px] rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0f5132] px-5 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-60 cursor-pointer"
            >
              {creating ? (
                <Loader2
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Check className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{creating ? 'Creating Event...' : 'Publish Event'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Events List States */}
      {loading && events.length === 0 ? (
        <div className="mt-6 space-y-3" aria-busy="true">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-32 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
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
              <p className="font-medium">Unable to load mosque events</p>
              <p className="mt-0.5 text-xs text-[#991b1b]/85">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshEvents()}
            className="min-h-[40px] rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#ebe6dc] bg-[#faf8f4] px-6 py-12 text-center">
          <Calendar
            className="mx-auto h-8 w-8 text-[#a8a29e]"
            aria-hidden="true"
          />
          <p className="mt-3 font-display text-xl font-semibold text-[#18181b]">
            {events.length === 0
              ? 'No mosque events created yet'
              : filter === 'ACTIVE' && !search.trim()
                ? 'No active events right now'
                : 'No matching events'}
          </p>
          <p className="mt-1 text-sm text-[#57534e]">
            {events.length === 0
              ? 'Create your first mosque event to begin assigning approved general users for donation collection.'
              : filter === 'ACTIVE' && !search.trim()
                ? 'All existing events are currently closed. Switch to Closed or All to view them, or create a new event.'
                : 'Try adjusting your active/closed filter or search query.'}
          </p>
          {events.length === 0 && !showCreateForm ? (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0f5132] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b3d26] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create First Event</span>
            </button>
          ) : events.length > 0 && filter === 'ACTIVE' && !search.trim() ? (
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] cursor-pointer"
            >
              <span>View All Events ({counts.all})</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {filteredEvents.map((ev) => {
            const isBusy = busyEventId === ev.id;
            const isEditing = editingEventId === ev.id;
            const confirmingDelete = confirmDeleteId === ev.id;
            const knownCount = assignedCounts[ev.id];

            return (
              <article
                key={ev.id}
                className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] p-5 transition-colors hover:border-[#cfc8b9]"
              >
                {isEditing ? (
                  <form onSubmit={(e) => handleSaveEdit(e, ev.id)}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold tracking-wide text-[#0f5132] uppercase">
                        Edit Event Details
                      </p>
                      <span className="text-xs tabular-nums text-[#57534e]">
                        {formatEventDate(ev.eventDate)}
                      </span>
                    </div>

                    <div className="mt-3 space-y-3">
                      <div>
                        <label
                          htmlFor={`edit-title-${ev.id}`}
                          className="block text-xs font-medium text-[#18181b]"
                        >
                          Event Title
                        </label>
                        <input
                          id={`edit-title-${ev.id}`}
                          type="text"
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="mt-1 min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2 text-base text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-desc-${ev.id}`}
                          className="block text-xs font-medium text-[#18181b]"
                        >
                          Description
                        </label>
                        <textarea
                          id={`edit-desc-${ev.id}`}
                          required
                          rows={3}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2 text-base text-[#18181b] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => setEditingEventId(null)}
                        className="min-h-[38px] rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-1.5 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0f5132] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0b3d26] disabled:opacity-50 cursor-pointer"
                      >
                        {savingEdit ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h3 className="font-display text-lg font-semibold tracking-tight text-[#18181b]">
                            {ev.title}
                          </h3>
                          <EventActiveIndicator isActive={ev.isActive} />
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#57534e]">
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Calendar
                              className="h-3.5 w-3.5 text-[#78716c]"
                              aria-hidden="true"
                            />
                            <span>{formatEventDate(ev.eventDate)}</span>
                          </span>
                          {typeof knownCount === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium tabular-nums text-[#0f5132]">
                                {knownCount}{' '}
                                {knownCount === 1
                                  ? 'collector assigned'
                                  : 'collectors assigned'}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="mt-3 text-sm leading-relaxed text-[#44403c]">
                          {ev.description}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e4dfd5]/80 pt-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTeamModalEvent(ev)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0f5132] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0b3d26] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Manage Collectors</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLedgerEventId(ev.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#cce3d6] bg-[#f4faf6] px-3.5 py-1.5 text-xs font-medium text-[#0f5132] hover:bg-[#e5f3eb] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Donation Ledger</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {confirmingDelete ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(ev)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#b91c1c] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#991b1b] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isBusy && (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Confirm Delete</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[38px] rounded-lg border border-[#d6cfc2] bg-white px-3 py-1.5 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEditing(ev)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#d6cfc2] bg-white px-3 py-1.5 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Pencil
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Edit</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(ev)}
                              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer ${
                                ev.isActive
                                  ? 'border-[#d6cfc2] text-[#57534e] hover:border-[#9a6b12] hover:text-[#9a6b12]'
                                  : 'border-[#cce3d6] text-[#0f5132] hover:bg-[#f4faf6]'
                              }`}
                            >
                              {isBusy ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Power
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {ev.isActive ? 'Close Event' : 'Activate Event'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(ev.id)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e5b8bc] bg-white px-3 py-1.5 text-xs font-medium text-[#991b1b] hover:bg-[#fdf2f2] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Delete</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}

      <EventTeamModal
        isOpen={teamModalEvent !== null}
        onClose={() => setTeamModalEvent(null)}
        event={teamModalEvent}
        accessToken={accessToken}
        approvedUsers={approvedUsers}
        onSessionExpired={onSessionExpired}
        onAssignedCountChanged={handleAssignedCountChanged}
      />
    </div>
  );
}

function EventActiveIndicator({isActive}: {isActive: boolean}) {
  if (isActive) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f5132]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Active</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534e]">
      <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Closed</span>
    </span>
  );
}
