import crypto from 'crypto';
import 'dotenv/config';
import express, {type NextFunction, type Request, type Response} from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const RAW_BACKEND_URL = process.env.BACKEND_API_URL || 'http://54.175.28.85:3000';
const BACKEND_BASE_URL = RAW_BACKEND_URL.replace(/\/+$/, '');

const ALLOWED_ADMIN_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const SESSION_COOKIE_NAME = 'masjid_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  user: Record<string, unknown>;
  expiresAt: number;
}

const sessionStore = new Map<string, StoredAuthSession>();

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function parseCookie(
  cookieHeader: string | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIndex + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function getJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    ) as {exp?: unknown};
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [id, session] of sessionStore.entries()) {
    if (now >= session.expiresAt) {
      sessionStore.delete(id);
    }
  }
}

function getValidSession(sessionId: string | null): StoredAuthSession | null {
  if (!sessionId) return null;
  const session = sessionStore.get(sessionId);
  if (!session) return null;
  if (Date.now() >= session.expiresAt) {
    sessionStore.delete(sessionId);
    return null;
  }
  return session;
}

function setSessionCookie(
  res: Response,
  sessionId: string,
  maxAgeSeconds = SESSION_TTL_SECONDS,
) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function clearSessionCookie(res: Response) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function isTrustedCsrfRequest(req: Request): boolean {
  const originHeader = req.get('origin');
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = req.get('host')?.split(',')[0]?.trim();
  const expectedHosts = new Set(
    [forwardedHost, hostHeader].filter((h): h is string => Boolean(h)),
  );

  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host;
      return expectedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  return req.get('x-requested-with') === 'XMLHttpRequest';
}

async function forwardToBackend(
  upstreamPath: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  options?: {
    body?: unknown;
    authorization?: string;
  },
) {
  const targetUrl = `${BACKEND_BASE_URL}${upstreamPath}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options?.authorization) {
    headers.Authorization = options.authorization;
  }

  if ((method === 'POST' || method === 'PUT') && options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(targetUrl, {
    method,
    headers,
    ...((method === 'POST' || method === 'PUT') && options?.body !== undefined
      ? {body: JSON.stringify(options.body)}
      : {}),
    signal: AbortSignal.timeout(12000),
  });

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = {
      statusCode: response.status,
      success: response.ok,
      message: text || response.statusText || 'Unexpected server response',
    };
  }

  return {
    status: response.status,
    data: parsed,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '1mb'}));

  // Hydrate server-verified Bearer auth from HttpOnly session cookie & verify CSRF on mutations
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const sid = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
    const method = req.method.toUpperCase();

    if (
      sid &&
      (method === 'POST' ||
        method === 'PUT' ||
        method === 'PATCH' ||
        method === 'DELETE')
    ) {
      if (!isTrustedCsrfRequest(req)) {
        res.status(403).json({
          statusCode: 403,
          success: false,
          message: 'Forbidden: cross-origin request rejected.',
          timestamp: new Date().toISOString(),
          path: req.path,
        });
        return;
      }
    }

    if (
      sid &&
      (!req.headers.authorization ||
        !req.headers.authorization.startsWith('Bearer ') ||
        req.headers.authorization.trim() === 'Bearer')
    ) {
      const session = getValidSession(sid);
      if (session) {
        req.headers.authorization = `Bearer ${session.accessToken}`;
      }
    }

    res.on('finish', () => {
      if (sid && res.statusCode === 401) {
        sessionStore.delete(sid);
      }
    });

    next();
  });

  // Restore authenticated user session from HttpOnly cookie across page reloads
  app.get('/api/auth/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sid = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
    const session = getValidSession(sid);

    if (!session) {
      if (sid) {
        clearSessionCookie(res);
      }
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'No active session.',
        timestamp: new Date().toISOString(),
        path: '/auth/session',
      });
      return;
    }

    res.status(200).json({
      statusCode: 200,
      success: true,
      message: 'Session active',
      data: {
        user: session.user,
      },
    });
  });

  // Allowlisted proxy route: GET /api/mosques -> GET /mosques
  app.get('/api/mosques', async (_req: Request, res: Response) => {
    try {
      const result = await forwardToBackend('/mosques', 'GET');
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Backend mosque directory request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/mosques',
      });
    }
  });

  // Allowlisted proxy route: POST /api/auth/register/mosque-admin
  app.post(
    '/api/auth/register/mosque-admin',
    async (req: Request, res: Response) => {
      const payload = req.body as Record<string, unknown> | undefined;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid registration payload.',
          timestamp: new Date().toISOString(),
          path: '/auth/register/mosque-admin',
        });
        return;
      }

      const mosque = payload.mosque as Record<string, unknown> | undefined;
      if (
        !isNonEmptyString(payload.fullName) ||
        !isNonEmptyString(payload.phoneNumber) ||
        !isNonEmptyString(payload.password) ||
        !mosque ||
        typeof mosque !== 'object' ||
        !isNonEmptyString(mosque.name) ||
        !isNonEmptyString(mosque.address)
      ) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message:
            'Full name, phone number, password, mosque name, and mosque address are required.',
          timestamp: new Date().toISOString(),
          path: '/auth/register/mosque-admin',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          '/auth/register/mosque-admin',
          'POST',
          {
            body: {
              fullName: payload.fullName.trim(),
              phoneNumber: payload.phoneNumber.trim(),
              password: payload.password,
              mosque: {
                name: mosque.name.trim(),
                address: mosque.address.trim(),
              },
            },
          },
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Mosque Admin registration request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: '/auth/register/mosque-admin',
        });
      }
    },
  );

  // Allowlisted proxy route: POST /api/auth/register/user
  app.post('/api/auth/register/user', async (req: Request, res: Response) => {
    const payload = req.body as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid registration payload.',
        timestamp: new Date().toISOString(),
        path: '/auth/register/user',
      });
      return;
    }

    if (
      !isNonEmptyString(payload.fullName) ||
      !isNonEmptyString(payload.phoneNumber) ||
      !isNonEmptyString(payload.password) ||
      !isNonEmptyString(payload.mosqueId)
    ) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message:
          'Full name, phone number, password, and mosque selection are required.',
        timestamp: new Date().toISOString(),
        path: '/auth/register/user',
      });
      return;
    }

    try {
      const result = await forwardToBackend('/auth/register/user', 'POST', {
        body: {
          fullName: payload.fullName.trim(),
          phoneNumber: payload.phoneNumber.trim(),
          password: payload.password,
          mosqueId: payload.mosqueId.trim(),
        },
      });
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'General User registration request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/auth/register/user',
      });
    }
  });

  // Allowlisted proxy route: POST /api/auth/login
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const payload = req.body as Record<string, unknown> | undefined;
    if (
      !payload ||
      typeof payload !== 'object' ||
      !isNonEmptyString(payload.phoneNumber) ||
      !isNonEmptyString(payload.password)
    ) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Phone number and password are required.',
        timestamp: new Date().toISOString(),
        path: '/auth/login',
      });
      return;
    }

    try {
      const result = await forwardToBackend('/auth/login', 'POST', {
        body: {
          phoneNumber: payload.phoneNumber.trim(),
          password: payload.password,
        },
      });

      const bodyObj = result.data as {
        success?: boolean;
        data?: {
          accessToken?: string;
          refreshToken?: string;
          userWithOutPassword?: Record<string, unknown>;
        };
      } | null;

      if (
        result.status >= 200 &&
        result.status < 300 &&
        bodyObj?.data?.accessToken &&
        bodyObj?.data?.userWithOutPassword
      ) {
        if (sessionStore.size > 500) {
          pruneExpiredSessions();
        }
        const existingSid = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
        if (existingSid) {
          sessionStore.delete(existingSid);
        }

        const sessionId = crypto.randomBytes(32).toString('hex');
        const jwtExp = getJwtExpiryMs(bodyObj.data.accessToken);
        const expiresAt =
          jwtExp ?? Date.now() + SESSION_TTL_SECONDS * 1000;
        const maxAgeSeconds = Math.max(
          60,
          Math.floor((expiresAt - Date.now()) / 1000),
        );

        sessionStore.set(sessionId, {
          accessToken: bodyObj.data.accessToken,
          refreshToken: bodyObj.data.refreshToken ?? '',
          user: bodyObj.data.userWithOutPassword,
          expiresAt,
        });
        setSessionCookie(res, sessionId, maxAgeSeconds);
      }

      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Login request timed out.'
          : 'Unable to reach the authentication server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/auth/login',
      });
    }
  });

  // Allowlisted proxy route: POST /api/auth/logout
  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    const payload = req.body as Record<string, unknown> | undefined;
    const sid = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
    const storedSession = sid ? sessionStore.get(sid) : undefined;

    if (sid) {
      sessionStore.delete(sid);
      clearSessionCookie(res);
    }

    const refreshToken =
      storedSession?.refreshToken ||
      (payload && typeof payload === 'object' && isNonEmptyString(payload.refreshToken)
        ? payload.refreshToken
        : '');

    const authHeader = storedSession?.accessToken
      ? `Bearer ${storedSession.accessToken}`
      : req.headers.authorization;

    if (!refreshToken) {
      if (storedSession || sid) {
        res.status(200).json({
          statusCode: 200,
          success: true,
          message: 'Logged out successfully',
          data: {},
        });
        return;
      }

      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Refresh token is required to log out.',
        timestamp: new Date().toISOString(),
        path: '/auth/logout',
      });
      return;
    }

    try {
      const result = await forwardToBackend('/auth/logout', 'POST', {
        authorization:
          typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
            ? authHeader
            : undefined,
        body: {
          refreshToken,
        },
      });
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Logout request timed out.'
          : 'Unable to reach the authentication server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/auth/logout',
      });
    }
  });

  // Allowlisted proxy route: GET /api/users/mosque-admins?status=APPROVED|PENDING|REJECTED
  app.get('/api/users/mosque-admins', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/users/mosque-admins',
      });
      return;
    }

    const rawStatus =
      typeof req.query.status === 'string'
        ? req.query.status.trim().toUpperCase()
        : 'PENDING';

    if (!ALLOWED_ADMIN_STATUSES.has(rawStatus)) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid status filter. Use PENDING, APPROVED, or REJECTED.',
        timestamp: new Date().toISOString(),
        path: '/users/mosque-admins',
      });
      return;
    }

    try {
      const result = await forwardToBackend(
        `/users/mosque-admins?status=${encodeURIComponent(rawStatus)}`,
        'GET',
        {authorization: authHeader},
      );
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Mosque admin directory request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/users/mosque-admins',
      });
    }
  });

  // Allowlisted proxy route: PUT /api/auth/approve-or-not/mosque-admin/:userId
  app.put(
    '/api/auth/approve-or-not/mosque-admin/:userId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/auth/approve-or-not/mosque-admin',
        });
        return;
      }

      const {userId} = req.params;
      if (!isNonEmptyString(userId) || !SAFE_ID_PATTERN.test(userId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid mosque admin identifier.',
          timestamp: new Date().toISOString(),
          path: '/auth/approve-or-not/mosque-admin',
        });
        return;
      }

      const payload = req.body as Record<string, unknown> | undefined;
      const approvalStatus =
        payload && typeof payload.approvalStatus === 'string'
          ? payload.approvalStatus.trim().toUpperCase()
          : '';

      if (approvalStatus !== 'APPROVED' && approvalStatus !== 'REJECTED') {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'approvalStatus must be APPROVED or REJECTED.',
          timestamp: new Date().toISOString(),
          path: `/auth/approve-or-not/mosque-admin/${userId}`,
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/auth/approve-or-not/mosque-admin/${encodeURIComponent(userId)}`,
          'PUT',
          {
            authorization: authHeader,
            body: {approvalStatus},
          },
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Mosque admin status update timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/auth/approve-or-not/mosque-admin/${userId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: GET /api/users/mosque/:mosqueId
  app.get('/api/users/mosque/:mosqueId', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/users/mosque',
      });
      return;
    }

    const {mosqueId} = req.params;
    if (!isNonEmptyString(mosqueId) || !SAFE_ID_PATTERN.test(mosqueId)) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid mosque identifier.',
        timestamp: new Date().toISOString(),
        path: '/users/mosque',
      });
      return;
    }

    try {
      const result = await forwardToBackend(
        `/users/mosque/${encodeURIComponent(mosqueId)}`,
        'GET',
        {authorization: authHeader},
      );
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Mosque user directory request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: `/users/mosque/${mosqueId}`,
      });
    }
  });

  // Allowlisted proxy route: GET /api/users/general-users?status=PENDING|APPROVED|REJECTED
  app.get('/api/users/general-users', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/users/general-users',
      });
      return;
    }

    const rawStatus =
      typeof req.query.status === 'string'
        ? req.query.status.trim().toUpperCase()
        : 'PENDING';

    if (!ALLOWED_ADMIN_STATUSES.has(rawStatus)) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid status filter. Use PENDING, APPROVED, or REJECTED.',
        timestamp: new Date().toISOString(),
        path: '/users/general-users',
      });
      return;
    }

    try {
      const result = await forwardToBackend(
        `/users/general-users?status=${encodeURIComponent(rawStatus)}`,
        'GET',
        {authorization: authHeader},
      );
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'General user directory request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/users/general-users',
      });
    }
  });

  // Allowlisted proxy route: PUT /api/auth/approve-or-not/general-user/:userId
  app.put(
    '/api/auth/approve-or-not/general-user/:userId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/auth/approve-or-not/general-user',
        });
        return;
      }

      const {userId} = req.params;
      if (!isNonEmptyString(userId) || !SAFE_ID_PATTERN.test(userId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid general user identifier.',
          timestamp: new Date().toISOString(),
          path: '/auth/approve-or-not/general-user',
        });
        return;
      }

      const payload = req.body as Record<string, unknown> | undefined;
      const approvalStatus =
        payload && typeof payload.approvalStatus === 'string'
          ? payload.approvalStatus.trim().toUpperCase()
          : '';

      if (approvalStatus !== 'APPROVED' && approvalStatus !== 'REJECTED') {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'approvalStatus must be APPROVED or REJECTED.',
          timestamp: new Date().toISOString(),
          path: `/auth/approve-or-not/general-user/${userId}`,
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/auth/approve-or-not/general-user/${encodeURIComponent(userId)}`,
          'PUT',
          {
            authorization: authHeader,
            body: {approvalStatus},
          },
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'General user status update timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/auth/approve-or-not/general-user/${userId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: GET /api/mosque/events
  app.get('/api/mosque/events', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/mosque/events',
      });
      return;
    }

    try {
      const result = await forwardToBackend('/mosque/events', 'GET', {
        authorization: authHeader,
      });
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Events request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/mosque/events',
      });
    }
  });

  // Allowlisted proxy route: POST /api/mosque/events/create
  app.post('/api/mosque/events/create', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/mosque/events/create',
      });
      return;
    }

    const payload = req.body as Record<string, unknown> | undefined;
    if (
      !payload ||
      typeof payload !== 'object' ||
      !isNonEmptyString(payload.title) ||
      !isNonEmptyString(payload.description) ||
      !isNonEmptyString(payload.eventDate)
    ) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Event title, description, and event date are required.',
        timestamp: new Date().toISOString(),
        path: '/mosque/events/create',
      });
      return;
    }

    const parsedDate = new Date(payload.eventDate);
    if (Number.isNaN(parsedDate.getTime())) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Event date must be a valid ISO timestamp.',
        timestamp: new Date().toISOString(),
        path: '/mosque/events/create',
      });
      return;
    }

    try {
      const result = await forwardToBackend('/mosque/events/create', 'POST', {
        authorization: authHeader,
        body: {
          title: payload.title.trim(),
          description: payload.description.trim(),
          eventDate: parsedDate.toISOString(),
        },
      });
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Create event request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: '/mosque/events/create',
      });
    }
  });

  // Allowlisted proxy route: PUT /api/mosque/events/close-event/:eventId
  app.put(
    '/api/mosque/events/close-event/:eventId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/close-event',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/close-event',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/mosque/events/close-event/${encodeURIComponent(eventId)}`,
          'PUT',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Close event request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/mosque/events/close-event/${eventId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: PUT /api/mosque/events/active-event/:eventId
  app.put(
    '/api/mosque/events/active-event/:eventId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/active-event',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/active-event',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/mosque/events/active-event/${encodeURIComponent(eventId)}`,
          'PUT',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Activate event request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/mosque/events/active-event/${eventId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: GET /api/mosque/events/:eventId/assigned-users
  app.get(
    '/api/mosque/events/:eventId/assigned-users',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/assigned-users',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/assigned-users',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/mosque/events/${encodeURIComponent(eventId)}/assigned-users`,
          'GET',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Assigned users request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/mosque/events/${eventId}/assigned-users`,
        });
      }
    },
  );

  // Allowlisted proxy route: POST /api/mosque/events/:eventId/assign-users/:userId
  app.post(
    '/api/mosque/events/:eventId/assign-users/:userId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/assign-users',
        });
        return;
      }

      const {eventId, userId} = req.params;
      if (
        !isNonEmptyString(eventId) ||
        !SAFE_ID_PATTERN.test(eventId) ||
        !isNonEmptyString(userId) ||
        !SAFE_ID_PATTERN.test(userId)
      ) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event or user identifier.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/assign-users',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/mosque/events/${encodeURIComponent(eventId)}/assign-users/${encodeURIComponent(userId)}`,
          'POST',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'User assignment request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/mosque/events/${eventId}/assign-users/${userId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: DELETE /api/mosque/events/:eventId/assign-users/:userId
  app.delete(
    '/api/mosque/events/:eventId/assign-users/:userId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/assign-users',
        });
        return;
      }

      const {eventId, userId} = req.params;
      if (
        !isNonEmptyString(eventId) ||
        !SAFE_ID_PATTERN.test(eventId) ||
        !isNonEmptyString(userId) ||
        !SAFE_ID_PATTERN.test(userId)
      ) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event or user identifier.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events/assign-users',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/mosque/events/${encodeURIComponent(eventId)}/assign-users/${encodeURIComponent(userId)}`,
          'DELETE',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Remove assigned user request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/mosque/events/${eventId}/assign-users/${userId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: PUT /api/mosque/events/:eventId
  app.put('/api/mosque/events/:eventId', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/mosque/events',
      });
      return;
    }

    const {eventId} = req.params;
    if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid event identifier.',
        timestamp: new Date().toISOString(),
        path: '/mosque/events',
      });
      return;
    }

    const payload = req.body as Record<string, unknown> | undefined;
    if (
      !payload ||
      typeof payload !== 'object' ||
      !isNonEmptyString(payload.title) ||
      !isNonEmptyString(payload.description)
    ) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Event title and description are required.',
        timestamp: new Date().toISOString(),
        path: `/mosque/events/${eventId}`,
      });
      return;
    }

    try {
      const result = await forwardToBackend(
        `/mosque/events/${encodeURIComponent(eventId)}`,
        'PUT',
        {
          authorization: authHeader,
          body: {
            title: payload.title.trim(),
            description: payload.description.trim(),
          },
        },
      );
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Update event request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: `/mosque/events/${eventId}`,
      });
    }
  });

  // Allowlisted proxy route: DELETE /api/mosque/events/:eventId
  app.delete(
    '/api/mosque/events/:eventId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/mosque/events',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/mosque/events/${encodeURIComponent(eventId)}`,
          'DELETE',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Delete event request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/mosque/events/${eventId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: POST /api/donation/entry/:eventId
  app.post(
    '/api/donation/entry/:eventId',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/donation/entry',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/donation/entry',
        });
        return;
      }

      const payload = req.body as Record<string, unknown> | undefined;
      if (
        !payload ||
        typeof payload !== 'object' ||
        !isNonEmptyString(payload.name) ||
        !isNonEmptyString(payload.address)
      ) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Donor name, address, and total amount are required.',
          timestamp: new Date().toISOString(),
          path: `/donation/entry/${eventId}`,
        });
        return;
      }

      const totalAmount = Number(payload.totalAmount);
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Total amount must be a positive number.',
          timestamp: new Date().toISOString(),
          path: `/donation/entry/${eventId}`,
        });
        return;
      }

      const forwardBody: Record<string, unknown> = {
        name: payload.name.trim(),
        address: payload.address.trim(),
        totalAmount,
      };

      if (payload.paidAmount !== undefined && payload.paidAmount !== null && payload.paidAmount !== '') {
        const paidAmount = Number(payload.paidAmount);
        if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > totalAmount) {
          res.status(400).json({
            statusCode: 400,
            success: false,
            message: 'Paid amount must be between 0 and the total amount.',
            timestamp: new Date().toISOString(),
            path: `/donation/entry/${eventId}`,
          });
          return;
        }
        forwardBody.paidAmount = paidAmount;
      }

      try {
        const result = await forwardToBackend(
          `/donation/entry/${encodeURIComponent(eventId)}`,
          'POST',
          {
            authorization: authHeader,
            body: forwardBody,
          },
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Donation entry request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/donation/entry/${eventId}`,
        });
      }
    },
  );

  // Allowlisted proxy route: GET /api/donation/:eventId/my-entries
  app.get(
    '/api/donation/:eventId/my-entries',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/donation/my-entries',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/donation/my-entries',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/donation/${encodeURIComponent(eventId)}/my-entries`,
          'GET',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Donation entries request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/donation/${eventId}/my-entries`,
        });
      }
    },
  );

  // Allowlisted proxy route: GET /api/donation/:eventId/entries/by-user
  app.get(
    '/api/donation/:eventId/entries/by-user',
    async (req: Request, res: Response) => {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          statusCode: 401,
          success: false,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
          path: '/donation/entries/by-user',
        });
        return;
      }

      const {eventId} = req.params;
      if (!isNonEmptyString(eventId) || !SAFE_ID_PATTERN.test(eventId)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Invalid event identifier.',
          timestamp: new Date().toISOString(),
          path: '/donation/entries/by-user',
        });
        return;
      }

      try {
        const result = await forwardToBackend(
          `/donation/${encodeURIComponent(eventId)}/entries/by-user`,
          'GET',
          {authorization: authHeader},
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        const message =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'Collector donation entries request timed out.'
            : 'Unable to reach the mosque management backend server.';
        res.status(502).json({
          statusCode: 502,
          success: false,
          message,
          timestamp: new Date().toISOString(),
          path: `/donation/${eventId}/entries/by-user`,
        });
      }
    },
  );

  // Allowlisted proxy route: PUT /api/donation/:id
  app.put('/api/donation/:id', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/donation',
      });
      return;
    }

    const {id} = req.params;
    if (!isNonEmptyString(id) || !SAFE_ID_PATTERN.test(id)) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid donation identifier.',
        timestamp: new Date().toISOString(),
        path: '/donation',
      });
      return;
    }

    const payload = req.body as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid donation update payload.',
        timestamp: new Date().toISOString(),
        path: `/donation/${id}`,
      });
      return;
    }

    const forwardBody: Record<string, unknown> = {};

    if (payload.name !== undefined) {
      if (!isNonEmptyString(payload.name)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Donor name cannot be empty.',
          timestamp: new Date().toISOString(),
          path: `/donation/${id}`,
        });
        return;
      }
      forwardBody.name = payload.name.trim();
    }

    if (payload.address !== undefined) {
      if (!isNonEmptyString(payload.address)) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Donor address cannot be empty.',
          timestamp: new Date().toISOString(),
          path: `/donation/${id}`,
        });
        return;
      }
      forwardBody.address = payload.address.trim();
    }

    let parsedTotal: number | undefined;
    if (payload.totalAmount !== undefined) {
      parsedTotal = Number(payload.totalAmount);
      if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message: 'Total amount must be a positive number.',
          timestamp: new Date().toISOString(),
          path: `/donation/${id}`,
        });
        return;
      }
      forwardBody.totalAmount = parsedTotal;
    }

    if (payload.paidAmount !== undefined) {
      const parsedPaid = Number(payload.paidAmount);
      if (
        !Number.isFinite(parsedPaid) ||
        parsedPaid < 0 ||
        (parsedTotal !== undefined && parsedPaid > parsedTotal)
      ) {
        res.status(400).json({
          statusCode: 400,
          success: false,
          message:
            parsedTotal !== undefined
              ? 'Paid amount must be between 0 and the total amount.'
              : 'Paid amount must be a non-negative number.',
          timestamp: new Date().toISOString(),
          path: `/donation/${id}`,
        });
        return;
      }
      forwardBody.paidAmount = parsedPaid;
    }

    if (Object.keys(forwardBody).length === 0) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Provide at least one donation field to update.',
        timestamp: new Date().toISOString(),
        path: `/donation/${id}`,
      });
      return;
    }

    try {
      const result = await forwardToBackend(
        `/donation/${encodeURIComponent(id)}`,
        'PUT',
        {
          authorization: authHeader,
          body: forwardBody,
        },
      );
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Update donation request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: `/donation/${id}`,
      });
    }
  });

  // Allowlisted proxy route: DELETE /api/donation/:id
  app.delete('/api/donation/:id', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        statusCode: 401,
        success: false,
        message: 'Authentication required.',
        timestamp: new Date().toISOString(),
        path: '/donation',
      });
      return;
    }

    const {id} = req.params;
    if (!isNonEmptyString(id) || !SAFE_ID_PATTERN.test(id)) {
      res.status(400).json({
        statusCode: 400,
        success: false,
        message: 'Invalid donation identifier.',
        timestamp: new Date().toISOString(),
        path: '/donation',
      });
      return;
    }

    try {
      const result = await forwardToBackend(
        `/donation/${encodeURIComponent(id)}`,
        'DELETE',
        {authorization: authHeader},
      );
      res.status(result.status).json(result.data);
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Delete donation request timed out.'
          : 'Unable to reach the mosque management backend server.';
      res.status(502).json({
        statusCode: 502,
        success: false,
        message,
        timestamp: new Date().toISOString(),
        path: `/donation/${id}`,
      });
    }
  });

  // Mount Vite middleware in development, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Masjid Amanah server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
