/**
 * Focused API checks for the SA site-isolation rules.
 *
 * Hermetic: lib/db, lib/userService, lib/email, lib/altcha and lib/rateLimit
 * are replaced via require.cache before the real auth routes load. No AWS,
 * Resend or Google request is made.
 *
 * Run: npx tsx scripts/_site_isolation_auth_test.ts
 */
import path from 'path';
import Module from 'module';

const root = path.resolve(__dirname, '..');
const resolve = (rel: string) => require.resolve(path.join(root, rel));

function stubModule(rel: string, exports: Record<string, unknown>) {
  const resolved = resolve(rel);
  const m = new (Module as any)(resolved);
  m.filename = resolved;
  m.loaded = true;
  m.exports = exports;
  require.cache[resolved] = m;
}

const USERS: Record<string, any> = {};
const SESSIONS: Record<string, any> = {};
const SETTINGS: Record<string, any> = {};
const TABLES = {
  USERS: 'users',
  SESSIONS: 'sessions',
  SETTINGS: 'settings',
  PROJECTS: 'projects',
  AGENCIES: 'agencies',
  CREDIT_TRANSACTIONS: 'credit_transactions',
  AGENCY_MEMBERS: 'agency_members',
  CREDIT_EXPIRIES: 'credit_expiries',
};

function tableMap(table: string): Record<string, any> | null {
  if (table === TABLES.USERS) return USERS;
  if (table === TABLES.SESSIONS) return SESSIONS;
  if (table === TABLES.SETTINGS) return SETTINGS;
  return null;
}

stubModule('lib/db', {
  TABLES,
  getItem: async (table: string, key: any) => tableMap(table)?.[key.id] || null,
  putItem: async (table: string, item: any) => {
    const map = tableMap(table);
    if (map) map[item.id] = { ...item };
  },
  updateItem: async (table: string, key: any, updates: any) => {
    const map = tableMap(table);
    if (!map) return;
    const current = map[key.id] || { ...key };
    for (const [k, v] of Object.entries(updates || {})) {
      if (v === undefined) delete current[k];
      else current[k] = v;
    }
    map[key.id] = current;
  },
  deleteItem: async (table: string, key: any) => {
    const map = tableMap(table);
    if (map) delete map[key.id];
  },
  scanItems: async (table: string, opts: any = {}) => {
    const rows = Object.values(tableMap(table) || {});
    const filter = opts?.filter;
    if (!filter) return rows;
    if (filter.expression === 'email = :email') {
      const email = String(filter.values?.[':email'] || '').toLowerCase();
      return rows.filter((r: any) => String(r.email || '').toLowerCase() === email);
    }
    if (filter.expression === '#t = :t AND userId = :u') {
      const type = filter.values?.[':t'];
      const userId = filter.values?.[':u'];
      return rows.filter((r: any) => r.type === type && r.userId === userId);
    }
    return rows;
  },
  queryItems: async () => [],
  queryIndex: async () => [],
  putItemIfNotExists: async (table: string, item: any) => {
    const map = tableMap(table);
    if (!map || map[item.id]) return false;
    map[item.id] = { ...item };
    return true;
  },
  docClient: { send: async () => ({}) },
});

stubModule('lib/db-helpers', {
  deleteItem: async (table: string, key: any) => {
    const map = tableMap(table);
    if (map) delete map[key.id];
  },
});

stubModule('lib/userService', {
  getUser: async (id: string) => USERS[id] || null,
  getUserByEmail: async (email: string) => {
    const normalized = String(email || '').toLowerCase();
    return Object.values(USERS).find((u: any) => String(u.email || '').toLowerCase() === normalized) || null;
  },
  updateUser: async (id: string, updates: any) => {
    const user = USERS[id];
    if (!user) return null;
    for (const [k, v] of Object.entries(updates || {})) {
      if (v === undefined) delete user[k];
      else user[k] = v;
    }
    return user;
  },
  deleteUser: async (id: string) => {
    const existed = !!USERS[id];
    delete USERS[id];
    return existed;
  },
  getOrCreateUserByEmail: async (input: any) => {
    const email = String(input.email || '').toLowerCase();
    const existing = Object.values(USERS).find((u: any) => String(u.email || '').toLowerCase() === email);
    if (existing) return { user: existing, created: false };
    const user = { ...input, email, id: `usr_test_${Date.now()}` };
    USERS[user.id] = user;
    return { user, created: true };
  },
  addCredits: async (userId: string, amount: number) => {
    if (USERS[userId]) USERS[userId].credits = (USERS[userId].credits || 0) + amount;
    return { success: true, newBalance: USERS[userId]?.credits || 0 };
  },
  creditTtlIso: () => new Date(Date.now() + 365 * 86400000).toISOString(),
});

const sentEmails: any[] = [];
stubModule('lib/email', {
  sendEmail: async (input: any) => {
    sentEmails.push(input);
    return { ok: true, id: 'test-email' };
  },
  confirmEmailTemplate: () => ({ subject: 'confirm', html: '<p>confirm</p>', text: 'confirm' }),
  resetPasswordTemplate: () => ({ subject: 'reset', html: '<p>reset</p>', text: 'reset' }),
  accountExistsTemplate: () => ({ subject: 'exists', html: '<p>exists</p>', text: 'exists' }),
});

stubModule('lib/altcha', {
  issueAltchaChallenge: () => ({ challenge: 'test' }),
  verifyAltchaPayload: async () => true,
});

stubModule('lib/rateLimit', {
  consumeRateLimit: async () => ({ allowed: true, remaining: 99, retryAfterSec: 0 }),
});

stubModule('lib/cronRuns', { recordCronRun: async () => ({}) });
stubModule('lib/s3Urls', {
  rawS3Url: (url: any) => url,
  signS3Url: async (url: any) => url,
  toEdgeUrl: (url: any) => url,
});
stubModule('lib/mediaAudit', {
  auditApiResponses: async () => [],
  auditStoredRows: async () => [],
});

const authRoutes = require(resolve('lib/userRoutes/auth')).authRoutes;
const auth = require(resolve('lib/auth'));

function fakeRes() {
  const state: { status: number; body: any; headers: Record<string, string> } = { status: 0, body: undefined, headers: {} };
  const res: any = {
    status(n: number) { state.status = n; return res; },
    json(o: any) { state.body = o; return res; },
    send(o: any) { state.body = o; return res; },
    redirect(n: number, location?: string) { state.status = n; if (location) state.headers.location = location; return res; },
    setHeader(k: string, v: any) { state.headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v); return res; },
    getHeader(k: string) { return state.headers[k.toLowerCase()]; },
  };
  return { res, state };
}

async function call(action: string, opts: {
  method?: string;
  body?: any;
  query?: any;
  headers?: Record<string, string>;
} = {}) {
  const req: any = {
    method: opts.method || 'POST',
    query: { action, ...(opts.query || {}) },
    body: opts.body || {},
    headers: {
      'x-forwarded-host': 'www.propreel.co.za',
      'x-forwarded-proto': 'https',
      ...(opts.headers || {}),
    },
    socket: { remoteAddress: '127.0.0.1' },
  };
  const { res, state } = fakeRes();
  await authRoutes(req, res, action);
  return state;
}

let pass = 0, fail = 0;
function check(name: string, cond: boolean, detail?: any) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`); }
}

async function main() {
  const intlHash = await auth.hashPassword('IntlPass123!');
  const saHash = await auth.hashPassword('SaPass123!');

  USERS['usr_intl'] = {
    id: 'usr_intl',
    email: 'intl@example.test',
    fullName: 'Intl Tester',
    role: 'AGENT',
    signupSite: 'INTL',
    phone: '+27 821234567',
    emailVerified: true,
    passwordHash: intlHash,
    credits: 5,
    twoFactorPendingToken: 'pending-2fa-token-1234567890',
    twoFactorPendingExpires: new Date(Date.now() + 300000).toISOString(),
    twoFactorSecret: 'TEST2FASECRET',
    createdAt: new Date().toISOString(),
  };
  USERS['usr_sa'] = {
    id: 'usr_sa',
    email: 'sa@example.test',
    fullName: 'SA Tester',
    role: 'AGENT',
    signupSite: 'ZA',
    phone: '+27 821234568',
    emailVerified: true,
    passwordHash: saHash,
    credits: 5,
    createdAt: new Date().toISOString(),
  };

  console.log('SA signup phone checks');
  let r = await call('auth_register', {
    body: { email: 'new-no-phone@example.test', password: 'TestPass123!', fullName: 'No Phone' },
  });
  check('missing phone → 400 SA_PHONE_REQUIRED', r.status === 400 && r.body?.code === 'SA_PHONE_REQUIRED', { status: r.status, body: r.body });

  r = await call('auth_register', {
    body: { email: 'new-us-phone@example.test', password: 'TestPass123!', fullName: 'US Phone', phone: '+1 415 555 0100' },
  });
  check('non-SA phone → 400 SA_PHONE_REQUIRED', r.status === 400 && r.body?.code === 'SA_PHONE_REQUIRED', { status: r.status, body: r.body });

  console.log('International login and session checks');
  r = await call('auth_login', { body: { email: 'intl@example.test', password: 'IntlPass123!' } });
  check('international login → 403 ACCOUNT_NOT_ALLOWED', r.status === 403 && r.body?.code === 'ACCOUNT_NOT_ALLOWED', { status: r.status, body: r.body });
  check('international login sets no session cookie', !r.headers['set-cookie'], r.headers['set-cookie']);

  const intlSessionToken = 'tok_intl_session_1234567890abcdef';
  SESSIONS[intlSessionToken] = {
    id: intlSessionToken,
    userId: 'usr_intl',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    createdAt: new Date().toISOString(),
  };
  r = await call('auth_session', {
    method: 'GET',
    headers: { cookie: `__Host-propreel_session=${intlSessionToken}` },
  });
  check('international session resolves to null on SA', r.status === 200 && r.body?.user === null, { status: r.status, body: r.body });

  r = await call('auth_2fa_setup', {
    headers: { cookie: `__Host-propreel_session=${intlSessionToken}` },
  });
  check('international session cannot start 2FA on SA', r.status === 401, { status: r.status, body: r.body });

  console.log('Google signup phone checks');
  const oldClientId = process.env.GOOGLE_CLIENT_ID;
  const oldClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  const oldFetch = global.fetch;
  global.fetch = (async (url: any) => {
    if (String(url).includes('oauth2.googleapis.com/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'test-token' }) };
    }
    if (String(url).includes('openidconnect.googleapis.com')) {
      return { ok: true, status: 200, json: async () => ({ email: 'new-google@example.test', email_verified: true, name: 'New Google' }) };
    }
    return { ok: false, status: 500, json: async () => ({}) };
  }) as any;
  try {
    r = await call('auth_google_callback', {
      method: 'GET',
      query: { code: 'test-code', state: 'nonce123:/dashboard' },
      headers: { cookie: 'propreel_oauth_state=nonce123' },
    });
    check('Google signup without phone → 400 phone required', r.status === 400 && String(r.body).includes('South African phone number required'), { status: r.status, body: r.body });

    r = await call('auth_google_callback', {
      method: 'GET',
      query: { code: 'test-code', state: 'nonce123:/dashboard' },
      headers: { cookie: 'propreel_oauth_state=nonce123; propreel_oauth_phone=%2B1%20415%20555%200100' },
    });
    check('Google signup with non-SA phone → 400 phone required', r.status === 400 && String(r.body).includes('South African phone number required'), { status: r.status, body: r.body });
  } finally {
    global.fetch = oldFetch;
    if (oldClientId === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = oldClientId;
    if (oldClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET; else process.env.GOOGLE_CLIENT_SECRET = oldClientSecret;
  }

  console.log('Password reset checks');
  const emailsBefore = sentEmails.length;
  r = await call('auth_forgot', { body: { email: 'intl@example.test' } });
  const forgotCreatedReset = Object.values(SETTINGS).some((s: any) => s.type === 'password_reset' && s.userId === 'usr_intl');
  check('forgot for international account returns generic 200', r.status === 200 && r.body?.success === true, { status: r.status, body: r.body });
  check('forgot for international account sends no email and creates no reset token', sentEmails.length === emailsBefore && !forgotCreatedReset, { emails: sentEmails.length - emailsBefore, forgotCreatedReset });

  const resetToken = 'reset_token_intl_1234567890abcdef';
  SETTINGS[`pwreset_${resetToken}`] = {
    id: `pwreset_${resetToken}`,
    type: 'password_reset',
    userId: 'usr_intl',
    email: 'intl@example.test',
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const oldHash = USERS['usr_intl'].passwordHash;
  r = await call('auth_reset', {
    body: { token: resetToken, password: 'NewIntlPass123!' },
  });
  check('reset with international token → 403 ACCOUNT_NOT_ALLOWED', r.status === 403 && r.body?.code === 'ACCOUNT_NOT_ALLOWED', { status: r.status, body: r.body });
  check('blocked reset does not change the password', USERS['usr_intl'].passwordHash === oldHash, 'password changed');

  console.log('2FA checks');
  r = await call('auth_2fa_verify', {
    body: { email: 'intl@example.test', token: 'pending-2fa-token-1234567890', code: '000000' },
  });
  check('international 2FA verify → 403 ACCOUNT_NOT_ALLOWED', r.status === 403 && r.body?.code === 'ACCOUNT_NOT_ALLOWED', { status: r.status, body: r.body });
  check('blocked 2FA verify sets no session cookie', !r.headers['set-cookie'], r.headers['set-cookie']);

  console.log('SA control checks');
  r = await call('auth_login', { body: { email: 'sa@example.test', password: 'SaPass123!' } });
  check('SA login succeeds', r.status === 200 && r.body?.success === true && !!r.headers['set-cookie'], { status: r.status, body: r.body });

  console.log('Legacy fallback checks');
  const legacyCases: Array<{ name: string; user: any; allow: boolean }> = [
    {
      name: 'legacy pre-launch SA account',
      user: { signupSite: undefined, phone: '+27 821234569', createdAt: '2026-12-01T00:00:00.000Z' },
      allow: true,
    },
    {
      name: 'legacy post-launch SA account with ZAR invoice',
      user: { signupSite: undefined, phone: '+27 821234569', createdAt: new Date().toISOString(), invoices: [{ amountZar: 589 }] },
      allow: true,
    },
    {
      name: 'legacy post-launch account with no SA evidence',
      user: { signupSite: undefined, phone: '+27 821234569', createdAt: new Date().toISOString() },
      allow: false,
    },
    {
      name: 'legacy account with non-SA phone',
      user: { signupSite: undefined, phone: '+1 415 555 0100', createdAt: '2026-12-01T00:00:00.000Z' },
      allow: false,
    },
  ];
  const siteAccess = require(resolve('lib/siteAccess'));
  for (const c of legacyCases) {
    check(`${c.name} → ${c.allow ? 'allowed' : 'blocked'}`, siteAccess.isSaAccountAllowed(c.user) === c.allow);
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail > 0) process.exit(1);
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
