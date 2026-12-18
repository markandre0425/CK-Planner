import {
  Booking,
  BookingPlatform,
  TaxiDayEntry,
  TaxiDriver,
  TaxiExpense,
  TaxiPettyCashEntry,
  TaxiSettings,
  UnitPreferences,
} from './types.js';

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const DEFAULT_GEMINI_TTS_VOICE = 'Kore';
const MAX_TTS_INPUT_CHARS = 500;
const GEMINI_TIMEOUT_MS = 28000;
const MAX_MEDIA_BASE64_CHARS = 8_000_000; // ~6 MB decoded

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
]);

const VALID_PLATFORMS: BookingPlatform[] = [
  'Facebook',
  'Airbnb',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

export class GeminiConfigError extends Error {
  constructor(message = 'GEMINI_API_KEY is not configured on the server.') {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export class GeminiValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiValidationError';
  }
}

export function getGeminiStatus(): { configured: boolean; model: string } {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  return { configured: key.length > 0, model };
}

function getGeminiEndpoint(model: string, apiKey: string): string {
  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const path = ['v1beta', 'models', `${encodeURIComponent(model)}:generateContent`].join('/');
  return `https://${host}/${path}?key=${encodeURIComponent(apiKey)}`;
}

function getGeminiStreamEndpoint(model: string, apiKey: string): string {
  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const path = ['v1beta', 'models', `${encodeURIComponent(model)}:streamGenerateContent`].join('/');
  return `https://${host}/${path}?alt=sse&key=${encodeURIComponent(apiKey)}`;
}

function normalizeMime(mime: string): string {
  return mime.split(';')[0].trim().toLowerCase();
}

function stripDataUrlPrefix(raw: string): { base64: string; inferredMime?: string } {
  const trimmed = raw.trim();
  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx !== -1) {
      const header = trimmed.slice(5, commaIdx);
      const inferredMime = normalizeMime(header.split(';')[0] || '');
      return {
        inferredMime: inferredMime || undefined,
        base64: trimmed.slice(commaIdx + 1).replace(/\s+/g, ''),
      };
    }
  }
  return { base64: trimmed.replace(/\s+/g, '') };
}

function normalizePlatform(raw: unknown): BookingPlatform {
  if (typeof raw !== 'string') return 'Facebook';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned.includes('airbnb')) return 'Airbnb';
  if (cleaned.includes('agoda')) return 'Agoda';
  if (cleaned.includes('booking')) return 'Booking.com';
  if (cleaned.includes('walk')) return 'Walk-in';
  if (cleaned.includes('direct') || cleaned.includes('sms') || cleaned.includes('viber') || cleaned.includes('call')) {
    return 'Direct';
  }
  if (cleaned.includes('fb') || cleaned.includes('facebook') || cleaned.includes('messenger')) {
    return 'Facebook';
  }
  const exact = VALID_PLATFORMS.find((p) => p.toLowerCase() === cleaned);
  return exact || 'Facebook';
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function ensureWednesdayIso(candidate: unknown, fallbackIso: string): string {
  const base = isIsoDate(candidate) ? candidate.trim() : fallbackIso;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(base);
  if (!match) return fallbackIso;
  const parsedDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(parsedDate.getTime())) return fallbackIso;
  const dow = parsedDate.getUTCDay(); // 3 = Wednesday
  if (dow === 3) return base;
  const daysUntilWed = (3 - dow + 7) % 7;
  parsedDate.setUTCDate(parsedDate.getUTCDate() + daysUntilWed);
  return parsedDate.toISOString().slice(0, 10);
}

function cleanNonNegativeNumber(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

interface GeminiGenerateOptions {
  systemInstruction: string;
  parts: Array<Record<string, unknown>>;
  responseSchema?: Record<string, unknown>;
  temperature?: number;
}

async function callGeminiGenerateContent(options: GeminiGenerateOptions): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'GEMINI_API_KEY is not set. Add GEMINI_API_KEY to your .env (local) and Vercel Environment Variables.'
    );
  }
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = getGeminiEndpoint(model, apiKey);

  const generationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.1,
    thinkingConfig: { thinkingLevel: 'LOW' },
  };
  if (options.responseSchema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = options.responseSchema;
  }

  const payload = {
    systemInstruction: {
      parts: [{ text: options.systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: options.parts,
      },
    ],
    generationConfig,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Gemini API request timed out. Please try again.');
    }
    throw new Error('Could not reach Gemini API. Check server network connectivity.');
  } finally {
    clearTimeout(timeout);
  }

  const rawText = await response.text();
  let parsedBody: Record<string, unknown> = {};
  try {
    parsedBody = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    // ignore
  }

  if (!response.ok) {
    const errObj = parsedBody.error as { message?: string } | undefined;
    const message = errObj?.message || `Gemini API returned HTTP ${response.status}`;
    throw new Error(message);
  }

  const candidates = parsedBody.candidates as Array<{
    content?: { parts?: Array<{ text?: string }> };
  }> | undefined;
  const textParts = candidates?.[0]?.content?.parts
    ?.map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean);

  if (!textParts || textParts.length === 0) {
    throw new Error('Gemini API returned an empty response.');
  }

  return textParts.join('\n').trim();
}

async function callGeminiStreamGenerateContent(
  options: GeminiGenerateOptions,
  onChunk: (delta: string) => void,
  externalSignal?: AbortSignal
): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'GEMINI_API_KEY is not set. Add GEMINI_API_KEY to your .env (local) and Vercel Environment Variables.'
    );
  }
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = getGeminiStreamEndpoint(model, apiKey);

  const generationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.1,
    thinkingConfig: { thinkingLevel: 'LOW' },
  };
  if (options.responseSchema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = options.responseSchema;
  }

  const payload = {
    systemInstruction: {
      parts: [{ text: options.systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: options.parts,
      },
    ],
    generationConfig,
  };

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, GEMINI_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeout);
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    let response: globalThis.Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (externalSignal?.aborted) {
        const abortErr = new Error('Request aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
        throw new Error('Gemini API request timed out. Please try again.');
      }
      throw new Error('Could not reach Gemini API. Check server network connectivity.');
    }

    if (!response.ok) {
      const rawText = await response.text();
      let parsedBody: Record<string, unknown> = {};
      try {
        parsedBody = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        // ignore
      }
      const errObj = parsedBody.error as { message?: string } | undefined;
      const message = errObj?.message || `Gemini API returned HTTP ${response.status}`;
      throw new Error(message);
    }

    if (!response.body) {
      throw new Error('Gemini API returned an empty stream.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') return;
      let parsedChunk: Record<string, unknown>;
      try {
        parsedChunk = JSON.parse(dataStr) as Record<string, unknown>;
      } catch {
        return;
      }
      const candidates = parsedChunk.candidates as Array<{
        content?: { parts?: Array<{ text?: string }> };
      }> | undefined;
      const parts = candidates?.[0]?.content?.parts;
      if (!parts) return;
      for (const part of parts) {
        if (typeof part.text === 'string' && part.text.length > 0) {
          fullText += part.text;
          onChunk(part.text);
        }
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        processLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      processLine(buffer);
    }

    if (!fullText.trim()) {
      throw new Error('Gemini API returned an empty response.');
    }
    return fullText.trim();
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export interface ParsedBookingDraft {
  who: string;
  where: BookingPlatform;
  when: string;
  untilWhen: string;
  amount: number;
  dp: number;
  pax: number;
  contact: string;
  vehicle: string;
  pet: string;
  companions: string[];
  notes: string;
  summary: string;
}

export async function parseBookingWithGemini(input: {
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  todayIso: string;
}): Promise<ParsedBookingDraft> {
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  const rawImage = typeof input.imageBase64 === 'string' ? input.imageBase64.trim() : '';

  if (!text && !rawImage) {
    throw new GeminiValidationError('Provide booking text/Taglish chat or a screenshot image.');
  }
  if (text.length > 8000) {
    throw new GeminiValidationError('Booking text is too long (max 8,000 characters).');
  }

  const parts: Array<Record<string, unknown>> = [];

  if (rawImage) {
    const { base64, inferredMime } = stripDataUrlPrefix(rawImage);
    if (base64.length > MAX_MEDIA_BASE64_CHARS) {
      throw new GeminiValidationError('Screenshot image is too large (max ~6 MB).');
    }
    const mime = normalizeMime(input.imageMimeType || inferredMime || 'image/jpeg');
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      throw new GeminiValidationError('Unsupported image format. Use JPEG, PNG, WebP, or HEIC.');
    }
    parts.push({
      inlineData: {
        mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
        data: base64,
      },
    });
  }

  const promptLines = [
    `Today's date (Asia/Manila): ${input.todayIso}.`,
    'Extract reservation details for CK Transient Inn (Unit 4-224, Baguio City) from the provided Taglish/English message and/or Messenger, Agoda, Airbnb, Booking.com, or GCash DP receipt screenshot.',
    'Rules:',
    '- Dates must be YYYY-MM-DD. If no year is given, infer the next upcoming occurrence relative to today.',
    '- "when" is check-in date, "untilWhen" is check-out date (must be after check-in; if only 1 night or 1 date is mentioned, set untilWhen = when + 1 day).',
    '- "where" must be one of: Facebook, Airbnb, Agoda, Booking.com, Walk-in, Direct. Default to Facebook for Messenger/GCash chats unless another OTA is visible.',
    '- "amount" is total booking price in PHP (0 if not stated). "dp" is downpayment / GCash deposit paid in PHP (0 if not stated).',
    '- "pax" is total guest headcount (0 if not stated).',
    '- Put GCash reference numbers, special requests, early check-in/late check-out, or parking requests in "notes".',
    '- Leave unknown string fields empty ("").',
  ];

  if (text) {
    promptLines.push('', 'Pasted message / notes:', text);
  }

  parts.push({ text: promptLines.join('\n') });

  const schema = {
    type: 'OBJECT',
    properties: {
      who: { type: 'STRING', description: 'Primary guest full name' },
      where: { type: 'STRING', description: 'Booking platform: Facebook, Airbnb, Agoda, Booking.com, Walk-in, or Direct' },
      when: { type: 'STRING', description: 'Check-in date YYYY-MM-DD or empty string' },
      untilWhen: { type: 'STRING', description: 'Check-out date YYYY-MM-DD or empty string' },
      amount: { type: 'NUMBER', description: 'Total booking amount in PHP' },
      dp: { type: 'NUMBER', description: 'Downpayment paid in PHP' },
      pax: { type: 'INTEGER', description: 'Number of guests' },
      contact: { type: 'STRING', description: 'Guest phone number if present' },
      vehicle: { type: 'STRING', description: 'Vehicle model/plate if mentioned' },
      pet: { type: 'STRING', description: 'Pet breed/details if mentioned' },
      companions: {
        type: 'ARRAY',
        items: { type: 'STRING' },
        description: 'Companion guest names if listed',
      },
      notes: { type: 'STRING', description: 'Concise booking notes, GCash ref, special requests' },
      summary: { type: 'STRING', description: 'One short sentence summarizing what was extracted' },
    },
    required: ['who', 'where', 'when', 'untilWhen', 'amount', 'dp', 'pax', 'contact', 'vehicle', 'pet', 'companions', 'notes', 'summary'],
  };

  const rawJson = await callGeminiGenerateContent({
    systemInstruction:
      'You are a precision booking data extractor for CK Transient Inn in Baguio City, Philippines. Understand Tagalog, Taglish, and English hospitality chats and Philippine GCash/OTA screenshots accurately. Output valid JSON matching the schema.',
    parts,
    responseSchema: schema,
    temperature: 0.1,
  });

  const parsed = JSON.parse(rawJson) as Record<string, unknown>;

  return {
    who: typeof parsed.who === 'string' ? parsed.who.trim() : '',
    where: normalizePlatform(parsed.where),
    when: isIsoDate(parsed.when) ? parsed.when.trim() : '',
    untilWhen: isIsoDate(parsed.untilWhen) ? parsed.untilWhen.trim() : '',
    amount: cleanNonNegativeNumber(parsed.amount),
    dp: cleanNonNegativeNumber(parsed.dp),
    pax: Number.isFinite(Number(parsed.pax)) && Number(parsed.pax) > 0 ? Math.round(Number(parsed.pax)) : 0,
    contact: typeof parsed.contact === 'string' ? parsed.contact.trim() : '',
    vehicle: typeof parsed.vehicle === 'string' ? parsed.vehicle.trim() : '',
    pet: typeof parsed.pet === 'string' ? parsed.pet.trim() : '',
    companions: Array.isArray(parsed.companions)
      ? parsed.companions.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).map((c) => c.trim())
      : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes.trim() : '',
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : 'Parsed booking details.',
  };
}

export type VoiceEntryIntent = 'unit_booking' | 'taxi_day' | 'taxi_wednesday_note' | 'ops_question' | 'unknown';

export interface ParsedVoiceEntry {
  transcript: string;
  intent: VoiceEntryIntent;
  summary: string;
  opsQuestion?: string;
  booking?: {
    who: string;
    where: BookingPlatform;
    when: string;
    untilWhen: string;
    amount: number;
    dp: number;
    notes: string;
  };
  taxiDay?: {
    date: string;
    driverId: string | null;
    driverName: string;
    boundary: number;
    cashbond: number;
    note: string;
  };
  taxiWednesdayNote?: {
    date: string;
    driverId: string | null;
    driverName: string;
    text: string;
  };
}

export async function parseVoiceEntryWithGemini(input: {
  audioBase64?: string;
  audioMimeType?: string;
  text?: string;
  drivers: TaxiDriver[];
  defaultBoundary: number;
  defaultCashbond: number;
  todayIso: string;
}): Promise<ParsedVoiceEntry> {
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  const rawAudio = typeof input.audioBase64 === 'string' ? input.audioBase64.trim() : '';

  if (!text && !rawAudio) {
    throw new GeminiValidationError('Record voice audio or enter a quick Taglish command.');
  }

  const parts: Array<Record<string, unknown>> = [];

  if (rawAudio) {
    const { base64, inferredMime } = stripDataUrlPrefix(rawAudio);
    if (base64.length > MAX_MEDIA_BASE64_CHARS) {
      throw new GeminiValidationError('Audio clip is too large (max ~6 MB). Keep voice notes under 60 seconds.');
    }
    const mime = normalizeMime(input.audioMimeType || inferredMime || 'audio/webm');
    if (!ALLOWED_AUDIO_MIMES.has(mime)) {
      throw new GeminiValidationError(`Unsupported audio format (${mime}).`);
    }
    parts.push({
      inlineData: {
        mimeType: mime,
        data: base64,
      },
    });
  }

  const driverListStr =
    input.drivers.length > 0
      ? input.drivers.map((d) => `${d.name} (id: ${d.id})`).join(', ')
      : 'None registered yet';

  const promptLines = [
    `Today's date (Asia/Manila): ${input.todayIso}.`,
    `Known Taxi Drivers: ${driverListStr}.`,
    `Default Taxi Boundary: PHP ${input.defaultBoundary}. Default Daily Cashbond: PHP ${input.defaultCashbond}.`,
    'Transcribe the Taglish/English voice recording (or use the provided text) and classify into ONE intent:',
    '1. "unit_booking": A Unit 4-224 transient inn reservation (guest name, platform, check-in, check-out, total amount, DP, notes).',
    '2. "taxi_day": A taxi driver boundary / remittance / driving shift log (date, driverName, boundary amount, cashbond amount, optional note). If the user says "nag-remit ng boundary" without specifying a number, use the Default Taxi Boundary and Default Daily Cashbond.',
    '3. "taxi_wednesday_note": A Wednesday coding-day maintenance note / reminder (e.g., "Wednesday note: pa-change oil", "pa-check brakes sa Wednesday"). Set date to the mentioned Wednesday or the next upcoming Wednesday (or today if today is Wednesday) in YYYY-MM-DD.',
    '4. "ops_question": A question or lookup about Unit 4-224 available dates, bookings, guest balances, profit/revenue, Taxi boundary/expenses, or PMS/LTO/maintenance status (e.g., "Anong available dates sa 4-224?", "Sino may balance this week?", "Magkano kita natin this month?"). Put the clean question in "opsQuestion".',
    '5. "unknown": Cannot determine.',
    'Important: If the user mentions BOTH a boundary remittance today AND a Wednesday note, pick the primary action or put the Wednesday note into taxiWednesdayNote while filling taxiDay if applicable—set intent to the primary one.',
  ];

  if (text) {
    promptLines.push('', 'User command text:', text);
  }

  parts.push({ text: promptLines.join('\n') });

  const schema = {
    type: 'OBJECT',
    properties: {
      transcript: { type: 'STRING', description: 'Clean verbatim Taglish/English transcript of what was spoken or typed' },
      intent: { type: 'STRING', description: 'One of: unit_booking, taxi_day, taxi_wednesday_note, ops_question, unknown' },
      summary: { type: 'STRING', description: 'Short 1-sentence confirmation summary' },
      opsQuestion: { type: 'STRING', description: 'Clean Taglish/English question when intent is ops_question' },
      bookingWho: { type: 'STRING' },
      bookingWhere: { type: 'STRING' },
      bookingWhen: { type: 'STRING' },
      bookingUntilWhen: { type: 'STRING' },
      bookingAmount: { type: 'NUMBER' },
      bookingDp: { type: 'NUMBER' },
      bookingNotes: { type: 'STRING' },
      taxiDate: { type: 'STRING' },
      taxiDriverName: { type: 'STRING' },
      taxiBoundary: { type: 'NUMBER' },
      taxiCashbond: { type: 'NUMBER' },
      taxiNote: { type: 'STRING' },
      wednesdayDate: { type: 'STRING' },
      wednesdayDriverName: { type: 'STRING' },
      wednesdayNoteText: { type: 'STRING' },
    },
    required: ['transcript', 'intent', 'summary'],
  };

  const rawJson = await callGeminiGenerateContent({
    systemInstruction:
      'You are a bilingual Taglish/English voice command parser for CK-Planner (managing Unit 4-224 transient inn bookings and Baguio Taxi boundary/maintenance logs). Output clean JSON matching the schema.',
    parts,
    responseSchema: schema,
    temperature: 0.1,
  });

  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const rawIntent = typeof parsed.intent === 'string' ? parsed.intent.trim() : 'unknown';
  const intent: VoiceEntryIntent =
    rawIntent === 'unit_booking' ||
    rawIntent === 'taxi_day' ||
    rawIntent === 'taxi_wednesday_note' ||
    rawIntent === 'ops_question'
      ? rawIntent
      : 'unknown';

  const matchDriver = (spokenName: unknown): TaxiDriver | undefined => {
    if (typeof spokenName !== 'string' || !spokenName.trim()) return undefined;
    const needle = spokenName.trim().toLowerCase().replace(/^(kuya|mang|sir|boss)\s+/i, '');
    return (
      input.drivers.find((d) => d.name.toLowerCase() === needle) ||
      input.drivers.find((d) => d.name.toLowerCase().includes(needle) || needle.includes(d.name.toLowerCase()))
    );
  };

  const result: ParsedVoiceEntry = {
    transcript: typeof parsed.transcript === 'string' ? parsed.transcript.trim() : text,
    intent,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : 'Voice command parsed.',
  };

  if (intent === 'ops_question') {
    const rawQuestion = typeof parsed.opsQuestion === 'string' ? parsed.opsQuestion.trim() : '';
    result.opsQuestion = rawQuestion || result.transcript;
  }

  if (intent === 'unit_booking') {
    result.booking = {
      who: typeof parsed.bookingWho === 'string' ? parsed.bookingWho.trim() : '',
      where: normalizePlatform(parsed.bookingWhere),
      when: isIsoDate(parsed.bookingWhen) ? parsed.bookingWhen.trim() : '',
      untilWhen: isIsoDate(parsed.bookingUntilWhen) ? parsed.bookingUntilWhen.trim() : '',
      amount: cleanNonNegativeNumber(parsed.bookingAmount),
      dp: cleanNonNegativeNumber(parsed.bookingDp),
      notes: typeof parsed.bookingNotes === 'string' ? parsed.bookingNotes.trim() : '',
    };
  }

  if (intent === 'taxi_day' || (typeof parsed.taxiDriverName === 'string' && parsed.taxiDriverName.trim())) {
    const matched = matchDriver(parsed.taxiDriverName);
    const boundaryNum = cleanNonNegativeNumber(parsed.taxiBoundary);
    const cashbondNum = cleanNonNegativeNumber(parsed.taxiCashbond);
    result.taxiDay = {
      date: isIsoDate(parsed.taxiDate) ? parsed.taxiDate.trim() : input.todayIso,
      driverId: matched?.id ?? null,
      driverName: matched?.name ?? (typeof parsed.taxiDriverName === 'string' ? parsed.taxiDriverName.trim() : ''),
      boundary: boundaryNum > 0 ? boundaryNum : input.defaultBoundary,
      cashbond: cashbondNum > 0 ? cashbondNum : input.defaultCashbond,
      note: typeof parsed.taxiNote === 'string' ? parsed.taxiNote.trim() : '',
    };
  }

  if (
    intent === 'taxi_wednesday_note' ||
    (typeof parsed.wednesdayNoteText === 'string' && parsed.wednesdayNoteText.trim())
  ) {
    const matched = matchDriver(parsed.wednesdayDriverName || parsed.taxiDriverName);
    result.taxiWednesdayNote = {
      date: ensureWednesdayIso(parsed.wednesdayDate, input.todayIso),
      driverId: matched?.id ?? null,
      driverName: matched?.name ?? (typeof parsed.wednesdayDriverName === 'string' ? parsed.wednesdayDriverName.trim() : 'Admin'),
      text: typeof parsed.wednesdayNoteText === 'string' ? parsed.wednesdayNoteText.trim() : '',
    };
  }

  return result;
}

export interface OpsAssistantMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface OpsLiveContext {
  todayIso: string;
  bookings: Booking[];
  unitPreferences: UnitPreferences;
  taxiDrivers: TaxiDriver[];
  taxiDays: TaxiDayEntry[];
  taxiExpenses: TaxiExpense[];
  taxiPettyCash: TaxiPettyCashEntry[];
  taxiSettings: TaxiSettings;
}

function subtractMonthsIso(isoDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const baseDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  baseDate.setUTCMonth(baseDate.getUTCMonth() - months);
  return baseDate.toISOString().slice(0, 10);
}

export function summarizeLiveOpsContext(ctx: OpsLiveContext): string {
  const detailCutoffIso = subtractMonthsIso(ctx.todayIso, 12);

  const activeBookings = ctx.bookings
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => a.when.localeCompare(b.when));

  // All-time monthly totals kept intact for YoY comparisons
  const bookingsByMonth: Record<string, { count: number; revenue: number; dp: number; balance: number }> = {};
  for (const b of activeBookings) {
    const ym = b.when.slice(0, 7);
    if (!bookingsByMonth[ym]) bookingsByMonth[ym] = { count: 0, revenue: 0, dp: 0, balance: 0 };
    const amt = Number(b.amount || 0);
    const dp = Number(b.dp || 0);
    bookingsByMonth[ym].count += 1;
    bookingsByMonth[ym].revenue += amt;
    bookingsByMonth[ym].dp += dp;
    bookingsByMonth[ym].balance += Math.max(0, amt - dp);
  }

  const taxiByMonth: Record<string, { daysDriven: number; boundary: number; cashbond: number; approvedExpenses: number; net: number }> = {};
  for (const d of ctx.taxiDays) {
    const ym = d.date.slice(0, 7);
    if (!taxiByMonth[ym]) taxiByMonth[ym] = { daysDriven: 0, boundary: 0, cashbond: 0, approvedExpenses: 0, net: 0 };
    if (d.driverId) taxiByMonth[ym].daysDriven += 1;
    taxiByMonth[ym].boundary += Number(d.boundary || 0);
    taxiByMonth[ym].cashbond += Number(d.cashbond || 0);
  }
  for (const e of ctx.taxiExpenses) {
    if (e.status === 'rejected' || e.status === 'pending') continue;
    const ym = e.date.slice(0, 7);
    if (!taxiByMonth[ym]) taxiByMonth[ym] = { daysDriven: 0, boundary: 0, cashbond: 0, approvedExpenses: 0, net: 0 };
    taxiByMonth[ym].approvedExpenses += Number(e.amount || 0);
  }
  for (const ym of Object.keys(taxiByMonth)) {
    taxiByMonth[ym].net = taxiByMonth[ym].boundary - taxiByMonth[ym].approvedExpenses;
  }

  const pendingExpenses = ctx.taxiExpenses.filter((e) => e.status === 'pending');

  // Detailed records windowed to last 12 months + all future
  const compactBookings = activeBookings
    .filter((b) => (b.untilWhen || b.when) >= detailCutoffIso)
    .map((b) => ({
      who: b.who,
      where: b.where,
      when: b.when,
      untilWhen: b.untilWhen,
      status: b.status,
      amount: b.amount ?? 0,
      dp: b.dp ?? 0,
      balance: Math.max(0, (b.amount ?? 0) - (b.dp ?? 0)),
      notes: b.notes ? b.notes.slice(0, 100) : '',
    }));

  const recentTaxiDays = [...ctx.taxiDays]
    .filter((d) => d.date >= detailCutoffIso)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((d) => ({
      date: d.date,
      driver: d.driverName,
      boundary: d.boundary,
      expectedBoundary: d.expectedBoundary ?? d.boundary,
      shortSettled: d.shortSettled ?? false,
      cashbond: d.cashbond,
      note: d.note || '',
      wedNotes: (d.wednesdayNotes || []).map((n) => `${n.driverName}: ${n.text}`),
      odometer: d.odometerReading ?? null,
    }));

  const snapshot = {
    todayIso: ctx.todayIso,
    unit4224Rates: {
      weekdayRate: ctx.unitPreferences.weekdayRate,
      weekendRate: ctx.unitPreferences.weekendRate,
    },
    unitMonthlySummary: bookingsByMonth,
    activeBookings: compactBookings,
    taxiSettings: {
      defaultBoundary: ctx.taxiSettings.defaultBoundary,
      defaultCashbond: ctx.taxiSettings.defaultCashbond,
      pmsIntervalKm: ctx.taxiSettings.pmsIntervalKm,
      lastPmsOdometer: ctx.taxiSettings.lastPmsOdometer,
      ltoExpiry: ctx.taxiSettings.ltoExpiry,
      franchiseExpiry: ctx.taxiSettings.franchiseExpiry,
      insuranceExpiry: ctx.taxiSettings.insuranceExpiry,
    },
    taxiDrivers: ctx.taxiDrivers.map((d) => ({
      name: d.name,
      initialCashbond: d.initialCashbond,
      cashbondCap: d.cashbondCap ?? null,
      deductionsCount: d.deductions.length,
    })),
    taxiMonthlySummary: taxiByMonth,
    pendingTaxiExpenses: pendingExpenses.map((e) => ({
      date: e.date,
      category: e.category,
      amount: e.amount,
      description: e.description,
      submittedBy: e.submittedByLabel || e.submittedBy,
    })),
    recentTaxiDays,
  };

  return JSON.stringify(snapshot);
}

function buildOpsAssistantOptions(input: {
  question: string;
  history?: OpsAssistantMessage[];
  context: OpsLiveContext;
}): GeminiGenerateOptions {
  const question = input.question.trim();
  if (!question || question.length > 1500) {
    throw new GeminiValidationError('Ask a question up to 1,500 characters.');
  }

  const liveJson = summarizeLiveOpsContext(input.context);
  const recentHistory = (input.history || [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Admin' : 'Assistant'}: ${m.text.slice(0, 600)}`)
    .join('\n');

  const prompt = [
    'LIVE CK-PLANNER DATA (JSON):',
    liveJson,
    '',
    'Key Baguio / Philippine peak weekends to consider when asked about holiday weekends:',
    '- New Year weekend (Jan 1–4), Chinese New Year, Panagbenga Festival (Feb weekends, esp. Grand Float & Street Dance last weekend of Feb), Holy Week (Maundy Thursday–Easter Sunday), Araw ng Kagitingan (Apr 9), Labor Day (May 1), Independence Day (Jun 12), Baguio Day (Sep 1), Undas / All Saints (Oct 31–Nov 2), Bonifacio Day (Nov 30), Christmas & Year-End (Dec 24–31).',
    recentHistory ? `\nCONVERSATION SO FAR:\n${recentHistory}` : '',
    `\nADMIN QUESTION:\n${question}`,
  ].join('\n');

  return {
    systemInstruction:
      'You are the CK-Planner Admin Ops & Profit Assistant for CK Transient Inn (Unit 4-224, Baguio City) and the owner\'s Baguio Taxi operation. Answer concisely, accurately, and directly from the LIVE JSON data provided. Use Philippine Peso (₱) formatting with commas. Never invent bookings, drivers, or figures not in the JSON. Use clean short bullet points when listing multiple dates, guests, or comparisons.',
    parts: [{ text: prompt }],
    temperature: 0.2,
  };
}

export async function askAdminOpsAssistant(input: {
  question: string;
  history?: OpsAssistantMessage[];
  context: OpsLiveContext;
}): Promise<string> {
  return callGeminiGenerateContent(buildOpsAssistantOptions(input));
}

export async function streamAdminOpsAssistant(
  input: {
    question: string;
    history?: OpsAssistantMessage[];
    context: OpsLiveContext;
  },
  onChunk: (delta: string) => void,
  signal?: AbortSignal
): Promise<string> {
  return callGeminiStreamGenerateContent(buildOpsAssistantOptions(input), onChunk, signal);
}

export function normalizeTextForSpeech(rawText: string): string {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[•*-]\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/₱\s*([0-9][0-9,]*(?:\.[0-9]+)?)/g, '$1 pesos')
    .replace(/₱/g, 'pesos ')
    .replace(/\s*(?:→|->)\s*/g, ' to ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (/[.!?]$/.test(line) ? line : `${line}.`))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= MAX_TTS_INPUT_CHARS) return cleaned;
  const sliced = cleaned.slice(0, MAX_TTS_INPUT_CHARS);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 200 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function getGeminiInteractionsEndpoint(): string {
  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  return `https://${host}/v1beta/interactions`;
}

export interface GeminiTtsResult {
  audioBase64: string;
  mimeType: string;
  model: string;
  voice: string;
}

export async function synthesizeOpsSpeechWithGemini(
  input: { text: string; voice?: string },
  externalSignal?: AbortSignal
): Promise<GeminiTtsResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'GEMINI_API_KEY is not set. Add GEMINI_API_KEY to your .env (local) and Vercel Environment Variables.'
    );
  }

  const speechText = normalizeTextForSpeech(typeof input.text === 'string' ? input.text : '');
  if (!speechText) {
    throw new GeminiValidationError('Provide answer text to synthesize.');
  }

  const model =
    (process.env.GEMINI_TTS_MODEL || DEFAULT_GEMINI_TTS_MODEL).trim() || DEFAULT_GEMINI_TTS_MODEL;
  const voice =
    (input.voice || process.env.GEMINI_TTS_VOICE || DEFAULT_GEMINI_TTS_VOICE).trim() ||
    DEFAULT_GEMINI_TTS_VOICE;

  const payload = {
    model,
    input: [
      {
        type: 'user_input',
        content: [
          {
            type: 'text',
            text: speechText,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'clear, warm, natural Filipino-English assistant',
              },
            ],
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [{ voice }],
    },
  };

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, GEMINI_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeout);
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    let response: globalThis.Response;
    try {
      response = await fetch(getGeminiInteractionsEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (externalSignal?.aborted) {
        const abortErr = new Error('Request aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
        throw new Error('Gemini TTS request timed out. Please try again.');
      }
      throw new Error('Could not reach Gemini TTS API. Check server network connectivity.');
    }

    const rawText = await response.text();
    let parsedBody: Record<string, unknown> = {};
    try {
      parsedBody = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      // ignore
    }

    if (!response.ok) {
      const errObj = parsedBody.error as { message?: string } | undefined;
      const message = errObj?.message || `Gemini TTS API returned HTTP ${response.status}`;
      throw new Error(message);
    }

    const steps = Array.isArray(parsedBody.steps)
      ? (parsedBody.steps as Array<{
          type?: string;
          content?: Array<{ type?: string; data?: string; mime_type?: string }>;
        }>)
      : [];

    let audioBase64 = '';
    let mimeType = 'audio/wav';
    for (let stepIdx = steps.length - 1; stepIdx >= 0; stepIdx--) {
      const step = steps[stepIdx];
      if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
      for (let itemIdx = step.content.length - 1; itemIdx >= 0; itemIdx--) {
        const contentItem = step.content[itemIdx];
        if (contentItem?.type === 'audio' && typeof contentItem.data === 'string' && contentItem.data.trim()) {
          audioBase64 = contentItem.data.trim();
          if (typeof contentItem.mime_type === 'string' && contentItem.mime_type.trim()) {
            mimeType = contentItem.mime_type.trim();
          }
          break;
        }
      }
      if (audioBase64) break;
    }

    if (!audioBase64) {
      throw new Error('Gemini TTS returned no audio data.');
    }

    return { audioBase64, mimeType, model, voice };
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
