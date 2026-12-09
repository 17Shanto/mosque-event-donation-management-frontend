import type {
  ApiErrorPayload,
  ApiSuccessResponse,
  ApprovalStatus,
  ApproveGeneralUserResponseData,
  ApproveMosqueAdminResponseData,
  AssignedEventUserRecord,
  AuthenticatedUser,
  CollectorEntriesGroup,
  CreateDonationPayload,
  CreateEventPayload,
  DonationEntry,
  GeneralUserRegistrationData,
  GeneralUserSummary,
  LoginPayload,
  LoginResponseData,
  Mosque,
  MosqueAdminRegistrationData,
  MosqueAdminSummary,
  MosqueEvent,
  MyDonationEntriesData,
  RegisterGeneralUserPayload,
  RegisterMosqueAdminPayload,
  UpdateDonationPayload,
  UpdateEventPayload,
} from '../types/api';

export class BackendApiError extends Error {
  statusCode: number;
  timestamp?: string;
  path?: string;

  constructor(payload: ApiErrorPayload) {
    const normalizedMessage = Array.isArray(payload.message)
      ? payload.message.join(' ')
      : payload.message || 'Request failed. Please check your details and try again.';
    super(normalizedMessage);
    this.name = 'BackendApiError';
    this.statusCode = payload.statusCode || 500;
    this.timestamp = payload.timestamp;
    this.path = payload.path;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const mergedHeaders: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(init?.body ? {'Content-Type': 'application/json'} : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };

  if (
    typeof mergedHeaders.Authorization === 'string' &&
    mergedHeaders.Authorization.trim() === 'Bearer'
  ) {
    delete mergedHeaders.Authorization;
  }

  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: mergedHeaders,
  });

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    throw new BackendApiError({
      statusCode: response.status,
      success: false,
      message: response.statusText || 'Received an invalid response from the server.',
    });
  }

  if (
    !response.ok ||
    (parsed &&
      typeof parsed === 'object' &&
      'success' in parsed &&
      (parsed as {success: boolean}).success === false)
  ) {
    const errObj = parsed as Partial<ApiErrorPayload>;
    throw new BackendApiError({
      statusCode: errObj.statusCode ?? response.status,
      success: false,
      message: errObj.message ?? 'An unexpected server error occurred.',
      timestamp: errObj.timestamp,
      path: errObj.path,
    });
  }

  return parsed as T;
}

export async function fetchMosques(): Promise<ApiSuccessResponse<Mosque[]>> {
  return requestJson<ApiSuccessResponse<Mosque[]>>('/api/mosques', {
    method: 'GET',
  });
}

export async function registerMosqueAdmin(
  payload: RegisterMosqueAdminPayload,
): Promise<ApiSuccessResponse<MosqueAdminRegistrationData>> {
  return requestJson<ApiSuccessResponse<MosqueAdminRegistrationData>>(
    '/api/auth/register/mosque-admin',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function registerGeneralUser(
  payload: RegisterGeneralUserPayload,
): Promise<ApiSuccessResponse<GeneralUserRegistrationData>> {
  return requestJson<ApiSuccessResponse<GeneralUserRegistrationData>>(
    '/api/auth/register/user',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function loginUser(
  payload: LoginPayload,
): Promise<ApiSuccessResponse<LoginResponseData>> {
  return requestJson<ApiSuccessResponse<LoginResponseData>>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function restoreAuthSession(): Promise<
  ApiSuccessResponse<{user: AuthenticatedUser}>
> {
  return requestJson<ApiSuccessResponse<{user: AuthenticatedUser}>>(
    '/api/auth/session',
    {
      method: 'GET',
    },
  );
}

export async function logoutUser(
  refreshToken: string,
  accessToken?: string,
): Promise<ApiSuccessResponse<Record<string, never>>> {
  return requestJson<ApiSuccessResponse<Record<string, never>>>(
    '/api/auth/logout',
    {
      method: 'POST',
      headers: accessToken ? {Authorization: `Bearer ${accessToken}`} : undefined,
      body: JSON.stringify({refreshToken}),
    },
  );
}

export async function fetchMosqueAdminsByStatus(
  status: ApprovalStatus,
  accessToken: string,
): Promise<ApiSuccessResponse<MosqueAdminSummary[]>> {
  return requestJson<ApiSuccessResponse<MosqueAdminSummary[]>>(
    `/api/users/mosque-admins?status=${encodeURIComponent(status)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function updateMosqueAdminApproval(
  userId: string,
  approvalStatus: 'APPROVED' | 'REJECTED',
  accessToken: string,
): Promise<ApiSuccessResponse<ApproveMosqueAdminResponseData>> {
  return requestJson<ApiSuccessResponse<ApproveMosqueAdminResponseData>>(
    `/api/auth/approve-or-not/mosque-admin/${encodeURIComponent(userId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({approvalStatus}),
    },
  );
}

export async function fetchUsersByMosqueId(
  mosqueId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<GeneralUserSummary[]>> {
  return requestJson<ApiSuccessResponse<GeneralUserSummary[]>>(
    `/api/users/mosque/${encodeURIComponent(mosqueId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function fetchGeneralUsersByStatus(
  status: ApprovalStatus,
  accessToken: string,
): Promise<ApiSuccessResponse<GeneralUserSummary[]>> {
  return requestJson<ApiSuccessResponse<GeneralUserSummary[]>>(
    `/api/users/general-users?status=${encodeURIComponent(status)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function updateGeneralUserApproval(
  userId: string,
  approvalStatus: 'APPROVED' | 'REJECTED',
  accessToken: string,
): Promise<ApiSuccessResponse<ApproveGeneralUserResponseData>> {
  return requestJson<ApiSuccessResponse<ApproveGeneralUserResponseData>>(
    `/api/auth/approve-or-not/general-user/${encodeURIComponent(userId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({approvalStatus}),
    },
  );
}

export async function fetchMosqueEvents(
  accessToken: string,
): Promise<ApiSuccessResponse<MosqueEvent[]>> {
  return requestJson<ApiSuccessResponse<MosqueEvent[]>>('/api/mosque/events', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

export async function createMosqueEvent(
  payload: CreateEventPayload,
  accessToken: string,
): Promise<ApiSuccessResponse<MosqueEvent>> {
  return requestJson<ApiSuccessResponse<MosqueEvent>>(
    '/api/mosque/events/create',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function updateMosqueEvent(
  eventId: string,
  payload: UpdateEventPayload,
  accessToken: string,
): Promise<ApiSuccessResponse<MosqueEvent>> {
  return requestJson<ApiSuccessResponse<MosqueEvent>>(
    `/api/mosque/events/${encodeURIComponent(eventId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function closeMosqueEvent(
  eventId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<MosqueEvent>> {
  return requestJson<ApiSuccessResponse<MosqueEvent>>(
    `/api/mosque/events/close-event/${encodeURIComponent(eventId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function activateMosqueEvent(
  eventId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<MosqueEvent>> {
  return requestJson<ApiSuccessResponse<MosqueEvent>>(
    `/api/mosque/events/active-event/${encodeURIComponent(eventId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function deleteMosqueEvent(
  eventId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<unknown>> {
  return requestJson<ApiSuccessResponse<unknown>>(
    `/api/mosque/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function fetchEventAssignedUsers(
  eventId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<AssignedEventUserRecord[]>> {
  return requestJson<ApiSuccessResponse<AssignedEventUserRecord[]>>(
    `/api/mosque/events/${encodeURIComponent(eventId)}/assigned-users`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function assignUserToEvent(
  eventId: string,
  userId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<unknown>> {
  return requestJson<ApiSuccessResponse<unknown>>(
    `/api/mosque/events/${encodeURIComponent(eventId)}/assign-users/${encodeURIComponent(userId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function removeUserFromEvent(
  eventId: string,
  userId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<unknown>> {
  return requestJson<ApiSuccessResponse<unknown>>(
    `/api/mosque/events/${encodeURIComponent(eventId)}/assign-users/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function createDonationEntry(
  eventId: string,
  payload: CreateDonationPayload,
  accessToken: string,
): Promise<ApiSuccessResponse<DonationEntry>> {
  return requestJson<ApiSuccessResponse<DonationEntry>>(
    `/api/donation/entry/${encodeURIComponent(eventId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchMyEventDonations(
  eventId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<MyDonationEntriesData>> {
  return requestJson<ApiSuccessResponse<MyDonationEntriesData>>(
    `/api/donation/${encodeURIComponent(eventId)}/my-entries`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function fetchEventDonationsByUser(
  eventId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<CollectorEntriesGroup[]>> {
  return requestJson<ApiSuccessResponse<CollectorEntriesGroup[]>>(
    `/api/donation/${encodeURIComponent(eventId)}/entries/by-user`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

export async function updateDonationEntry(
  donationId: string,
  payload: UpdateDonationPayload,
  accessToken: string,
): Promise<ApiSuccessResponse<DonationEntry>> {
  return requestJson<ApiSuccessResponse<DonationEntry>>(
    `/api/donation/${encodeURIComponent(donationId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteDonationEntry(
  donationId: string,
  accessToken: string,
): Promise<ApiSuccessResponse<unknown>> {
  return requestJson<ApiSuccessResponse<unknown>>(
    `/api/donation/${encodeURIComponent(donationId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}

