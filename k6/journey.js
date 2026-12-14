/*
 * CPHIA volunteer registration: one human-like journey per iteration.
 *
 *   landing  GET  /
 *   open     GET  /api/registration-open
 *            think THINK_MIN..THINK_MAX seconds (reading + filling the form)
 *   intent   POST /api/register/upload-intent   (per photo slot)
 *   upload   PUT  <signedUrl on Supabase Storage> (per photo slot, like app/lib/storage/direct-upload.ts)
 *   register POST /api/register                  (multipart, photo paths instead of files)
 *            short think
 *   status   POST /api/status                    (like app/status/page.tsx)
 *
 * SAFETY: this script writes real rows and storage objects. Only ever run it
 * against a local build wired to the throwaway Supabase project cphia-loadtest
 * (ref wfdpsyobcyjekgfgunxw). BASE_URL must be localhost or the temporary
 * cphia-loadtest.vercel.app deployment, and the run aborts if
 * a signed upload URL points anywhere other than ALLOWED_STORAGE below. Never
 * point it at production or the real Supabase project.
 *
 * Run (from the repo root):
 *   SCENARIO=smoke BASE_URL=http://localhost:3371 k6 run k6/journey.js
 *     1 VU, 1 iteration, no think time.
 *   SCENARIO=ramp PEAK=2 HOLD=5m BASE_URL=http://localhost:3371 k6 run k6/journey.js
 *     Registration-opening surge: arrivals/s ramp 0 -> PEAK over 1m, hold HOLD, ramp down over 1m.
 *   SCENARIO=soak RATE=0.5 DURATION=10m BASE_URL=http://localhost:3371 k6 run k6/journey.js
 *     Steady arrivals for DURATION.
 *   THINK_MIN / THINK_MAX (seconds, default 5 / 20, smoke 0 / 0) shorten or stretch the form-filling pause.
 *
 * Test data: first name LOADTEST, FAN 9999..., phones +25199xxxxxxx, emails @loadtest.invalid.
 */
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { sha256 } from 'k6/crypto';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3371').replace(/\/$/, '');
const ALLOWED_STORAGE = 'https://wfdpsyobcyjekgfgunxw.supabase.co/';
const SCENARIO = __ENV.SCENARIO || 'smoke';

if (!/^(http:\/\/(localhost|127\.0\.0\.1)(:\d+)?|https:\/\/cphia-loadtest\.vercel\.app)$/.test(BASE_URL)) {
  throw new Error(`BASE_URL must be a local build wired to cphia-loadtest, got ${BASE_URL}`);
}

const isSmoke = SCENARIO === 'smoke';
const THINK_MIN = Number(__ENV.THINK_MIN ?? (isSmoke ? 0 : 5));
const THINK_MAX = Number(__ENV.THINK_MAX ?? (isSmoke ? 0 : 20));
const PEAK = Number(__ENV.PEAK || 2);
const RATE = Number(__ENV.RATE || 0.5);
// Rough seconds per journey: think + short status think + request time.
const JOURNEY_SECONDS = THINK_MAX + 3 + 10;

function arrivalRate(perSecond) {
  // Arrival-rate executors need integer rates; express fractional rates per minute.
  return { rate: Math.round(perSecond * 60), timeUnit: '1m' };
}

const SCENARIOS = {
  smoke: {
    executor: 'shared-iterations',
    vus: 1,
    iterations: 1,
    maxDuration: '2m',
  },
  ramp: {
    executor: 'ramping-arrival-rate',
    startRate: 0,
    timeUnit: '1m',
    preAllocatedVUs: Math.ceil(PEAK * JOURNEY_SECONDS),
    maxVUs: Math.ceil(PEAK * JOURNEY_SECONDS * 2),
    stages: [
      { target: arrivalRate(PEAK).rate, duration: '1m' },
      { target: arrivalRate(PEAK).rate, duration: __ENV.HOLD || '5m' },
      { target: 0, duration: '1m' },
    ],
  },
  soak: {
    executor: 'constant-arrival-rate',
    ...arrivalRate(RATE),
    duration: __ENV.DURATION || '10m',
    preAllocatedVUs: Math.ceil(RATE * JOURNEY_SECONDS),
    maxVUs: Math.ceil(RATE * JOURNEY_SECONDS * 2),
  },
};

if (!SCENARIOS[SCENARIO]) {
  throw new Error(`Unknown SCENARIO "${SCENARIO}". Use smoke, ramp or soak.`);
}

const STEPS = ['landing', 'open', 'intent', 'upload', 'register', 'status'];

export const options = {
  scenarios: { [SCENARIO]: SCENARIOS[SCENARIO] },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{step:register}': ['p(95)<1500'],
    // Always-true thresholds so each step's latency gets its own summary line.
    ...Object.fromEntries(
      STEPS.filter((step) => step !== 'register').map((step) => [`http_req_duration{step:${step}}`, ['max>=0']]),
    ),
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'max'],
};

const registrationsOk = new Counter('registrations_ok');
const registrationErrors = new Counter('registration_errors');

const PHOTO = open('./fixtures/volunteer.jpg', 'b');
// Required: photo + FAN front. FAN back is optional server-side but the form asks for it, so most people add it.
const SLOTS = ['photo', 'fanPhoto', 'fanPhotoBack'];

const SECTORS = ['Health', 'Tourism', 'Culture and Sport', 'MoFA', 'UNICEF', 'Ethiopian Youth Council', 'Serve Global', 'U-Report', 'Transport', 'Other'];
const HEALTH_SUBSECTORS = ['Public Health', 'Food Safety', 'Pre-facility', 'Facility'];
const EDUCATION_LEVELS = ['Certificate', 'Diploma', "Bachelor's", "Master's", 'PhD', 'Other'];
const BANKS = ['Commercial Bank of Ethiopia', 'Awash Bank', 'Bank of Abyssinia', 'Dashen Bank', 'Cooperative Bank of Oromia'];
const REGIONS = [['Addis Ababa', 'Addis Ababa'], ['Oromia', 'Adama'], ['Amhara', 'Bahir Dar'], ['Sidama', 'Hawassa'], ['Dire Dawa', 'Dire Dawa']];
const PROFESSIONS = ['Public Health Officer', 'Nurse', 'Pharmacist', 'Laboratory Scientist', 'Student', 'Event Management', 'Logistics Officer'];
const RELATIONSHIPS = ['Mother', 'Father', 'Sister', 'Brother', 'Spouse', 'Friend'];
const ETHIOPIAN_LANGUAGES = ['Amharic', 'Afaan Oromo', 'Tigrigna', 'Somali', 'Afar', 'Sidama', 'Wolaytta', 'Gurage', 'Hadiyya', 'Gamo', 'Kembata'];
const UN_LANGUAGES = ['Arabic', 'Chinese', 'English', 'French', 'Russian', 'Spanish', 'Kiswahili', 'Portuguese', 'Hausa'];
const PROFICIENCIES = ['Basic', 'Conversational', 'Fluent', 'Native'];
const UI_LANGUAGES = ['en', 'en', 'en', 'am', 'om', 'ti'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const think = (min, max) => sleep(min + Math.random() * Math.max(0, max - min));
const pad = (value, width) => String(value).padStart(width, '0').slice(-width);

export function setup() {
  // Per-run seeds so FAN and phone stay unique across iterations and (very likely) across runs.
  return {
    fanSeed: randInt(0, 999999),
    phoneSeed: randInt(0, 9999999),
  };
}

// Same rows the form renders: every UN + Ethiopian language, a few selected.
function languages() {
  const primary = pick(['Amharic', 'Amharic', 'Afaan Oromo', 'Tigrigna']);
  const extraUn = pick(['English', 'English', 'French', 'Arabic']);
  return [
    ...UN_LANGUAGES.map((language) => ({
      id: crypto.randomUUID(),
      group: 'un',
      language,
      selected: language === extraUn,
      proficiency: language === extraUn ? pick(PROFICIENCIES.slice(0, 3)) : 'Basic',
    })),
    ...ETHIOPIAN_LANGUAGES.map((language) => ({
      id: crypto.randomUUID(),
      group: 'ethiopian',
      language,
      selected: language === primary,
      proficiency: language === primary ? 'Native' : 'Basic',
    })),
  ];
}

function multipart(fields) {
  const boundary = `----k6FormBoundary${crypto.randomUUID().replace(/-/g, '')}`;
  const parts = Object.entries(fields).map(
    ([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
  );
  return {
    body: `${parts.join('')}--${boundary}--\r\n`,
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

function parseJson(res) {
  try {
    return res.json();
  } catch {
    return null;
  }
}

export default function (seed) {
  const vu = exec.vu.idInTest;
  const iter = exec.scenario.iterationInTest;
  const rand = Math.random().toString(36).slice(2, 8);

  const landing = http.get(`${BASE_URL}/`, { tags: { step: 'landing' } });
  check(landing, { 'landing 200': (r) => r.status === 200 }, { step: 'landing' });

  const openRes = http.get(`${BASE_URL}/api/registration-open`, { tags: { step: 'open' } });
  const openBody = parseJson(openRes);
  check(openRes, {
    'open 200': (r) => r.status === 200,
    'registration is open': () => openBody?.open === true,
  }, { step: 'open' });
  if (!openBody?.open) {
    registrationErrors.add(1, { code: 'REGISTRATION_CLOSED' });
    return;
  }

  think(THINK_MIN, THINK_MAX);

  const idempotencyKey = crypto.randomUUID();
  const phone = `+25199${pad(seed.phoneSeed + iter, 7)}`;
  const fan = `9999${pad(seed.fanSeed, 6)}${pad(iter, 6)}`;
  const email = `lt-${vu}-${iter}-${rand}@loadtest.invalid`;

  const paths = {};
  for (const slot of SLOTS) {
    const intentRes = http.post(
      `${BASE_URL}/api/register/upload-intent`,
      JSON.stringify({ slot, mime: 'image/jpeg', size: PHOTO.byteLength, objectPrefix: idempotencyKey, allowPdf: false }),
      { headers: { 'Content-Type': 'application/json' }, tags: { step: 'intent', slot } },
    );
    const intent = parseJson(intentRes);
    const intentOk = check(intentRes, {
      'intent 200': (r) => r.status === 200,
      'intent has signedUrl, path, token': () => Boolean(intent?.signedUrl && intent?.path && intent?.token),
    }, { step: 'intent' });
    if (!intentOk) {
      registrationErrors.add(1, { code: `INTENT_${intent?.error || intentRes.status}` });
      return;
    }
    if (!intent.signedUrl.startsWith(ALLOWED_STORAGE)) {
      exec.test.abort(`Signed URL is not on the cphia-loadtest project: ${intent.signedUrl.split('?')[0]}`);
    }

    const putRes = http.put(intent.signedUrl, PHOTO, {
      headers: { 'Content-Type': intent.mime || 'image/jpeg', 'x-upsert': 'true' },
      tags: { step: 'upload', slot, name: 'storage-signed-upload' },
    });
    if (!check(putRes, { 'upload 2xx': (r) => r.status >= 200 && r.status < 300 }, { step: 'upload' })) {
      registrationErrors.add(1, { code: `UPLOAD_${putRes.status}` });
      return;
    }
    paths[slot] = intent.path;
  }

  const sector = pick(SECTORS);
  const [region, city] = pick(REGIONS);
  const lastName = `Volunteer${vu}x${iter}`;
  const form = multipart({
    cohort: openBody.defaultCohort || '',
    agree: 'true',
    firstName: 'LOADTEST',
    middleName: pick(['', 'Test']),
    lastName,
    fullNameAmharic: `LOADTEST ${lastName}`,
    sex: pick(['Male', 'Female']),
    age: String(randInt(19, 45)),
    nationality: 'Ethiopian',
    fanNumber: fan,
    secondIdType: '',
    secondIdNumber: '',
    phone,
    secondaryPhone: '',
    phoneIsWhatsApp: 'true',
    whatsappNumber: '',
    whatsappNo: 'false',
    email,
    confirmEmail: email,
    residenceRegion: region,
    residenceCity: city,
    residenceDetail: `Woreda ${randInt(1, 14)}, house ${randInt(100, 999)}`,
    profession: pick(PROFESSIONS),
    educationLevel: pick(EDUCATION_LEVELS),
    emergencyName: `LOADTEST Contact ${vu}x${iter}`,
    emergencyPhone: `+25198${pad(randInt(0, 9999999), 7)}`,
    emergencyRelationship: pick(RELATIONSHIPS),
    sector,
    healthSubsectors: JSON.stringify(sector === 'Health' ? [pick(HEALTH_SUBSECTORS)] : []),
    bankName: pick(BANKS),
    bankAccountName: `LOADTEST ${lastName}`,
    bankAccountNumber: `1000${pad(randInt(0, 99999999), 9)}`,
    bankAccountOtherOwner: 'false',
    ureportRegistered: 'false',
    languages: JSON.stringify(languages()),
    uiLanguage: pick(UI_LANGUAGES),
    idempotencyKey,
    // page.tsx: deviceTokenHash = sha256 hex of the idempotency key.
    deviceTokenHash: sha256(idempotencyKey, 'hex'),
    photoPath: paths.photo,
    fanPhotoPath: paths.fanPhoto,
    fanPhotoBackPath: paths.fanPhotoBack,
  });

  const regRes = http.post(`${BASE_URL}/api/register`, form.body, {
    headers: { 'Content-Type': form.contentType },
    tags: { step: 'register' },
  });
  const reg = parseJson(regRes);
  const registered = check(regRes, {
    'register 201': (r) => r.status === 201,
    'register returned an ID': () => /^CPHIA-26-\d{6}$/.test(reg?.registrationId || ''),
  }, { step: 'register' });
  if (!registered) {
    registrationErrors.add(1, { code: reg?.error || String(regRes.status) });
    if (isSmoke) console.error(`register ${regRes.status}: ${regRes.body}`);
    return;
  }
  registrationsOk.add(1);

  think(Math.min(THINK_MIN, 1), Math.min(THINK_MAX, 3));

  const statusRes = http.post(
    `${BASE_URL}/api/status`,
    JSON.stringify({ registrationId: reg.registrationId, phone }),
    { headers: { 'Content-Type': 'application/json' }, tags: { step: 'status' } },
  );
  const status = parseJson(statusRes);
  check(statusRes, {
    'status 200': (r) => r.status === 200,
    'status found my registration': () => status?.ok === true && Boolean(status?.result),
  }, { step: 'status' });
}
