import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { AccountStatus, OperationalStatus } from '../../generated/prisma/enums.js';
import { RegisterDto } from '../auth/dto/register.dto.js';
import { PageMetaDto } from '../common/dto/page-meta.dto.js';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';

const staffRoles = ['RECEPTIONIST', 'HOUSEKEEPING', 'ADMIN'] as const;
type StaffRole = typeof staffRoles[number];
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const provided = (_object: unknown, value: unknown) => value !== undefined;
const maxInt = 2147483647;
const maxPrice = 999999999999;

export class PriceDto {
  @ApiProperty({ minimum: 1, maximum: maxPrice, description: 'Price in whole VND' })
  @IsInt() @Min(1) @Max(maxPrice)
  price!: number;
}

export class CreateRoomTypeDto extends PriceDto {
  @ApiProperty({ maxLength: 80 })
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @Transform(trim) @ValidateIf(provided) @IsString() @MaxLength(2000)
  description?: string;

  @ApiProperty({ minimum: 1, maximum: maxInt })
  @IsInt() @Min(1) @Max(maxInt)
  maxGuests!: number;

  @ApiProperty({ minimum: 1, maximum: maxInt })
  @IsInt() @Min(1) @Max(maxInt)
  bedCount!: number;
}

export class CreateRoomDto {
  @ApiProperty({ maxLength: 12 })
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(12)
  roomNumber!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomTypeId!: string;

  @ApiProperty({ minimum: -maxInt - 1, maximum: maxInt })
  @IsInt() @Min(-maxInt - 1) @Max(maxInt)
  floor!: number;

  @ApiPropertyOptional({ enum: OperationalStatus, default: 'ACTIVE' })
  @ValidateIf(provided) @IsEnum(OperationalStatus)
  operationalStatus?: OperationalStatus;
}

export class CreateStaffDto extends RegisterDto {
  @ApiProperty({ writeOnly: true, format: 'password', minLength: 8, maxLength: 256 })
  @IsString() @MinLength(8) @MaxLength(256)
  declare password: string;

  @ApiProperty({ enum: staffRoles })
  @IsIn(staffRoles)
  role!: StaffRole;
}

export class UpdateAccountDto {
  @ApiPropertyOptional({ enum: staffRoles })
  @ValidateIf(provided) @IsIn(staffRoles)
  role?: StaffRole;

  @ApiPropertyOptional({ enum: AccountStatus })
  @ValidateIf(provided) @IsEnum(AccountStatus)
  status?: AccountStatus;
}

export class AccountQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trim) @ValidateIf(provided) @IsString() @MaxLength(120)
  q?: string;
}

export class AccountPageDto {
  @ApiProperty({ type: [UserResponseDto] }) data!: UserResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta!: PageMetaDto;
}
