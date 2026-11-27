import { MongoClient, Collection } from 'mongodb';
import { Booking } from './types.js';

type BookingDoc = Omit<Booking, 'id'> & { _id: string };

declare global {
  var __ckMongoClientPromise: Promise<MongoClient> | undefined;
}

function toBooking(doc: BookingDoc): Booking {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

function toDoc(booking: Booking): BookingDoc {
  const { id, ...rest } = booking;
  return { _id: id, ...rest };
}

async function getBookingsCollection(): Promise<Collection<BookingDoc>> {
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
  return client.db(dbName).collection<BookingDoc>('bookings');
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
