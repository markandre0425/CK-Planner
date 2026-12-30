import {
  BookingPlatform,
  BookingRecord,
  BookingStatus,
  BoothLayout,
  BoothPhotoRecord,
  BoothSessionResponse,
  CreateBookingPayload,
  UpdateBookingPayload,
  AvailabilityCheckResponse,
  CreateTaxiExpensePayload,
  CreateTaxiPettyCashPayload,
  CreateTaxiStaffPayload,
  UpdateTaxiExpensePayload,
  UpdateTaxiStaffPayload,
  SaveTaxiDayPayload,
  TaxiDayEntry,
  TaxiDeductionType,
  TaxiDriver,
  TaxiDriverColor,
  TaxiExpense,
  TaxiPettyCashEntry,
  TaxiSettings,
  TaxiStaffAccount,
  TaxiStaffListResponse,
  TaxiStateResponse,
  TaxiWednesdayChecklist,
  UpdateTaxiSettingsPayload,
  UnitPreferences,
  UpdateUnitPreferencesPayload,
  UnitIcalConfig,
  IcalSyncResponse,
} from './types.js';

const API_BASE_URL = '/api';

export class UnauthorizedError extends Error {
  constructor(message = 'Session expired. Please sign in again.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export type SessionRole = 'admin' | 'viewer';

export interface SessionStatus {
  authenticated: boolean;
  username?: string;
  role?: SessionRole;
}

async function parseJsonSafe(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function fetchSession(): Promise<SessionStatus> {
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error(`Failed to check session: ${response.statusText}`);
  }
  return (await response.json()) as SessionStatus;
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<SessionStatus> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    if (typeof body.error === 'string') {
      throw new Error(body.error);
    }
    throw new Error(
      response.status >= 500
        ? 'Server error. Check Vercel runtime logs.'
        : 'Invalid username or password.'
    );
  }
  return body as unknown as SessionStatus;
}

export async function logoutAdmin(): Promise<void> {
  await fetch(`${API_BASE_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export async function fetchAllBookings(): Promise<BookingRecord[]> {
  const response = await fetch(`${API_BASE_URL}/bookings`, {
    credentials: 'include',
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch bookings: ${response.statusText}`);
  }
  const responseBody = await response.json();
  return responseBody.bookings || [];
}

export async function createNewBooking(
  payload: CreateBookingPayload
): Promise<BookingRecord> {
  const response = await fetch(`${API_BASE_URL}/bookings`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const responseBody = await parseJsonSafe(response);

  if (!response.ok) {
    const errorMessage =
      (typeof responseBody.message === 'string' && responseBody.message) ||
      (typeof responseBody.error === 'string' && responseBody.error) ||
      'Failed to create booking';
    throw new Error(errorMessage);
  }

  return responseBody.booking as BookingRecord;
}

export async function updateBooking(
  bookingId: string,
  payload: UpdateBookingPayload
): Promise<BookingRecord> {
  const response = await fetch(`${API_BASE_URL}/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const responseBody = await parseJsonSafe(response);
  if (!response.ok) {
    const errorMessage =
      (typeof responseBody.message === 'string' && responseBody.message) ||
      (typeof responseBody.error === 'string' && responseBody.error) ||
      'Failed to update booking';
    throw new Error(errorMessage);
  }

  return responseBody.booking as BookingRecord;
}

export async function updateBookingStatus(
  bookingId: string,
  status: BookingStatus
): Promise<BookingRecord> {
  return updateBooking(bookingId, { status });
}

export async function fetchUnitPreferences(): Promise<UnitPreferences> {
  const response = await fetch(`${API_BASE_URL}/unit/preferences`, {
    credentials: 'include',
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to load unit preferences'
    );
  }
  return body.preferences as UnitPreferences;
}

export async function saveUnitPreferences(
  patch: UpdateUnitPreferencesPayload
): Promise<UnitPreferences> {
  const response = await fetch(`${API_BASE_URL}/unit/preferences`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to save unit preferences'
    );
  }
  return body.preferences as UnitPreferences;
}

export async function fetchIcalConfig(): Promise<UnitIcalConfig> {
  const response = await fetch(`${API_BASE_URL}/ical/config`, {
    credentials: 'include',
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to load iCal settings'
    );
  }
  return body.config as UnitIcalConfig;
}

export async function addIcalFeed(payload: {
  platform: BookingPlatform;
  label: string;
  url: string;
}): Promise<UnitIcalConfig> {
  const response = await fetch(`${API_BASE_URL}/ical/feeds`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to add iCal feed'
    );
  }
  return body.config as UnitIcalConfig;
}

export async function deleteIcalFeed(feedId: string): Promise<UnitIcalConfig> {
  const response = await fetch(
    `${API_BASE_URL}/ical/feeds/${encodeURIComponent(feedId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    }
  );
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to remove iCal feed'
    );
  }
  return body.config as UnitIcalConfig;
}

export async function syncIcalFeeds(): Promise<IcalSyncResponse> {
  const response = await fetch(`${API_BASE_URL}/ical/sync`, {
    method: 'POST',
    credentials: 'include',
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to sync iCal feeds'
    );
  }
  return body as unknown as IcalSyncResponse;
}

export async function deleteBookingById(bookingId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/bookings/${bookingId}`, {
    method: 'DELETE',
    credentials: 'include',
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    const responseBody = await parseJsonSafe(response);
    throw new Error(
      typeof responseBody.error === 'string'
        ? responseBody.error
        : 'Failed to delete booking'
    );
  }
}

export async function checkDatesAvailability(
  when: string,
  untilWhen: string,
  excludeId?: string
): Promise<AvailabilityCheckResponse> {
  const queryParams = new URLSearchParams({ when, untilWhen });
  if (excludeId) {
    queryParams.append('excludeId', excludeId);
  }

  const response = await fetch(
    `${API_BASE_URL}/check-availability?${queryParams.toString()}`,
    { credentials: 'include' }
  );
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (!response.ok) {
    throw new Error('Failed to verify dates availability');
  }

  const availabilityResult =
    (await response.json()) as AvailabilityCheckResponse;
  return availabilityResult;
}

async function requestTaxiJson<T>(
  path: string,
  init?: RequestInit,
  fallbackError = 'Taxi request failed'
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    const errorMessage =
      (typeof body.message === 'string' && body.message) ||
      (typeof body.error === 'string' && body.error) ||
      fallbackError;
    throw new Error(errorMessage);
  }

  return body as T;
}

export async function fetchTaxiState(signal?: AbortSignal): Promise<TaxiStateResponse> {
  const statePayload = await requestTaxiJson<{
    drivers?: TaxiDriver[];
    days?: TaxiDayEntry[];
    expenses?: TaxiExpense[];
    pettyCash?: TaxiPettyCashEntry[];
    settings?: TaxiSettings;
  }>(
    '/taxi/state',
    signal ? { signal } : undefined,
    'Failed to load taxi planner'
  );
  return {
    drivers: statePayload.drivers || [],
    days: statePayload.days || [],
    expenses: statePayload.expenses || [],
    pettyCash: statePayload.pettyCash || [],
    settings: {
      defaultBoundary: statePayload.settings?.defaultBoundary ?? 1700,
      defaultCashbond: statePayload.settings?.defaultCashbond ?? 100,
      pettyCashLowThreshold: statePayload.settings?.pettyCashLowThreshold ?? 500,
      pmsIntervalKm: statePayload.settings?.pmsIntervalKm ?? 5000,
      lastPmsOdometer: statePayload.settings?.lastPmsOdometer ?? null,
      ltoExpiry: statePayload.settings?.ltoExpiry ?? null,
      franchiseExpiry: statePayload.settings?.franchiseExpiry ?? null,
      insuranceExpiry: statePayload.settings?.insuranceExpiry ?? null,
      updatedAt: statePayload.settings?.updatedAt,
    },
  };
}

export async function fetchPublicTaxiState(signal?: AbortSignal): Promise<TaxiStateResponse> {
  const publicPayload = await requestTaxiJson<{
    drivers?: TaxiDriver[];
    days?: TaxiDayEntry[];
    expenses?: TaxiExpense[];
    reminders?: {
      pmsIntervalKm?: number;
      lastPmsOdometer?: number | null;
      ltoExpiry?: string | null;
      franchiseExpiry?: string | null;
      insuranceExpiry?: string | null;
    };
  }>(
    '/taxi/public',
    signal ? { signal } : undefined,
    'Failed to load taxi planner'
  );
  return {
    drivers: publicPayload.drivers || [],
    days: publicPayload.days || [],
    expenses: publicPayload.expenses || [],
    pettyCash: [],
    settings: {
      defaultBoundary: 0,
      defaultCashbond: 0,
      pettyCashLowThreshold: 500,
      pmsIntervalKm: publicPayload.reminders?.pmsIntervalKm ?? 5000,
      lastPmsOdometer: publicPayload.reminders?.lastPmsOdometer ?? null,
      ltoExpiry: publicPayload.reminders?.ltoExpiry ?? null,
      franchiseExpiry: publicPayload.reminders?.franchiseExpiry ?? null,
      insuranceExpiry: publicPayload.reminders?.insuranceExpiry ?? null,
    },
  };
}

export async function updateTaxiSettings(
  patch: UpdateTaxiSettingsPayload
): Promise<TaxiSettings> {
  const responsePayload = await requestTaxiJson<{ settings: TaxiSettings }>(
    '/taxi/settings',
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    'Failed to update default taxi settings'
  );
  return responsePayload.settings;
}

export async function createTaxiDriver(
  name: string,
  initialCashbond = 0,
  cashbondCap: number | null = null
): Promise<TaxiDriver> {
  const data = await requestTaxiJson<{ driver: TaxiDriver }>(
    '/taxi/drivers',
    {
      method: 'POST',
      body: JSON.stringify({ name, initialCashbond, cashbondCap }),
    },
    'Failed to add driver'
  );
  return data.driver;
}

export async function updateTaxiDriverCashbond(
  driverId: string,
  payload: { initialCashbond?: number; cashbondCap?: number | null }
): Promise<TaxiDriver> {
  const driverResponse = await requestTaxiJson<{ driver: TaxiDriver }>(
    `/taxi/drivers/${encodeURIComponent(driverId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    'Failed to update driver cashbond'
  );
  return driverResponse.driver;
}

export async function updateTaxiDriverColor(
  driverId: string,
  color: TaxiDriverColor
): Promise<TaxiDriver> {
  const colorResponse = await requestTaxiJson<{ driver: TaxiDriver }>(
    `/taxi/drivers/${encodeURIComponent(driverId)}/color`,
    {
      method: 'PATCH',
      body: JSON.stringify({ color }),
    },
    'Failed to update driver color'
  );
  return colorResponse.driver;
}

export async function deleteTaxiDriver(driverId: string): Promise<void> {
  await requestTaxiJson<Record<string, unknown>>(
    `/taxi/drivers/${encodeURIComponent(driverId)}`,
    { method: 'DELETE' },
    'Failed to remove driver'
  );
}

export async function addTaxiDeduction(
  driverId: string,
  payload: { date: string; amount: number; reason: string; type?: TaxiDeductionType }
): Promise<TaxiDriver> {
  const data = await requestTaxiJson<{ driver: TaxiDriver }>(
    `/taxi/drivers/${encodeURIComponent(driverId)}/deductions`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to record cashbond entry'
  );
  return data.driver;
}

export async function deleteTaxiDeduction(
  driverId: string,
  deductionId: string
): Promise<TaxiDriver> {
  const data = await requestTaxiJson<{ driver: TaxiDriver }>(
    `/taxi/drivers/${encodeURIComponent(driverId)}/deductions/${encodeURIComponent(deductionId)}`,
    { method: 'DELETE' },
    'Failed to remove cashbond entry'
  );
  return data.driver;
}

export async function saveTaxiDay(
  date: string,
  payload: SaveTaxiDayPayload
): Promise<TaxiDayEntry | null> {
  const data = await requestTaxiJson<{ day: TaxiDayEntry | null }>(
    `/taxi/days/${encodeURIComponent(date)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    'Failed to save taxi day'
  );
  return data.day ?? null;
}

export async function createTaxiExpense(
  payload: CreateTaxiExpensePayload
): Promise<TaxiExpense> {
  const data = await requestTaxiJson<{ expense: TaxiExpense }>(
    '/taxi/expenses',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to save expense'
  );
  return data.expense;
}

export async function updateTaxiExpense(
  expenseId: string,
  payload: UpdateTaxiExpensePayload
): Promise<TaxiExpense> {
  const responsePayload = await requestTaxiJson<{ expense: TaxiExpense }>(
    `/taxi/expenses/${encodeURIComponent(expenseId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    'Failed to update expense'
  );
  return responsePayload.expense;
}

export async function deleteTaxiExpense(expenseId: string): Promise<void> {
  await requestTaxiJson<Record<string, unknown>>(
    `/taxi/expenses/${encodeURIComponent(expenseId)}`,
    { method: 'DELETE' },
    'Failed to delete expense'
  );
}

export async function createTaxiPettyCashEntry(
  payload: CreateTaxiPettyCashPayload
): Promise<TaxiPettyCashEntry> {
  const data = await requestTaxiJson<{ entry: TaxiPettyCashEntry }>(
    '/taxi/petty-cash',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to save petty cash entry'
  );
  return data.entry;
}

export async function deleteTaxiPettyCashEntry(entryId: string): Promise<void> {
  await requestTaxiJson<Record<string, unknown>>(
    `/taxi/petty-cash/${encodeURIComponent(entryId)}`,
    { method: 'DELETE' },
    'Failed to delete petty cash entry'
  );
}

export async function submitStaffTaxiExpense(
  payload: CreateTaxiExpensePayload
): Promise<TaxiExpense> {
  const data = await requestTaxiJson<{ expense: TaxiExpense }>(
    '/taxi/expenses/submit',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to submit maintenance request'
  );
  return data.expense;
}

export async function cancelStaffPendingExpense(expenseId: string): Promise<void> {
  await requestTaxiJson<Record<string, unknown>>(
    `/taxi/expenses/pending/${encodeURIComponent(expenseId)}`,
    { method: 'DELETE' },
    'Failed to cancel pending submission'
  );
}

export async function addTaxiWednesdayNote(
  date: string,
  payload: { driverId: string | null; text: string }
): Promise<TaxiDayEntry> {
  const noteResponse = await requestTaxiJson<{ day: TaxiDayEntry }>(
    `/taxi/wednesday/${encodeURIComponent(date)}/notes`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to add Wednesday note'
  );
  return noteResponse.day;
}

export async function deleteTaxiWednesdayNote(
  date: string,
  noteId: string
): Promise<TaxiDayEntry | null> {
  const noteResponse = await requestTaxiJson<{ day: TaxiDayEntry | null }>(
    `/taxi/wednesday/${encodeURIComponent(date)}/notes/${encodeURIComponent(noteId)}`,
    { method: 'DELETE' },
    'Failed to remove Wednesday note'
  );
  return noteResponse.day ?? null;
}

export async function saveTaxiWednesdayOdometer(
  date: string,
  odometerReading: number | null
): Promise<TaxiDayEntry | null> {
  const odoResponse = await requestTaxiJson<{ day: TaxiDayEntry | null }>(
    `/taxi/wednesday/${encodeURIComponent(date)}/odometer`,
    {
      method: 'PATCH',
      body: JSON.stringify({ odometerReading }),
    },
    'Failed to save odometer reading'
  );
  return odoResponse.day ?? null;
}

export async function saveTaxiWednesdayChecklist(
  date: string,
  checklist: Omit<TaxiWednesdayChecklist, 'updatedBy' | 'updatedAt'> | null
): Promise<TaxiDayEntry | null> {
  const checklistResponse = await requestTaxiJson<{ day: TaxiDayEntry | null }>(
    `/taxi/wednesday/${encodeURIComponent(date)}/checklist`,
    {
      method: 'PATCH',
      body: JSON.stringify({ checklist }),
    },
    'Failed to save inspection checklist'
  );
  return checklistResponse.day ?? null;
}

export async function fetchTaxiStaffAccounts(): Promise<TaxiStaffListResponse> {
  const response = await requestTaxiJson<{
    accounts?: TaxiStaffAccount[];
    envFallbackCount?: number;
  }>('/taxi/staff', undefined, 'Failed to load staff accounts');
  return {
    accounts: response.accounts || [],
    envFallbackCount: response.envFallbackCount ?? 0,
  };
}

export async function createTaxiStaffAccount(
  payload: CreateTaxiStaffPayload
): Promise<TaxiStaffAccount> {
  const response = await requestTaxiJson<{ account: TaxiStaffAccount }>(
    '/taxi/staff',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to create staff login'
  );
  return response.account;
}

export async function updateTaxiStaffAccount(
  accountId: string,
  payload: UpdateTaxiStaffPayload
): Promise<TaxiStaffAccount> {
  const response = await requestTaxiJson<{ account: TaxiStaffAccount }>(
    `/taxi/staff/${encodeURIComponent(accountId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    'Failed to update staff login'
  );
  return response.account;
}

export async function deleteTaxiStaffAccount(accountId: string): Promise<void> {
  await requestTaxiJson<Record<string, unknown>>(
    `/taxi/staff/${encodeURIComponent(accountId)}`,
    { method: 'DELETE' },
    'Failed to delete staff login'
  );
}

export interface AiParsedBookingResponse {
  success: boolean;
  draft: {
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
  };
  availability: AvailabilityCheckResponse | null;
}

export interface AiVoiceEntryResponse {
  success: boolean;
  result: {
    transcript: string;
    intent: 'unit_booking' | 'taxi_day' | 'taxi_wednesday_note' | 'ops_question' | 'unknown';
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
  };
  availability: AvailabilityCheckResponse | null;
  drivers: Array<{ id: string; name: string }>;
}

export interface OpsAssistantMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiStreamHandlers {
  onStatus?: (text: string) => void;
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
}

async function postSseJson<T>(
  path: string,
  payload: unknown,
  handlers: AiStreamHandlers,
  fallbackError: string
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}?stream=1`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(payload),
    signal: handlers.signal,
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text/event-stream')) {
    const body = await parseJsonSafe(response);
    if (!response.ok) {
      const errorMessage =
        (typeof body.message === 'string' && body.message) ||
        (typeof body.error === 'string' && body.error) ||
        fallbackError;
      throw new Error(errorMessage);
    }
    return body as T;
  }

  if (!response.body) {
    throw new Error(fallbackError);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let donePayload: T | null = null;

  const processFrame = (rawFrame: string) => {
    const trimmed = rawFrame.trim();
    if (!trimmed) return;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
    } catch {
      return;
    }
    if (eventName === 'status' && typeof data.text === 'string') {
      handlers.onStatus?.(data.text);
    } else if (eventName === 'chunk' && typeof data.text === 'string') {
      handlers.onChunk?.(data.text);
    } else if (eventName === 'error') {
      throw new Error(typeof data.error === 'string' ? data.error : fallbackError);
    } else if (eventName === 'done') {
      donePayload = data as T;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      processFrame(frame);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    processFrame(buffer);
  }

  if (donePayload === null) {
    throw new Error(fallbackError);
  }
  return donePayload;
}

export async function parseBookingWithAi(payload: {
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  excludeId?: string;
}): Promise<AiParsedBookingResponse> {
  return requestTaxiJson<AiParsedBookingResponse>(
    '/ai/parse-booking',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to parse booking with Gemini AI'
  );
}

export async function parseVoiceEntryWithAi(
  payload: {
    audioBase64?: string;
    audioMimeType?: string;
    text?: string;
  },
  options?: AiStreamHandlers
): Promise<AiVoiceEntryResponse> {
  if (options?.onStatus || options?.signal) {
    return postSseJson<AiVoiceEntryResponse>(
      '/ai/voice-entry',
      payload,
      options,
      'Failed to process voice entry with Gemini AI'
    );
  }
  return requestTaxiJson<AiVoiceEntryResponse>(
    '/ai/voice-entry',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to process voice entry with Gemini AI'
  );
}

export async function askOpsAssistant(
  question: string,
  history: OpsAssistantMessage[],
  options?: AiStreamHandlers
): Promise<{ answer: string; generatedAt: string }> {
  if (options?.onStatus || options?.onChunk || options?.signal) {
    return postSseJson<{ answer: string; generatedAt: string }>(
      '/ai/ops-assistant',
      { question, history },
      options,
      'Failed to query Admin Ops Assistant'
    );
  }
  return requestTaxiJson<{ answer: string; generatedAt: string }>(
    '/ai/ops-assistant',
    {
      method: 'POST',
      body: JSON.stringify({ question, history }),
    },
    'Failed to query Admin Ops Assistant'
  );
}

export interface AiTtsResponse {
  success: boolean;
  audioBase64: string;
  mimeType: string;
  model: string;
  voice: string;
}

export async function synthesizeAiSpeech(
  text: string,
  signal?: AbortSignal
): Promise<AiTtsResponse> {
  return requestTaxiJson<AiTtsResponse>(
    '/ai/tts',
    {
      method: 'POST',
      body: JSON.stringify({ text }),
      ...(signal ? { signal } : {}),
    },
    'Failed to synthesize speech with Gemini TTS'
  );
}

// ── Stay Photo Booth & Google Drive APIs ──

export async function rotateBookingBoothPin(bookingId: string): Promise<BookingRecord> {
  const response = await fetch(
    `${API_BASE_URL}/bookings/${encodeURIComponent(bookingId)}/rotate-booth-pin`,
    {
      method: 'POST',
      credentials: 'include',
    }
  );
  if (response.status === 401) throw new UnauthorizedError();
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Failed to rotate Booth PIN.'
    );
  }
  return body.booking as BookingRecord;
}

export interface BoothDriveStatusResponse {
  configured: boolean;
  connected?: boolean;
  rootFolderId?: string | null;
  folderName?: string;
  error?: string;
}

export async function fetchBoothDriveStatus(): Promise<BoothDriveStatusResponse> {
  const response = await fetch(`${API_BASE_URL}/unit/booth-drive-status`, {
    credentials: 'include',
  });
  if (response.status === 401) throw new UnauthorizedError();
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Failed to check Drive status.');
  }
  return body as unknown as BoothDriveStatusResponse;
}

export async function testBoothDriveConnection(): Promise<BoothDriveStatusResponse> {
  const response = await fetch(`${API_BASE_URL}/unit/booth-drive-test`, {
    method: 'POST',
    credentials: 'include',
  });
  if (response.status === 401) throw new UnauthorizedError();
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Google Drive connection failed.');
  }
  return body as unknown as BoothDriveStatusResponse;
}

export async function fetchBoothSession(params?: {
  token?: string;
  bookingId?: string;
}): Promise<BoothSessionResponse> {
  const query = new URLSearchParams();
  if (params?.token) query.set('token', params.token);
  if (params?.bookingId) query.set('bookingId', params.bookingId);
  const qs = query.toString() ? `?${query.toString()}` : '';
  const response = await fetch(`${API_BASE_URL}/booth/session${qs}`, {
    credentials: 'include',
  });
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    return {
      authenticated: false,
      error: typeof body.error === 'string' ? body.error : 'Unable to open Stay Booth.',
    };
  }
  return body as unknown as BoothSessionResponse;
}

export async function unlockBoothWithPin(pin: string): Promise<BoothSessionResponse> {
  const response = await fetch(`${API_BASE_URL}/booth/unlock-pin`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Invalid Booth PIN.');
  }
  return body as unknown as BoothSessionResponse;
}

export async function logoutBoothSession(): Promise<void> {
  await fetch(`${API_BASE_URL}/booth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export async function fetchBoothPhotos(bookingId?: string): Promise<BoothPhotoRecord[]> {
  const qs = bookingId ? `?bookingId=${encodeURIComponent(bookingId)}` : '';
  const response = await fetch(`${API_BASE_URL}/booth/photos${qs}`, {
    credentials: 'include',
  });
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Failed to load Stay Album.');
  }
  return (body.photos as BoothPhotoRecord[]) || [];
}

export async function uploadBoothPhoto(
  payload: {
    imageDataUrl: string;
    authorName: string;
    layout: BoothLayout;
    frameId: string;
    caption: string;
  },
  bookingId?: string
): Promise<BoothPhotoRecord> {
  const qs = bookingId ? `?bookingId=${encodeURIComponent(bookingId)}` : '';
  const response = await fetch(`${API_BASE_URL}/booth/photos${qs}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Failed to upload photo.');
  }
  return body.photo as BoothPhotoRecord;
}

export async function deleteBoothPhoto(photoId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/booth/photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Failed to delete photo.');
  }
}
