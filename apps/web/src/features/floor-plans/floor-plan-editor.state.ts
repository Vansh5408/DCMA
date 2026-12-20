import {
  FLOOR_PLAN_DEFAULT_LAYERS,
  type FloorPlanElementDto,
  type FloorPlanElementMetadata,
  type FloorPlanElementType,
  type FloorPlanGeometry,
  type FloorPlanShapeType,
  getLineEndpointsFromBox,
  roundMeters,
  syncBoxFromLineEndpoints,
} from '@dcam/contracts';

export type EditorToolMode =
  | 'SELECT'
  | 'PAN'
  | 'WALL'
  | 'DOOR'
  | 'WINDOW'
  | 'COLUMN'
  | 'AISLE'
  | 'RESTRICTED_ZONE'
  | 'UTILITY_ZONE'
  | 'ANNOTATION';

export interface DraftElement {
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
  readonly layer: string;
  readonly zIndex: number;
  readonly isVisible: boolean;
  readonly isLocked: boolean;
  readonly metadataJson: FloorPlanElementMetadata | null;
  readonly linkedRoomName?: string | null;
  readonly linkedRoomCode?: string | null;
  readonly linkedRowName?: string | null;
  readonly linkedRowCode?: string | null;
}

export interface EditorHistoryState {
  readonly past: DraftElement[][];
  readonly present: DraftElement[];
  readonly future: DraftElement[][];
  readonly selectedIds: string[];
  readonly clipboard: DraftElement[];
  readonly deletedServerIds: string[];
  readonly serverElementIds: string[];
  readonly dirty: boolean;
}

export function dtoToDraftElement(dto: FloorPlanElementDto): DraftElement {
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
    layer: dto.layer,
    zIndex: dto.zIndex,
    isVisible: dto.isVisible,
    isLocked: dto.isLocked,
    metadataJson: dto.metadataJson,
    linkedRoomName: dto.linkedRoom?.name ?? null,
    linkedRoomCode: dto.linkedRoom?.roomCode ?? null,
    linkedRowName: dto.linkedRow?.name ?? null,
    linkedRowCode: dto.linkedRow?.rowCode ?? null,
  };
}

export function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createInitialHistoryState(
  elements: readonly FloorPlanElementDto[],
): EditorHistoryState {
  const drafts = elements.map(dtoToDraftElement);
  return {
    past: [],
    present: drafts,
    future: [],
    selectedIds: [],
    clipboard: [],
    deletedServerIds: [],
    serverElementIds: drafts.map((d) => d.id),
    dirty: false,
  };
}

function computeDeletedServerIds(
  serverElementIds: readonly string[],
  present: readonly DraftElement[],
): string[] {
  const presentSet = new Set(present.map((e) => e.id));
  return serverElementIds.filter((id) => !presentSet.has(id));
}

export function commitSnapshot(
  state: EditorHistoryState,
  nextElements: DraftElement[],
  nextSelectedIds?: string[],
): EditorHistoryState {
  const trimmedPast =
    state.past.length >= 60
      ? [...state.past.slice(state.past.length - 59), state.present]
      : [...state.past, state.present];
  return {
    ...state,
    past: trimmedPast,
    present: nextElements,
    future: [],
    selectedIds: nextSelectedIds ?? state.selectedIds,
    deletedServerIds: computeDeletedServerIds(state.serverElementIds, nextElements),
    dirty: true,
  };
}

export function undoHistory(state: EditorHistoryState): EditorHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1]!;
  const prevIdSet = new Set(previous.map((e) => e.id));
  return {
    ...state,
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    selectedIds: state.selectedIds.filter((id) => prevIdSet.has(id)),
    deletedServerIds: computeDeletedServerIds(state.serverElementIds, previous),
    dirty: true,
  };
}

export function redoHistory(state: EditorHistoryState): EditorHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0]!;
  const nextIdSet = new Set(next.map((e) => e.id));
  return {
    ...state,
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    selectedIds: state.selectedIds.filter((id) => nextIdSet.has(id)),
    deletedServerIds: computeDeletedServerIds(state.serverElementIds, next),
    dirty: true,
  };
}

export function translateElement(el: DraftElement, dx: number, dy: number): DraftElement {
  const nx = roundMeters(el.x + dx);
  const ny = roundMeters(el.y + dy);

  let nextGeom = el.geometryJson;
  if (el.geometryJson?.kind === 'POLYGON') {
    nextGeom = {
      kind: 'POLYGON',
      points: el.geometryJson.points.map((p) => ({
        x: roundMeters(p.x + dx),
        y: roundMeters(p.y + dy),
      })),
    };
  } else if (el.geometryJson?.kind === 'LINE') {
    nextGeom = {
      kind: 'LINE',
      x1: roundMeters(el.geometryJson.x1 + dx),
      y1: roundMeters(el.geometryJson.y1 + dy),
      x2: roundMeters(el.geometryJson.x2 + dx),
      y2: roundMeters(el.geometryJson.y2 + dy),
      thickness: el.geometryJson.thickness,
    };
  } else if (el.geometryJson?.kind === 'POINT') {
    nextGeom = {
      kind: 'POINT',
      x: roundMeters(el.geometryJson.x + dx),
      y: roundMeters(el.geometryJson.y + dy),
    };
  }

  return {
    ...el,
    x: nx,
    y: ny,
    geometryJson: nextGeom,
  };
}

export function resizeElementBox(
  el: DraftElement,
  nextX: number,
  nextY: number,
  nextW: number,
  nextH: number,
): DraftElement {
  const x = roundMeters(nextX);
  const y = roundMeters(nextY);
  const width = roundMeters(Math.max(0.05, nextW));
  const height = roundMeters(Math.max(0.05, nextH));

  if (el.shapeType === 'POLYGON' && el.geometryJson?.kind === 'POLYGON') {
    const oldW = Math.max(0.01, el.width);
    const oldH = Math.max(0.01, el.height);
    const scaledPoints = el.geometryJson.points.map((pt) => ({
      x: roundMeters(x + ((pt.x - el.x) / oldW) * width),
      y: roundMeters(y + ((pt.y - el.y) / oldH) * height),
    }));
    return {
      ...el,
      x,
      y,
      width,
      height,
      geometryJson: { kind: 'POLYGON', points: scaledPoints },
    };
  }

  if (el.shapeType === 'LINE') {
    const endpoints = getLineEndpointsFromBox({ ...el, x, y, width, height });
    const dx = endpoints.x2 - endpoints.x1;
    const dy = endpoints.y2 - endpoints.y1;
    const currLen = Math.max(0.01, Math.hypot(dx, dy));
    const ux = dx / currLen;
    const uy = dy / currLen;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const halfLen = width / 2;
    const synced = syncBoxFromLineEndpoints({
      x1: cx - ux * halfLen,
      y1: cy - uy * halfLen,
      x2: cx + ux * halfLen,
      y2: cy + uy * halfLen,
      thickness: Math.max(0.05, Math.min(2.0, height)),
    });
    return {
      ...el,
      ...synced,
    };
  }

  return {
    ...el,
    x,
    y,
    width,
    height,
  };
}

export function createDefaultElement(params: {
  elementType: FloorPlanElementType;
  name: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  roomId?: string | null;
  rowId?: string | null;
  linkedRoomName?: string | null;
  linkedRoomCode?: string | null;
  linkedRowName?: string | null;
  linkedRowCode?: string | null;
  zIndex: number;
}): DraftElement {
  const id = generateClientUuid();
  const baseLayer = FLOOR_PLAN_DEFAULT_LAYERS[params.elementType];

  if (params.elementType === 'WALL') {
    const len = params.width ?? 6;
    const thickness = params.height ?? 0.2;
    const synced = syncBoxFromLineEndpoints({
      x1: params.x,
      y1: params.y,
      x2: params.x + len,
      y2: params.y,
      thickness,
    });
    return {
      id,
      elementType: 'WALL',
      shapeType: 'LINE',
      name: params.name,
      roomId: null,
      rowId: null,
      ...synced,
      layer: baseLayer,
      zIndex: params.zIndex,
      isVisible: true,
      isLocked: false,
      metadataJson: { wallThickness: thickness },
    };
  }

  const defaults: Record<
    Exclude<FloorPlanElementType, 'WALL'>,
    { w: number; h: number; shape: FloorPlanShapeType; meta: FloorPlanElementMetadata | null }
  > = {
    ROOM: { w: 8, h: 6, shape: 'RECTANGLE', meta: { color: '#0284c7', fillOpacity: 0.16 } },
    DOOR: { w: 1.0, h: 0.4, shape: 'RECTANGLE', meta: { swingDirection: 'LEFT_IN' } },
    WINDOW: { w: 1.6, h: 0.25, shape: 'RECTANGLE', meta: null },
    COLUMN: { w: 0.6, h: 0.6, shape: 'RECTANGLE', meta: { columnShape: 'RECTANGLE' } },
    AISLE: { w: 6, h: 1.6, shape: 'RECTANGLE', meta: { aisleType: 'COLD', fillOpacity: 0.25 } },
    RESTRICTED_ZONE: {
      w: 4,
      h: 3,
      shape: 'RECTANGLE',
      meta: { zoneStatus: 'RESTRICTED', fillOpacity: 0.25 },
    },
    UTILITY_ZONE: {
      w: 4,
      h: 3,
      shape: 'RECTANGLE',
      meta: { utilityType: 'POWER', fillOpacity: 0.25 },
    },
    ANNOTATION: { w: 3, h: 0.8, shape: 'RECTANGLE', meta: { fontSize: 0.55 } },
    ROW_OUTLINE: {
      w: 6,
      h: 1.2,
      shape: 'RECTANGLE',
      meta: { color: '#0f4c81', fillOpacity: 0.25 },
    },
  };

  const cfg = defaults[params.elementType];
  return {
    id,
    elementType: params.elementType,
    shapeType: cfg.shape,
    name: params.name,
    roomId: params.roomId ?? null,
    rowId: params.rowId ?? null,
    x: roundMeters(params.x),
    y: roundMeters(params.y),
    width: roundMeters(params.width ?? cfg.w),
    height: roundMeters(params.height ?? cfg.h),
    rotation: 0,
    geometryJson: null,
    layer: baseLayer,
    zIndex: params.zIndex,
    isVisible: true,
    isLocked: false,
    metadataJson: cfg.meta,
    linkedRoomName: params.linkedRoomName ?? null,
    linkedRoomCode: params.linkedRoomCode ?? null,
    linkedRowName: params.linkedRowName ?? null,
    linkedRowCode: params.linkedRowCode ?? null,
  };
}

export function duplicateElements(
  sources: readonly DraftElement[],
  allElements: readonly DraftElement[],
  offsetMeters = 1,
): { created: DraftElement[]; skippedNames: string[] } {
  let maxZ = allElements.reduce((m, e) => Math.max(m, e.zIndex), 0);
  const created: DraftElement[] = [];
  const skippedNames: string[] = [];

  for (const src of sources) {
    // Rooms and Rows map 1:1 to physical facility records inside a floor plan version
    if (src.elementType === 'ROOM' || src.elementType === 'ROW_OUTLINE') {
      skippedNames.push(src.name);
      continue;
    }
    maxZ += 1;
    const translated = translateElement(src, offsetMeters, offsetMeters);
    created.push({
      ...translated,
      id: generateClientUuid(),
      name: `${src.name} Copy`,
      zIndex: maxZ,
      isLocked: false,
    });
  }

  return { created, skippedNames };
}
