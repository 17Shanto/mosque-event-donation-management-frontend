import {Loader2} from 'lucide-react';
import type {AuthenticatedUser} from '../types/api';
import type {MosqueAdminSection} from './MosqueAdminDashboard';

export type ActiveAuthTab = 'SIGN_IN' | 'GENERAL_USER' | 'MOSQUE_ADMIN';

interface HeaderProps {
  activeTab: ActiveAuthTab;
  onSelectTab: (tab: ActiveAuthTab) => void;
  showDirectory: boolean;
  onShowDirectory: (show: boolean) => void;
  user: AuthenticatedUser | null;
  loggingOut: boolean;
  onLogout: () => void;
  mosqueAdminSection?: MosqueAdminSection;
  onSelectMosqueAdminSection?: (section: MosqueAdminSection) => void;
}

export function Header({
  activeTab,
  onSelectTab,
  showDirectory,
  onShowDirectory,
  user,
  loggingOut,
  onLogout,
  mosqueAdminSection,
  onSelectMosqueAdminSection,
}: HeaderProps) {
  const scrollTop = () => {
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#e4dfd5] bg-[#f8f6f1]/95 backdrop-blur-sm">
      <div className="h-[3px] w-full bg-gradient-to-r from-[#0f5132] via-[#b59449] to-[#0f5132]" />
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5 lg:px-10">
        <button
          type="button"
          onClick={() => {
            onShowDirectory(false);
            if (!user) {
              onSelectTab('SIGN_IN');
            }
            scrollTop();
          }}
          className="font-display text-xl font-bold tracking-tight text-[#18181b] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Masjid Amanah
        </button>

        {user ? (
          <>
            <nav
              aria-label="Workspace navigation"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534e]"
            >
              {user.role === 'SUPER_ADMIN' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(false);
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !showDirectory ? 'text-[#0f5132] font-semibold' : ''
                    }`}
                  >
                    Approvals
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(true);
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showDirectory ? 'text-[#0f5132] font-semibold' : ''
                    }`}
                  >
                    Mosques
                  </button>
                </>
              )}

              {user.role === 'MOSQUE_ADMIN' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(false);
                      onSelectMosqueAdminSection?.('EVENTS');
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !showDirectory && mosqueAdminSection === 'EVENTS'
                        ? 'text-[#0f5132] font-semibold'
                        : ''
                    }`}
                  >
                    Events
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(false);
                      onSelectMosqueAdminSection?.('USERS');
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !showDirectory && mosqueAdminSection === 'USERS'
                        ? 'text-[#0f5132] font-semibold'
                        : ''
                    }`}
                  >
                    General Users
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(true);
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showDirectory ? 'text-[#0f5132] font-semibold' : ''
                    }`}
                  >
                    Mosques
                  </button>
                </>
              )}

              {user.role === 'GENERAL_USER' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(false);
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !showDirectory ? 'text-[#0f5132] font-semibold' : ''
                    }`}
                  >
                    My Events
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onShowDirectory(true);
                      scrollTop();
                    }}
                    className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showDirectory ? 'text-[#0f5132] font-semibold' : ''
                    }`}
                  >
                    Mosques
                  </button>
                </>
              )}
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={onLogout}
                disabled={loggingOut}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-sm font-medium text-[#18181b] hover:border-[#991b1b] hover:text-[#991b1b] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5132] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {loggingOut && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{loggingOut ? 'Signing Out...' : 'Sign Out'}</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534e]"
            >
              <button
                type="button"
                onClick={() => {
                  onShowDirectory(false);
                  onSelectTab('SIGN_IN');
                  scrollTop();
                }}
                className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !showDirectory && activeTab === 'SIGN_IN'
                    ? 'text-[#0f5132] font-semibold'
                    : ''
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  onShowDirectory(false);
                  onSelectTab('GENERAL_USER');
                  scrollTop();
                }}
                className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !showDirectory && activeTab === 'GENERAL_USER'
                    ? 'text-[#0f5132] font-semibold'
                    : ''
                }`}
              >
                General User
              </button>
              <button
                type="button"
                onClick={() => {
                  onShowDirectory(false);
                  onSelectTab('MOSQUE_ADMIN');
                  scrollTop();
                }}
                className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !showDirectory && activeTab === 'MOSQUE_ADMIN'
                    ? 'text-[#0f5132] font-semibold'
                    : ''
                }`}
              >
                Mosque Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  onShowDirectory(true);
                  scrollTop();
                }}
                className={`hover:text-[#0f5132] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showDirectory ? 'text-[#0f5132] font-semibold' : ''
                }`}
              >
                Mosques
              </button>
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  onShowDirectory(false);
                  onSelectTab(
                    activeTab === 'SIGN_IN' && !showDirectory
                      ? 'MOSQUE_ADMIN'
                      : 'SIGN_IN',
                  );
                  scrollTop();
                }}
                className="min-h-[40px] rounded-lg bg-[#0f5132] px-4 py-2 text-sm font-medium text-white hover:bg-[#0b3d26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5132] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {activeTab === 'SIGN_IN' && !showDirectory
                  ? 'Register Mosque'
                  : 'Sign In'}
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
