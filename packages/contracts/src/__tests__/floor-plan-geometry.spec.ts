import { describe, expect, it } from 'vitest';
import {
  type SpatialElementInput,
  computeAlignmentGuides,
  computePolygonBounds,
  convertFromCanonicalMeters,
  convertToCanonicalMeters,
  isSimplePolygon,
  renderFloorPlanSvgDocument,
  sanitizeSvgLabel,
  snapMetersToGrid,
  syncBoxFromLineEndpoints,
  validateFloorPlanLayout,
} from '../floor-plan-geometry';
import {
  BulkUpdateFloorPlanElementsRequestSchema,
  CreateFloorPlanRequestSchema,
} from '../floor-plans';

const PLAN_BOUNDS = { widthMeters: 40, heightMeters: 25 };

function makeEl(overrides: Partial<SpatialElementInput> & { id: string }): SpatialElementInput {
  return {
    elementType: 'ROOM',
    shapeType: 'RECTANGLE',
    name: 'Element',
    roomId: '11111111-1111-4111-8111-111111111111',
    rowId: null,
    x: 2,
    y: 2,
    width: 10,
    height: 8,
    rotation: 0,
    geometryJson: null,
    isVisible: true,
    metadataJson: null,
    ...overrides,
  };
}

describe('Module 05 Spatial Coordinate & Deterministic Geometry Engine', () => {
  it('converts canonical meters to feet and back accurately and snaps to grid', () => {
    const feet = convertFromCanonicalMeters(10, 'FEET');
    expect(feet).toBeCloseTo(32.8084, 3);
    expect(convertToCanonicalMeters(feet, 'FEET')).toBeCloseTo(10, 6);
    expect(snapMetersToGrid(3.74, 0.5)).toBe(3.5);
    expect(snapMetersToGrid(3.76, 0.5)).toBe(4);
  });

  it('validates rectangles, adjacent touching rooms, and concave L-shaped polygons', () => {
    const lPoints = [
      { x: 2, y: 2 },
      { x: 12, y: 2 },
      { x: 12, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 12 },
      { x: 2, y: 12 },
    ];
    expect(isSimplePolygon(lPoints)).toBe(true);
    const lBounds = computePolygonBounds(lPoints);

    const roomA = makeEl({
      id: 'room-a',
      name: 'Data Hall L',
      shapeType: 'POLYGON',
      roomId: '11111111-1111-4111-8111-111111111111',
      ...lBounds,
      geometryJson: { kind: 'POLYGON', points: lPoints },
    });

    // Placed inside the concave cutout of the L-shaped room (no physical overlap!)
    const roomB = makeEl({
      id: 'room-b',
      name: 'Network Alcove',
      roomId: '22222222-2222-4222-8222-222222222222',
      x: 6,
      y: 6,
      width: 6,
      height: 6,
    });

    const result = validateFloorPlanLayout(PLAN_BOUNDS, [roomA, roomB]);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects overlapping rooms, duplicate room links, self-intersecting polygons, invalid rotation, min size, and out-of-bounds', () => {
    const room1 = makeEl({
      id: 'r1',
      name: 'Hall 1',
      roomId: '11111111-1111-4111-8111-111111111111',
      x: 1,
      y: 1,
      width: 10,
      height: 10,
    });
    const room2 = makeEl({
      id: 'r2',
      name: 'Hall 2',
      roomId: '11111111-1111-4111-8111-111111111111', // duplicate link
      x: 8, // overlaps room1
      y: 5,
      width: 6,
      height: 6,
    });
    const bowtiePoly = makeEl({
      id: 'r3',
      name: 'Bowtie',
      shapeType: 'POLYGON',
      roomId: '33333333-3333-4333-8333-333333333333',
      x: 20,
      y: 2,
      width: 6,
      height: 6,
      geometryJson: {
        kind: 'POLYGON',
        points: [
          { x: 20, y: 2 },
          { x: 26, y: 8 },
          { x: 26, y: 2 },
          { x: 20, y: 8 },
        ],
      },
    });
    const tinyCol = makeEl({
      id: 'c1',
      elementType: 'COLUMN',
      name: 'Col',
      roomId: null,
      x: 39.5,
      y: 24.5,
      width: 0.1, // below 0.15m minimum and extends past 40m
      height: 1.0,
      rotation: 420, // invalid rotation
    });

    const result = validateFloorPlanLayout(PLAN_BOUNDS, [room1, room2, bowtiePoly, tinyCol]);
    expect(result.valid).toBe(false);
    const codes = new Set(result.errors.map((e) => e.code));
    expect(codes.has('DUPLICATE_ROOM_LINK')).toBe(true);
    expect(codes.has('ROOM_OVERLAP')).toBe(true);
    expect(codes.has('INVALID_POLYGON_GEOMETRY')).toBe(true);
    expect(codes.has('MIN_SIZE_VIOLATION')).toBe(true);
    expect(codes.has('INVALID_ROTATION')).toBe(true);
    expect(codes.has('OUT_OF_BOUNDS')).toBe(true);
  });

  it('permits visual overlays (aisles, zones, annotations) over rooms while rejecting row/column collisions', () => {
    const room = makeEl({
      id: 'rm-1',
      name: 'Main Hall',
      roomId: '11111111-1111-4111-8111-111111111111',
      x: 2,
      y: 2,
      width: 20,
      height: 14,
    });
    const aisle = makeEl({
      id: 'aisle-1',
      elementType: 'AISLE',
      name: 'Cold Aisle 1',
      roomId: '11111111-1111-4111-8111-111111111111',
      x: 4,
      y: 4,
      width: 10,
      height: 1.8,
    });
    const row = makeEl({
      id: 'row-1',
      elementType: 'ROW_OUTLINE',
      name: 'Row A',
      roomId: '11111111-1111-4111-8111-111111111111',
      rowId: '44444444-4444-4444-8444-444444444444',
      x: 4,
      y: 6,
      width: 8,
      height: 1.2,
    });
    const noteOutside = makeEl({
      id: 'note-1',
      elementType: 'ANNOTATION',
      shapeType: 'POINT',
      name: 'North Entrance',
      roomId: null,
      x: -1,
      y: -0.5,
      width: 0,
      height: 0,
      geometryJson: { kind: 'POINT', x: -1, y: -0.5 },
    });

    const ok = validateFloorPlanLayout(PLAN_BOUNDS, [room, aisle, row, noteOutside]);
    expect(ok.valid).toBe(true);
    expect(ok.warnings.some((w) => w.code === 'ANNOTATION_OUT_OF_BOUNDS')).toBe(true);

    const collidingCol = makeEl({
      id: 'col-1',
      elementType: 'COLUMN',
      name: 'Pillar B2',
      roomId: null,
      x: 6,
      y: 6.2,
      width: 0.6,
      height: 0.6,
    });
    const bad = validateFloorPlanLayout(PLAN_BOUNDS, [room, aisle, row, collidingCol]);
    expect(bad.valid).toBe(false);
    expect(bad.errors.some((e) => e.code === 'ROW_COLUMN_COLLISION')).toBe(true);
  });

  it('validates door and window linkage and proximity to wall segments', () => {
    const wallBox = syncBoxFromLineEndpoints({
      x1: 2,
      y1: 10,
      x2: 18,
      y2: 10,
      thickness: 0.25,
    });
    const wall = makeEl({
      id: 'wall-1',
      elementType: 'WALL',
      shapeType: 'LINE',
      name: 'North Wall',
      roomId: null,
      ...wallBox,
    });
    const attachedDoor = makeEl({
      id: 'door-1',
      elementType: 'DOOR',
      shapeType: 'RECTANGLE',
      name: 'Main Door',
      roomId: null,
      x: 8,
      y: 9.8,
      width: 1.2,
      height: 0.4,
      metadataJson: { linkedWallId: 'wall-1', swingDirection: 'LEFT_IN' },
    });

    expect(validateFloorPlanLayout(PLAN_BOUNDS, [wall, attachedDoor]).valid).toBe(true);

    const detachedDoor = makeEl({
      ...attachedDoor,
      id: 'door-2',
      x: 8,
      y: 2, // 8 meters away from wall
    });
    const detachedResult = validateFloorPlanLayout(PLAN_BOUNDS, [wall, detachedDoor]);
    expect(detachedResult.valid).toBe(false);
    expect(detachedResult.errors.some((e) => e.code === 'OPENING_DETACHED_FROM_WALL')).toBe(true);
  });

  it('computes smart alignment guides and sanitizes SVG export labels safely', () => {
    const guideRes = computeAlignmentGuides(
      { id: 'moving', x: 10.12, y: 4.9, width: 4, height: 2 },
      [{ id: 'fixed', x: 10, y: 12, width: 4, height: 2 }],
      0.25,
    );
    expect(guideRes.snappedX).toBe(10);
    expect(guideRes.guides.some((g) => g.orientation === 'VERTICAL')).toBe(true);

    expect(sanitizeSvgLabel('<script>alert(1)</script>\u0007Hall & "A"')).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt;Hall &amp; &quot;A&quot;',
    );

    const svg = renderFloorPlanSvgDocument({
      planName: 'Core Layout <Prod>',
      floorName: 'Ground Floor',
      widthMeters: 30,
      heightMeters: 20,
      gridSizeMeters: 1,
      versionNumber: 2,
      status: 'PUBLISHED',
      elements: [
        {
          ...makeEl({
            id: 'el-vis',
            name: 'Hall <1> & North',
            x: 2,
            y: 2,
            width: 10,
            height: 8,
          }),
          zIndex: 1,
          roomCode: 'DH-1',
        },
        {
          ...makeEl({
            id: 'el-hidden',
            name: 'Secret Draft Hidden Zone',
            isVisible: false,
            x: 15,
            y: 2,
            width: 5,
            height: 5,
          }),
          zIndex: 2,
        },
      ],
    });

    expect(svg).toContain('viewBox="0 0 30 20"');
    expect(svg).toContain('DH-1 · Hall &lt;1&gt; &amp; North');
    expect(svg).not.toContain('Secret Draft Hidden Zone');
  });

  it('validates CreateFloorPlan and BulkUpdate schemas cleanly', () => {
    expect(
      CreateFloorPlanRequestSchema.safeParse({
        name: 'Ground Concourse Master Plan',
        widthMeters: 50,
        heightMeters: 35,
      }).success,
    ).toBe(true);

    expect(
      BulkUpdateFloorPlanElementsRequestSchema.safeParse({
        expectedRevision: 1,
        upserts: [
          {
            elementType: 'ROOM',
            shapeType: 'RECTANGLE',
            name: 'DH-1',
            roomId: '11111111-1111-4111-8111-111111111111',
            x: 1,
            y: 1,
            width: 10,
            height: 10,
          },
        ],
      }).success,
    ).toBe(true);
  });
});
