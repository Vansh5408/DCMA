import { BadRequestException } from '@nestjs/common';
import {
  ERROR_CODES,
  FLOOR_PLAN_DEFAULT_LAYERS,
  type FloorPlanElementDto,
  type FloorPlanElementMetadata,
  FloorPlanElementMetadataSchema,
  type FloorPlanElementType,
  type FloorPlanGeometry,
  FloorPlanGeometrySchema,
  type FloorPlanShapeType,
  type FloorPlanValidationIssue,
  type SpatialElementInput,
  type SvgExportElementInput,
  roundMeters,
} from '@dcam/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { Prisma as PrismaNamespace } from '../../generated/prisma/client.js';

export function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toNullableIsoString(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return toIsoString(value);
}

export function parseElementGeometry(raw: unknown): FloorPlanGeometry | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = FloorPlanGeometrySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseElementMetadata(raw: unknown): FloorPlanElementMetadata | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = FloorPlanElementMetadataSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export interface RawFloorPlanElementRow {
  readonly id: string;
  readonly tenantId: string;
  readonly floorPlanVersionId: string;
  readonly roomId: string | null;
  readonly rowId: string | null;
  readonly elementType: FloorPlanElementType;
  readonly shapeType: FloorPlanShapeType;
  readonly name: string;
  readonly x: unknown;
  readonly y: unknown;
  readonly width: unknown;
  readonly height: unknown;
  readonly rotation: unknown;
  readonly geometryJson: unknown;
  readonly layer: string;
  readonly zIndex: number;
  readonly isVisible: boolean;
  readonly isLocked: boolean;
  readonly metadataJson: unknown;
  readonly createdAt: Date | string;
  readonly updatedAt: Date | string;
  readonly room?: {
    id: string;
    name: string;
    roomCode: string;
    roomType: FloorPlanElementDto['linkedRoom'] extends infer R
      ? R extends { roomType: infer T }
        ? T
        : never
      : never;
    status: string;
  } | null;
  readonly row?: {
    id: string;
    roomId: string;
    name: string;
    rowCode: string;
    orientation: FloorPlanElementDto['linkedRow'] extends infer R
      ? R extends { orientation: infer T }
        ? T
        : never
      : never;
    status: string;
  } | null;
}

export function mapElementRowToDto(row: RawFloorPlanElementRow): FloorPlanElementDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    floorPlanVersionId: row.floorPlanVersionId,
    roomId: row.roomId,
    rowId: row.rowId,
    elementType: row.elementType,
    shapeType: row.shapeType,
    name: row.name,
    x: roundMeters(toFiniteNumber(row.x)),
    y: roundMeters(toFiniteNumber(row.y)),
    width: roundMeters(toFiniteNumber(row.width)),
    height: roundMeters(toFiniteNumber(row.height)),
    rotation: roundMeters(toFiniteNumber(row.rotation)),
    geometryJson: parseElementGeometry(row.geometryJson),
    layer: row.layer || FLOOR_PLAN_DEFAULT_LAYERS[row.elementType],
    zIndex: row.zIndex,
    isVisible: row.isVisible,
    isLocked: row.isLocked,
    metadataJson: parseElementMetadata(row.metadataJson),
    linkedRoom: row.room
      ? {
          id: row.room.id,
          name: row.room.name,
          roomCode: row.room.roomCode,
          roomType: row.room.roomType,
          status: row.room.status,
        }
      : null,
    linkedRow: row.row
      ? {
          id: row.row.id,
          roomId: row.row.roomId,
          name: row.row.name,
          rowCode: row.row.rowCode,
          orientation: row.row.orientation,
          status: row.row.status,
        }
      : null,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

export function toSpatialElementInput(dto: FloorPlanElementDto): SpatialElementInput {
  return {
    id: dto.id,
    elementType: dto.elementType,
    shapeType: dto.shapeType,
    name: dto.name,
    roomId: dto.roomId,
    rowId: dto.rowId,
    x: dto.x,
    y: dto.y,
    width: dto.width,
    height: dto.height,
    rotation: dto.rotation,
    geometryJson: dto.geometryJson,
    isVisible: dto.isVisible,
    metadataJson: dto.metadataJson,
  };
}

export function toSvgExportElementInput(dto: FloorPlanElementDto): SvgExportElementInput {
  return {
    ...toSpatialElementInput(dto),
    zIndex: dto.zIndex,
    roomCode: dto.linkedRoom?.roomCode ?? null,
    rowCode: dto.linkedRow?.rowCode ?? null,
  };
}

export function throwGeometryValidationError(
  issues: readonly FloorPlanValidationIssue[],
  headline = 'Floor plan geometry validation failed.',
): never {
  throw new BadRequestException({
    code: ERROR_CODES.VALIDATION_ERROR,
    message: headline,
    details: issues.map((issue) => ({
      field: issue.field ?? issue.elementId,
      reason: `[${issue.code}] ${issue.message}`,
    })),
  });
}

export function toNullableJsonValue(
  value: FloorPlanGeometry | FloorPlanElementMetadata | null | undefined,
): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  return value as unknown as Prisma.InputJsonValue;
}

export function toNullableJsonUpdateValue(
  value: FloorPlanGeometry | FloorPlanElementMetadata | null | undefined,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return PrismaNamespace.DbNull;
  }
  return value as unknown as Prisma.InputJsonValue;
}

export function sanitizeDownloadFilename(rawName: string, versionNumber: number): string {
  const base = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const safeBase = base.length > 0 ? base : 'floor-plan';
  return `${safeBase}-v${versionNumber}.svg`;
}
