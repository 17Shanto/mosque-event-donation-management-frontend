import {CheckCircle2, Clock, ShieldCheck, XCircle} from 'lucide-react';
import type {AuthenticatedUser} from '../types/api';

interface AuthenticatedAccountViewProps {
  user: AuthenticatedUser;
  onLogout: () => void;
  loggingOut: boolean;
}

export function AuthenticatedAccountView({
  user,
  onLogout,
  loggingOut,
}: AuthenticatedAccountViewProps) {
  const roleLabel =
    user.role === 'MOSQUE_ADMIN' ? 'Mosque Admin' : 'General User';

  return (
    <section className="mx-auto max-w-4xl px-6 py-10 lg:px-10 lg:py-14">
      <div className="rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-1 h-6 w-6 shrink-0 text-[#0f5132]"
            aria-hidden="true"
          />
          <div>
            <p className="text-xs font-medium tracking-wider text-[#0f5132] uppercase">
              Signed In · {roleLabel}
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold text-[#18181b]">
              Assalamu Alaikum, {user.fullName}
            </h1>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-[#ebe6dc] pt-6 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-[#57534e]">Phone Number</dt>
            <dd className="mt-1 font-medium tabular-nums text-[#18181b]">
              {user.phoneNumber}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#57534e]">Role</dt>
            <dd className="mt-1 font-medium text-[#18181b]">{roleLabel}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#57534e]">Approval Status</dt>
            <dd className="mt-1 flex items-center gap-1.5 font-medium">
              {user.approvalStatus === 'APPROVED' ? (
                <span className="inline-flex items-center gap-1.5 text-[#0f5132]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Approved</span>
                </span>
              ) : user.approvalStatus === 'REJECTED' ? (
                <span className="inline-flex items-center gap-1.5 text-[#991b1b]">
                  <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Rejected</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#9a6b12]">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Pending Approval</span>
                </span>
              )}
            </dd>
          </div>
        </dl>

        <div className="mt-6 border-t border-[#ebe6dc] pt-5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-[#57534e]">
            {user.role === 'MOSQUE_ADMIN'
              ? 'Mosque Admin event management and user approval tools are ready to connect in the next step.'
              : 'General User assigned event and donation entry tools are ready to connect in the next step.'}
          </p>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            className="min-h-[40px] rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-xs font-medium text-[#18181b] hover:bg-[#f8f6f1] disabled:opacity-50 cursor-pointer"
          >
            {loggingOut ? 'Signing Out...' : 'Sign Out'}
          </button>
        </div>
      </div>
    </section>
  );
}
