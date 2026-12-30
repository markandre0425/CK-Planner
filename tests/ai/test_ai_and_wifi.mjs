import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

async function importBundledWebModule(relEntryPath) {
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  const tmpFile = path.join(
    os.tmpdir(),
    `ck-ai-test-${path.basename(relEntryPath, '.ts')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mjs`
  );
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, relEntryPath),
      '--bundle',
      '--format=esm',
      '--platform=node',
      `--outfile=${tmpFile}`,
    ],
    { cwd: REPO_ROOT, stdio: 'pipe' }
  );
  try {
    return await import(pathToFileURL(tmpFile).href);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

function loadReactComponent(relPath) {
  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const esbuildBin = path.join(REPO_ROOT, 'apps/server/node_modules/.bin/esbuild');
  globalThis.__viteGlob = () => ({});
  const tmpFile = path.join(
    REPO_ROOT,
    'apps/web',
    `.tmp-ai-test-${path.basename(relPath, '.tsx')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.cjs`
  );
  execFileSync(
    esbuildBin,
    [
      path.join(REPO_ROOT, relPath),
      '--bundle',
      '--format=cjs',
      '--platform=node',
      '--jsx=automatic',
      '--external:react',
      '--external:react/jsx-runtime',
      '--external:react-dom',
      '--define:import.meta.glob=globalThis.__viteGlob',
      `--outfile=${tmpFile}`,
    ],
    { cwd: path.join(REPO_ROOT, 'apps/web'), stdio: 'pipe' }
  );
  try {
    return webRequire(tmpFile);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

function mockGeminiJsonResponse(obj) {
  return {
    ok: true,
    status: 200,
    text: async () =>
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }],
            },
          },
        ],
      }),
  };
}

test('QR code generator builds valid ISO/IEC 18004 matrices and escapes Wi-Fi payloads', async () => {
  const { buildWifiQrPayload, generateQrMatrix } = await importBundledWebModule(
    'apps/web/src/utils/qrCode.ts'
  );

  const defaultPayload = buildWifiQrPayload('CK Transient Inn 4-224', '224@CKtransientinn');
  assert.equal(defaultPayload, 'WIFI:T:WPA;S:CK Transient Inn 4-224;P:224@CKtransientinn;;');

  const escapedPayload = buildWifiQrPayload('CK;Unit:4,224"A\\B', '224@CKtransientinn');
  assert.equal(escapedPayload, 'WIFI:T:WPA;S:CK\\;Unit\\:4\\,224\\"A\\\\B;P:224@CKtransientinn;;');

  const matrix = generateQrMatrix(defaultPayload);
  const n = matrix.length;
  // Payload is 57 bytes -> Version 4 (33x33, capacity 62 bytes at ECC Level M)
  assert.equal(n, 33, `Expected Version 4 (33x33) matrix for 57-byte Wi-Fi payload, got ${n}x${n}`);
  assert.ok(matrix.every((row) => row.length === n), 'QR matrix must be square');

  // Verify top-left, top-right, and bottom-left 7x7 finder patterns
  const verifyFinder = (top, left) => {
    for (let dr = 0; dr < 7; dr++) {
      for (let dc = 0; dc < 7; dc++) {
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        assert.equal(
          matrix[top + dr][left + dc],
          isBorder || isCenter,
          `Finder mismatch at (${top + dr}, ${left + dc})`
        );
      }
    }
  };
  verifyFinder(0, 0);
  verifyFinder(0, n - 7);
  verifyFinder(n - 7, 0);

  // Verify timing patterns on row 6 and column 6
  for (let i = 8; i < n - 8; i++) {
    assert.equal(matrix[6][i], i % 2 === 0, `Horizontal timing mismatch at col ${i}`);
    assert.equal(matrix[i][6], i % 2 === 0, `Vertical timing mismatch at row ${i}`);
  }

  // Verify dark module at (4 * version + 9, 8) -> Version 4 => (25, 8)
  assert.equal(matrix[25][8], true, 'Dark module must be set at (4*v+9, 8)');

  // Verify version 1 (short payload) and overflow error (> 106 bytes)
  const v1 = generateQrMatrix('HELLO');
  assert.equal(v1.length, 21);
  assert.throws(() => generateQrMatrix('x'.repeat(120)), /too long/i);
});

test('formatGuestCheckInSummary includes Unit 4-224 Wi-Fi password 224@CKtransientinn', async () => {
  const { formatGuestCheckInSummary } = await importBundledWebModule(
    'apps/web/src/utils/bookingSummary.ts'
  );

  const summary = formatGuestCheckInSummary({
    who: 'Maria Santos',
    when: '2026-12-22',
    untilWhen: '2026-12-24',
    amount: 6500,
    dp: 2000,
    notes: '5 pax',
  });
  assert.match(summary, /Wi-Fi Password: 224@CKtransientinn/);
  assert.match(summary, /Remaining Balance: ₱4,500/);
});

test('Gemini AI backend: status, validation guardrails, booking parse, voice parse, Wednesday snap, and ops assistant', async () => {
  const geminiPath = path.join(REPO_ROOT, 'apps/server/dist/geminiAi.js');
  const {
    getGeminiStatus,
    ensureWednesdayIso,
    parseBookingWithGemini,
    parseVoiceEntryWithGemini,
    askAdminOpsAssistant,
    GeminiConfigError,
    GeminiValidationError,
  } = await import(pathToFileURL(geminiPath).href);

  const origKey = process.env.GEMINI_API_KEY;
  const origModel = process.env.GEMINI_MODEL;
  const origFetch = globalThis.fetch;

  try {
    // 1. Missing API key behavior
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    assert.deepEqual(getGeminiStatus(), { configured: false, model: 'gemini-4-hydrogen' });

    await assert.rejects(
      () => parseBookingWithGemini({ text: 'pa-book Jan 3-5', todayIso: '2026-12-18' }),
      GeminiConfigError
    );

    // 2. Validation guardrails
    process.env.GEMINI_API_KEY = 'test-key-123';
    assert.deepEqual(getGeminiStatus(), { configured: true, model: 'gemini-4-hydrogen' });

    await assert.rejects(
      () => parseBookingWithGemini({ todayIso: '2026-12-18' }),
      GeminiValidationError
    );
    await assert.rejects(
      () =>
        parseBookingWithGemini({
          imageBase64: 'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBA==',
          todayIso: '2026-12-18',
        }),
      GeminiValidationError
    );
    await assert.rejects(
      () =>
        parseVoiceEntryWithGemini({
          audioBase64: 'AAAA',
          audioMimeType: 'audio/flac',
          drivers: [],
          defaultBoundary: 1700,
          defaultCashbond: 100,
          todayIso: '2026-12-18',
        }),
      GeminiValidationError
    );
    await assert.rejects(
      () =>
        askAdminOpsAssistant({
          question: '   ',
          context: {
            todayIso: '2026-12-18',
            bookings: [],
            unitPreferences: {
              theme: 'obsidian',
              font: 'jakarta',
              artMode: 'watermark',
              exportPromoText: '',
              weekdayRate: 1500,
              weekendRate: 1800,
              updatedAt: '2026-12-18T00:00:00Z',
            },
            taxiDrivers: [],
            taxiDays: [],
            taxiExpenses: [],
            taxiPettyCash: [],
            taxiSettings: {
              defaultBoundary: 1700,
              defaultCashbond: 100,
              pettyCashLowThreshold: 500,
              pmsIntervalKm: 5000,
              lastPmsOdometer: null,
              ltoExpiry: null,
              franchiseExpiry: null,
              insuranceExpiry: null,
              updatedAt: '2026-12-18T00:00:00Z',
            },
          },
        }),
      GeminiValidationError
    );

    // 3. ensureWednesdayIso helper
    assert.equal(ensureWednesdayIso('2026-12-23', '2026-12-18'), '2026-12-23'); // Already Wed
    assert.equal(ensureWednesdayIso('2026-12-18', '2026-12-18'), '2026-12-23'); // Fri -> next Wed
    assert.equal(ensureWednesdayIso('', '2026-12-18'), '2026-12-23'); // Empty -> next Wed

    // 4. Mocked parseBookingWithGemini (Taglish + screenshot)
    let lastRequestBody = null;
    globalThis.fetch = async (_url, opts) => {
      lastRequestBody = JSON.parse(opts.body);
      return mockGeminiJsonResponse({
        who: 'Maria Santos',
        where: 'Messenger / GCash',
        when: '2027-01-03',
        untilWhen: '2027-01-05',
        amount: 3600,
        dp: 1500,
        pax: 5,
        contact: '09171234567',
        vehicle: 'Toyota Vios - ABC 1234',
        pet: '1 Dog',
        companions: ['Juan Santos', 'Ana Santos'],
        notes: 'GCash ref 9918273',
        summary: 'Parsed 2-night booking for Maria Santos with ₱1,500 DP.',
      });
    };

    const parsedBooking = await parseBookingWithGemini({
      text: 'pa-book Jan 3-5, 5 pax, nag-DP na 1500',
      imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      todayIso: '2026-12-18',
    });

    assert.equal(parsedBooking.who, 'Maria Santos');
    assert.equal(parsedBooking.where, 'Facebook'); // Messenger normalized to Facebook
    assert.equal(parsedBooking.when, '2027-01-03');
    assert.equal(parsedBooking.untilWhen, '2027-01-05');
    assert.equal(parsedBooking.amount, 3600);
    assert.equal(parsedBooking.dp, 1500);
    assert.equal(parsedBooking.pax, 5);
    assert.deepEqual(parsedBooking.companions, ['Juan Santos', 'Ana Santos']);
    assert.equal(lastRequestBody.contents[0].parts[0].inlineData.mimeType, 'image/png');
    assert.equal(lastRequestBody.generationConfig.responseMimeType, 'application/json');

    // 5. Mocked parseVoiceEntryWithGemini (Taxi boundary + Wednesday note + driver prefix stripping + codecs=opus data URL stripping)
    let lastVoiceRequestBody = null;
    globalThis.fetch = async (_url, opts) => {
      lastVoiceRequestBody = JSON.parse(opts.body);
      return mockGeminiJsonResponse({
        transcript: 'Si Kuya Jun nag-remit ng boundary today, Wednesday note: pa-change oil',
        intent: 'taxi_day',
        summary: 'Logged Jun boundary today and Wednesday oil change note.',
        taxiDate: '2026-12-18',
        taxiDriverName: 'Kuya Jun',
        taxiBoundary: 0,
        taxiCashbond: 0,
        taxiNote: 'Remitted full boundary',
        wednesdayDate: '2026-12-18', // Non-Wednesday returned by model -> must snap to 2026-12-23!
        wednesdayDriverName: 'Kuya Jun',
        wednesdayNoteText: 'pa-change oil',
      });
    };

    const voiceResult = await parseVoiceEntryWithGemini({
      audioBase64: 'data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveB',
      audioMimeType: 'audio/webm;codecs=opus',
      text: 'Si Kuya Jun nag-remit ng boundary today, Wednesday note: pa-change oil',
      drivers: [
        {
          id: 'drv-jun',
          name: 'Jun',
          initialCashbond: 1000,
          cashbondCap: 5000,
          deductions: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      defaultBoundary: 1700,
      defaultCashbond: 100,
      todayIso: '2026-12-18',
    });

    assert.equal(lastVoiceRequestBody.contents[0].parts[0].inlineData.mimeType, 'audio/webm');
    assert.equal(lastVoiceRequestBody.contents[0].parts[0].inlineData.data, 'GkXfo59ChoEBQveB');
    assert.equal(voiceResult.intent, 'taxi_day');
    assert.equal(voiceResult.taxiDay?.driverId, 'drv-jun');
    assert.equal(voiceResult.taxiDay?.boundary, 1700); // Default boundary applied
    assert.equal(voiceResult.taxiDay?.cashbond, 100); // Default cashbond applied
    assert.equal(voiceResult.taxiWednesdayNote?.driverId, 'drv-jun');
    assert.equal(voiceResult.taxiWednesdayNote?.date, '2026-12-23'); // Snapped from Fri to Wed!
    assert.equal(voiceResult.taxiWednesdayNote?.text, 'pa-change oil');

    // 5b. Mocked parseVoiceEntryWithGemini classifying an availability question as ops_question
    globalThis.fetch = async () =>
      mockGeminiJsonResponse({
        transcript: 'Anong available dates sa 4-224?',
        intent: 'ops_question',
        summary: 'User is asking for available dates for Unit 4-224.',
        opsQuestion: 'Anong available dates sa 4-224?',
      });

    const opsVoiceResult = await parseVoiceEntryWithGemini({
      text: 'Anong available dates sa 4-224?',
      drivers: [],
      defaultBoundary: 1700,
      defaultCashbond: 100,
      todayIso: '2026-12-18',
    });
    assert.equal(opsVoiceResult.intent, 'ops_question');
    assert.equal(opsVoiceResult.opsQuestion, 'Anong available dates sa 4-224?');
    assert.equal(opsVoiceResult.booking, undefined);
    assert.equal(opsVoiceResult.taxiDay, undefined);

    // 6. Mocked askAdminOpsAssistant (verifies live MongoDB summary & excludes pending/rejected expenses)
    let opsPromptSent = '';
    globalThis.fetch = async (_url, opts) => {
      const body = JSON.parse(opts.body);
      opsPromptSent = body.contents[0].parts[0].text;
      return mockGeminiJsonResponse('• Dec 2026 Unit 4-224: ₱6,500 gross (₱4,500 unpaid balance).\n• Taxi Net: ₱1,200.');
    };

    const answer = await askAdminOpsAssistant({
      question: 'Who still has an unpaid balance checking in this week?',
      history: [{ role: 'user', text: 'Hi' }],
      context: {
        todayIso: '2026-12-18',
        bookings: [
          {
            id: 'bk-1',
            who: 'Maria Santos',
            where: 'Facebook',
            when: '2026-12-22',
            untilWhen: '2026-12-24',
            status: 'confirmed',
            amount: 6500,
            dp: 2000,
            notes: '',
            createdAt: '2026-12-18T00:00:00Z',
            updatedAt: '2026-12-18T00:00:00Z',
          },
        ],
        unitPreferences: {
          theme: 'obsidian',
          font: 'jakarta',
          artMode: 'watermark',
          exportPromoText: '',
          weekdayRate: 1500,
          weekendRate: 1800,
          updatedAt: '2026-12-18T00:00:00Z',
        },
        taxiDrivers: [],
        taxiDays: [
          {
            date: '2026-12-18',
            driverId: 'drv-jun',
            driverName: 'Jun',
            boundary: 1700,
            cashbond: 100,
            note: '',
            updatedAt: '2026-12-18T18:00:00Z',
          },
        ],
        taxiExpenses: [
          {
            id: 'exp-1',
            date: '2026-12-18',
            category: 'Maintenance',
            amount: 500,
            description: 'Approved wiper',
            status: 'approved',
            createdAt: '2026-12-18T10:00:00Z',
          },
          {
            id: 'exp-2',
            date: '2026-12-18',
            category: 'Other',
            amount: 9999,
            description: 'Pending unapproved',
            status: 'pending',
            createdAt: '2026-12-18T11:00:00Z',
          },
        ],
        taxiPettyCash: [],
        taxiSettings: {
          defaultBoundary: 1700,
          defaultCashbond: 100,
          pettyCashLowThreshold: 500,
          pmsIntervalKm: 5000,
          lastPmsOdometer: 120000,
          ltoExpiry: null,
          franchiseExpiry: null,
          insuranceExpiry: null,
          updatedAt: '2026-12-18T00:00:00Z',
        },
      },
    });

    assert.match(answer, /₱6,500/);
    assert.match(opsPromptSent, /"approvedExpenses":500,"net":1200/, 'Ops summary must exclude pending 9999 expense from approved net');
    assert.match(opsPromptSent, /"Pending unapproved"/, 'Ops summary should still list pending expenses for review');
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    if (origModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = origModel;
  }
});

test('Security & routing guardrails: /api/ai routes are admin-only and JSON limit is scoped', () => {
  const appSrc = readRepoFile('apps/server/src/app.ts');
  assert.match(appSrc, /app\.use\('\/api\/ai', express\.json\(\{ limit: '10mb' \}\)\);/);
  assert.match(appSrc, /app\.use\(express\.json\(\{ limit: '2mb' \}\)\);/);

  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  const requireAdminIdx = routesSrc.indexOf('router.use(requireAdmin);');
  assert.ok(requireAdminIdx > 0, 'Expected router.use(requireAdmin) middleware');

  for (const aiRoute of [
    "router.get('/ai/status'",
    "router.post('/ai/parse-booking'",
    "router.post('/ai/voice-entry'",
    "router.post('/ai/ops-assistant'",
    "router.post('/ai/tts'",
  ]) {
    const idx = routesSrc.indexOf(aiRoute);
    assert.ok(idx > requireAdminIdx, `${aiRoute} must be registered AFTER router.use(requireAdmin)`);
  }
});

test('React SSR render tests for WifiQrModal, unified AdminAiDrawer (Ops & Quick Entry tabs), and BookingModal prefillDraft', () => {
  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');

  const { WifiQrModal } = loadReactComponent('apps/web/src/components/WifiQrModal.tsx');
  const wifiHtml = renderToStaticMarkup(
    React.createElement(WifiQrModal, { isOpen: true, onClose: () => {} })
  );
  assert.match(wifiHtml, /Unit 4-224 Guest Wi-Fi/);
  assert.match(wifiHtml, /224@CKtransientinn/);
  assert.match(wifiHtml, /<svg[^>]*role="img"/);
  assert.match(wifiHtml, /Copy Guest Text/);
  assert.match(wifiHtml, /Download QR Card PNG/);

  const { AdminAiDrawer } = loadReactComponent('apps/web/src/components/AdminAiDrawer.tsx');
  const drawerOpsHtml = renderToStaticMarkup(
    React.createElement(AdminAiDrawer, {
      isOpen: true,
      onClose: () => {},
      onOpenPrefilledBooking: () => {},
      onTaxiUpdated: () => {},
    })
  );
  assert.match(drawerOpsHtml, /CK AI Assistant/);
  assert.match(drawerOpsHtml, /Ask Ops/);
  assert.match(drawerOpsHtml, /Quick Entry/);
  assert.match(drawerOpsHtml, /aria-label="Ask by voice"/);
  assert.match(drawerOpsHtml, /aria-label="Mute voice replies"/);
  assert.match(drawerOpsHtml, /Which Baguio holiday weekends are still open\?/);
  assert.match(drawerOpsHtml, /Who still has an unpaid balance checking in this week\?/);

  const drawerEntryHtml = renderToStaticMarkup(
    React.createElement(AdminAiDrawer, {
      isOpen: true,
      initialTab: 'entry',
      onClose: () => {},
      onOpenPrefilledBooking: () => {},
      onTaxiUpdated: () => {},
    })
  );
  assert.match(drawerEntryHtml, /Quick Taglish Voice &amp; Text Entry/);
  assert.match(drawerEntryHtml, /Tap mic &amp; speak in Taglish or English/);
  assert.match(drawerEntryHtml, /Parse/);

  const { BookingModal } = loadReactComponent('apps/web/src/components/BookingModal.tsx');
  const prefilledHtml = renderToStaticMarkup(
    React.createElement(BookingModal, {
      isOpen: true,
      prefillDraft: {
        who: 'Maria Santos',
        where: 'Facebook',
        when: '2026-12-22',
        untilWhen: '2026-12-24',
        amount: 6500,
        dp: 2000,
        notes: 'Voice entry test',
        status: 'confirmed',
      },
      onCloseModal: () => {},
      onBookingCreated: () => {},
    })
  );
  assert.match(prefilledHtml, /New Reservation/);
  assert.match(prefilledHtml, /value="Maria Santos"/);
  assert.match(prefilledHtml, /value="2026-12-22"/);
  assert.match(prefilledHtml, /value="2026-12-24"/);
  assert.match(prefilledHtml, /value="6500"/);
  assert.match(prefilledHtml, /value="2000"/);
  assert.match(prefilledHtml, /Voice entry test/);
});

test('Generator HTML wires AI Smart Parse, screenshot upload, conflict banner, and Wi-Fi password copy', () => {
  const html = readRepoFile('generator/index.html');
  assert.match(html, /id="aiScreenshotInput"/);
  assert.match(html, /id="aiConflictBanner"/);
  assert.match(html, /id="btnAiSmartParse"/);
  assert.match(html, /async function parseWithGeminiAi\(\)/);
  assert.match(html, /\/api\/ai\/parse-booking/);
  assert.match(html, /function copyUnitWifiPassword\(\)/);
  assert.match(html, /224@CKtransientinn/);
  assert.match(html, /Quick Parse/);
  assert.match(html, /function compressScreenshotDataUrl/);
  assert.match(html, /MAX_EDGE = 1600/);
  assert.match(html, /JPEG_QUALITY = 0\.82/);
  assert.match(html, /ck-wifi-sync/);
  assert.match(html, /id="btnCopyUnitWifi"/);
});

test('Production hardening: Vercel 60s timeout, LOW thinkingLevel, 32kbps voice, login throttle, daily AI quota, and Wi-Fi persistence', async () => {
  const vercelCfg = JSON.parse(readRepoFile('vercel.json'));
  assert.equal(vercelCfg.functions['api/index.js'].maxDuration, 60);

  const geminiSrc = readRepoFile('apps/server/src/geminiAi.ts');
  assert.match(geminiSrc, /thinkingConfig:\s*\{\s*thinkingLevel:\s*'LOW'\s*\}/);

  const drawerAudioSrc = readRepoFile('apps/web/src/components/AdminAiDrawer.tsx');
  assert.match(drawerAudioSrc, /audioBitsPerSecond:\s*32000/);

  const dbSrc = readRepoFile('apps/server/src/db.ts');
  assert.match(dbSrc, /DEFAULT_UNIT_WIFI_SSID = 'CK Transient Inn 4-224'/);
  assert.match(dbSrc, /DEFAULT_UNIT_WIFI_PASSWORD = '224@CKtransientinn'/);
  assert.match(dbSrc, /LOGIN_MAX_ATTEMPTS = 5/);
  assert.match(dbSrc, /LOGIN_WINDOW_MS = 15 \* 60 \* 1000/);
  assert.match(dbSrc, /DAILY_AI_QUOTA_LIMIT = 100/);
  assert.match(dbSrc, /collection<RateLimitDoc>\('rate_limits'\)/);

  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /login:\$\{getClientIp\(req\)\}:\$\{normalizedUsername\.toLowerCase\(\)\}/);
  assert.match(routesSrc, /checkLoginRateLimit\(loginThrottleKey\)/);
  assert.match(routesSrc, /res\.setHeader\('Retry-After'/);
  assert.match(routesSrc, /enforceDailyAiQuota/);
  assert.match(routesSrc, /wifiSsid/);
  assert.match(routesSrc, /wifiPassword/);

  // Custom Wi-Fi password flows into formatGuestCheckInSummary & WifiQrModal
  const { formatGuestCheckInSummary } = await importBundledWebModule(
    'apps/web/src/utils/bookingSummary.ts'
  );
  const customSummary = formatGuestCheckInSummary({
    who: 'Juan Dela Cruz',
    when: '2026-12-26',
    untilWhen: '2026-12-28',
    amount: 3600,
    dp: 1000,
    wifiPassword: 'NewBaguioPass!2027',
  });
  assert.match(customSummary, /Wi-Fi Password: NewBaguioPass!2027/);

  const webRequire = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
  const React = webRequire('react');
  const { renderToStaticMarkup } = webRequire('react-dom/server');
  const { WifiQrModal } = loadReactComponent('apps/web/src/components/WifiQrModal.tsx');
  const customWifiHtml = renderToStaticMarkup(
    React.createElement(WifiQrModal, {
      isOpen: true,
      initialSsid: 'CK Unit 4-224 5G',
      initialPassword: 'NewBaguioPass!2027',
      onSaveWifi: async () => {},
      onClose: () => {},
    })
  );
  assert.match(customWifiHtml, /value="CK Unit 4-224 5G"/);
  assert.match(customWifiHtml, /value="NewBaguioPass!2027"/);
  assert.match(customWifiHtml, /Save Access Settings/);
});

test('Ops assistant context windowing keeps all-time monthly totals while windowing raw detail to last 12 months + future', async () => {
  const geminiPath = path.join(REPO_ROOT, 'apps/server/dist/geminiAi.js');
  const { summarizeLiveOpsContext } = await import(pathToFileURL(geminiPath).href);

  const summary = JSON.parse(summarizeLiveOpsContext({
    todayIso: '2026-12-18',
    bookings: [
      {
        id: 'bk-old-2024',
        who: 'Old 2024 Guest',
        where: 'Facebook',
        when: '2024-06-10',
        untilWhen: '2024-06-12',
        status: 'confirmed',
        amount: 3000,
        dp: 3000,
        notes: '',
        createdAt: '2024-06-01T00:00:00Z',
        updatedAt: '2024-06-01T00:00:00Z',
      },
      {
        id: 'bk-recent-2026',
        who: 'Recent 2026 Guest',
        where: 'Agoda',
        when: '2026-11-20',
        untilWhen: '2026-11-22',
        status: 'confirmed',
        amount: 3600,
        dp: 1800,
        notes: '',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 'bk-future-2027',
        who: 'Future 2027 Guest',
        where: 'Airbnb',
        when: '2027-02-20',
        untilWhen: '2027-02-22',
        status: 'confirmed',
        amount: 4000,
        dp: 2000,
        notes: '',
        createdAt: '2026-12-15T00:00:00Z',
        updatedAt: '2026-12-15T00:00:00Z',
      },
    ],
    unitPreferences: {
      theme: 'obsidian',
      font: 'jakarta',
      artMode: 'watermark',
      exportPromoText: '',
      weekdayRate: 1500,
      weekendRate: 1800,
      wifiSsid: 'CK Transient Inn 4-224',
      wifiPassword: '224@CKtransientinn',
      updatedAt: '2026-12-18T00:00:00Z',
    },
    taxiDrivers: [],
    taxiDays: [
      {
        date: '2024-06-15',
        driverId: 'drv-1',
        driverName: 'Jun',
        boundary: 1500,
        cashbond: 100,
        note: 'Old 2024 day',
        updatedAt: '2024-06-15T18:00:00Z',
      },
      {
        date: '2026-12-10',
        driverId: 'drv-1',
        driverName: 'Jun',
        boundary: 1700,
        cashbond: 100,
        note: 'Recent 2026 day',
        updatedAt: '2026-12-10T18:00:00Z',
      },
    ],
    taxiExpenses: [],
    taxiPettyCash: [],
    taxiSettings: {
      defaultBoundary: 1700,
      defaultCashbond: 100,
      pettyCashLowThreshold: 500,
      pmsIntervalKm: 5000,
      lastPmsOdometer: null,
      ltoExpiry: null,
      franchiseExpiry: null,
      insuranceExpiry: null,
      updatedAt: '2026-12-18T00:00:00Z',
    },
  }));

  // All-time monthly summaries must keep 2024-06 for YoY comparisons
  assert.ok(summary.unitMonthlySummary['2024-06'], 'unitMonthlySummary must keep 2024-06 for YoY');
  assert.equal(summary.unitMonthlySummary['2024-06'].revenue, 3000);
  assert.ok(summary.taxiMonthlySummary['2024-06'], 'taxiMonthlySummary must keep 2024-06 for YoY');
  assert.equal(summary.taxiMonthlySummary['2024-06'].boundary, 1500);

  // Detailed lists must drop 2024-06 and keep last 12 months + future
  const detailGuests = summary.activeBookings.map((b) => b.who);
  assert.ok(!detailGuests.includes('Old 2024 Guest'), 'Old 2024 booking should be excluded from activeBookings');
  assert.ok(detailGuests.includes('Recent 2026 Guest'), 'Recent 2026 booking should be kept');
  assert.ok(detailGuests.includes('Future 2027 Guest'), 'Future 2027 booking should be kept');

  const detailTaxiDates = summary.recentTaxiDays.map((d) => d.date);
  assert.ok(!detailTaxiDates.includes('2024-06-15'), 'Old 2024 taxi day should be excluded from recentTaxiDays');
  assert.ok(detailTaxiDates.includes('2026-12-10'), 'Recent 2026 taxi day should be kept');
});

test('SSE streaming: streamAdminOpsAssistant parses Gemini streamGenerateContent chunks and respects AbortSignal', async () => {
  const geminiPath = path.join(REPO_ROOT, 'apps/server/dist/geminiAi.js');
  const { streamAdminOpsAssistant } = await import(pathToFileURL(geminiPath).href);

  const origKey = process.env.GEMINI_API_KEY;
  const origFetch = globalThis.fetch;

  const baseContext = {
    todayIso: '2026-12-18',
    bookings: [],
    unitPreferences: {
      theme: 'obsidian',
      font: 'jakarta',
      artMode: 'watermark',
      exportPromoText: '',
      weekdayRate: 1500,
      weekendRate: 1800,
      wifiSsid: 'CK Transient Inn 4-224',
      wifiPassword: '224@CKtransientinn',
      updatedAt: '2026-12-18T00:00:00Z',
    },
    taxiDrivers: [],
    taxiDays: [],
    taxiExpenses: [],
    taxiPettyCash: [],
    taxiSettings: {
      defaultBoundary: 1700,
      defaultCashbond: 100,
      pettyCashLowThreshold: 500,
      pmsIntervalKm: 5000,
      lastPmsOdometer: null,
      ltoExpiry: null,
      franchiseExpiry: null,
      insuranceExpiry: null,
      updatedAt: '2026-12-18T00:00:00Z',
    },
  };

  try {
    process.env.GEMINI_API_KEY = 'test-stream-key';
    let capturedUrl = '';
    const encoder = new TextEncoder();

    globalThis.fetch = async (url) => {
      capturedUrl = String(url);
      const ssePayload =
        'data: {"candidates":[{"content":{"parts":[{"text":"Unit 4-224 "}]}}]}\n\n' +
        'data: {"candidates":[{"content":{"parts":[{"text":"is open this weekend."}]}}]}\n\n' +
        'data: [DONE]\n\n';
      const splitIdx = 42;
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload.slice(0, splitIdx)));
          controller.enqueue(encoder.encode(ssePayload.slice(splitIdx)));
          controller.close();
        },
      });
      return {
        ok: true,
        status: 200,
        body,
      };
    };

    const chunks = [];
    const fullAnswer = await streamAdminOpsAssistant(
      { question: 'Is Unit 4-224 open?', context: baseContext },
      (delta) => chunks.push(delta)
    );

    assert.match(capturedUrl, /:streamGenerateContent\?alt=sse&key=test-stream-key/);
    assert.deepEqual(chunks, ['Unit 4-224 ', 'is open this weekend.']);
    assert.equal(fullAnswer, 'Unit 4-224 is open this weekend.');

    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () =>
        streamAdminOpsAssistant(
          { question: 'Is Unit 4-224 open?', context: baseContext },
          () => {},
          ac.signal
        ),
      (err) => err instanceof Error && err.name === 'AbortError'
    );
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  }
});

test('SSE client & UI wiring: api.ts postSseJson, routes.ts SSE headers, unified AdminAiDrawer Stop/status, and generator ?stream=1', async () => {
  const { askOpsAssistant } = await importBundledWebModule('apps/web/src/api.ts');
  const origFetch = globalThis.fetch;

  try {
    const encoder = new TextEncoder();
    globalThis.fetch = async (url, init) => {
      assert.match(String(url), /\/api\/ai\/ops-assistant\?stream=1$/);
      assert.equal(init.headers.Accept, 'text/event-stream');
      const streamText =
        'event: status\ndata: {"text":"Fetching Unit 4-224 & Taxi records…"}\n\n' +
        'event: status\ndata: {"text":"Analyzing with Gemini…"}\n\n' +
        'event: chunk\ndata: {"text":"Dec net is "}\n\n' +
        'event: chunk\ndata: {"text":"₱12,400."}\n\n' +
        'event: done\ndata: {"success":true,"answer":"Dec net is ₱12,400.","generatedAt":"2026-12-18T12:00:00Z"}\n\n';
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(streamText));
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    };

    const statuses = [];
    const chunks = [];
    const res = await askOpsAssistant('Dec net?', [], {
      onStatus: (s) => statuses.push(s),
      onChunk: (c) => chunks.push(c),
    });

    assert.deepEqual(statuses, ['Fetching Unit 4-224 & Taxi records…', 'Analyzing with Gemini…']);
    assert.deepEqual(chunks, ['Dec net is ', '₱12,400.']);
    assert.equal(res.answer, 'Dec net is ₱12,400.');

    globalThis.fetch = async () => {
      const errStream = 'event: error\ndata: {"error":"Gemini upstream error"}\n\n';
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(errStream));
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    };
    await assert.rejects(
      () => askOpsAssistant('Dec net?', [], { onStatus: () => {} }),
      /Gemini upstream error/
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  const routesSrc = readRepoFile('apps/server/src/routes.ts');
  assert.match(routesSrc, /X-Accel-Buffering/);
  assert.match(routesSrc, /text\/event-stream; charset=utf-8/);
  assert.match(routesSrc, /isStreamRequested\(req\)/);
  assert.match(routesSrc, /streamAdminOpsAssistant/);
  assert.match(routesSrc, /res\.on\('close', onClientClose\)/);
  assert.match(routesSrc, /if \(!res\.writableEnded\)/);

  const drawerSrc = readRepoFile('apps/web/src/components/AdminAiDrawer.tsx');
  assert.match(drawerSrc, /new AbortController\(\)/);
  assert.match(drawerSrc, /aria-label="Stop generating"/);
  assert.match(drawerSrc, /onStatus:/);
  assert.match(drawerSrc, /onChunk:/);
  assert.match(drawerSrc, /onStatus:\s*\(text\)\s*=>\s*setEntryStatusText\(text\)/);
  assert.match(drawerSrc, /role="tablist"/);
  assert.match(drawerSrc, /intent === 'ops_question'/);
  assert.match(drawerSrc, /handOffToOpsQuestion/);
  assert.match(drawerSrc, /Ask Ops anyway/);
  assert.match(drawerSrc, /synthesizeAiSpeech/);
  assert.match(drawerSrc, /speakAssistantText/);

  const appSrc = readRepoFile('apps/web/src/App.tsx');
  assert.match(appSrc, /aria-label="CK AI Assistant"/);
  assert.ok(!appSrc.includes('VoiceEntryModal'), 'VoiceEntryModal should be consolidated into AdminAiDrawer');

  const genHtml = readRepoFile('generator/index.html');
  assert.match(genHtml, /\/api\/ai\/parse-booking\?stream=1/);
  assert.match(genHtml, /readAiSseResponse/);
  assert.match(genHtml, /renderAiStatusBanner/);
});

test('Gemini TTS backend: normalizeTextForSpeech & synthesizeOpsSpeechWithGemini call v1beta/interactions', async () => {
  const geminiPath = path.join(REPO_ROOT, 'apps/server/dist/geminiAi.js');
  const { normalizeTextForSpeech, synthesizeOpsSpeechWithGemini } = await import(
    pathToFileURL(geminiPath).href
  );

  const normalized = normalizeTextForSpeech(
    '• **Unit 4-224**: Dec 22 → Dec 24\n• Remaining balance: ₱4,500'
  );
  assert.equal(normalized, 'Unit 4-224: Dec 22 to Dec 24. Remaining balance: 4,500 pesos.');

  const longSpoken = normalizeTextForSpeech('Unit 4-224 is open. '.repeat(40));
  assert.ok(longSpoken.length <= 500, `Expected <= 500 chars, got ${longSpoken.length}`);

  const origKey = process.env.GEMINI_API_KEY;
  const origTtsModel = process.env.GEMINI_TTS_MODEL;
  const origFetch = globalThis.fetch;

  try {
    process.env.GEMINI_API_KEY = 'test-tts-key';
    delete process.env.GEMINI_TTS_MODEL;
    let capturedUrl = '';
    let capturedHeaders = null;
    let capturedBody = null;

    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init.headers;
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'audio',
                    mime_type: 'audio/wav',
                    data: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEA',
                  },
                ],
              },
            ],
          }),
      };
    };

    const ttsResult = await synthesizeOpsSpeechWithGemini({
      text: '• Available dates: Dec 20–21 (₱1,800/night)',
    });

    assert.equal(capturedUrl, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(capturedHeaders['x-goog-api-key'], 'test-tts-key');
    assert.equal(capturedBody.model, 'gemini-3.8-flash-lite-tts');
    assert.equal(capturedBody.response_format.type, 'audio');
    assert.equal(capturedBody.generation_config.speech_config[0].voice, 'Kore');
    assert.equal(ttsResult.audioBase64, 'UklGRiQAAABXQVZFZm10IBAAAAABAAEA');
    assert.equal(ttsResult.mimeType, 'audio/wav');
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    if (origTtsModel === undefined) delete process.env.GEMINI_TTS_MODEL;
    else process.env.GEMINI_TTS_MODEL = origTtsModel;
  }
});
