import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PasswordService } from '../auth/password.service.js';
import { paginationMeta } from '../common/dto/pagination-query.dto.js';
import { PrismaService } from '../database/prisma.service.js';
import { roomSelect, roomTypeSelect, roomTypeView, roomView } from '../rooms/room-view.js';
import { serviceSelect, serviceView } from '../services/service-view.js';
import { publicUserSelect, type PublicUser } from '../users/public-user.js';
import type { AccountQueryDto, CreateRoomDto, CreateRoomTypeDto, CreateStaffDto, UpdateAccountDto } from './administration.dto.js';

async function handleWrite<T>(write: Promise<T>, messages: { duplicate?: string; missing?: string }) {
  try {
    return await write;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002' && messages.duplicate) throw new ConflictException(messages.duplicate);
      if (['P2003', 'P2025'].includes(error.code) && messages.missing) throw new NotFoundException(messages.missing);
    }
    throw error;
  }
}

@Injectable()
export class AdministrationService {
  constructor(private readonly prisma: PrismaService, private readonly passwords: PasswordService) {}

  async roomTypes() {
    const roomTypes = await this.prisma.client.roomType.findMany({ select: roomTypeSelect, orderBy: { name: 'asc' } });
    return roomTypes.map(roomTypeView);
  }

  async createRoomType({ price, name, description, maxGuests, bedCount }: CreateRoomTypeDto) {
    return roomTypeView(await handleWrite(this.prisma.client.roomType.create({
      data: { name, description: description || null, maxGuests, bedCount, nightlyPrice: price },
      select: roomTypeSelect,
    }), { duplicate: 'Room type name already exists' }));
  }

  async createRoom({ roomNumber, roomTypeId, floor, operationalStatus }: CreateRoomDto) {
    return roomView(await handleWrite(this.prisma.client.room.create({
      data: { roomNumber, roomTypeId, floor, operationalStatus },
      select: roomSelect,
    }), { duplicate: 'Room number already exists', missing: 'Room type not found' }));
  }

  async updateRoomRate(id: string, price: number) {
    return roomTypeView(await handleWrite(this.prisma.client.roomType.update({
      where: { id }, data: { nightlyPrice: price }, select: roomTypeSelect,
    }), { missing: 'Room type not found' }));
  }

  async services() {
    const services = await this.prisma.client.service.findMany({
      select: serviceSelect, orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return services.map(serviceView);
  }

  async updateServicePrice(id: string, price: number) {
    return serviceView(await handleWrite(this.prisma.client.service.update({
      where: { id }, data: { currentPrice: price }, select: serviceSelect,
    }), { missing: 'Service not found' }));
  }

  async accounts(query: AccountQueryDto) {
    const search = query.q?.replace(/[\\%_]/g, '\\$&');
    const match = { contains: search, mode: 'insensitive' } as const;
    const where: Prisma.UserWhereInput = search ? { OR: [{ fullName: match }, { email: match }, { phone: match }] } : {};
    const [data, total] = await this.prisma.client.$transaction([
      this.prisma.client.user.findMany({
        where, select: publicUserSelect, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize, take: query.pageSize,
      }),
      this.prisma.client.user.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { data, meta: paginationMeta(query, total) };
  }

  async createStaff(actorId: string, { fullName, email, phone, password, role }: CreateStaffDto) {
    const passwordHash = await this.passwords.hash(password);
    return handleWrite(this.prisma.client.$transaction(async tx => {
      const [actor] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM hotel.users WHERE id = ${actorId}::uuid AND role = 'ADMIN' AND status = 'ACTIVE' FOR SHARE
      `;
      if (!actor) throw new ForbiddenException('Active administrator required');
      return tx.user.create({ data: { fullName, email, phone, role, passwordHash }, select: publicUserSelect });
    }), { duplicate: 'Email is already registered' });
  }

  async updateAccount(actorId: string, id: string, { role, status }: UpdateAccountDto) {
    if (role === undefined && status === undefined) throw new BadRequestException('Provide role or status');
    if (id === actorId) throw new ConflictException({ code: 'ADMIN_SELF_CHANGE', message: 'You cannot change your own access' });

    return this.prisma.client.$transaction(async tx => {
      // Lock both accounts in UUID order and check the actor again after waiting.
      // Concurrent cross-demotions must leave an active administrator.
      const users = await tx.$queryRaw<Pick<PublicUser, 'id' | 'role' | 'status' | 'email'>[]>`
        SELECT id, role, status, email FROM hotel.users
        WHERE id IN (${actorId}::uuid, ${id}::uuid) ORDER BY id FOR NO KEY UPDATE
      `;
      const actor = users.find(user => user.id === actorId);
      if (actor?.role !== 'ADMIN' || actor.status !== 'ACTIVE') throw new ForbiddenException('Active administrator required');
      const user = users.find(user => user.id === id);
      if (!user) throw new NotFoundException('Account not found');
      if (role && (user.role === 'GUEST' || !user.email)) {
        throw new BadRequestException('Only staff accounts with an email can change role');
      }
      if (user.role === 'HOUSEKEEPING' && ((role && role !== 'HOUSEKEEPING') || status === 'DISABLED')) {
        // Assignment takes FOR SHARE on the assignee, so it cannot race this check.
        const openTask = await tx.housekeepingTask.findFirst({
          where: { assignedStaffId: id, status: { not: 'DONE' } }, select: { id: true },
        });
        if (openTask) throw new ConflictException({
          code: 'ADMIN_OPEN_HOUSEKEEPING_TASKS', message: 'Complete or reassign open housekeeping tasks first',
        });
      }
      return tx.user.update({ where: { id }, data: { role, status }, select: publicUserSelect });
    });
  }
}
