import { z } from 'zod';

export const METERS_PER_FOOT = 0.3048;
export const FEET_PER_METER = 1 / METERS_PER_FOOT;

export const FLOOR_PLAN_MEASUREMENT_UNITS = ['METERS', 'FEET'] as const;
export type FloorPlanMeasurementUnit = (typeof FLOOR_PLAN_MEASUREMENT_UNITS)[number];

export const FLOOR_PLAN_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type FloorPlanStatus = (typeof FLOOR_PLAN_STATUSES)[number];

export const FLOOR_PLAN_VERSION_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type FloorPlanVersionStatus = (typeof FLOOR_PLAN_VERSION_STATUSES)[number];

export const FLOOR_PLAN_ELEMENT_TYPES = [
  'ROOM',
  'WALL',
  'DOOR',
  'WINDOW',
  'COLUMN',
  'AISLE',
  'RESTRICTED_ZONE',
  'UTILITY_ZONE',
  'ANNOTATION',
  'ROW_OUTLINE',
] as const;
export type FloorPlanElementType = (typeof FLOOR_PLAN_ELEMENT_TYPES)[number];

export const FLOOR_PLAN_SHAPE_TYPES = ['RECTANGLE', 'POLYGON', 'LINE', 'POINT'] as const;
export type FloorPlanShapeType = (typeof FLOOR_PLAN_SHAPE_TYPES)[number];

export const FLOOR_PLAN_ELEMENT_TYPE_LABELS: Readonly<Record<FloorPlanElementType, string>> = {
  ROOM: 'Room / Data Hall',
  WALL: 'Wall',
  DOOR: 'Door',
  WINDOW: 'Window',
  COLUMN: 'Structural Column',
  AISLE: 'Aisle / Containment',
  RESTRICTED_ZONE: 'Restricted Area',
  UTILITY_ZONE: 'Utility Area',
  ANNOTATION: 'Annotation',
  ROW_OUTLINE: 'Row Outline',
};

export const FLOOR_PLAN_ALLOWED_SHAPES: Readonly<
  Record<FloorPlanElementType, readonly FloorPlanShapeType[]>
> = {
  ROOM: ['RECTANGLE', 'POLYGON'],
  WALL: ['LINE', 'RECTANGLE'],
  DOOR: ['RECTANGLE', 'LINE'],
  WINDOW: ['RECTANGLE', 'LINE'],
  COLUMN: ['RECTANGLE'],
  AISLE: ['RECTANGLE', 'POLYGON'],
  RESTRICTED_ZONE: ['RECTANGLE', 'POLYGON'],
  UTILITY_ZONE: ['RECTANGLE', 'POLYGON'],
  ANNOTATION: ['RECTANGLE', 'POINT'],
  ROW_OUTLINE: ['RECTANGLE'],
};

export const FLOOR_PLAN_DEFAULT_LAYERS: Readonly<Record<FloorPlanElementType, string>> = {
  ROOM: 'ROOMS',
  WALL: 'STRUCTURE',
  DOOR: 'STRUCTURE',
  WINDOW: 'STRUCTURE',
  COLUMN: 'STRUCTURE',
  AISLE: 'AISLES',
  RESTRICTED_ZONE: 'ZONES',
  UTILITY_ZONE: 'ZONES',
  ANNOTATION: 'ANNOTATIONS',
  ROW_OUTLINE: 'ROWS',
};

export const FLOOR_PLAN_MIN_SIZE_METERS: Readonly<
  Record<FloorPlanElementType, { readonly minWidth: number; readonly minHeight: number }>
> = {
  ROOM: { minWidth: 1.0, minHeight: 1.0 },
  WALL: { minWidth: 0.2, minHeight: 0.05 },
  DOOR: { minWidth: 0.5, minHeight: 0.05 },
  WINDOW: { minWidth: 0.3, minHeight: 0.05 },
  COLUMN: { minWidth: 0.15, minHeight: 0.15 },
  AISLE: { minWidth: 0.5, minHeight: 0.5 },
  RESTRICTED_ZONE: { minWidth: 0.5, minHeight: 0.5 },
  UTILITY_ZONE: { minWidth: 0.5, minHeight: 0.5 },
  ANNOTATION: { minWidth: 0.0, minHeight: 0.0 },
  ROW_OUTLINE: { minWidth: 0.6, minHeight: 0.6 },
};

export const Point2DSchema = z
  .object({
    x: z.number().finite().min(-5000).max(10000),
    y: z.number().finite().min(-5000).max(10000),
  })
  .strict();

export type Point2D = z.infer<typeof Point2DSchema>;

export const PolygonGeometrySchema = z
  .object({
    kind: z.literal('POLYGON'),
    points: z.array(Point2DSchema).min(3).max(64),
  })
  .strict();

export const LineGeometrySchema = z
  .object({
    kind: z.literal('LINE'),
    x1: z.number().finite().min(-5000).max(10000),
    y1: z.number().finite().min(-5000).max(10000),
    x2: z.number().finite().min(-5000).max(10000),
    y2: z.number().finite().min(-5000).max(10000),
    thickness: z.number().finite().min(0.05).max(2.0),
  })
  .strict();

export const PointGeometrySchema = z
  .object({
    kind: z.literal('POINT'),
    x: z.number().finite().min(-5000).max(10000),
    y: z.number().finite().min(-5000).max(10000),
  })
  .strict();

export const FloorPlanGeometrySchema = z.discriminatedUnion('kind', [
  PolygonGeometrySchema,
  LineGeometrySchema,
  PointGeometrySchema,
]);

export type FloorPlanGeometry = z.infer<typeof FloorPlanGeometrySchema>;

export const DOOR_SWING_DIRECTIONS = [
  'LEFT_IN',
  'LEFT_OUT',
  'RIGHT_IN',
  'RIGHT_OUT',
  'DOUBLE',
  'SLIDING',
] as const;

export const AISLE_TYPES = ['COLD', 'HOT', 'MAINTENANCE', 'CORRIDOR'] as const;
export const RESTRICTED_ZONE_STATUSES = ['ACTIVE', 'RESTRICTED', 'HAZARD', 'MAINTENANCE'] as const;
export const UTILITY_ZONE_TYPES = [
  'POWER',
  'COOLING',
  'FIRE_SUPPRESSION',
  'UPS',
  'BATTERY',
  'GENERATOR',
  'OTHER',
] as const;

export const FloorPlanElementMetadataSchema = z
  .object({
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code like #0284c7.')
      .optional(),
    fillOpacity: z.number().finite().min(0.05).max(1).optional(),
    notes: z.string().trim().max(1000).optional(),
    columnShape: z.enum(['RECTANGLE', 'CIRCLE']).optional(),
    wallThickness: z.number().finite().min(0.05).max(2.0).optional(),
    linkedWallId: z.uuid().optional(),
    swingDirection: z.enum(DOOR_SWING_DIRECTIONS).optional(),
    aisleType: z.enum(AISLE_TYPES).optional(),
    zoneStatus: z.enum(RESTRICTED_ZONE_STATUSES).optional(),
    utilityType: z.enum(UTILITY_ZONE_TYPES).optional(),
    fontSize: z.number().finite().min(0.2).max(5.0).optional(),
  })
  .strict();

export type FloorPlanElementMetadata = z.infer<typeof FloorPlanElementMetadataSchema>;

export interface SpatialPlanBounds {
  readonly widthMeters: number;
  readonly heightMeters: number;
}

export interface SpatialElementInput {
  readonly id: string;
  readonly elementType: FloorPlanElementType;
  readonly shapeType: FloorPlanShapeType;
  readonly name: string;
  readonly roomId: string | null;
  readonly rowId: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly geometryJson: FloorPlanGeometry | null;
  readonly isVisible: boolean;
  readonly metadataJson: FloorPlanElementMetadata | null;
}

export interface FloorPlanValidationIssue {
  readonly code: string;
  readonly severity: 'ERROR' | 'WARNING';
  readonly elementId?: string;
  readonly elementName?: string;
  readonly conflictingElementId?: string;
  readonly field?: string;
  readonly message: string;
}

export interface FloorPlanValidationResult {
  readonly valid: boolean;
  readonly errors: FloorPlanValidationIssue[];
  readonly warnings: FloorPlanValidationIssue[];
}

export interface AlignmentGuide {
  readonly orientation: 'VERTICAL' | 'HORIZONTAL';
  readonly positionMeters: number;
  readonly startMeters: number;
  readonly endMeters: number;
}

export function roundMeters(value: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function metersToFeet(meters: number): number {
  return meters * FEET_PER_METER;
}

export function feetToMeters(feet: number): number {
  return feet * METERS_PER_FOOT;
}

export function convertFromCanonicalMeters(meters: number, unit: FloorPlanMeasurementUnit): number {
  return unit === 'FEET' ? metersToFeet(meters) : meters;
}

export function convertToCanonicalMeters(value: number, unit: FloorPlanMeasurementUnit): number {
  return unit === 'FEET' ? feetToMeters(value) : value;
}

export function formatPhysicalLength(
  meters: number,
  unit: FloorPlanMeasurementUnit,
  decimals = 2,
): string {
  const converted = convertFromCanonicalMeters(meters, unit);
  const suffix = unit === 'FEET' ? 'ft' : 'm';
  return `${converted.toFixed(decimals)} ${suffix}`;
}

export function formatPhysicalArea(
  squareMeters: number,
  unit: FloorPlanMeasurementUnit,
  decimals = 1,
): string {
  if (unit === 'FEET') {
    const sqFt = squareMeters * FEET_PER_METER * FEET_PER_METER;
    return `${sqFt.toFixed(decimals)} ft²`;
  }
  return `${squareMeters.toFixed(decimals)} m²`;
}

export function normalizeAngleDeg(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const mod = ((angle % 360) + 360) % 360;
  return roundMeters(mod === 360 ? 0 : mod, 3);
}

export function snapMetersToGrid(value: number, gridSizeMeters: number): number {
  if (!Number.isFinite(gridSizeMeters) || gridSizeMeters <= 0) {
    return roundMeters(value);
  }
  return roundMeters(Math.round(value / gridSizeMeters) * gridSizeMeters);
}

export function computePolygonBounds(points: readonly Point2D[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return {
    x: roundMeters(minX),
    y: roundMeters(minY),
    width: roundMeters(Math.max(0, maxX - minX)),
    height: roundMeters(Math.max(0, maxY - minY)),
  };
}

export function computePolygonSignedArea(points: readonly Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function computePolygonArea(points: readonly Point2D[]): number {
  return Math.abs(computePolygonSignedArea(points));
}

function orientation(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Point2D, b: Point2D, p: Point2D, eps = 1e-6): boolean {
  return (
    p.x <= Math.max(a.x, b.x) + eps &&
    p.x >= Math.min(a.x, b.x) - eps &&
    p.y <= Math.max(a.y, b.y) + eps &&
    p.y >= Math.min(a.y, b.y) - eps
  );
}

function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  const eps = 1e-7;

  if (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  ) {
    return true;
  }
  if (Math.abs(o1) <= eps && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) <= eps && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) <= eps && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) <= eps && onSegment(b1, b2, a2)) return true;
  return false;
}

export function isSimplePolygon(points: readonly Point2D[]): boolean {
  const n = points.length;
  if (n < 3) return false;

  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) {
      return false;
    }
  }

  for (let i = 0; i < n; i++) {
    const a1 = points[i]!;
    const a2 = points[(i + 1) % n]!;
    for (let j = i + 1; j < n; j++) {
      if (j === i || j === (i + 1) % n || i === (j + 1) % n) continue;
      const b1 = points[j]!;
      const b2 = points[(j + 1) % n]!;
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return false;
      }
    }
  }

  return computePolygonArea(points) > 1e-4;
}

function rotatePointAround(pt: Point2D, cx: number, cy: number, deg: number): Point2D {
  if (Math.abs(deg) < 1e-6) return pt;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

export function getRotatedBoxCorners(el: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}): [Point2D, Point2D, Point2D, Point2D] {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  return [
    rotatePointAround({ x: el.x, y: el.y }, cx, cy, el.rotation),
    rotatePointAround({ x: el.x + el.width, y: el.y }, cx, cy, el.rotation),
    rotatePointAround({ x: el.x + el.width, y: el.y + el.height }, cx, cy, el.rotation),
    rotatePointAround({ x: el.x, y: el.y + el.height }, cx, cy, el.rotation),
  ];
}

export function getLineEndpointsFromBox(el: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  geometryJson: FloorPlanGeometry | null;
}): { x1: number; y1: number; x2: number; y2: number; thickness: number } {
  if (el.geometryJson?.kind === 'LINE') {
    return {
      x1: el.geometryJson.x1,
      y1: el.geometryJson.y1,
      x2: el.geometryJson.x2,
      y2: el.geometryJson.y2,
      thickness: el.geometryJson.thickness,
    };
  }
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const p1 = rotatePointAround({ x: el.x, y: cy }, cx, cy, el.rotation);
  const p2 = rotatePointAround({ x: el.x + el.width, y: cy }, cx, cy, el.rotation);
  return {
    x1: roundMeters(p1.x),
    y1: roundMeters(p1.y),
    x2: roundMeters(p2.x),
    y2: roundMeters(p2.y),
    thickness: roundMeters(Math.max(0.05, el.height)),
  };
}

export function syncBoxFromLineEndpoints(params: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
}): {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  geometryJson: FloorPlanGeometry;
} {
  const dx = params.x2 - params.x1;
  const dy = params.y2 - params.y1;
  const length = Math.hypot(dx, dy);
  const cx = (params.x1 + params.x2) / 2;
  const cy = (params.y1 + params.y2) / 2;
  const angle = normalizeAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI);
  return {
    x: roundMeters(cx - length / 2),
    y: roundMeters(cy - params.thickness / 2),
    width: roundMeters(length),
    height: roundMeters(params.thickness),
    rotation: angle,
    geometryJson: {
      kind: 'LINE',
      x1: roundMeters(params.x1),
      y1: roundMeters(params.y1),
      x2: roundMeters(params.x2),
      y2: roundMeters(params.y2),
      thickness: roundMeters(params.thickness),
    },
  };
}

function pointInTriangle(p: Point2D, a: Point2D, b: Point2D, c: Point2D): boolean {
  const d1 = orientation(a, b, p);
  const d2 = orientation(b, c, p);
  const d3 = orientation(c, a, p);
  const hasNeg = d1 < -1e-7 || d2 < -1e-7 || d3 < -1e-7;
  const hasPos = d1 > 1e-7 || d2 > 1e-7 || d3 > 1e-7;
  return !(hasNeg && hasPos);
}

/**
 * Ear-clipping triangulation for simple (potentially concave) polygons.
 */
export function triangulatePolygon(rawPoints: readonly Point2D[]): Point2D[][] {
  if (rawPoints.length < 3) return [];
  if (rawPoints.length === 3) return [[rawPoints[0]!, rawPoints[1]!, rawPoints[2]!]];

  const pts = computePolygonSignedArea(rawPoints) < 0 ? [...rawPoints].reverse() : [...rawPoints];
  const triangles: Point2D[][] = [];
  let guard = 0;

  while (pts.length > 3 && guard < 500) {
    guard++;
    let earFound = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length]!;
      const curr = pts[i]!;
      const next = pts[(i + 1) % pts.length]!;

      if (orientation(prev, curr, next) <= 1e-7) continue;

      let containsOther = false;
      for (let j = 0; j < pts.length; j++) {
        if (j === (i - 1 + pts.length) % pts.length || j === i || j === (i + 1) % pts.length) {
          continue;
        }
        if (pointInTriangle(pts[j]!, prev, curr, next)) {
          containsOther = true;
          break;
        }
      }

      if (!containsOther) {
        triangles.push([prev, curr, next]);
        pts.splice(i, 1);
        earFound = true;
        break;
      }
    }

    if (!earFound) break;
  }

  if (pts.length === 3) {
    triangles.push([pts[0]!, pts[1]!, pts[2]!]);
  }
  return triangles;
}

function getCirclePolygon(cx: number, cy: number, rx: number, ry: number, steps = 16): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = (2 * Math.PI * i) / steps;
    out.push({
      x: cx + rx * Math.cos(theta),
      y: cy + ry * Math.sin(theta),
    });
  }
  return out;
}

export function getElementWorldVertices(el: SpatialElementInput): Point2D[] {
  if (el.shapeType === 'POINT') {
    const pt = el.geometryJson?.kind === 'POINT' ? el.geometryJson : { x: el.x, y: el.y };
    return [{ x: pt.x, y: pt.y }];
  }

  if (el.shapeType === 'POLYGON' && el.geometryJson?.kind === 'POLYGON') {
    const bounds = computePolygonBounds(el.geometryJson.points);
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    return el.geometryJson.points.map((pt) => rotatePointAround(pt, cx, cy, el.rotation));
  }

  if (el.shapeType === 'LINE' && el.geometryJson?.kind === 'LINE') {
    const synced = syncBoxFromLineEndpoints(el.geometryJson);
    return getRotatedBoxCorners(synced);
  }

  if (el.elementType === 'COLUMN' && el.metadataJson?.columnShape === 'CIRCLE') {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    return getCirclePolygon(cx, cy, el.width / 2, el.height / 2).map((pt) =>
      rotatePointAround(pt, cx, cy, el.rotation),
    );
  }

  return getRotatedBoxCorners(el);
}

export function getElementConvexParts(el: SpatialElementInput): Point2D[][] {
  const vertices = getElementWorldVertices(el);
  if (vertices.length < 3) return [];
  if (el.shapeType === 'POLYGON') {
    return triangulatePolygon(vertices);
  }
  return [vertices];
}

function convexPolygonsOverlap(
  polyA: readonly Point2D[],
  polyB: readonly Point2D[],
  eps = 1e-3,
): boolean {
  const polys = [polyA, polyB];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      const nx = -(b.y - a.y);
      const ny = b.x - a.x;
      const len = Math.hypot(nx, ny);
      if (len < 1e-9) continue;
      const ax = nx / len;
      const ay = ny / len;

      let minA = Infinity;
      let maxA = -Infinity;
      for (const p of polyA) {
        const proj = p.x * ax + p.y * ay;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }

      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of polyB) {
        const proj = p.x * ax + p.y * ay;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }

      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= eps) {
        return false;
      }
    }
  }
  return true;
}

export function elementsOverlap(
  a: SpatialElementInput,
  b: SpatialElementInput,
  eps = 1e-3,
): boolean {
  const partsA = getElementConvexParts(a);
  const partsB = getElementConvexParts(b);
  for (const pa of partsA) {
    for (const pb of partsB) {
      if (convexPolygonsOverlap(pa, pb, eps)) {
        return true;
      }
    }
  }
  return false;
}

export function pointInPolygon(pt: Point2D, poly: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]!.x;
    const yi = poly[i]!.y;
    const xj = poly[j]!.x;
    const yj = poly[j]!.y;

    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distancePointToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function distancePointToPolygonEdges(p: Point2D, poly: readonly Point2D[]): number {
  if (pointInPolygon(p, poly)) return 0;
  let minDist = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const d = distancePointToSegment(p, poly[i]!, poly[(i + 1) % poly.length]!);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function distanceBetweenElements(a: SpatialElementInput, b: SpatialElementInput): number {
  const va = getElementWorldVertices(a);
  const vb = getElementWorldVertices(b);
  if (va.length === 0 || vb.length === 0) return Infinity;
  if (elementsOverlap(a, b, 0)) return 0;

  let minDist = Infinity;
  for (const p of va) {
    minDist = Math.min(minDist, distancePointToPolygonEdges(p, vb));
  }
  for (const p of vb) {
    minDist = Math.min(minDist, distancePointToPolygonEdges(p, va));
  }
  return minDist;
}

function isElementInsidePlanBounds(
  el: SpatialElementInput,
  bounds: SpatialPlanBounds,
  eps = 0.002,
): boolean {
  const verts = getElementWorldVertices(el);
  return verts.every(
    (v) =>
      v.x >= -eps &&
      v.y >= -eps &&
      v.x <= bounds.widthMeters + eps &&
      v.y <= bounds.heightMeters + eps,
  );
}

function elementVerticesContainedIn(
  inner: SpatialElementInput,
  outer: SpatialElementInput,
  eps = 0.02,
): boolean {
  const outerVerts = getElementWorldVertices(outer);
  if (outerVerts.length < 3) return false;
  const innerVerts = getElementWorldVertices(inner);
  return innerVerts.every((v) => {
    if (pointInPolygon(v, outerVerts)) return true;
    return distancePointToPolygonEdges(v, outerVerts) <= eps;
  });
}

export function computeAlignmentGuides(
  moving: { x: number; y: number; width: number; height: number; id?: string },
  others: readonly { id: string; x: number; y: number; width: number; height: number }[],
  thresholdMeters = 0.25,
): {
  snappedX: number;
  snappedY: number;
  guides: AlignmentGuide[];
} {
  let bestDx = thresholdMeters + 1;
  let bestDy = thresholdMeters + 1;
  let snappedX = moving.x;
  let snappedY = moving.y;
  let xGuide: AlignmentGuide | null = null;
  let yGuide: AlignmentGuide | null = null;

  const mLeft = moving.x;
  const mCenterX = moving.x + moving.width / 2;
  const mRight = moving.x + moving.width;
  const mTop = moving.y;
  const mCenterY = moving.y + moving.height / 2;
  const mBottom = moving.y + moving.height;

  for (const other of others) {
    if (other.id === moving.id) continue;
    const oLeft = other.x;
    const oCenterX = other.x + other.width / 2;
    const oRight = other.x + other.width;
    const oTop = other.y;
    const oCenterY = other.y + other.height / 2;
    const oBottom = other.y + other.height;

    const xPairs: Array<[number, number]> = [
      [mLeft, oLeft],
      [mLeft, oRight],
      [mCenterX, oCenterX],
      [mRight, oLeft],
      [mRight, oRight],
    ];
    for (const [mVal, oVal] of xPairs) {
      const diff = Math.abs(mVal - oVal);
      if (diff <= thresholdMeters && diff < bestDx) {
        bestDx = diff;
        snappedX = roundMeters(moving.x + (oVal - mVal));
        xGuide = {
          orientation: 'VERTICAL',
          positionMeters: roundMeters(oVal),
          startMeters: roundMeters(Math.min(mTop, oTop)),
          endMeters: roundMeters(Math.max(mBottom, oBottom)),
        };
      }
    }

    const yPairs: Array<[number, number]> = [
      [mTop, oTop],
      [mTop, oBottom],
      [mCenterY, oCenterY],
      [mBottom, oTop],
      [mBottom, oBottom],
    ];
    for (const [mVal, oVal] of yPairs) {
      const diff = Math.abs(mVal - oVal);
      if (diff <= thresholdMeters && diff < bestDy) {
        bestDy = diff;
        snappedY = roundMeters(moving.y + (oVal - mVal));
        yGuide = {
          orientation: 'HORIZONTAL',
          positionMeters: roundMeters(oVal),
          startMeters: roundMeters(Math.min(mLeft, oLeft)),
          endMeters: roundMeters(Math.max(mRight, oRight)),
        };
      }
    }
  }

  const guides: AlignmentGuide[] = [];
  if (xGuide) guides.push(xGuide);
  if (yGuide) guides.push(yGuide);
  return { snappedX, snappedY, guides };
}

/**
 * Deterministic spatial validation executed identically in frontend editor and backend API.
 */
export function validateFloorPlanLayout(
  plan: SpatialPlanBounds,
  elements: readonly SpatialElementInput[],
): FloorPlanValidationResult {
  const errors: FloorPlanValidationIssue[] = [];
  const warnings: FloorPlanValidationIssue[] = [];

  if (
    !Number.isFinite(plan.widthMeters) ||
    !Number.isFinite(plan.heightMeters) ||
    plan.widthMeters <= 0 ||
    plan.heightMeters <= 0
  ) {
    errors.push({
      code: 'INVALID_PLAN_DIMENSIONS',
      severity: 'ERROR',
      message: 'Floor plan width and height must be positive finite numbers in meters.',
    });
    return { valid: false, errors, warnings };
  }

  const byId = new Map<string, SpatialElementInput>();
  for (const el of elements) {
    byId.set(el.id, el);
  }

  const seenRoomIds = new Map<string, string>();
  const seenRowIds = new Map<string, string>();
  const roomElementByRoomId = new Map<string, SpatialElementInput>();

  for (const el of elements) {
    const label = el.name || el.elementType;

    if (!FLOOR_PLAN_ALLOWED_SHAPES[el.elementType].includes(el.shapeType)) {
      errors.push({
        code: 'INVALID_SHAPE_TYPE',
        severity: 'ERROR',
        elementId: el.id,
        elementName: label,
        field: 'shapeType',
        message: `${el.elementType} does not support shape type ${el.shapeType}.`,
      });
      continue;
    }

    if (
      !Number.isFinite(el.x) ||
      !Number.isFinite(el.y) ||
      !Number.isFinite(el.width) ||
      !Number.isFinite(el.height) ||
      !Number.isFinite(el.rotation)
    ) {
      errors.push({
        code: 'INVALID_COORDINATES',
        severity: 'ERROR',
        elementId: el.id,
        elementName: label,
        message: `Element "${label}" contains non-finite spatial coordinates.`,
      });
      continue;
    }

    if (el.rotation < -360 || el.rotation > 360) {
      errors.push({
        code: 'INVALID_ROTATION',
        severity: 'ERROR',
        elementId: el.id,
        elementName: label,
        field: 'rotation',
        message: `Element "${label}" rotation must be between -360° and 360°.`,
      });
    }

    const minSize = FLOOR_PLAN_MIN_SIZE_METERS[el.elementType];
    if (el.shapeType !== 'POINT') {
      if (el.width < minSize.minWidth || el.height < minSize.minHeight) {
        errors.push({
          code: 'MIN_SIZE_VIOLATION',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          message: `${FLOOR_PLAN_ELEMENT_TYPE_LABELS[el.elementType]} "${label}" must be at least ${minSize.minWidth}m × ${minSize.minHeight}m.`,
        });
      }
    }

    if (el.shapeType === 'POLYGON') {
      if (!el.geometryJson || el.geometryJson.kind !== 'POLYGON') {
        errors.push({
          code: 'INVALID_POLYGON_GEOMETRY',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          field: 'geometryJson',
          message: `Polygon element "${label}" must provide valid POLYGON geometry points.`,
        });
        continue;
      }
      if (!isSimplePolygon(el.geometryJson.points)) {
        errors.push({
          code: 'INVALID_POLYGON_GEOMETRY',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          field: 'geometryJson',
          message: `Polygon "${label}" must be simple (non-self-intersecting) with positive area.`,
        });
        continue;
      }
      const area = computePolygonArea(el.geometryJson.points);
      if (area < minSize.minWidth * minSize.minHeight * 0.25) {
        errors.push({
          code: 'MIN_SIZE_VIOLATION',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          message: `Polygon "${label}" area (${area.toFixed(2)} m²) is below minimum threshold.`,
        });
      }
      const bounds = computePolygonBounds(el.geometryJson.points);
      if (
        Math.abs(bounds.x - el.x) > 0.05 ||
        Math.abs(bounds.y - el.y) > 0.05 ||
        Math.abs(bounds.width - el.width) > 0.05 ||
        Math.abs(bounds.height - el.height) > 0.05
      ) {
        errors.push({
          code: 'POLYGON_BOUNDS_MISMATCH',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          message: `Polygon "${label}" bounding box (x, y, width, height) does not match its vertices.`,
        });
      }
    }

    if (el.shapeType === 'LINE') {
      if (el.geometryJson && el.geometryJson.kind !== 'LINE') {
        errors.push({
          code: 'INVALID_LINE_GEOMETRY',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          field: 'geometryJson',
          message: `Line element "${label}" has mismatched geometryJson kind.`,
        });
      } else if (el.geometryJson?.kind === 'LINE') {
        const len = Math.hypot(
          el.geometryJson.x2 - el.geometryJson.x1,
          el.geometryJson.y2 - el.geometryJson.y1,
        );
        if (len < minSize.minWidth) {
          errors.push({
            code: 'MIN_SIZE_VIOLATION',
            severity: 'ERROR',
            elementId: el.id,
            elementName: label,
            message: `Line element "${label}" length (${len.toFixed(2)}m) must be at least ${minSize.minWidth}m.`,
          });
        }
      }
    }

    if (el.elementType === 'ROOM') {
      if (!el.roomId) {
        errors.push({
          code: 'ROOM_LINK_REQUIRED',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          field: 'roomId',
          message: `Room element "${label}" must link to an existing Room record.`,
        });
      } else {
        const existingId = seenRoomIds.get(el.roomId);
        if (existingId && existingId !== el.id) {
          errors.push({
            code: 'DUPLICATE_ROOM_LINK',
            severity: 'ERROR',
            elementId: el.id,
            elementName: label,
            conflictingElementId: existingId,
            field: 'roomId',
            message: `Room "${label}" is already represented on this floor plan version.`,
          });
        } else {
          seenRoomIds.set(el.roomId, el.id);
          roomElementByRoomId.set(el.roomId, el);
        }
      }
    }

    if (el.elementType === 'ROW_OUTLINE') {
      if (!el.rowId) {
        errors.push({
          code: 'ROW_LINK_REQUIRED',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          field: 'rowId',
          message: `Row outline "${label}" must link to an existing physical Row record.`,
        });
      } else {
        const existingId = seenRowIds.get(el.rowId);
        if (existingId && existingId !== el.id) {
          errors.push({
            code: 'DUPLICATE_ROW_LINK',
            severity: 'ERROR',
            elementId: el.id,
            elementName: label,
            conflictingElementId: existingId,
            field: 'rowId',
            message: `Row "${label}" is already represented on this floor plan version.`,
          });
        } else {
          seenRowIds.set(el.rowId, el.id);
        }
      }
    }

    if (!isElementInsidePlanBounds(el, plan)) {
      if (el.elementType === 'ANNOTATION') {
        warnings.push({
          code: 'ANNOTATION_OUT_OF_BOUNDS',
          severity: 'WARNING',
          elementId: el.id,
          elementName: label,
          message: `Annotation "${label}" extends outside configured floor boundaries.`,
        });
      } else {
        errors.push({
          code: 'OUT_OF_BOUNDS',
          severity: 'ERROR',
          elementId: el.id,
          elementName: label,
          message: `Element "${label}" extends outside the ${plan.widthMeters}m × ${plan.heightMeters}m floor boundary.`,
        });
      }
    }
  }

  const rooms = elements.filter((e) => e.elementType === 'ROOM');
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i]!;
      const b = rooms[j]!;
      if (elementsOverlap(a, b, 1e-2)) {
        errors.push({
          code: 'ROOM_OVERLAP',
          severity: 'ERROR',
          elementId: a.id,
          elementName: a.name,
          conflictingElementId: b.id,
          message: `Room "${a.name}" overlaps physically with room "${b.name}".`,
        });
      }
    }
  }

  const rows = elements.filter((e) => e.elementType === 'ROW_OUTLINE');
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]!;
      const b = rows[j]!;
      if (elementsOverlap(a, b, 1e-2)) {
        errors.push({
          code: 'ROW_OVERLAP',
          severity: 'ERROR',
          elementId: a.id,
          elementName: a.name,
          conflictingElementId: b.id,
          message: `Row outline "${a.name}" overlaps with row outline "${b.name}".`,
        });
      }
    }
  }

  const columns = elements.filter((e) => e.elementType === 'COLUMN');
  for (let i = 0; i < columns.length; i++) {
    for (let j = i + 1; j < columns.length; j++) {
      const a = columns[i]!;
      const b = columns[j]!;
      if (elementsOverlap(a, b, 1e-2)) {
        errors.push({
          code: 'COLUMN_OVERLAP',
          severity: 'ERROR',
          elementId: a.id,
          elementName: a.name,
          conflictingElementId: b.id,
          message: `Column "${a.name}" overlaps with column "${b.name}".`,
        });
      }
    }
  }

  for (const row of rows) {
    for (const col of columns) {
      if (elementsOverlap(row, col, 1e-2)) {
        errors.push({
          code: 'ROW_COLUMN_COLLISION',
          severity: 'ERROR',
          elementId: row.id,
          elementName: row.name,
          conflictingElementId: col.id,
          message: `Row outline "${row.name}" collides with structural column "${col.name}".`,
        });
      }
    }

    if (row.roomId) {
      const roomEl = roomElementByRoomId.get(row.roomId);
      if (roomEl && !elementVerticesContainedIn(row, roomEl)) {
        warnings.push({
          code: 'ROW_OUTSIDE_LINKED_ROOM',
          severity: 'WARNING',
          elementId: row.id,
          elementName: row.name,
          conflictingElementId: roomEl.id,
          message: `Row outline "${row.name}" extends outside its parent room boundary "${roomEl.name}".`,
        });
      }
    }
  }

  const restrictedZones = elements.filter((e) => e.elementType === 'RESTRICTED_ZONE');
  for (const row of rows) {
    for (const zone of restrictedZones) {
      if (elementsOverlap(row, zone, 1e-2)) {
        warnings.push({
          code: 'ROW_IN_RESTRICTED_ZONE',
          severity: 'WARNING',
          elementId: row.id,
          elementName: row.name,
          conflictingElementId: zone.id,
          message: `Row outline "${row.name}" intersects restricted area "${zone.name}".`,
        });
      }
    }
  }

  const walls = elements.filter((e) => e.elementType === 'WALL');
  for (const el of elements) {
    if (el.elementType !== 'DOOR' && el.elementType !== 'WINDOW') continue;

    const linkedWallId = el.metadataJson?.linkedWallId;
    if (linkedWallId) {
      const wall = byId.get(linkedWallId);
      if (!wall || wall.elementType !== 'WALL') {
        errors.push({
          code: 'INVALID_LINKED_WALL',
          severity: 'ERROR',
          elementId: el.id,
          elementName: el.name,
          field: 'metadataJson.linkedWallId',
          message: `${FLOOR_PLAN_ELEMENT_TYPE_LABELS[el.elementType]} "${el.name}" references a missing or non-wall element.`,
        });
      } else {
        const dist = distanceBetweenElements(el, wall);
        if (dist > 0.5) {
          errors.push({
            code: 'OPENING_DETACHED_FROM_WALL',
            severity: 'ERROR',
            elementId: el.id,
            elementName: el.name,
            conflictingElementId: wall.id,
            message: `${FLOOR_PLAN_ELEMENT_TYPE_LABELS[el.elementType]} "${el.name}" is detached from its linked wall "${wall.name}" (${dist.toFixed(2)}m away).`,
          });
        }
      }
    } else if (walls.length > 0) {
      const nearAnyWall = walls.some((w) => distanceBetweenElements(el, w) <= 0.5);
      if (!nearAnyWall) {
        warnings.push({
          code: 'UNLINKED_OPENING',
          severity: 'WARNING',
          elementId: el.id,
          elementName: el.name,
          message: `${FLOOR_PLAN_ELEMENT_TYPE_LABELS[el.elementType]} "${el.name}" is not connected to any wall element.`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeSvgLabel(raw: string, maxLength = 120): string {
  let cleaned = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    }
  }
  const trimmed = cleaned.trim().slice(0, maxLength);
  return escapeXml(trimmed);
}

export interface SvgExportElementInput extends SpatialElementInput {
  readonly zIndex: number;
  readonly roomCode?: string | null;
  readonly rowCode?: string | null;
}

export function renderFloorPlanSvgDocument(params: {
  planName: string;
  floorName: string;
  widthMeters: number;
  heightMeters: number;
  gridSizeMeters: number;
  versionNumber: number;
  status: FloorPlanVersionStatus;
  elements: readonly SvgExportElementInput[];
}): string {
  const w = params.widthMeters;
  const h = params.heightMeters;
  const grid = Math.max(0.25, params.gridSizeMeters);

  const visibleElements = [...params.elements]
    .filter((e) => e.isVisible)
    .sort((a, b) => a.zIndex - b.zIndex);

  const titleText = sanitizeSvgLabel(
    `${params.planName} — ${params.floorName} (v${params.versionNumber} ${params.status})`,
    180,
  );

  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 20}px" height="${h * 20}px" data-unit="meters" data-width-meters="${w}" data-height-meters="${h}">`,
    `  <title>${titleText}</title>`,
    '  <defs>',
    `    <pattern id="dcam-grid" width="${grid}" height="${grid}" patternUnits="userSpaceOnUse">`,
    `      <path d="M ${grid} 0 L 0 0 0 ${grid}" fill="none" stroke="#e2e8f0" stroke-width="0.02"/>`,
    '    </pattern>',
    '    <pattern id="dcam-restricted-hatch" width="0.5" height="0.5" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">',
    '      <line x1="0" y1="0" x2="0" y2="0.5" stroke="#dc2626" stroke-width="0.06" stroke-opacity="0.35"/>',
    '    </pattern>',
    '  </defs>',
    `  <rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>`,
    `  <rect x="0" y="0" width="${w}" height="${h}" fill="url(#dcam-grid)"/>`,
    `  <rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#334155" stroke-width="0.1"/>`,
  ];

  for (const el of visibleElements) {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const safeName = sanitizeSvgLabel(el.name, 80);
    const safeCode = el.roomCode
      ? sanitizeSvgLabel(el.roomCode, 40)
      : el.rowCode
        ? sanitizeSvgLabel(el.rowCode, 40)
        : null;
    const labelText = safeCode ? `${safeCode} · ${safeName}` : safeName;
    const transform =
      Math.abs(el.rotation) > 1e-4 && el.shapeType !== 'LINE'
        ? ` transform="rotate(${el.rotation} ${cx} ${cy})"`
        : '';
    const fillColor = el.metadataJson?.color;
    const opacity = el.metadataJson?.fillOpacity ?? 0.25;

    if (el.elementType === 'WALL') {
      if (el.shapeType === 'LINE') {
        const line = getLineEndpointsFromBox(el);
        parts.push(
          `  <line data-element-id="${escapeXml(el.id)}" data-type="WALL" x1="${line.x1}" y1="${line.y1}" x2="${line.x2}" y2="${line.y2}" stroke="${fillColor ?? '#0f172a'}" stroke-width="${line.thickness}" stroke-linecap="square"/>`,
        );
      } else {
        parts.push(
          `  <rect data-element-id="${escapeXml(el.id)}" data-type="WALL" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="${fillColor ?? '#0f172a'}"${transform}/>`,
        );
      }
      continue;
    }

    if (el.elementType === 'DOOR') {
      const rx = Math.min(el.width, Math.max(0.5, el.width));
      parts.push(
        `  <g data-element-id="${escapeXml(el.id)}" data-type="DOOR"${transform}>`,
        `    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="#fef3c7" fill-opacity="0.4" stroke="#b45309" stroke-width="0.04"/>`,
        `    <line x1="${el.x}" y1="${el.y + el.height / 2}" x2="${el.x + rx}" y2="${el.y + el.height / 2}" stroke="#92400e" stroke-width="0.06"/>`,
        `    <path d="M ${el.x + rx} ${el.y + el.height / 2} A ${rx} ${rx} 0 0 1 ${el.x} ${el.y + el.height / 2 + rx * 0.5}" fill="none" stroke="#b45309" stroke-width="0.03" stroke-dasharray="0.1 0.08"/>`,
        '  </g>',
      );
      continue;
    }

    if (el.elementType === 'WINDOW') {
      parts.push(
        `  <g data-element-id="${escapeXml(el.id)}" data-type="WINDOW"${transform}>`,
        `    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="#e0f2fe" stroke="#0284c7" stroke-width="0.04"/>`,
        `    <line x1="${el.x}" y1="${el.y + el.height / 2}" x2="${el.x + el.width}" y2="${el.y + el.height / 2}" stroke="#0369a1" stroke-width="0.03"/>`,
        '  </g>',
      );
      continue;
    }

    if (el.elementType === 'COLUMN') {
      if (el.metadataJson?.columnShape === 'CIRCLE') {
        parts.push(
          `  <ellipse data-element-id="${escapeXml(el.id)}" data-type="COLUMN" cx="${cx}" cy="${cy}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${fillColor ?? '#475569'}" stroke="#0f172a" stroke-width="0.05"${transform}/>`,
        );
      } else {
        parts.push(
          `  <rect data-element-id="${escapeXml(el.id)}" data-type="COLUMN" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="${fillColor ?? '#475569'}" stroke="#0f172a" stroke-width="0.05"${transform}/>`,
        );
      }
      continue;
    }

    if (el.elementType === 'ANNOTATION') {
      const fontSize = el.metadataJson?.fontSize ?? 0.55;
      parts.push(
        `  <text data-element-id="${escapeXml(el.id)}" data-type="ANNOTATION" x="${el.shapeType === 'POINT' ? el.x : cx}" y="${el.shapeType === 'POINT' ? el.y : cy}" font-family="sans-serif" font-size="${fontSize}" fill="${fillColor ?? '#0f172a'}" text-anchor="middle" dominant-baseline="central"${transform}>${safeName}</text>`,
      );
      continue;
    }

    const defaultStroke =
      el.elementType === 'ROOM'
        ? '#0284c7'
        : el.elementType === 'ROW_OUTLINE'
          ? '#0f4c81'
          : el.elementType === 'AISLE'
            ? '#0891b2'
            : el.elementType === 'RESTRICTED_ZONE'
              ? '#dc2626'
              : '#d97706';
    const defaultFill =
      el.elementType === 'ROOM'
        ? '#e0f2fe'
        : el.elementType === 'ROW_OUTLINE'
          ? '#cbd5e1'
          : el.elementType === 'AISLE'
            ? '#cffafe'
            : el.elementType === 'RESTRICTED_ZONE'
              ? 'url(#dcam-restricted-hatch)'
              : '#fef3c7';

    const shapeStroke = fillColor ?? defaultStroke;
    const shapeFill = fillColor && el.elementType !== 'RESTRICTED_ZONE' ? fillColor : defaultFill;
    const dash =
      el.elementType === 'AISLE' || el.elementType === 'RESTRICTED_ZONE'
        ? ' stroke-dasharray="0.2 0.12"'
        : '';

    if (el.shapeType === 'POLYGON' && el.geometryJson?.kind === 'POLYGON') {
      const ptsAttr = el.geometryJson.points.map((p) => `${p.x},${p.y}`).join(' ');
      parts.push(
        `  <g data-element-id="${escapeXml(el.id)}" data-type="${el.elementType}"${transform}>`,
        `    <polygon points="${ptsAttr}" fill="${shapeFill}" fill-opacity="${opacity}" stroke="${shapeStroke}" stroke-width="0.06"${dash}/>`,
        `    <text x="${cx}" y="${cy}" font-family="sans-serif" font-size="${Math.max(0.32, Math.min(0.8, el.height * 0.14))}" fill="#0f172a" text-anchor="middle" dominant-baseline="central">${labelText}</text>`,
        '  </g>',
      );
    } else {
      parts.push(
        `  <g data-element-id="${escapeXml(el.id)}" data-type="${el.elementType}"${transform}>`,
        `    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="${shapeFill}" fill-opacity="${opacity}" stroke="${shapeStroke}" stroke-width="0.06"${dash}/>`,
        `    <text x="${cx}" y="${cy}" font-family="sans-serif" font-size="${Math.max(0.28, Math.min(0.75, el.height * 0.22))}" fill="#0f172a" text-anchor="middle" dominant-baseline="central">${labelText}</text>`,
        '  </g>',
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}
