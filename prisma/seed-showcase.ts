import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PasswordService } from '../src/auth/password.service.js';
import { nextBookingReference } from '../src/bookings/booking-reference.js';
import { hotelDay } from '../src/common/validation/stay-dates.js';
import { createPrismaClient } from '../src/database/client.js';

type Showcase = {
  roomTypes: { name: string; nightlyPrice: string; maxGuests: number; bedCount: number }[];
  rooms: { number: string; floor: number; type: string }[];
  services: { name: string; price: string }[];
  bookings: {
    room: string;
    guest: string;
    arrivalOffset: number;
    departureOffset: number;
    guests: number;
    status: 'CONFIRMED' | 'CHECKED_IN';
    paid: boolean;
    orders?: {
      status: 'PENDING' | 'COMPLETED';
      requestedPaymentMethod: 'CASH' | null;
      items: { service: string; quantity: number }[];
    }[];
  }[];
};

const accounts = [
  { fullName: 'Quản trị An Nhiên', email: 'admin@showcase.hotel.invalid', role: 'ADMIN' },
  { fullName: 'Lễ tân An Nhiên', email: 'reception@showcase.hotel.invalid', role: 'RECEPTIONIST' },
  { fullName: 'Buồng phòng An Nhiên', email: 'housekeeping@showcase.hotel.invalid', role: 'HOUSEKEEPING' },
] as const;
const receptionEmail = accounts[1].email;
const passwordFile = '.local/showcase-password.txt';

function readPassword() {
  const configured = process.env.DEMO_PASSWORD;
  if (configured !== undefined) {
    if (configured.length < 16) throw new Error('DEMO_PASSWORD requires at least 16 characters');
    return configured;
  }
  const saved = existsSync(passwordFile);
  const password = saved ? readFileSync(passwordFile, 'utf8').trim() : randomBytes(24).toString('base64url');
  if (password.length < 16) throw new Error('The saved showcase password must contain at least 16 characters');
  if (!saved) {
    mkdirSync('.local', { recursive: true });
    writeFileSync(passwordFile, password, { flag: 'wx', mode: 0o600 });
  }
  return password;
}

function lookup(ids: ReadonlyMap<string, string>, key: string) {
  const id = ids.get(key);
  if (!id) throw new Error(`Unknown showcase entry: ${key}`);
  return id;
}

if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_SEED !== 'true') {
  throw new Error('Showcase seed requires ALLOW_DEMO_SEED=true and a non-production environment');
}
const fixture = JSON.parse(readFileSync(new URL('./showcase-data.json', import.meta.url), 'utf8')) as Showcase;
const db = createPrismaClient();
try {
  const inserted = await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(6142026)`;
    await tx.$executeRaw`LOCK TABLE hotel.users, hotel.room_types, hotel.rooms, hotel.services IN SHARE ROW EXCLUSIVE MODE`;
    const existing = await tx.user.findUnique({ where: { email: receptionEmail }, select: { role: true } });
    if (existing?.role === 'RECEPTIONIST') return false;
    if (await tx.user.count() || await tx.roomType.count() || await tx.room.count() || await tx.service.count()) {
      throw new Error('The showcase seed requires a newly migrated, empty database');
    }

    const today = Date.parse(hotelDay() + 'T00:00:00Z');
    const dateAt = (offset: number) => new Date(today + offset * 86400000);
    const passwordHash = await new PasswordService().hash(readPassword());
    const staff = await tx.user.createManyAndReturn({
      data: accounts.map(account => ({ ...account, passwordHash })),
      select: { id: true, email: true },
    });
    const receptionist = staff.find(user => user.email === receptionEmail);
    if (!receptionist) throw new Error('Showcase receptionist could not be created');

    const types = await tx.roomType.createManyAndReturn({
      data: fixture.roomTypes.map(type => ({ ...type, description: `Phòng ${type.name}` })),
      select: { id: true, name: true },
    });
    const typeIds = new Map(types.map(type => [type.name, type.id]));
    const rooms = await tx.room.createManyAndReturn({
      data: fixture.rooms.map(room => ({
        roomNumber: room.number, floor: room.floor, roomTypeId: lookup(typeIds, room.type),
      })),
      select: { id: true, roomNumber: true },
    });
    const roomIds = new Map(rooms.map(room => [room.roomNumber, room.id]));
    const services = await tx.service.createManyAndReturn({
      data: fixture.services.map(service => ({ name: service.name, currentPrice: service.price })),
      select: { id: true, name: true },
    });
    const serviceIds = new Map(services.map(service => [service.name, service.id]));

    for (const [index, entry] of fixture.bookings.entries()) {
      const guest = await tx.user.create({
        data: { fullName: entry.guest, email: `guest${String(index + 1).padStart(2, '0')}@showcase.hotel.invalid`, passwordHash },
        select: { id: true },
      });
      const booking = await tx.booking.create({
        data: {
          reference: await nextBookingReference(tx), userId: guest.id, roomId: lookup(roomIds, entry.room),
          createdById: receptionist.id, checkInDate: dateAt(entry.arrivalOffset),
          checkOutDate: dateAt(entry.departureOffset), guestCount: entry.guests,
        },
        select: { id: true, totalRoomAmount: true },
      });
      if (entry.paid) {
        const payment = await tx.bookingPayment.create({
          data: { bookingId: booking.id, amount: booking.totalRoomAmount, method: 'CASH', collectedById: receptionist.id },
          select: { id: true },
        });
        await tx.bookingPayment.update({
          where: { id: payment.id }, data: { status: 'COMPLETED', receivedAmount: booking.totalRoomAmount },
        });
      } else {
        await tx.booking.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });
      }
      if (entry.status === 'CHECKED_IN') {
        await tx.booking.update({ where: { id: booking.id }, data: { status: 'CHECKED_IN' } });
      }
      for (const serviceOrder of entry.orders ?? []) {
        const order = await tx.serviceOrder.create({
          data: { bookingId: booking.id, requestedPaymentMethod: serviceOrder.requestedPaymentMethod },
          select: { id: true },
        });
        await tx.serviceOrderItem.createMany({
          data: serviceOrder.items.map(item => ({
            serviceOrderId: order.id, serviceId: lookup(serviceIds, item.service), quantity: item.quantity,
          })),
        });
        if (serviceOrder.status === 'COMPLETED') {
          await tx.serviceOrder.update({ where: { id: order.id }, data: { status: 'COMPLETED' } });
        }
      }
    }
    return true;
  }, { timeout: 60000 });
  if (inserted) console.log(`Showcase seeded: ${fixture.rooms.length} rooms, ${fixture.bookings.length} bookings. Reception: ${receptionEmail}.`);
  else console.log('The showcase is already present.');
  console.log(process.env.DEMO_PASSWORD === undefined ? `Password: see ${passwordFile}.` : 'Password: use DEMO_PASSWORD.');
} finally {
  await db.$disconnect();
}
