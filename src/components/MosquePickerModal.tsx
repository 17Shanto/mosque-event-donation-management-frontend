import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {Mosque} from '../types/api';

interface MosquePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mosques: Mosque[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  selectedMosqueId: string;
  onSelect: (mosqueId: string) => void;
}

type FilterMode = 'ALL' | 'APPROVED' | 'PENDING';

export function MosquePickerModal({
  isOpen,
  onClose,
  mosques,
  loading,
  error,
  onRefresh,
  selectedMosqueId,
  onSelect,
}: MosquePickerModalProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    // Focus search smoothly on desktop; avoid jarring keyboard pop on narrow touch devices if unnecessary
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
  }, [isOpen, onClose]);

  const filteredMosques = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mosques.filter((m) => {
      const matchesFilter =
        filter === 'ALL' || m.status.toUpperCase() === filter;
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.address.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }, [mosques, search, filter]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mosque-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#e4dfd5] bg-white shadow-xl sm:max-h-[80vh] sm:max-w-lg sm:rounded-2xl">
        {/* Mobile sheet drag indicator */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-[#d6cfc2]" />
        </div>

        {/* Sticky Modal Header & Search */}
        <div className="border-b border-[#ebe6dc] px-5 pt-3 pb-4 sm:px-6 sm:pt-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2
                id="mosque-picker-title"
                className="font-display text-xl font-semibold text-[#18181b]"
              >
                Choose Your Mosque
              </h2>
              <p className="mt-0.5 text-xs text-[#57534e]">
                Select the masjid you are registering under
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Refresh mosque list"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#e4dfd5] bg-[#f8f6f1] text-[#18181b] hover:bg-[#efeae0] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close mosque selector"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#e4dfd5] bg-white text-[#57534e] hover:bg-[#f8f6f1] hover:text-[#18181b] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#78716c]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by mosque name or area..."
              aria-label="Search mosques by name or address"
              className="min-h-[44px] w-full rounded-xl border border-[#d6cfc2] bg-[#f8f6f1] py-2.5 pr-3.5 pl-10 text-base text-[#18181b] placeholder:text-[#78716c] focus:border-[#0f5132] focus:bg-white focus:outline-none sm:text-sm"
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-[#e4dfd5] bg-[#f8f6f1] p-1">
              {(['ALL', 'APPROVED', 'PENDING'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === tab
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

            <span className="text-xs font-medium text-[#57534e] tabular-nums">
              {filteredMosques.length}{' '}
              {filteredMosques.length === 1 ? 'mosque' : 'mosques'}
            </span>
          </div>
        </div>

        {/* Scrollable Mosque Selection List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {loading && mosques.length === 0 ? (
            <div className="space-y-2.5 py-2" aria-busy="true">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-20 animate-pulse rounded-xl border border-[#f0ece3] bg-[#f8f6f1]"
                />
              ))}
            </div>
          ) : error ? (
            <div className="my-2 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-4 text-sm text-[#991b1b]">
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p className="font-medium">Unable to load mosques</p>
                  <p className="mt-1 text-xs text-[#991b1b]/85">{error}</p>
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="mt-3 min-h-[40px] rounded-lg bg-[#991b1b] px-4 py-2 text-xs font-medium text-white hover:bg-[#7f1d1d] cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              </div>
            </div>
          ) : filteredMosques.length === 0 ? (
            <div className="py-12 text-center">
              <Building2
                className="mx-auto h-8 w-8 text-[#a8a29e]"
                aria-hidden="true"
              />
              <p className="mt-3 font-display text-lg font-semibold text-[#18181b]">
                No mosques found
              </p>
              <p className="mt-1 text-xs text-[#57534e]">
                {search
                  ? 'Try searching with a different mosque name or street address.'
                  : 'No mosques match the selected filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2 pb-3" role="radiogroup" aria-label="Mosque list">
              {filteredMosques.map((mosque) => {
                const isSelected = mosque.id === selectedMosqueId;
                const isApproved = mosque.status === 'APPROVED';

                return (
                  <button
                    key={mosque.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onSelect(mosque.id);
                      onClose();
                    }}
                    className={`flex min-h-[68px] w-full items-start justify-between gap-3.5 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#0f5132] bg-[#f4faf6]'
                        : 'border-[#e4dfd5] bg-white hover:border-[#b7b0a2] hover:bg-[#faf8f4]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold text-[#18181b] sm:text-sm">
                        {mosque.name}
                      </p>

                      <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-[#57534e]">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#78716c]"
                          aria-hidden="true"
                        />
                        <span>{mosque.address}</span>
                      </p>

                      <div className="mt-2 flex items-center gap-2 text-xs">
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#0f5132]">
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Approved</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-[#9a6b12]">
                            <Clock
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{mosque.status}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isSelected
                          ? 'border-[#0f5132] bg-[#0f5132] text-white'
                          : 'border-[#d6cfc2] bg-white text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
