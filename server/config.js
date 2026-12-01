// Centrale configuratie. Alle instellingen komen uit omgevingsvariabelen (.env via Docker Compose).
// Smartschool-variabelen hebben bewust dezelfde namen als in het ICT-paspoort
// (SS_PLATFORM, SS_CLIENT_ID, SS_SECRET, SS_REDIRECT, SUPERADMIN_SSO_IDS, AUTH_SECRET, TRUST_PROXY).
import path from 'node:path';

const env = process.env;

function bool(v, def = false) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'ja', 'on'].includes(String(v).toLowerCase());
}

function list(v) {
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const ssRedirect = env.SS_REDIRECT || '';

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 3000),
  trustProxy: bool(env.TRUST_PROXY, false),

  db: {
    host: env.DB_HOST || 'localhost',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'proefwerken',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'proefwerken',
  },

  authSecret: env.AUTH_SECRET || '',
  sessionHours: Number(env.SESSION_HOURS || 12),
  cookieName: 'pwa_session',
  cookieSecure: env.COOKIE_SECURE !== undefined ? bool(env.COOKIE_SECURE) : ssRedirect.startsWith('https://'),

  smartschool: {
    platform: (env.SS_PLATFORM || '').replace(/^https?:\/\//, '').replace(/\/+$/, ''),
    clientId: env.SS_CLIENT_ID || '',
    secret: env.SS_SECRET || '',
    redirect: ssRedirect,
    // Nieuwe Smartschool-gebruikers automatisch aanmaken als 'leerkracht'.
    autoCreate: bool(env.SSO_AUTO_CREATE, true),
    // Optionele allowlist van Smartschool-basisrollen (kommagescheiden). Leeg = alle personeelsrollen.
    allowedBasisroles: list(env.SSO_ALLOWED_BASISROLES).map((s) => s.toLowerCase()),
  },
  superadminSsoIds: list(env.SUPERADMIN_SSO_IDS),

  // Lokale aanmelding (gebruikersnaam + wachtwoord) — enkel voor test-/noodaccounts.
  localLogin: bool(env.LOCAL_LOGIN, false),

  dataDir: path.resolve(env.DATA_DIR || './data/files'),
  maxUploadMb: Number(env.MAX_UPLOAD_MB || 50),
  maxFilesPerUpload: Number(env.MAX_FILES_PER_UPLOAD || 10),

  seedDemo: bool(env.SEED_DEMO, false),
  staticDir: path.resolve(env.STATIC_DIR || './dist'),
};

export function smartschoolConfigured() {
  const s = config.smartschool;
  return Boolean(s.platform && s.clientId && s.secret && s.redirect);
}

export function assertConfig() {
  const problems = [];
  if (!config.authSecret || config.authSecret.length < 32) {
    problems.push('AUTH_SECRET ontbreekt of is korter dan 32 tekens.');
  }
  if (/^(change|verander|voorbeeld|example)/i.test(config.authSecret)) {
    problems.push('AUTH_SECRET bevat nog een voorbeeldwaarde.');
  }
  if (!smartschoolConfigured() && !config.localLogin) {
    problems.push('Geen aanmeldmethode: vul de SS_*-variabelen in of zet LOCAL_LOGIN=1.');
  }
  return problems;
}
