import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  MapPin,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {
  BackendApiError,
  loginUser,
  registerGeneralUser,
  registerMosqueAdmin,
} from '../lib/api';
import type {
  AuthSession,
  GeneralUserRegistrationData,
  Mosque,
  MosqueAdminRegistrationData,
} from '../types/api';
import {
  BdPhoneInput,
  isValidBdLocalPhone,
  toE164BdPhone,
} from './BdPhoneInput';
import type {ActiveAuthTab} from './Header';
import {MosquePickerModal} from './MosquePickerModal';

interface RegistrationPortalProps {
  activeTab: ActiveAuthTab;
  onTabChange: (tab: ActiveAuthTab) => void;
  mosques: Mosque[];
  mosquesLoading: boolean;
  mosquesError: string | null;
  onRefreshMosques: () => void;
  selectedMosqueId: string;
  onSelectMosqueId: (id: string) => void;
  onLoginSuccess: (session: AuthSession) => void;
  sessionNotice?: string | null;
  onDismissNotice?: () => void;
}

interface ErrorState {
  message: string;
}

function getPasswordChecks(password: string) {
  return {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
}

function IslamicStarMark({className = 'h-5 w-5'}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="6.5"
        y="6.5"
        width="19"
        height="19"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <rect
        x="6.5"
        y="6.5"
        width="19"
        height="19"
        transform="rotate(45 16 16)"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <circle cx="16" cy="16" r="2.2" fill="currentColor" />
    </svg>
  );
}

const TAB_HEADINGS: Record<
  ActiveAuthTab,
  {title: string; subtitle: string}
> = {
  SIGN_IN: {
    title: 'Welcome back',
    subtitle: 'Sign in to manage mosque events and donation records.',
  },
  GENERAL_USER: {
    title: 'Collector registration',
    subtitle: 'Select your masjid and create a collector account.',
  },
  MOSQUE_ADMIN: {
    title: 'Register your masjid',
    subtitle: 'Submit your mosque and administrator account for review.',
  },
};

export function RegistrationPortal({
  activeTab,
  onTabChange,
  mosques,
  mosquesLoading,
  mosquesError,
  onRefreshMosques,
  selectedMosqueId,
  onSelectMosqueId,
  onLoginSuccess,
  sessionNotice,
  onDismissNotice,
}: RegistrationPortalProps) {
  // Sign In form state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<ErrorState | null>(null);

  // General User form state
  const [userFullName, setUserFullName] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [mosquePickerOpen, setMosquePickerOpen] = useState(false);
  const [userSubmitting, setUserSubmitting] = useState(false);
  const [userError, setUserError] = useState<ErrorState | null>(null);
  const [userReceipt, setUserReceipt] = useState<{
    message: string;
    data: GeneralUserRegistrationData;
    mosqueName?: string;
  } | null>(null);

  // Mosque Admin form state
  const [adminFullName, setAdminFullName] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [mosqueName, setMosqueName] = useState('');
  const [mosqueAddress, setMosqueAddress] = useState('');
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [adminError, setAdminError] = useState<ErrorState | null>(null);
  const [adminReceipt, setAdminReceipt] = useState<{
    message: string;
    data: MosqueAdminRegistrationData;
  } | null>(null);

  const [courtyardImageFailed, setCourtyardImageFailed] = useState(false);

  // Default to first approved mosque if none selected yet
  useEffect(() => {
    if (!selectedMosqueId && mosques.length > 0) {
      const approved = mosques.find((m) => m.status === 'APPROVED');
      onSelectMosqueId((approved ?? mosques[0]).id);
    }
  }, [mosques, selectedMosqueId, onSelectMosqueId]);

  const selectedMosque = useMemo(
    () => mosques.find((m) => m.id === selectedMosqueId) ?? null,
    [mosques, selectedMosqueId],
  );

  const userPassChecks = getPasswordChecks(userPassword);
  const adminPassChecks = getPasswordChecks(adminPassword);
  const heading = TAB_HEADINGS[activeTab];

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    onDismissNotice?.();

    if (!loginPhone.trim() || !loginPassword) {
      setLoginError({
        message: 'Please enter your phone number and password.',
      });
      return;
    }

    if (!isValidBdLocalPhone(loginPhone)) {
      setLoginError({
        message: 'Enter a valid 10-digit mobile number after +880.',
      });
      return;
    }

    setLoginSubmitting(true);
    try {
      const res = await loginUser({
        phoneNumber: toE164BdPhone(loginPhone),
        password: loginPassword,
      });
      onLoginSuccess({
        accessToken: res.data.accessToken,
        refreshToken: res.data.refreshToken,
        user: res.data.userWithOutPassword,
      });
      setLoginPassword('');
    } catch (err) {
      if (err instanceof BackendApiError) {
        setLoginError({message: err.message});
      } else {
        setLoginError({
          message: 'Unable to sign in right now. Please try again.',
        });
      }
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleUserSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUserError(null);

    if (!userFullName.trim() || !userPhone.trim() || !userPassword) {
      setUserError({
        message: 'Please fill in your name, phone number, and password.',
      });
      return;
    }

    if (!isValidBdLocalPhone(userPhone)) {
      setUserError({
        message: 'Enter a valid 10-digit mobile number after +880.',
      });
      return;
    }

    if (!selectedMosqueId) {
      setUserError({
        message: 'Please select a mosque first.',
      });
      return;
    }

    setUserSubmitting(true);
    try {
      const res = await registerGeneralUser({
        fullName: userFullName.trim(),
        phoneNumber: toE164BdPhone(userPhone),
        password: userPassword,
        mosqueId: selectedMosqueId,
      });
      setUserReceipt({
        message: res.message,
        data: res.data,
        mosqueName: selectedMosque?.name,
      });
      setUserFullName('');
      setUserPhone('');
      setUserPassword('');
    } catch (err) {
      if (err instanceof BackendApiError) {
        setUserError({message: err.message});
      } else {
        setUserError({
          message: 'Unable to complete registration. Please try again.',
        });
      }
    } finally {
      setUserSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAdminError(null);

    if (
      !adminFullName.trim() ||
      !adminPhone.trim() ||
      !adminPassword ||
      !mosqueName.trim() ||
      !mosqueAddress.trim()
    ) {
      setAdminError({
        message: 'Please fill in all administrator and mosque details.',
      });
      return;
    }

    if (!isValidBdLocalPhone(adminPhone)) {
      setAdminError({
        message: 'Enter a valid 10-digit mobile number after +880.',
      });
      return;
    }

    setAdminSubmitting(true);
    try {
      const res = await registerMosqueAdmin({
        fullName: adminFullName.trim(),
        phoneNumber: toE164BdPhone(adminPhone),
        password: adminPassword,
        mosque: {
          name: mosqueName.trim(),
          address: mosqueAddress.trim(),
        },
      });
      setAdminReceipt({
        message: res.message,
        data: res.data,
      });
      setAdminFullName('');
      setAdminPhone('');
      setAdminPassword('');
      setMosqueName('');
      setMosqueAddress('');
      onRefreshMosques();
    } catch (err) {
      if (err instanceof BackendApiError) {
        setAdminError({message: err.message});
      } else {
        setAdminError({
          message: 'Unable to submit mosque registration. Please try again.',
        });
      }
    } finally {
      setAdminSubmitting(false);
    }
  };

  return (
    <section
      id="registration-portal"
      className="mx-auto max-w-6xl px-6 py-8 lg:px-10 lg:py-12"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: Clean Focused Auth Card */}
        <div className="flex flex-col justify-center rounded-2xl border border-[#e4dfd5] bg-white p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0f5132]">
              <IslamicStarMark className="h-4 w-4 text-[#b59449]" />
              <span>Assalamu Alaikum</span>
            </div>

            <h1 className="mt-2.5 text-balance font-display text-2xl font-bold tracking-tight text-[#18181b] sm:text-3xl">
              {heading.title}
            </h1>

            <p className="mt-1.5 text-sm text-[#57534e]">{heading.subtitle}</p>

            {sessionNotice && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-[#e4dfd5] bg-[#faf8f4] px-4 py-2.5 text-xs text-[#57534e]"
              >
                {sessionNotice}
              </div>
            )}

            {/* Interactive Segmented Auth Tabs */}
            <div
              role="tablist"
              aria-label="Account sign in or registration"
              className="mt-6 grid grid-cols-3 gap-1 rounded-xl border border-[#e4dfd5] bg-[#f8f6f1] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'SIGN_IN'}
                onClick={() => {
                  onTabChange('SIGN_IN');
                  setLoginError(null);
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3.5 sm:text-sm ${
                  activeTab === 'SIGN_IN'
                    ? 'bg-[#0f5132] text-white'
                    : 'text-[#57534e] hover:text-[#18181b]'
                }`}
              >
                <LogIn
                  className="hidden h-4 w-4 shrink-0 sm:block"
                  aria-hidden="true"
                />
                <span>Sign In</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'GENERAL_USER'}
                onClick={() => {
                  onTabChange('GENERAL_USER');
                  setUserError(null);
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3.5 sm:text-sm ${
                  activeTab === 'GENERAL_USER'
                    ? 'bg-[#0f5132] text-white'
                    : 'text-[#57534e] hover:text-[#18181b]'
                }`}
              >
                <UserCheck
                  className="hidden h-4 w-4 shrink-0 sm:block"
                  aria-hidden="true"
                />
                <span>General User</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'MOSQUE_ADMIN'}
                onClick={() => {
                  onTabChange('MOSQUE_ADMIN');
                  setAdminError(null);
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3.5 sm:text-sm ${
                  activeTab === 'MOSQUE_ADMIN'
                    ? 'bg-[#0f5132] text-white'
                    : 'text-[#57534e] hover:text-[#18181b]'
                }`}
              >
                <Building2
                  className="hidden h-4 w-4 shrink-0 sm:block"
                  aria-hidden="true"
                />
                <span>Mosque Admin</span>
              </button>
            </div>

            {/* Panel 0: Sign In */}
            {activeTab === 'SIGN_IN' && (
              <div className="mt-6" role="tabpanel">
                <form
                  onSubmit={handleLoginSubmit}
                  className="space-y-4"
                  noValidate
                >
                  {loginError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-3.5 text-sm text-[#991b1b]"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]"
                        aria-hidden="true"
                      />
                      <span>{loginError.message}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="login-phone"
                      className="block text-sm font-medium text-[#18181b]"
                    >
                      Phone Number
                    </label>
                    <BdPhoneInput
                      id="login-phone"
                      value={loginPhone}
                      onChange={setLoginPhone}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-medium text-[#18181b]"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white py-2.5 pr-12 pl-3.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={
                          showLoginPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute top-1.5 right-1.5 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-[#78716c] hover:text-[#18181b] cursor-pointer"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={loginSubmitting}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#0f5132] px-5 py-3 text-sm font-medium text-white hover:bg-[#0b3d26] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5132] transition-colors cursor-pointer"
                    >
                      {loginSubmitting ? (
                        <>
                          <Loader2
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Signing In...</span>
                        </>
                      ) : (
                        <span>Sign In</span>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Panel 1: General User Registration */}
            {activeTab === 'GENERAL_USER' && (
              <div className="mt-6" role="tabpanel">
                {userReceipt ? (
                  <div className="rounded-xl border border-[#cce3d6] bg-[#f4faf6] p-6">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#0f5132]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-lg font-semibold text-[#18181b]">
                          Registration Submitted
                        </h2>
                        <p className="mt-1 text-sm text-[#0f5132]">
                          {userReceipt.message}
                        </p>
                      </div>
                    </div>

                    <dl className="mt-5 grid grid-cols-1 gap-3.5 border-t border-[#d8eadf] pt-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-[#57534e]">Full Name</dt>
                        <dd className="mt-0.5 font-medium text-[#18181b]">
                          {userReceipt.data.fullName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#57534e]">Phone Number</dt>
                        <dd className="mt-0.5 font-medium tabular-nums text-[#18181b]">
                          {userReceipt.data.phoneNumber}
                        </dd>
                      </div>
                      {userReceipt.mosqueName && (
                        <div>
                          <dt className="text-xs text-[#57534e]">Mosque</dt>
                          <dd className="mt-0.5 font-medium text-[#18181b]">
                            {userReceipt.mosqueName}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt className="text-xs text-[#57534e]">Status</dt>
                        <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-[#9a6b12]">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{userReceipt.data.approvalStatus}</span>
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#d8eadf] pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setUserReceipt(null);
                          onTabChange('SIGN_IN');
                        }}
                        className="rounded-lg bg-[#0f5132] px-4 py-2 text-sm font-medium text-white hover:bg-[#0b3d26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Go to Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => setUserReceipt(null)}
                        className="rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-sm font-medium text-[#18181b] hover:bg-[#f8f6f1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Register Another
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleUserSubmit} className="space-y-4" noValidate>
                    {userError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-3.5 text-sm text-[#991b1b]"
                      >
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]"
                          aria-hidden="true"
                        />
                        <span>{userError.message}</span>
                      </div>
                    )}

                    {/* Mosque Selector Card + Modal Picker */}
                    <div>
                      <div className="flex items-center justify-between gap-4">
                        <label
                          htmlFor="user-mosque-trigger"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Mosque
                        </label>
                        <button
                          type="button"
                          onClick={onRefreshMosques}
                          disabled={mosquesLoading}
                          className="inline-flex min-h-[30px] items-center gap-1.5 text-xs font-medium text-[#0f5132] hover:underline disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${mosquesLoading ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Refresh</span>
                        </button>
                      </div>

                      <button
                        id="user-mosque-trigger"
                        type="button"
                        onClick={() => setMosquePickerOpen(true)}
                        className="mt-1.5 flex min-h-[64px] w-full items-center justify-between gap-4 rounded-xl border border-[#d6cfc2] bg-[#faf8f4] p-3.5 text-left hover:border-[#0f5132] hover:bg-[#f4faf6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5132] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          {mosquesLoading && mosques.length === 0 ? (
                            <span className="text-sm text-[#57534e]">
                              Loading mosques...
                            </span>
                          ) : selectedMosque ? (
                            <>
                              <p className="truncate text-sm font-semibold text-[#18181b]">
                                {selectedMosque.name}
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[#57534e]">
                                <MapPin
                                  className="h-3.5 w-3.5 shrink-0 text-[#78716c]"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {selectedMosque.address}
                                </span>
                              </p>
                            </>
                          ) : (
                            <span className="text-sm text-[#57534e]">
                              Choose your mosque
                            </span>
                          )}
                        </div>

                        <span className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#d6cfc2] bg-white px-3 py-1.5 text-xs font-medium text-[#18181b] whitespace-nowrap">
                          <span>{selectedMosque ? 'Change' : 'Select'}</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>

                      <MosquePickerModal
                        isOpen={mosquePickerOpen}
                        onClose={() => setMosquePickerOpen(false)}
                        mosques={mosques}
                        loading={mosquesLoading}
                        error={mosquesError}
                        onRefresh={onRefreshMosques}
                        selectedMosqueId={selectedMosqueId}
                        onSelect={onSelectMosqueId}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="user-full-name"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Full Name
                        </label>
                        <input
                          id="user-full-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={userFullName}
                          onChange={(e) => setUserFullName(e.target.value)}
                          placeholder="Enter your full name"
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="user-phone"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Phone Number
                        </label>
                        <BdPhoneInput
                          id="user-phone"
                          value={userPhone}
                          onChange={setUserPhone}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="user-password"
                        className="block text-sm font-medium text-[#18181b]"
                      >
                        Password
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="user-password"
                          type={showUserPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={userPassword}
                          onChange={(e) => setUserPassword(e.target.value)}
                          placeholder="Create a strong password"
                          className="min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white py-2.5 pr-12 pl-3.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowUserPassword((prev) => !prev)}
                          aria-label={
                            showUserPassword ? 'Hide password' : 'Show password'
                          }
                          className="absolute top-1.5 right-1.5 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-[#78716c] hover:text-[#18181b] cursor-pointer"
                        >
                          {showUserPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {userPassword.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span
                            className={
                              userPassChecks.length
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {userPassChecks.length ? '✓' : '·'} 8+ chars
                          </span>
                          <span
                            className={
                              userPassChecks.uppercase
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {userPassChecks.uppercase ? '✓' : '·'} Uppercase
                          </span>
                          <span
                            className={
                              userPassChecks.number
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {userPassChecks.number ? '✓' : '·'} Number
                          </span>
                          <span
                            className={
                              userPassChecks.symbol
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {userPassChecks.symbol ? '✓' : '·'} Symbol
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={userSubmitting}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#0f5132] px-5 py-3 text-sm font-medium text-white hover:bg-[#0b3d26] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5132] transition-colors cursor-pointer"
                      >
                        {userSubmitting ? (
                          <>
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                            <span>Creating Account...</span>
                          </>
                        ) : (
                          <span>Create Collector Account</span>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Panel 2: Mosque Admin Registration */}
            {activeTab === 'MOSQUE_ADMIN' && (
              <div className="mt-6" role="tabpanel">
                {adminReceipt ? (
                  <div className="rounded-xl border border-[#cce3d6] bg-[#f4faf6] p-6">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#0f5132]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-lg font-semibold text-[#18181b]">
                          Mosque Registration Submitted
                        </h2>
                        <p className="mt-1 text-sm text-[#0f5132]">
                          {adminReceipt.message}
                        </p>
                      </div>
                    </div>

                    <dl className="mt-5 grid grid-cols-1 gap-3.5 border-t border-[#d8eadf] pt-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-[#57534e]">
                          Administrator
                        </dt>
                        <dd className="mt-0.5 font-medium text-[#18181b]">
                          {adminReceipt.data.fullName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#57534e]">Phone Number</dt>
                        <dd className="mt-0.5 font-medium tabular-nums text-[#18181b]">
                          {adminReceipt.data.phoneNumber}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#57534e]">Mosque</dt>
                        <dd className="mt-0.5 font-medium text-[#18181b]">
                          {adminReceipt.data.adminMosque.name}
                        </dd>
                        <dd className="mt-0.5 text-xs text-[#57534e]">
                          {adminReceipt.data.adminMosque.address}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#57534e]">Status</dt>
                        <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-[#9a6b12]">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{adminReceipt.data.approvalStatus}</span>
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#d8eadf] pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setAdminReceipt(null);
                          onTabChange('SIGN_IN');
                        }}
                        className="rounded-lg bg-[#0f5132] px-4 py-2 text-sm font-medium text-white hover:bg-[#0b3d26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Go to Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminReceipt(null)}
                        className="rounded-lg border border-[#d6cfc2] bg-white px-4 py-2 text-sm font-medium text-[#18181b] hover:bg-[#f8f6f1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Register Another
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleAdminSubmit} className="space-y-4" noValidate>
                    {adminError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-3.5 text-sm text-[#991b1b]"
                      >
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]"
                          aria-hidden="true"
                        />
                        <span>{adminError.message}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="admin-full-name"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Admin Name
                        </label>
                        <input
                          id="admin-full-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={adminFullName}
                          onChange={(e) => setAdminFullName(e.target.value)}
                          placeholder="Enter administrator name"
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="admin-phone"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Phone Number
                        </label>
                        <BdPhoneInput
                          id="admin-phone"
                          value={adminPhone}
                          onChange={setAdminPhone}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-password"
                        className="block text-sm font-medium text-[#18181b]"
                      >
                        Password
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="admin-password"
                          type={showAdminPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Create a strong password"
                          className="min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white py-2.5 pr-12 pl-3.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPassword((prev) => !prev)}
                          aria-label={
                            showAdminPassword ? 'Hide password' : 'Show password'
                          }
                          className="absolute top-1.5 right-1.5 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-[#78716c] hover:text-[#18181b] cursor-pointer"
                        >
                          {showAdminPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {adminPassword.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span
                            className={
                              adminPassChecks.length
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {adminPassChecks.length ? '✓' : '·'} 8+ chars
                          </span>
                          <span
                            className={
                              adminPassChecks.uppercase
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {adminPassChecks.uppercase ? '✓' : '·'} Uppercase
                          </span>
                          <span
                            className={
                              adminPassChecks.number
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {adminPassChecks.number ? '✓' : '·'} Number
                          </span>
                          <span
                            className={
                              adminPassChecks.symbol
                                ? 'text-[#0f5132] font-medium'
                                : 'text-[#78716c]'
                            }
                          >
                            {adminPassChecks.symbol ? '✓' : '·'} Symbol
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-[#ebe6dc] pt-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="mosque-name"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Mosque Name
                        </label>
                        <input
                          id="mosque-name"
                          type="text"
                          required
                          value={mosqueName}
                          onChange={(e) => setMosqueName(e.target.value)}
                          placeholder="Enter mosque name"
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="mosque-address"
                          className="block text-sm font-medium text-[#18181b]"
                        >
                          Mosque Address
                        </label>
                        <input
                          id="mosque-address"
                          type="text"
                          required
                          value={mosqueAddress}
                          onChange={(e) => setMosqueAddress(e.target.value)}
                          placeholder="Enter mosque address"
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#d6cfc2] bg-white px-3.5 py-2.5 text-base text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#0f5132] focus:outline-none sm:text-sm"
                        />
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={adminSubmitting}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#0f5132] px-5 py-3 text-sm font-medium text-white hover:bg-[#0b3d26] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5132] transition-colors cursor-pointer"
                      >
                        {adminSubmitting ? (
                          <>
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                            <span>Submitting...</span>
                          </>
                        ) : (
                          <span>Register Mosque &amp; Admin</span>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Serene Islamic Architectural Frame */}
        <div className="relative min-h-[300px] overflow-hidden rounded-2xl border border-[#e4dfd5] bg-[#162720] lg:col-span-5">
          {!courtyardImageFailed ? (
            <img
              src="/src/assets/images/mosque_courtyard_arch_1796749018901.jpg"
              alt="Sunlit limestone mosque courtyard with pointed arches"
              referrerPolicy="no-referrer"
              onError={() => setCourtyardImageFailed(true)}
              className="h-full w-full object-cover lg:absolute lg:inset-0"
            />
          ) : (
            <div className="flex h-full min-h-[300px] items-center justify-center bg-gradient-to-br from-[#0f5132] via-[#133e2b] to-[#182721] p-8 text-white">
              <IslamicStarMark className="h-14 w-14 text-[#d4b872]/50" />
            </div>
          )}

          {/* Measured bottom contrast scrim */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          <div className="pointer-events-none absolute inset-3 rounded-xl border border-white/15" />

          <div className="relative flex h-full flex-col justify-end p-7 text-white sm:p-8">
            <IslamicStarMark className="h-5 w-5 text-[#d4b872]" />
            <h2 className="mt-3 font-display text-xl font-semibold leading-snug text-white">
              Masjid Amanah
            </h2>
            <p className="mt-1 text-sm text-white/80">
              Transparent stewardship for mosque events and charitable giving.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
