import {Loader2} from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {GeneralUserDashboard} from './components/GeneralUserDashboard';
import {Header, type ActiveAuthTab} from './components/Header';
import {
  MosqueAdminDashboard,
  type MosqueAdminSection,
} from './components/MosqueAdminDashboard';
import {MosqueDirectory} from './components/MosqueDirectory';
import {RegistrationPortal} from './components/RegistrationPortal';
import {SuperAdminDashboard} from './components/SuperAdminDashboard';
import {
  BackendApiError,
  fetchMosques,
  logoutUser,
  restoreAuthSession,
} from './lib/api';
import type {AuthSession, Mosque} from './types/api';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveAuthTab>('SIGN_IN');
  const [showDirectory, setShowDirectory] = useState(false);
  const [mosqueAdminSection, setMosqueAdminSection] =
    useState<MosqueAdminSection>('EVENTS');
  // Session tokens held strictly in React memory + HttpOnly server cookie for reload persistence
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const authSessionRef = useRef<AuthSession | null>(null);
  authSessionRef.current = authSession;
  const [authRestoring, setAuthRestoring] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [mosques, setMosques] = useState<Mosque[]>([]);
  const [mosquesLoading, setMosquesLoading] = useState(true);
  const [mosquesError, setMosquesError] = useState<string | null>(null);
  const [selectedMosqueId, setSelectedMosqueId] = useState('');

  const loadMosques = useCallback(async () => {
    setMosquesLoading(true);
    setMosquesError(null);
    try {
      const response = await fetchMosques();
      setMosques(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      if (err instanceof BackendApiError) {
        setMosquesError(err.message);
      } else {
        setMosquesError(
          'Unable to connect to the mosque directory service right now.',
        );
      }
    } finally {
      setMosquesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMosques();
  }, [loadMosques]);

  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      try {
        const res = await restoreAuthSession();
        if (!cancelled && res.data?.user) {
          setAuthSession({
            accessToken: '',
            refreshToken: '',
            user: res.data.user,
          });
        }
      } catch {
        // No active server session cookie
      } finally {
        if (!cancelled) {
          setAuthRestoring(false);
        }
      }
    }
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChooseMosqueForUser = (mosqueId: string) => {
    setSelectedMosqueId(mosqueId);
    setActiveTab('GENERAL_USER');
    setShowDirectory(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleLoginSuccess = (session: AuthSession) => {
    setAuthSession(session);
    setShowDirectory(false);
    setMosqueAdminSection('EVENTS');
    setSessionNotice(null);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleLogout = async () => {
    if (!authSession) return;
    setLoggingOut(true);
    try {
      await logoutUser(authSession.refreshToken, authSession.accessToken);
    } catch {
      // Clear local memory session regardless of upstream token expiry
    } finally {
      setAuthSession(null);
      setShowDirectory(false);
      setMosqueAdminSection('EVENTS');
      setLoggingOut(false);
      setActiveTab('SIGN_IN');
      setSessionNotice('You have signed out cleanly.');
    }
  };

  const handleSessionExpired = useCallback(() => {
    const current = authSessionRef.current;
    if (current) {
      authSessionRef.current = null;
      void logoutUser(current.refreshToken, current.accessToken).catch(() => {});
    }
    setAuthSession(null);
    setShowDirectory(false);
    setMosqueAdminSection('EVENTS');
    setActiveTab('SIGN_IN');
    setSessionNotice('Your session expired. Please sign in again.');
  }, []);

  return (
    <div
      id="top"
      className="flex min-h-screen flex-col islamic-lattice-bg text-[#18181b]"
    >
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        showDirectory={showDirectory}
        onShowDirectory={setShowDirectory}
        user={authSession?.user ?? null}
        loggingOut={loggingOut}
        onLogout={handleLogout}
        mosqueAdminSection={mosqueAdminSection}
        onSelectMosqueAdminSection={setMosqueAdminSection}
      />

      <main className="flex-1">
        {authRestoring ? (
          <div className="mx-auto flex min-h-[55vh] max-w-6xl items-center justify-center px-6 py-12">
            <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#e4dfd5] bg-white px-5 py-3.5 text-sm font-medium text-[#57534e]">
              <Loader2
                className="h-4 w-4 animate-spin text-[#0f5132]"
                aria-hidden="true"
              />
              <span>Restoring your session...</span>
            </div>
          </div>
        ) : showDirectory ? (
          <MosqueDirectory
            mosques={mosques}
            loading={mosquesLoading}
            error={mosquesError}
            onRefresh={loadMosques}
            selectedMosqueId={selectedMosqueId}
            onChooseForUser={handleChooseMosqueForUser}
            showSelectAction={!authSession}
            onBack={() => setShowDirectory(false)}
          />
        ) : !authSession ? (
          <RegistrationPortal
            activeTab={activeTab}
            onTabChange={setActiveTab}
            mosques={mosques}
            mosquesLoading={mosquesLoading}
            mosquesError={mosquesError}
            onRefreshMosques={loadMosques}
            selectedMosqueId={selectedMosqueId}
            onSelectMosqueId={setSelectedMosqueId}
            onLoginSuccess={handleLoginSuccess}
            sessionNotice={sessionNotice}
            onDismissNotice={() => setSessionNotice(null)}
          />
        ) : authSession.user.role === 'SUPER_ADMIN' ? (
          <SuperAdminDashboard
            user={authSession.user}
            accessToken={authSession.accessToken}
            onSessionExpired={handleSessionExpired}
            onMosquesChanged={loadMosques}
          />
        ) : authSession.user.role === 'MOSQUE_ADMIN' ? (
          <MosqueAdminDashboard
            user={authSession.user}
            accessToken={authSession.accessToken}
            mosque={
              mosques.find((m) => m.mosqueAdminId === authSession.user.id) ??
              null
            }
            mosquesLoading={mosquesLoading}
            onRefreshMosques={loadMosques}
            onSessionExpired={handleSessionExpired}
            activeSection={mosqueAdminSection}
            onSectionChange={setMosqueAdminSection}
          />
        ) : (
          <GeneralUserDashboard
            user={authSession.user}
            accessToken={authSession.accessToken}
            mosque={
              mosques.find((m) => m.id === authSession.user.mosqueId) ?? null
            }
            onSessionExpired={handleSessionExpired}
          />
        )}
      </main>

      <footer className="border-t border-[#e4dfd5] bg-[#f4f0e8]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-5 text-xs text-[#57534e] sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <p className="font-medium text-[#18181b]">Masjid Amanah</p>
          <div className="flex flex-wrap items-center gap-4">
            {!authSession && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowDirectory(false);
                    setActiveTab('SIGN_IN');
                    window.scrollTo({top: 0, behavior: 'smooth'});
                  }}
                  className="hover:text-[#0f5132] cursor-pointer"
                >
                  Sign In
                </button>
                <span aria-hidden="true">·</span>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setShowDirectory((prev) => !prev);
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="hover:text-[#0f5132] cursor-pointer"
            >
              {showDirectory
                ? authSession
                  ? 'Back to Dashboard'
                  : 'Back to Portal'
                : 'Mosque Directory'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
