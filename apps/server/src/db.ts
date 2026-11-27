import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Booking } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const DATA_FILE = path.join(DATA_DIR, 'bookings.json');

const INITIAL_SEEDS: Booking[] = [
  {
    id: 'ck-seed-1',
    who: 'Maria Santos (0917-123-4567)',
    where: 'Airbnb',
    when: '2026-12-01',
    untilWhen: '2026-12-04',
    status: 'confirmed',
    notes: 'Requested early check-in if available',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'ck-seed-2',
    who: 'Kenneth Cruz',
    where: 'Facebook',
    when: '2026-12-08',
    untilWhen: '2026-12-10',
    status: 'confirmed',
    notes: '2 adults, 1 child. Parking space needed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'ck-seed-3',
    who: 'Jessica Lim',
    where: 'Agoda',
    when: '2026-12-15',
    untilWhen: '2026-12-18',
    status: 'pending',
    notes: 'Awaiting deposit slip confirmation',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function ensureDataFile(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(INITIAL_SEEDS, null, 2), 'utf-8');
  }
}

export function getAllBookings(): Booking[] {
  ensureDataFile();
  try {
    const rawJson = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsedBookings = JSON.parse(rawJson);
    return Array.isArray(parsedBookings) ? parsedBookings : [];
  } catch (err) {
    console.error('Error reading bookings.json:', err);
    return [];
  }
}

export function saveBookings(bookings: Booking[]): void {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(bookings, null, 2), 'utf-8');
}
