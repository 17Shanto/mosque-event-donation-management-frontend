import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {Mosque} from '../types/api';

interface MosqueDirectoryProps {
  mosques: Mosque[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  selectedMosqueId: string;
  onChooseForUser: (mosqueId: string) => void;
  showSelectAction?: boolean;
  onBack?: () => void;
}

type StatusFilter = 'ALL' | 'APPROVED' | 'PENDING';

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function MosqueDirectory({
  mosques,
  loading,
  error,
  onRefresh,
  selectedMosqueId,
  onChooseForUser,
  showSelectAction = true,
  onBack,
}: MosqueDirectoryProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mosques.filter((m) => {
      const matchesStatus =
        statusFilter === 'ALL' || m.status.toUpperCase() === statusFilter;
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.address.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [mosques, search, statusFilter]);

  return (
    <section
      id="mosque-directory"
      className="mx-auto max-w-6xl px-6 py-8 lg:px-10 lg:py-12"
    >
      <div className="rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8">
        {onBack && (
          <div className="mb-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e4dfd5] bg-[#faf8f4] px-3 py-1.5 text-xs font-medium text-[#18181b] hover:border-[#b7b0a2] hover:bg-[#f0ece3] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
          </div>
        )}
        <div className="flex flex-col gap-4 border-b border-[#ebe6dc] pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#0f5132]">
              Registered Masjids
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#18181b]">
              Mosque Directory
            </h2>
            <p className="mt-1 text-sm text-[#57534e]">
              {showSelectAction
                ? 'Choose a masjid for collector registration.'
                : 'Overview of masjids on the platform.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#78716c]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter mosques..."
                aria-label="Filter mosques by name or address"
                className="w-56 rounded-lg border border-[#d6cfc2] bg-[#f8f6f1] py-2 pr-3 pl-9 text-sm text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-[#e4dfd5] bg-[#f8f6f1] p-1">
              {(['ALL', 'APPROVED', 'PENDING'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white text-[#18181b] shadow-xs'
                      : 'text-[#57534e] hover:text-[#18181b]'
                  }`}
                >
                  {tab === 'ALL'
                    ? 'All'
                    : tab === 'APPROVED'
                      ? 'Approved'
                      : 'Pending'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Loading skeleton */}
        {loading && mosques.length === 0 ? (
          <div className="mt-6 space-y-3" aria-busy="true">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-16 animate-pulse rounded-lg border border-[#f0ece3] bg-[#f8f6f1]"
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
                <p className="font-medium">Unable to load mosque directory</p>
                <p className="mt-0.5 text-xs text-[#991b1b]/80">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 py-10 text-center">
            <p className="font-display text-xl font-semibold text-[#18181b]">
              No mosques match your filter
            </p>
            <p className="mt-1 text-sm text-[#57534e]">
              Clear your search filter or register a new mosque using the Mosque
              Admin form above.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="mt-5 space-y-3 md:hidden">
              {filtered.map((mosque) => {
                const isApproved = mosque.status === 'APPROVED';
                const isSelected = mosque.id === selectedMosqueId;
                return (
                  <div
                    key={mosque.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? 'border-[#0f5132] bg-[#f4faf6]'
                        : 'border-[#e4dfd5] bg-[#faf8f4]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-base font-semibold text-[#18181b]">
                        {mosque.name}
                      </p>
                      {isApproved ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0f5132] whitespace-nowrap shrink-0">
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Approved</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9a6b12] whitespace-nowrap shrink-0">
                          <Clock
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{mosque.status}</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-[#57534e]">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                        aria-hidden="true"
                      />
                      <span>{mosque.address}</span>
                    </p>

                    <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#e4dfd5]/70 pt-3">
                      <span className="text-xs text-[#78716c] tabular-nums">
                        {formatDate(mosque.createdAt)}
                      </span>
                      {showSelectAction && (
                        <button
                          type="button"
                          onClick={() => onChooseForUser(mosque.id)}
                          className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSelected
                              ? 'bg-[#0f5132] text-white'
                              : 'border border-[#d6cfc2] bg-white text-[#18181b] hover:border-[#0f5132] hover:text-[#0f5132]'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Select for User'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#ebe6dc] text-xs font-medium text-[#57534e]">
                    <th className="py-3 pr-4 font-medium">Mosque Name</th>
                    <th className="py-3 px-4 font-medium">Address</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Registered</th>
                    {showSelectAction && (
                      <th className="py-3 pl-4 text-right font-medium">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ece3]">
                  {filtered.map((mosque) => {
                    const isApproved = mosque.status === 'APPROVED';
                    const isSelected = mosque.id === selectedMosqueId;
                    return (
                      <tr
                        key={mosque.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-[#f4faf6]' : 'hover:bg-[#faf8f4]'
                        }`}
                      >
                        <td className="py-4 pr-4 align-top">
                          <div className="font-medium text-[#18181b]">
                            {mosque.name}
                          </div>
                        </td>
                        <td className="py-4 px-4 align-top text-[#57534e]">
                          <span className="inline-flex items-start gap-1.5">
                            <MapPin
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                              aria-hidden="true"
                            />
                            <span>{mosque.address}</span>
                          </span>
                        </td>
                        <td className="py-4 px-4 align-top whitespace-nowrap">
                          {isApproved ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f5132]">
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Approved</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9a6b12]">
                              <Clock
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{mosque.status}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 align-top text-xs text-[#57534e] tabular-nums whitespace-nowrap">
                          {formatDate(mosque.createdAt)}
                        </td>
                        {showSelectAction && (
                          <td className="py-4 pl-4 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onChooseForUser(mosque.id)}
                              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                isSelected
                                  ? 'bg-[#0f5132] text-white'
                                  : 'border border-[#d6cfc2] bg-white text-[#18181b] hover:border-[#0f5132] hover:text-[#0f5132]'
                              }`}
                            >
                              {isSelected ? 'Selected' : 'Select for User'}
                            </button>
                          </td>
                        )}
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
