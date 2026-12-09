export type UserRole = 'GENERAL_USER' | 'MOSQUE_ADMIN' | 'SUPER_ADMIN';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Mosque {
  id: string;
  name: string;
  address: string;
  status: ApprovalStatus | string;
  mosqueAdminId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiSuccessResponse<T> {
  statusCode: number;
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorPayload {
  statusCode: number;
  success: false;
  message: string | string[];
  timestamp?: string;
  path?: string;
}

export interface RegisterMosqueAdminPayload {
  fullName: string;
  phoneNumber: string;
  password: string;
  mosque: {
    name: string;
    address: string;
  };
}

export interface MosqueAdminRegistrationData {
  id: string;
  fullName: string;
  phoneNumber: string;
  role: UserRole;
  approvalStatus: ApprovalStatus | string;
  adminMosque: {
    id: string;
    name: string;
    address: string;
    status: ApprovalStatus | string;
  };
}

export interface RegisterGeneralUserPayload {
  fullName: string;
  phoneNumber: string;
  password: string;
  mosqueId: string;
}

export interface GeneralUserRegistrationData {
  id: string;
  fullName: string;
  phoneNumber: string;
  role: UserRole;
  approvalStatus: ApprovalStatus | string;
  mosqueId: string;
}

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  phoneNumber: string;
  role: UserRole;
  approvalStatus: ApprovalStatus | string;
  mosqueId?: string;
  adminMosque?: {
    id: string;
    name: string;
    address: string;
    status: ApprovalStatus | string;
  } | null;
}

export interface LoginPayload {
  phoneNumber: string;
  password: string;
}

export interface LoginResponseData {
  accessToken: string;
  refreshToken: string;
  userWithOutPassword: AuthenticatedUser;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUser;
}

export interface MosqueAdminSummary {
  id: string;
  fullName: string;
  phoneNumber: string;
  role: UserRole;
  approvalStatus: ApprovalStatus | string;
  adminMosque: {
    id: string;
    name: string;
    address: string;
    status: ApprovalStatus | string;
  } | null;
}

export interface ApproveMosqueAdminResponseData {
  message: string;
  admin: AuthenticatedUser;
  mosque: {
    id: string;
    name: string;
    address: string;
    status: ApprovalStatus | string;
  };
}

export interface GeneralUserSummary {
  id: string;
  fullName: string;
  phoneNumber: string;
  role: UserRole;
  approvalStatus: ApprovalStatus | string;
  mosqueId?: string;
  mosque?: {
    id: string;
    name: string;
    address: string;
    status: ApprovalStatus | string;
  } | null;
}

export interface ApproveGeneralUserResponseData {
  message?: string;
  user?: AuthenticatedUser;
}

export interface MosqueEvent {
  id: string;
  title: string;
  description: string;
  eventDate: string;
  isActive: boolean;
  mosqueId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEventPayload {
  title: string;
  description: string;
  eventDate: string;
}

export interface UpdateEventPayload {
  title: string;
  description: string;
}

export interface AssignedEventUserRecord {
  id: string;
  fullName?: string;
  phoneNumber?: string;
  role?: UserRole;
  approvalStatus?: ApprovalStatus | string;
  userId?: string;
  eventId?: string;
  user?: {
    id: string;
    fullName: string;
    phoneNumber: string;
    role?: UserRole;
    approvalStatus?: ApprovalStatus | string;
  };
}

export type DonationStatus = 'PAID' | 'DUE';

export interface DonationEntry {
  id: string;
  name: string;
  address: string;
  totalAmount: string | number;
  paidAmount: string | number;
  dueAmount: string | number;
  status: DonationStatus | string;
  eventId: string;
  enteredById: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDonationPayload {
  name: string;
  address: string;
  totalAmount: number;
  paidAmount?: number;
}

export interface UpdateDonationPayload {
  name?: string;
  address?: string;
  totalAmount?: number;
  paidAmount?: number;
}

export interface DonationSummaryTotals {
  totalEntries: number;
  totalAmount: string | number;
  paidAmount: string | number;
  dueAmount: string | number;
}

export interface MyDonationEntriesData {
  summary: DonationSummaryTotals;
  entries: DonationEntry[];
}

export interface CollectorEntriesGroup {
  collector: {
    id: string;
    fullName: string;
    phoneNumber: string;
    role: UserRole | string;
  };
  totals: {
    entryCount: number;
    totalAmount: string | number;
    paidAmount: string | number;
    dueAmount: string | number;
  };
  entries: DonationEntry[];
}

