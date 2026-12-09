import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Wallet,
  XCircle,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {BackendApiError, fetchMosqueEvents} from '../lib/api';
import type {AuthenticatedUser, Mosque, MosqueEvent} from '../types/api';
import {GeneralUserDonationPanel} from './GeneralUserDonationPanel';

interface GeneralUserDashboardProps {
  user: AuthenticatedUser;
  accessToken: string;
  mosque: Mosque | null;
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

export function GeneralUserDashboard({
  user,
  accessToken,
  mosque,
  onSessionExpired,
}: GeneralUserDashboardProps) {
  const [events, setEvents] = useState<MosqueEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMosqueEvents(accessToken);
      setEvents(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      if (err instanceof BackendApiError) {
        if (err.statusCode === 401) {
          onSessionExpired();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to load your assigned events right now.');
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, onSessionExpired]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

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

  const selectedEvent = useMemo(
    () => events.find((ev) => ev.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );

  if (selectedEvent) {
    return (
      <GeneralUserDonationPanel
        event={selectedEvent}
        accessToken={accessToken}
        collectorName={user.fullName}
        collectorPhone={user.phoneNumber}
        mosqueName={mosque?.name}
        onBack={() => setSelectedEventId(null)}
        onSessionExpired={onSessionExpired}
      />
    );
  }

  return (
    <section
      id="general-user-events"
      className="mx-auto max-w-7xl px-6 py-8 lg:px-10 lg:py-12"
    >
      <div className="rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8">
        {/* Header & Member Summary */}
        <div className="flex flex-col gap-6 border-b border-[#ebe6dc] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wider text-[#0f5132] uppercase">
              <span>Collector Workspace</span>
              <span aria-hidden="true">·</span>
              <span>Assigned Events</span>
            </div>
            <h1 className="mt-2 text-balance font-display text-2xl font-semibold tracking-tight text-[#18181b] sm:text-3xl">
              My Assigned Mosque Events
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#57534e]">
              <span className="font-medium text-[#18181b]">{user.fullName}</span>
              <span aria-hidden="true">·</span>
              <span className="text-xs tabular-nums">
                {user.phoneNumber}
              </span>
              <span aria-hidden="true">·</span>
              <ApprovalStatusInline status={user.approvalStatus} />
              {mosque && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#0f5132]">
                    {mosque.name}
                  </span>
                </>
              )}
            </div>
            {mosque?.address && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#57534e]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#78716c]" aria-hidden="true" />
                <span>{mosque.address}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Assigned</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#18181b]">
                {counts.all}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Active</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#0f5132]">
                {counts.active}
              </p>
            </div>
            <div className="rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-3">
              <p className="text-xs text-[#57534e]">Closed</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#57534e]">
                {counts.closed}
              </p>
            </div>
          </div>
        </div>

        {/* Account Approval Notice when not approved */}
        {user.approvalStatus !== 'APPROVED' && (
          <div
            role="status"
            className={`mt-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${
              user.approvalStatus === 'REJECTED'
                ? 'border-[#f5c2c7] bg-[#fdf2f2] text-[#991b1b]'
                : 'border-[#e9d8a6] bg-[#fefaf0] text-[#7c560d]'
            }`}
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">
                {user.approvalStatus === 'REJECTED'
                  ? 'Account registration not approved'
                  : 'Account awaiting mosque administrator approval'}
              </p>
              <p className="mt-0.5 text-xs opacity-90">
                {user.approvalStatus === 'REJECTED'
                  ? 'Your mosque administrator marked this registration as rejected. Contact your mosque administrator for assistance.'
                  : 'Once your mosque administrator approves your account, you can be assigned to mosque donation events.'}
              </p>
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter assigned events by status"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#e4dfd5] bg-[#f8f6f1] p-1 sm:inline-flex"
          >
            {(
              [
                {key: 'ALL', label: 'All', count: counts.all},
                {key: 'ACTIVE', label: 'Active', count: counts.active},
                {key: 'CLOSED', label: 'Closed', count: counts.closed},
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
                  className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#0f5132] text-white'
                      : 'text-[#57534e] hover:text-[#18181b]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="ml-1.5 tabular-nums opacity-85">
                    ({tab.count})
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
                placeholder="Search assigned events..."
                aria-label="Search assigned events by title or description"
                className="min-h-[42px] w-full rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:w-64 sm:text-sm"
              />
            </div>

            <button
              type="button"
              onClick={loadEvents}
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

        {/* Assigned Events List */}
        {loading && events.length === 0 ? (
          <div className="mt-6 space-y-3" aria-busy="true">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-28 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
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
                <p className="font-medium">Unable to load assigned events</p>
                <p className="mt-0.5 text-xs text-[#991b1b]/85">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadEvents}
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
                ? 'No events assigned to you yet'
                : 'No matching assigned events'}
            </p>
            <p className="mt-1 text-sm text-[#57534e]">
              {events.length === 0
                ? 'Your mosque administrator can assign you to active mosque events once your membership is approved.'
                : 'Try adjusting your status filter or search query.'}
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {filteredEvents.map((ev) => (
              <article
                key={ev.id}
                className="flex flex-col justify-between rounded-xl border border-[#e4dfd5] bg-[#faf8f4] p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold tracking-tight text-[#18181b]">
                      {ev.title}
                    </h2>
                    {ev.isActive ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f5132]">
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Active</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534e]">
                        <PauseCircle
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Closed</span>
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 flex items-center gap-1.5 text-xs tabular-nums text-[#57534e]">
                    <Calendar
                      className="h-3.5 w-3.5 shrink-0 text-[#78716c]"
                      aria-hidden="true"
                    />
                    <span>{formatEventDate(ev.eventDate)}</span>
                  </p>

                  <p className="mt-3 text-sm leading-relaxed text-[#44403c]">
                    {ev.description}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e4dfd5]/80 pt-3.5 text-xs text-[#57534e]">
                  <span>
                    {ev.isActive
                      ? 'Assigned for donation collection'
                      : 'Collection closed'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedEventId(ev.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      ev.isActive
                        ? 'bg-[#0f5132] text-white hover:bg-[#0b3d26]'
                        : 'border border-[#d6cfc2] bg-white text-[#18181b] hover:bg-[#f8f6f1]'
                    }`}
                  >
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {ev.isActive ? 'Enter & View Donations' : 'View My Entries'}
                    </span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function ApprovalStatusInline({status}: {status: string}) {
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-[#0f5132]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Approved</span>
      </span>
    );
  }
  if (status === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-[#991b1b]">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium text-[#9a6b12]">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Pending</span>
    </span>
  );
}
