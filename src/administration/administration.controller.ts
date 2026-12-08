import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { RoomResponseDto, RoomTypeResponseDto } from '../rooms/dto/room-response.dto.js';
import { ServiceResponseDto } from '../services/dto/service-response.dto.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import type { PublicUser } from '../users/public-user.js';
import { AccountPageDto, AccountQueryDto, CreateRoomDto, CreateRoomTypeDto, CreateStaffDto, PriceDto, UpdateAccountDto } from './administration.dto.js';
import { AdministrationService } from './administration.service.js';

@ApiTags('Administration')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin')
export class AdministrationController {
  constructor(private readonly administration: AdministrationService) {}

  @Get('room-types')
  @ApiOkResponse({ type: [RoomTypeResponseDto] })
  roomTypes() {
    return this.administration.roomTypes();
  }

  @Post('room-types')
  @ApiCreatedResponse({ type: RoomTypeResponseDto })
  createRoomType(@Body() dto: CreateRoomTypeDto) {
    return this.administration.createRoomType(dto);
  }

  @Post('rooms')
  @ApiCreatedResponse({ type: RoomResponseDto })
  createRoom(@Body() dto: CreateRoomDto) {
    return this.administration.createRoom(dto);
  }

  @Patch('room-types/:id/price')
  @ApiOkResponse({ type: RoomTypeResponseDto })
  updateRoomRate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PriceDto) {
    return this.administration.updateRoomRate(id, dto.price);
  }

  @Get('services')
  @ApiOkResponse({ type: [ServiceResponseDto] })
  services() {
    return this.administration.services();
  }

  @Patch('services/:id/price')
  @ApiOkResponse({ type: ServiceResponseDto })
  updateServicePrice(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PriceDto) {
    return this.administration.updateServicePrice(id, dto.price);
  }

  @Get('users')
  @ApiOkResponse({ type: AccountPageDto })
  @Header('Cache-Control', 'no-store')
  accounts(@Query() query: AccountQueryDto) {
    return this.administration.accounts(query);
  }

  @Post('users')
  @ApiCreatedResponse({ type: UserResponseDto })
  @Header('Cache-Control', 'no-store')
  createStaff(@CurrentUser() actor: PublicUser, @Body() dto: CreateStaffDto) {
    return this.administration.createStaff(actor.id, dto);
  }

  @Patch('users/:id')
  @ApiOkResponse({ type: UserResponseDto })
  @Header('Cache-Control', 'no-store')
  updateAccount(@CurrentUser() actor: PublicUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto) {
    return this.administration.updateAccount(actor.id, id.toLowerCase(), dto);
  }
}
