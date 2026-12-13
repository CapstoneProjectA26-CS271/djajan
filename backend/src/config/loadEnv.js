import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const NODE_ENVS = ['development', 'test', 'production'];
// HS256 key: 32 bytes is the floor; shorter secrets can be brute-forced from one leaked token.
const MIN_JWT_SECRET_LENGTH = 32;

// Each check pushes its problems into `errors` so one run reports every missing variable.
function readDatabaseVars(source, errors) {
  const nodeEnv = source.NODE_ENV || 'development';
  if (!NODE_ENVS.includes(nodeEnv)) {
    errors.push(`NODE_ENV harus salah satu dari: ${NODE_ENVS.join(', ')}`);
  }

  const databaseUrl = source.DATABASE_URL;
  if (!databaseUrl) {
    errors.push('DATABASE_URL wajib diisi');
  } else if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL harus diawali postgres:// atau postgresql://');
  }

  return { NODE_ENV: nodeEnv, DATABASE_URL: databaseUrl };
}

function readServerVars(source, errors) {
  const port = source.PORT ? Number(source.PORT) : 3000;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT harus bilangan bulat 1–65535');
  }

  // Comma-separated so staging can serve both the Vercel preview and FS-2's localhost.
  const frontendOrigins = [];
  const frontendValues = (source.FRONTEND_URL ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (frontendValues.length === 0) {
    errors.push('FRONTEND_URL wajib diisi');
  }
  for (const value of frontendValues) {
    try {
      // CORS compares against the bare origin, so drop any path or trailing slash.
      frontendOrigins.push(new URL(value).origin);
    } catch {
      errors.push(`FRONTEND_URL berisi URL tidak valid ("${value}"), contoh http://localhost:5173`);
    }
  }

  const jwtSecret = source.JWT_SECRET;
  if (!jwtSecret) {
    errors.push('JWT_SECRET wajib diisi');
  } else if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    errors.push(`JWT_SECRET minimal ${MIN_JWT_SECRET_LENGTH} karakter`);
  }

  // Base of the links in captions (utm_url). Defaults to the first FRONTEND_URL, which is the public catalog.
  let publicSiteUrl = frontendOrigins[0] ?? null;
  const publicSiteValue = source.PUBLIC_SITE_URL?.trim();
  if (publicSiteValue) {
    try {
      publicSiteUrl = new URL(publicSiteValue).origin;
    } catch {
      errors.push(`PUBLIC_SITE_URL tidak valid ("${publicSiteValue}"), contoh https://djajan.vercel.app`);
    }
  }

  return {
    PORT: port,
    FRONTEND_ORIGINS: Object.freeze(frontendOrigins),
    JWT_SECRET: jwtSecret,
    PUBLIC_SITE_URL: publicSiteUrl,
    // Optional everywhere: without it POST /api/admin/forecast/refresh answers 503.
    GITHUB_DISPATCH_TOKEN: source.GITHUB_DISPATCH_TOKEN?.trim() || null,
  };
}

const DEFAULT_STORAGE_BUCKET = 'menu-images';

/**
 * Supabase Storage for menu photos. Returns null when not configured, which only development and
 * test allow: there the upload endpoint answers 503 so FS-2/AI/DS can run the backend without keys.
 */
function readStorageVars(source, errors, { required }) {
  const url = source.SUPABASE_URL?.trim();
  const serviceKey = source.SUPABASE_SERVICE_KEY?.trim();
  const bucket = source.SUPABASE_STORAGE_BUCKET?.trim() || DEFAULT_STORAGE_BUCKET;

  if (!url && !serviceKey && !required) {
    return null;
  }
  if (!url) {
    errors.push('SUPABASE_URL wajib diisi (contoh https://<project-ref>.supabase.co)');
  } else if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) {
    errors.push('SUPABASE_URL harus berbentuk https://<project-ref>.supabase.co');
  }
  if (!serviceKey) {
    errors.push('SUPABASE_SERVICE_KEY wajib diisi (secret key dari Supabase → Project Settings → API Keys)');
  }
  if (!/^[a-z0-9-]{3,63}$/.test(bucket)) {
    errors.push('SUPABASE_STORAGE_BUCKET hanya boleh huruf kecil, angka, dan tanda minus');
  }
  return { url: url?.replace(/\/$/, ''), serviceKey, bucket };
}

function throwIfInvalid(errors) {
  if (errors.length > 0) {
    throw new Error(
      `Konfigurasi environment tidak valid:\n- ${errors.join('\n- ')}\n` +
        'Salin backend/.env.example menjadi backend/.env lalu lengkapi nilainya.',
    );
  }
}

/** What the DB scripts (migrate, seed) need: no server-only secrets. */
export function loadDatabaseEnv(source) {
  const errors = [];
  const vars = readDatabaseVars(source, errors);
  throwIfInvalid(errors);
  return Object.freeze(vars);
}

/** Everything the HTTP server needs, database included. Storage is mandatory only in production. */
export function loadServerEnv(source) {
  const errors = [];
  const vars = { ...readDatabaseVars(source, errors), ...readServerVars(source, errors) };
  const storage = readStorageVars(source, errors, { required: vars.NODE_ENV === 'production' });
  throwIfInvalid(errors);
  return Object.freeze({ ...vars, STORAGE: storage && Object.freeze(storage) });
}

/** For scripts/setup-storage.js: storage settings only, always required. */
export function loadStorageEnv(source) {
  const errors = [];
  const storage = readStorageVars(source, errors, { required: true });
  throwIfInvalid(errors);
  return Object.freeze(storage);
}

/**
 * LLM providers for the caption pipeline. All optional: a provider without a key or a model is skipped and the
 * pipeline falls back to templates. The model name comes only from GEMINI_MODEL / GROQ_MODEL, never a default in
 * code. Never throws, so the caller can read it on every request.
 */
// AI settings never stop the server (captions fall back to templates), so an unusable value keeps the default.
function visionTimeoutMs(raw) {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 5_000 && value <= 120_000 ? value : 30_000;
}

export function loadAiEnv(source) {
  return Object.freeze({
    geminiApiKey: source.GEMINI_API_KEY?.trim() || null,
    geminiModel: source.GEMINI_MODEL?.trim() || null,
    geminiThinkingLevel: source.GEMINI_THINKING_LEVEL?.trim().toLowerCase() || 'low',
    geminiVisionTimeoutMs: visionTimeoutMs(source.GEMINI_VISION_TIMEOUT_MS),
    groqApiKey: source.GROQ_API_KEY?.trim() || null,
    groqModel: source.GROQ_MODEL?.trim() || null,
  });
}

/** Fails fast at boot: prints the problems without a stack trace and exits. */
export function loadOrExit(loader, source = process.env) {
  try {
    return loader(source);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
