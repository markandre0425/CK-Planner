import crypto from 'node:crypto';
import { MongoClient, Collection, Db } from 'mongodb';
import {
  Booking,
  BoothPhoto,
  IcalFeed,
  TaxiDayEntry,
  TaxiDeduction,
  TaxiDriver,
  TaxiDriverColor,
  TaxiExpense,
  TaxiPettyCashEntry,
  TaxiSettings,
  TaxiStaffAccount,
  TaxiWednesdayChecklist,
  TaxiWednesdayNote,
  UnitArtMode,
  UnitIcalConfig,
  UnitPreferences,
} from './types.js';
import {
  DEFAULT_TAXI_BOUNDARY,
  DEFAULT_TAXI_CASHBOND,
  DEFAULT_TAXI_PETTY_CASH_LOW_THRESHOLD,
  hasWednesdayChecklistItems,
} from './taxiUtils.js';

type BookingDoc = Omit<Booking, 'id'> & { _id: string };
type TaxiDriverDoc = Omit<TaxiDriver, 'id'> & { _id: string };
type TaxiDayDoc = Omit<TaxiDayEntry, 'date'> & { _id: string };
type TaxiExpenseDoc = Omit<TaxiExpense, 'id'> & { _id: string };
type TaxiPettyCashDoc = Omit<TaxiPettyCashEntry, 'id'> & { _id: string };
type TaxiStaffAccountDoc = Omit<TaxiStaffAccount, 'id'> & { _id: string };
type TaxiSettingsDoc = {
  _id: string;
  defaultBoundary?: number;
  defaultCashbond?: number;
  pettyCashLowThreshold?: number;
  pmsIntervalKm?: number;
  lastPmsOdometer?: number | null;
  ltoExpiry?: string | null;
  franchiseExpiry?: string | null;
  insuranceExpiry?: string | null;
  updatedAt: string;
};
type UnitPreferencesDoc = {
  _id: string;
  theme?: string;
  font?: string;
  artMode?: UnitArtMode;
  exportPromoText?: string;
  weekdayRate?: number;
  weekendRate?: number;
  wifiSsid?: string;
  wifiPassword?: string;
  lockboxPin?: string;
  updatedAt: string;
};
type BoothDriveConfigDoc = {
  _id: string;
  rootFolderId: string;
  updatedAt: string;
};
type BoothPhotoDoc = Omit<BoothPhoto, 'id'> & { _id: string };
type RateLimitDoc = {
  _id: string;
  count: number;
  resetAt: number;
  updatedAt: string;
};
type UnitIcalConfigDoc = {
  _id: string;
  exportToken: string;
  feeds?: IcalFeed[];
  updatedAt: string;
};

declare global {
  var __ckMongoClientPromise: Promise<MongoClient> | undefined;
}

function toBooking(doc: BookingDoc): Booking {
  const { _id, ...rest } = doc;
  return {
    id: _id,
    ...rest,
    amount: rest.amount ?? 0,
    dp: rest.dp ?? 0,
  };
}

function toDoc(booking: Booking): BookingDoc {
  const { id, ...rest } = booking;
  return { _id: id, ...rest };
}

function toTaxiDriver(doc: TaxiDriverDoc): TaxiDriver {
  const { _id, ...rest } = doc;
  return {
    id: _id,
    ...rest,
    initialCashbond: rest.initialCashbond ?? 0,
    cashbondCap: rest.cashbondCap ?? null,
    color: rest.color ?? null,
    deductions: (rest.deductions ?? []).map((item) => ({
      ...item,
      type: item.type ?? 'deduction',
    })),
  };
}

function toTaxiDriverDoc(driver: TaxiDriver): TaxiDriverDoc {
  const { id, ...rest } = driver;
  return { _id: id, ...rest };
}

function toTaxiDay(doc: TaxiDayDoc): TaxiDayEntry {
  const { _id, ...rest } = doc;
  return {
    date: _id,
    driverId: rest.driverId ?? null,
    driverName: rest.driverName ?? null,
    boundary: rest.boundary ?? 0,
    expectedBoundary: rest.expectedBoundary ?? 0,
    shortSettled: Boolean(rest.shortSettled),
    cashbond: rest.cashbond ?? 0,
    note: rest.note ?? '',
    wednesdayNotes: rest.wednesdayNotes ?? [],
    wednesdayChecklist: hasWednesdayChecklistItems(rest.wednesdayChecklist)
      ? rest.wednesdayChecklist ?? null
      : null,
    odometerReading:
      typeof rest.odometerReading === 'number' && Number.isFinite(rest.odometerReading)
        ? rest.odometerReading
        : null,
    updatedAt: rest.updatedAt,
  };
}

function toTaxiDayDoc(entry: TaxiDayEntry): TaxiDayDoc {
  const { date, ...rest } = entry;
  return { _id: date, ...rest };
}

function toTaxiExpense(doc: TaxiExpenseDoc): TaxiExpense {
  const { _id, ...rest } = doc;
  return {
    id: _id,
    ...rest,
    paymentSource: rest.paymentSource === 'petty_cash' ? 'petty_cash' : 'owner',
  };
}

function toTaxiExpenseDoc(expense: TaxiExpense): TaxiExpenseDoc {
  const { id, ...rest } = expense;
  return { _id: id, ...rest };
}

function toTaxiPettyCashEntry(doc: TaxiPettyCashDoc): TaxiPettyCashEntry {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

function toTaxiPettyCashDoc(entry: TaxiPettyCashEntry): TaxiPettyCashDoc {
  const { id, ...rest } = entry;
  return { _id: id, ...rest };
}

function toTaxiStaffAccount(doc: TaxiStaffAccountDoc): TaxiStaffAccount {
  const { _id, ...rest } = doc;
  return {
    id: _id,
    username: rest.username,
    usernameLower: rest.usernameLower ?? rest.username.toLowerCase(),
    passwordHash: rest.passwordHash,
    driverId: rest.driverId ?? null,
    active: rest.active !== false,
    tokenVersion:
      typeof rest.tokenVersion === 'number' && Number.isFinite(rest.tokenVersion)
        ? rest.tokenVersion
        : 1,
    lastLoginAt: rest.lastLoginAt ?? null,
    createdAt: rest.createdAt,
    updatedAt: rest.updatedAt,
  };
}

function toTaxiStaffAccountDoc(account: TaxiStaffAccount): TaxiStaffAccountDoc {
  const { id, ...rest } = account;
  return { _id: id, ...rest };
}

async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is required.');
  }

  if (!globalThis.__ckMongoClientPromise) {
    globalThis.__ckMongoClientPromise = new MongoClient(uri).connect().catch((err) => {
      globalThis.__ckMongoClientPromise = undefined;
      throw err;
    });
  }

  const client = await globalThis.__ckMongoClientPromise;
  const dbName = process.env.MONGODB_DB || 'ck_planner';
  return client.db(dbName);
}

async function getBookingsCollection(): Promise<Collection<BookingDoc>> {
  const db = await getDb();
  return db.collection<BookingDoc>('bookings');
}

async function getTaxiDriversCollection(): Promise<Collection<TaxiDriverDoc>> {
  const db = await getDb();
  return db.collection<TaxiDriverDoc>('taxi_drivers');
}

async function getTaxiDaysCollection(): Promise<Collection<TaxiDayDoc>> {
  const db = await getDb();
  return db.collection<TaxiDayDoc>('taxi_days');
}

async function getTaxiExpensesCollection(): Promise<Collection<TaxiExpenseDoc>> {
  const db = await getDb();
  return db.collection<TaxiExpenseDoc>('taxi_expenses');
}

async function getTaxiPettyCashCollection(): Promise<Collection<TaxiPettyCashDoc>> {
  const db = await getDb();
  return db.collection<TaxiPettyCashDoc>('taxi_petty_cash');
}

async function getTaxiSettingsCollection(): Promise<Collection<TaxiSettingsDoc>> {
  const db = await getDb();
  return db.collection<TaxiSettingsDoc>('taxi_settings');
}

async function getTaxiStaffAccountsCollection(): Promise<Collection<TaxiStaffAccountDoc>> {
  const db = await getDb();
  return db.collection<TaxiStaffAccountDoc>('taxi_staff_accounts');
}

async function getUnitPreferencesCollection(): Promise<Collection<UnitPreferencesDoc>> {
  const db = await getDb();
  return db.collection<UnitPreferencesDoc>('unit_preferences');
}

async function getUnitIcalConfigCollection(): Promise<Collection<UnitIcalConfigDoc>> {
  const db = await getDb();
  return db.collection<UnitIcalConfigDoc>('unit_ical_config');
}

async function getRateLimitsCollection(): Promise<Collection<RateLimitDoc>> {
  const db = await getDb();
  return db.collection<RateLimitDoc>('rate_limits');
}

async function getBoothDriveConfigCollection(): Promise<Collection<BoothDriveConfigDoc>> {
  const db = await getDb();
  return db.collection<BoothDriveConfigDoc>('booth_drive_config');
}

async function getBoothPhotosCollection(): Promise<Collection<BoothPhotoDoc>> {
  const db = await getDb();
  return db.collection<BoothPhotoDoc>('booth_photos');
}

function toBoothPhoto(doc: BoothPhotoDoc): BoothPhoto {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

export async function getAllBookings(): Promise<Booking[]> {
  const col = await getBookingsCollection();
  const docs = await col.find({}).sort({ when: 1 }).toArray();
  return docs.map(toBooking);
}

export async function getBookingById(id: string): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const doc = await col.findOne({ _id: id });
  return doc ? toBooking(doc) : null;
}

export async function insertBooking(booking: Booking): Promise<void> {
  const col = await getBookingsCollection();
  await col.insertOne(toDoc(booking));
}

export async function updateBooking(booking: Booking): Promise<boolean> {
  const col = await getBookingsCollection();
  const res = await col.replaceOne({ _id: booking.id }, toDoc(booking));
  return res.matchedCount > 0;
}

export async function deleteBooking(id: string): Promise<boolean> {
  const col = await getBookingsCollection();
  const res = await col.deleteOne({ _id: id });
  return res.deletedCount > 0;
}

export async function setBookingBoothPin(
  id: string,
  boothPin: string,
  updatedAt: string
): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const updated = await col.findOneAndUpdate(
    { _id: id },
    { $set: { boothPin, updatedAt } },
    { returnDocument: 'after' }
  );
  return updated ? toBooking(updated) : null;
}

export async function claimBookingDriveFolderId(
  id: string,
  driveFolderId: string,
  updatedAt: string
): Promise<{ folderId: string; claimed: boolean }> {
  const col = await getBookingsCollection();
  const res = await col.updateOne(
    {
      _id: id,
      $or: [
        { driveFolderId: { $exists: false } },
        { driveFolderId: null },
        { driveFolderId: '' },
      ],
    },
    { $set: { driveFolderId, updatedAt } }
  );
  if (res.modifiedCount > 0) {
    return { folderId: driveFolderId, claimed: true };
  }
  const existing = await col.findOne({ _id: id });
  if (existing?.driveFolderId) {
    return { folderId: existing.driveFolderId, claimed: false };
  }
  return { folderId: driveFolderId, claimed: true };
}

export async function getBoothDriveRootFolderId(): Promise<string | null> {
  const col = await getBoothDriveConfigCollection();
  const doc = await col.findOne({ _id: 'default' });
  return typeof doc?.rootFolderId === 'string' && doc.rootFolderId.trim()
    ? doc.rootFolderId.trim()
    : null;
}

export async function saveBoothDriveRootFolderId(rootFolderId: string): Promise<void> {
  const col = await getBoothDriveConfigCollection();
  await col.updateOne(
    { _id: 'default' },
    { $set: { rootFolderId, updatedAt: new Date().toISOString() } },
    { upsert: true }
  );
}

export async function getBoothPhotosByBookingId(bookingId: string): Promise<BoothPhoto[]> {
  const col = await getBoothPhotosCollection();
  const docs = await col.find({ bookingId }).sort({ createdAt: -1 }).toArray();
  return docs.map(toBoothPhoto);
}

export async function countBoothPhotosByBookingId(bookingId: string): Promise<number> {
  const col = await getBoothPhotosCollection();
  return col.countDocuments({ bookingId });
}

export async function getBoothPhotoById(id: string): Promise<BoothPhoto | null> {
  const col = await getBoothPhotosCollection();
  const doc = await col.findOne({ _id: id });
  return doc ? toBoothPhoto(doc) : null;
}

export async function insertBoothPhoto(photo: BoothPhoto): Promise<void> {
  const col = await getBoothPhotosCollection();
  const { id, ...rest } = photo;
  await col.insertOne({ _id: id, ...rest });
}

export async function deleteBoothPhotoById(id: string): Promise<boolean> {
  const col = await getBoothPhotosCollection();
  const res = await col.deleteOne({ _id: id });
  return res.deletedCount > 0;
}

export async function getAllTaxiDrivers(): Promise<TaxiDriver[]> {
  const col = await getTaxiDriversCollection();
  const docs = await col.find({}).sort({ name: 1 }).toArray();
  return docs.map(toTaxiDriver);
}

export async function getTaxiDriverById(id: string): Promise<TaxiDriver | null> {
  const col = await getTaxiDriversCollection();
  const doc = await col.findOne({ _id: id });
  return doc ? toTaxiDriver(doc) : null;
}

export async function insertTaxiDriver(driver: TaxiDriver): Promise<void> {
  const col = await getTaxiDriversCollection();
  await col.insertOne(toTaxiDriverDoc(driver));
}

export async function deleteTaxiDriver(id: string): Promise<boolean> {
  const col = await getTaxiDriversCollection();
  const res = await col.deleteOne({ _id: id });
  return res.deletedCount > 0;
}

export async function updateTaxiDriverBondSettings(
  id: string,
  updates: { initialCashbond?: number; cashbondCap?: number | null },
  updatedAt: string
): Promise<TaxiDriver | null> {
  const col = await getTaxiDriversCollection();
  const setFields: Partial<TaxiDriverDoc> = { updatedAt };
  if (updates.initialCashbond !== undefined) {
    setFields.initialCashbond = updates.initialCashbond;
  }
  if (updates.cashbondCap !== undefined) {
    setFields.cashbondCap = updates.cashbondCap;
  }
  const updated = await col.findOneAndUpdate(
    { _id: id },
    { $set: setFields },
    { returnDocument: 'after' }
  );
  return updated ? toTaxiDriver(updated) : null;
}

export async function addTaxiDriverDeduction(
  driverId: string,
  deduction: TaxiDeduction,
  updatedAt: string
): Promise<TaxiDriver | null> {
  const col = await getTaxiDriversCollection();
  const updated = await col.findOneAndUpdate(
    { _id: driverId },
    { $push: { deductions: deduction }, $set: { updatedAt } },
    { returnDocument: 'after' }
  );
  return updated ? toTaxiDriver(updated) : null;
}

export async function removeTaxiDriverDeduction(
  driverId: string,
  deductionId: string,
  updatedAt: string
): Promise<TaxiDriver | null> {
  const col = await getTaxiDriversCollection();
  const updated = await col.findOneAndUpdate(
    { _id: driverId, 'deductions.id': deductionId },
    { $pull: { deductions: { id: deductionId } }, $set: { updatedAt } },
    { returnDocument: 'after' }
  );
  return updated ? toTaxiDriver(updated) : null;
}

export async function updateTaxiDriverColor(
  driverId: string,
  color: TaxiDriverColor,
  allowOverwrite: boolean,
  updatedAt: string
): Promise<{ status: 'updated' | 'not_found' | 'locked'; driver?: TaxiDriver }> {
  const driversCollection = await getTaxiDriversCollection();
  const filter = allowOverwrite
    ? { _id: driverId }
    : {
        _id: driverId,
        $or: [{ color: null }, { color: { $exists: false } }],
      };

  const updated = await driversCollection.findOneAndUpdate(
    filter,
    { $set: { color, updatedAt } },
    { returnDocument: 'after' }
  );

  if (updated) {
    return { status: 'updated', driver: toTaxiDriver(updated) };
  }

  const existingDriver = await driversCollection.findOne({ _id: driverId });
  if (!existingDriver) {
    return { status: 'not_found' };
  }
  return { status: 'locked' };
}

export async function getAllTaxiDays(): Promise<TaxiDayEntry[]> {
  const col = await getTaxiDaysCollection();
  const docs = await col.find({}).sort({ _id: 1 }).toArray();
  return docs.map(toTaxiDay);
}

export async function getTaxiDayByDate(date: string): Promise<TaxiDayEntry | null> {
  const daysCollection = await getTaxiDaysCollection();
  const doc = await daysCollection.findOne({ _id: date });
  return doc ? toTaxiDay(doc) : null;
}

export async function upsertTaxiDay(entry: TaxiDayEntry): Promise<void> {
  const col = await getTaxiDaysCollection();
  await col.replaceOne({ _id: entry.date }, toTaxiDayDoc(entry), { upsert: true });
}

export async function addTaxiWednesdayNote(
  date: string,
  wednesdayNote: TaxiWednesdayNote,
  updatedAt: string
): Promise<TaxiDayEntry> {
  const daysCollection = await getTaxiDaysCollection();
  const updated = await daysCollection.findOneAndUpdate(
    { _id: date },
    {
      $push: { wednesdayNotes: wednesdayNote },
      $set: { updatedAt },
      $setOnInsert: {
        driverId: null,
        driverName: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note: '',
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  if (!updated) {
    return {
      date,
      driverId: null,
      driverName: null,
      boundary: 0,
      expectedBoundary: 0,
      shortSettled: false,
      cashbond: 0,
      note: '',
      wednesdayNotes: [wednesdayNote],
      updatedAt,
    };
  }
  return toTaxiDay(updated);
}

export async function removeTaxiWednesdayNote(
  date: string,
  noteId: string,
  updatedAt: string
): Promise<{ found: boolean; day: TaxiDayEntry | null }> {
  const daysCollection = await getTaxiDaysCollection();
  const updated = await daysCollection.findOneAndUpdate(
    { _id: date, 'wednesdayNotes.id': noteId },
    { $pull: { wednesdayNotes: { id: noteId } }, $set: { updatedAt } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    return { found: false, day: null };
  }
  const hasNotes =
    Boolean(updated.note) ||
    (updated.wednesdayNotes?.length ?? 0) > 0 ||
    hasWednesdayChecklistItems(updated.wednesdayChecklist) ||
    (typeof updated.odometerReading === 'number' && Number.isFinite(updated.odometerReading));
  if (!hasNotes) {
    await daysCollection.deleteOne({ _id: date });
    return { found: true, day: null };
  }
  return { found: true, day: toTaxiDay(updated) };
}

export async function updateTaxiWednesdayOdometer(
  date: string,
  odometerReading: number | null,
  updatedAt: string
): Promise<TaxiDayEntry | null> {
  const daysCollection = await getTaxiDaysCollection();
  if (odometerReading === null) {
    const existing = await daysCollection.findOne({ _id: date });
    if (!existing) return null;
    const hasOtherContent =
      Boolean(existing.note) ||
      (existing.wednesdayNotes?.length ?? 0) > 0 ||
      hasWednesdayChecklistItems(existing.wednesdayChecklist);
    if (!hasOtherContent) {
      await daysCollection.deleteOne({ _id: date });
      return null;
    }
    const updated = await daysCollection.findOneAndUpdate(
      { _id: date },
      { $set: { odometerReading: null, updatedAt } },
      { returnDocument: 'after' }
    );
    return updated ? toTaxiDay(updated) : null;
  }

  const updated = await daysCollection.findOneAndUpdate(
    { _id: date },
    {
      $set: { odometerReading, updatedAt },
      $setOnInsert: {
        driverId: null,
        driverName: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note: '',
        wednesdayNotes: [],
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  return updated ? toTaxiDay(updated) : null;
}

export async function updateTaxiWednesdayChecklist(
  date: string,
  wednesdayChecklist: TaxiWednesdayChecklist | null,
  updatedAt: string
): Promise<TaxiDayEntry | null> {
  const daysCollection = await getTaxiDaysCollection();
  if (!hasWednesdayChecklistItems(wednesdayChecklist)) {
    const existing = await daysCollection.findOne({ _id: date });
    if (!existing) return null;
    const hasOtherContent =
      Boolean(existing.note) ||
      (existing.wednesdayNotes?.length ?? 0) > 0 ||
      (typeof existing.odometerReading === 'number' && Number.isFinite(existing.odometerReading));
    if (!hasOtherContent) {
      await daysCollection.deleteOne({ _id: date });
      return null;
    }
    const updated = await daysCollection.findOneAndUpdate(
      { _id: date },
      { $set: { wednesdayChecklist: null, updatedAt } },
      { returnDocument: 'after' }
    );
    return updated ? toTaxiDay(updated) : null;
  }

  const updated = await daysCollection.findOneAndUpdate(
    { _id: date },
    {
      $set: { wednesdayChecklist, updatedAt },
      $setOnInsert: {
        driverId: null,
        driverName: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note: '',
        wednesdayNotes: [],
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  return updated ? toTaxiDay(updated) : null;
}

export async function deleteTaxiDay(date: string): Promise<boolean> {
  const col = await getTaxiDaysCollection();
  const res = await col.deleteOne({ _id: date });
  return res.deletedCount > 0;
}

export async function getAllTaxiExpenses(): Promise<TaxiExpense[]> {
  const col = await getTaxiExpensesCollection();
  const docs = await col.find({}).sort({ date: -1, createdAt: -1 }).toArray();
  return docs.map(toTaxiExpense);
}

export async function getTaxiExpenseById(id: string): Promise<TaxiExpense | null> {
  const col = await getTaxiExpensesCollection();
  const doc = await col.findOne({ _id: id });
  return doc ? toTaxiExpense(doc) : null;
}

export async function insertTaxiExpense(expense: TaxiExpense): Promise<void> {
  const col = await getTaxiExpensesCollection();
  await col.insertOne(toTaxiExpenseDoc(expense));
}

export async function updateTaxiExpense(
  id: string,
  updates: Partial<Omit<TaxiExpense, 'id' | 'createdAt'>>
): Promise<TaxiExpense | null> {
  const expensesCollection = await getTaxiExpensesCollection();
  const updated = await expensesCollection.findOneAndUpdate(
    { _id: id },
    { $set: updates },
    { returnDocument: 'after' }
  );
  return updated ? toTaxiExpense(updated) : null;
}

export async function deleteTaxiExpense(id: string): Promise<boolean> {
  const col = await getTaxiExpensesCollection();
  const res = await col.deleteOne({ _id: id });
  return res.deletedCount > 0;
}

export async function deletePendingTaxiExpenseBySubmitter(
  id: string,
  submittedBy: string
): Promise<'deleted' | 'not_found' | 'forbidden'> {
  const col = await getTaxiExpensesCollection();
  const res = await col.deleteOne({
    _id: id,
    status: 'pending',
    submittedBy,
  });
  if (res.deletedCount > 0) {
    return 'deleted';
  }
  const existing = await col.findOne({ _id: id });
  return existing ? 'forbidden' : 'not_found';
}

export async function getAllTaxiPettyCashEntries(): Promise<TaxiPettyCashEntry[]> {
  const col = await getTaxiPettyCashCollection();
  const docs = await col.find({}).sort({ date: -1, createdAt: -1 }).toArray();
  return docs.map(toTaxiPettyCashEntry);
}

export async function insertTaxiPettyCashEntry(entry: TaxiPettyCashEntry): Promise<void> {
  const col = await getTaxiPettyCashCollection();
  await col.insertOne(toTaxiPettyCashDoc(entry));
}

export async function deleteTaxiPettyCashEntry(id: string): Promise<boolean> {
  const col = await getTaxiPettyCashCollection();
  const res = await col.deleteOne({ _id: id });
  return res.deletedCount > 0;
}

function validNonNegOrFallback(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fallback;
}

const DEFAULT_PMS_INTERVAL_KM = 5000;

function validOptionalDateOrNull(val: unknown): string | null {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : null;
}

export async function getTaxiSettings(): Promise<TaxiSettings> {
  const settingsCollection = await getTaxiSettingsCollection();
  const doc = await settingsCollection.findOne({ _id: 'default' });
  return {
    defaultBoundary: validNonNegOrFallback(doc?.defaultBoundary, DEFAULT_TAXI_BOUNDARY),
    defaultCashbond: validNonNegOrFallback(doc?.defaultCashbond, DEFAULT_TAXI_CASHBOND),
    pettyCashLowThreshold: validNonNegOrFallback(
      doc?.pettyCashLowThreshold,
      DEFAULT_TAXI_PETTY_CASH_LOW_THRESHOLD
    ),
    pmsIntervalKm:
      typeof doc?.pmsIntervalKm === 'number' && Number.isFinite(doc.pmsIntervalKm) && doc.pmsIntervalKm >= 100
        ? Math.round(doc.pmsIntervalKm)
        : DEFAULT_PMS_INTERVAL_KM,
    lastPmsOdometer:
      typeof doc?.lastPmsOdometer === 'number' && Number.isFinite(doc.lastPmsOdometer) && doc.lastPmsOdometer >= 0
        ? Math.round(doc.lastPmsOdometer)
        : null,
    ltoExpiry: validOptionalDateOrNull(doc?.ltoExpiry),
    franchiseExpiry: validOptionalDateOrNull(doc?.franchiseExpiry),
    insuranceExpiry: validOptionalDateOrNull(doc?.insuranceExpiry),
    updatedAt: doc?.updatedAt,
  };
}

export async function saveTaxiSettings(
  settings: Omit<TaxiSettings, 'updatedAt'>,
  updatedAt: string
): Promise<TaxiSettings> {
  const settingsCollection = await getTaxiSettingsCollection();
  await settingsCollection.updateOne(
    { _id: 'default' },
    { $set: { ...settings, updatedAt } },
    { upsert: true }
  );
  return { ...settings, updatedAt };
}

export const DEFAULT_UNIT_WIFI_SSID = 'CK Transient Inn 4-224';
export const DEFAULT_UNIT_WIFI_PASSWORD = '224@CKtransientinn';
export const DEFAULT_UNIT_LOCKBOX_PIN = '2424';

export async function getUnitPreferences(): Promise<UnitPreferences> {
  const prefsCollection = await getUnitPreferencesCollection();
  const prefDoc = await prefsCollection.findOne({ _id: 'default' });
  const artMode: UnitArtMode = prefDoc?.artMode === 'full' ? 'full' : 'watermark';
  return {
    theme: typeof prefDoc?.theme === 'string' && prefDoc.theme.trim() ? prefDoc.theme : 'obsidian',
    font: typeof prefDoc?.font === 'string' && prefDoc.font.trim() ? prefDoc.font : 'theme-default',
    artMode,
    exportPromoText: typeof prefDoc?.exportPromoText === 'string' ? prefDoc.exportPromoText : '',
    weekdayRate: validNonNegOrFallback(prefDoc?.weekdayRate, 1500),
    weekendRate: validNonNegOrFallback(prefDoc?.weekendRate, 1800),
    wifiSsid:
      typeof prefDoc?.wifiSsid === 'string' && prefDoc.wifiSsid.trim()
        ? prefDoc.wifiSsid.trim()
        : DEFAULT_UNIT_WIFI_SSID,
    wifiPassword:
      typeof prefDoc?.wifiPassword === 'string' && prefDoc.wifiPassword.trim()
        ? prefDoc.wifiPassword.trim()
        : DEFAULT_UNIT_WIFI_PASSWORD,
    lockboxPin:
      typeof prefDoc?.lockboxPin === 'string' && prefDoc.lockboxPin.trim()
        ? prefDoc.lockboxPin.trim()
        : DEFAULT_UNIT_LOCKBOX_PIN,
    updatedAt: prefDoc?.updatedAt,
  };
}

export async function saveUnitPreferences(
  prefs: {
    theme: string;
    font: string;
    artMode: UnitArtMode;
    exportPromoText: string;
    weekdayRate: number;
    weekendRate: number;
    wifiSsid: string;
    wifiPassword: string;
    lockboxPin: string;
  },
  updatedAt: string
): Promise<UnitPreferences> {
  const prefsCollection = await getUnitPreferencesCollection();
  await prefsCollection.updateOne(
    { _id: 'default' },
    { $set: { ...prefs, updatedAt } },
    { upsert: true }
  );
  return { ...prefs, updatedAt };
}

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const DAILY_AI_QUOTA_LIMIT = 100;

export async function checkLoginRateLimit(
  key: string,
  nowMs = Date.now()
): Promise<{ blocked: boolean; retryAfterSec: number; count: number }> {
  const col = await getRateLimitsCollection();
  const doc = await col.findOne({ _id: key });
  if (!doc || doc.resetAt <= nowMs) {
    return { blocked: false, retryAfterSec: 0, count: 0 };
  }
  const blocked = doc.count >= LOGIN_MAX_ATTEMPTS;
  const retryAfterSec = blocked ? Math.max(1, Math.ceil((doc.resetAt - nowMs) / 1000)) : 0;
  return { blocked, retryAfterSec, count: doc.count };
}

export async function recordLoginFailure(
  key: string,
  nowMs = Date.now()
): Promise<{ blocked: boolean; retryAfterSec: number; count: number }> {
  const col = await getRateLimitsCollection();
  const nowIso = new Date(nowMs).toISOString();
  const existing = await col.findOne({ _id: key });

  if (!existing || existing.resetAt <= nowMs) {
    const resetAt = nowMs + LOGIN_WINDOW_MS;
    await col.updateOne(
      { _id: key },
      { $set: { count: 1, resetAt, updatedAt: nowIso } },
      { upsert: true }
    );
    return { blocked: false, retryAfterSec: 0, count: 1 };
  }

  const nextCount = existing.count + 1;
  const nextResetAt = nextCount >= LOGIN_MAX_ATTEMPTS ? nowMs + LOGIN_WINDOW_MS : existing.resetAt;
  await col.updateOne(
    { _id: key },
    { $set: { count: nextCount, resetAt: nextResetAt, updatedAt: nowIso } }
  );
  const blocked = nextCount >= LOGIN_MAX_ATTEMPTS;
  const retryAfterSec = blocked ? Math.max(1, Math.ceil((nextResetAt - nowMs) / 1000)) : 0;
  return { blocked, retryAfterSec, count: nextCount };
}

export async function clearLoginRateLimit(key: string): Promise<void> {
  const col = await getRateLimitsCollection();
  await col.deleteOne({ _id: key });
}

export async function checkCustomRateLimit(
  key: string,
  maxAttempts: number,
  nowMs = Date.now()
): Promise<{ blocked: boolean; retryAfterSec: number; count: number }> {
  const col = await getRateLimitsCollection();
  const doc = await col.findOne({ _id: key });
  if (!doc || doc.resetAt <= nowMs) {
    return { blocked: false, retryAfterSec: 0, count: 0 };
  }
  const blocked = doc.count >= maxAttempts;
  const retryAfterSec = blocked ? Math.max(1, Math.ceil((doc.resetAt - nowMs) / 1000)) : 0;
  return { blocked, retryAfterSec, count: doc.count };
}

export async function recordCustomRateLimitHit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  nowMs = Date.now()
): Promise<{ blocked: boolean; retryAfterSec: number; count: number }> {
  const col = await getRateLimitsCollection();
  const nowIso = new Date(nowMs).toISOString();
  const existing = await col.findOne({ _id: key });

  if (!existing || existing.resetAt <= nowMs) {
    const resetAt = nowMs + windowMs;
    await col.updateOne(
      { _id: key },
      { $set: { count: 1, resetAt, updatedAt: nowIso } },
      { upsert: true }
    );
    return { blocked: false, retryAfterSec: 0, count: 1 };
  }

  const nextCount = existing.count + 1;
  const nextResetAt = nextCount >= maxAttempts ? nowMs + windowMs : existing.resetAt;
  await col.updateOne(
    { _id: key },
    { $set: { count: nextCount, resetAt: nextResetAt, updatedAt: nowIso } }
  );
  const blocked = nextCount >= maxAttempts;
  const retryAfterSec = blocked ? Math.max(1, Math.ceil((nextResetAt - nowMs) / 1000)) : 0;
  return { blocked, retryAfterSec, count: nextCount };
}

export async function clearCustomRateLimit(key: string): Promise<void> {
  const col = await getRateLimitsCollection();
  await col.deleteOne({ _id: key });
}

export async function consumeDailyAiQuota(
  dayIso: string,
  limit = DAILY_AI_QUOTA_LIMIT
): Promise<{ allowed: boolean; used: number; limit: number; remaining: number }> {
  const col = await getRateLimitsCollection();
  const key = `ai_quota:${dayIso}`;
  const now = new Date();
  const nowIso = now.toISOString();
  const resetAt = now.getTime() + 48 * 60 * 60 * 1000;

  const existing = await col.findOne({ _id: key });
  if (existing && existing.count >= limit) {
    return { allowed: false, used: existing.count, limit, remaining: 0 };
  }

  const updated = await col.findOneAndUpdate(
    { _id: key },
    {
      $inc: { count: 1 },
      $set: { updatedAt: nowIso },
      $setOnInsert: { resetAt },
    },
    { upsert: true, returnDocument: 'after' }
  );
  const used = updated?.count ?? (existing ? existing.count + 1 : 1);
  if (used > limit) {
    return { allowed: false, used, limit, remaining: 0 };
  }
  return { allowed: true, used, limit, remaining: Math.max(0, limit - used) };
}

export async function getOrCreateUnitIcalConfig(): Promise<UnitIcalConfig> {
  const col = await getUnitIcalConfigCollection();
  const existing = await col.findOne({ _id: 'default' });
  if (existing && typeof existing.exportToken === 'string' && existing.exportToken.length > 0) {
    return {
      exportToken: existing.exportToken,
      feeds: Array.isArray(existing.feeds) ? existing.feeds : [],
      updatedAt: existing.updatedAt,
    };
  }

  const now = new Date().toISOString();
  const token = crypto.randomBytes(24).toString('hex');
  const doc: UnitIcalConfigDoc = {
    _id: 'default',
    exportToken: token,
    feeds: [],
    updatedAt: now,
  };
  await col.updateOne({ _id: 'default' }, { $setOnInsert: doc }, { upsert: true });
  const created = await col.findOne({ _id: 'default' });
  return {
    exportToken: created?.exportToken || token,
    feeds: Array.isArray(created?.feeds) ? created.feeds : [],
    updatedAt: created?.updatedAt || now,
  };
}

export async function addUnitIcalFeed(feed: IcalFeed, updatedAt: string): Promise<UnitIcalConfig> {
  const current = await getOrCreateUnitIcalConfig();
  const col = await getUnitIcalConfigCollection();
  const nextFeeds = [...current.feeds, feed];
  await col.updateOne({ _id: 'default' }, { $set: { feeds: nextFeeds, updatedAt } });
  return { exportToken: current.exportToken, feeds: nextFeeds, updatedAt };
}

export async function removeUnitIcalFeed(
  feedId: string,
  updatedAt: string
): Promise<{ removed: boolean; config: UnitIcalConfig }> {
  const current = await getOrCreateUnitIcalConfig();
  const nextFeeds = current.feeds.filter((f) => f.id !== feedId);
  if (nextFeeds.length === current.feeds.length) {
    return { removed: false, config: current };
  }
  const col = await getUnitIcalConfigCollection();
  await col.updateOne({ _id: 'default' }, { $set: { feeds: nextFeeds, updatedAt } });
  return { removed: true, config: { exportToken: current.exportToken, feeds: nextFeeds, updatedAt } };
}

export async function updateUnitIcalFeeds(
  feeds: IcalFeed[],
  updatedAt: string
): Promise<UnitIcalConfig> {
  const current = await getOrCreateUnitIcalConfig();
  const col = await getUnitIcalConfigCollection();
  await col.updateOne({ _id: 'default' }, { $set: { feeds, updatedAt } });
  return { exportToken: current.exportToken, feeds, updatedAt };
}

export async function getAllTaxiStaffAccounts(): Promise<TaxiStaffAccount[]> {
  const col = await getTaxiStaffAccountsCollection();
  const docs = await col.find({}).sort({ createdAt: 1 }).toArray();
  return docs.map(toTaxiStaffAccount);
}

export async function getTaxiStaffAccountById(id: string): Promise<TaxiStaffAccount | null> {
  const col = await getTaxiStaffAccountsCollection();
  const doc = await col.findOne({ _id: id });
  return doc ? toTaxiStaffAccount(doc) : null;
}

export async function getTaxiStaffAccountByUsername(
  username: string
): Promise<TaxiStaffAccount | null> {
  const col = await getTaxiStaffAccountsCollection();
  const doc = await col.findOne({ usernameLower: username.trim().toLowerCase() });
  return doc ? toTaxiStaffAccount(doc) : null;
}

export async function insertTaxiStaffAccount(account: TaxiStaffAccount): Promise<void> {
  const col = await getTaxiStaffAccountsCollection();
  await col.insertOne(toTaxiStaffAccountDoc(account));
}

export async function updateTaxiStaffAccount(
  id: string,
  updates: Partial<Pick<TaxiStaffAccount, 'passwordHash' | 'driverId' | 'active' | 'updatedAt'>>,
  incrementTokenVersion = false
): Promise<TaxiStaffAccount | null> {
  const col = await getTaxiStaffAccountsCollection();
  const updateOp: {
    $set: Partial<TaxiStaffAccountDoc>;
    $inc?: { tokenVersion: number };
  } = { $set: updates };
  if (incrementTokenVersion) {
    updateOp.$inc = { tokenVersion: 1 };
  }
  const updated = await col.findOneAndUpdate(
    { _id: id },
    updateOp,
    { returnDocument: 'after' }
  );
  return updated ? toTaxiStaffAccount(updated) : null;
}

export async function touchTaxiStaffAccountLogin(
  id: string,
  lastLoginAt: string
): Promise<void> {
  const col = await getTaxiStaffAccountsCollection();
  await col.updateOne({ _id: id }, { $set: { lastLoginAt } });
}

export async function deleteTaxiStaffAccount(id: string): Promise<boolean> {
  const col = await getTaxiStaffAccountsCollection();
  const res = await col.deleteOne({ _id: id });
  return res.deletedCount > 0;
}
