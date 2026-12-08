import type { Prisma } from '../../generated/prisma/client.js';

export const roomTypeSelect = {
  id: true, name: true, description: true, nightlyPrice: true, maxGuests: true, bedCount: true,
} satisfies Prisma.RoomTypeSelect;
type RoomTypeRecord = Prisma.RoomTypeGetPayload<{ select: typeof roomTypeSelect }>;
export function roomTypeView(roomType: RoomTypeRecord) {
  return { ...roomType, nightlyPrice: roomType.nightlyPrice.toFixed(2) };
}

export const roomSelect = {
  id: true, roomNumber: true, floor: true, operationalStatus: true, housekeepingStatus: true,
  roomType: { select: roomTypeSelect },
} satisfies Prisma.RoomSelect;
export type RoomRecord = Prisma.RoomGetPayload<{ select: typeof roomSelect }>;
export function roomView(room: RoomRecord) {
  return { ...room, roomType: roomTypeView(room.roomType) };
}
