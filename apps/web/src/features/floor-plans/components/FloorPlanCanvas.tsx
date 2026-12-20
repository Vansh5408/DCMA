'use client';

import {
  type AlignmentGuide,
  type FloorPlanMeasurementUnit,
  type FloorPlanValidationIssue,
  computeAlignmentGuides,
  formatPhysicalLength,
  getLineEndpointsFromBox,
  normalizeAngleDeg,
  roundMeters,
  snapMetersToGrid,
  syncBoxFromLineEndpoints,
} from '@dcam/contracts';
import * as React from 'react';
import {
  type DraftElement,
  type EditorToolMode,
  createDefaultElement,
  resizeElementBox,
  translateElement,
} from '../floor-plan-editor.state';
import { FloorPlanElementSvg } from './FloorPlanElementSvg';

export interface CanvasViewBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

type ResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type InteractionState =
  | {
      kind: 'PAN';
      startClientX: number;
      startClientY: number;
      initialVb: CanvasViewBox;
    }
  | {
      kind: 'DRAG';
      startMetersX: number;
      startMetersY: number;
      initialElements: DraftElement[];
      anchorId: string;
      moved: boolean;
    }
  | {
      kind: 'RESIZE';
      elementId: string;
      handle: ResizeHandleId;
      initialElement: DraftElement;
      initialSnapshot: DraftElement[];
      moved: boolean;
    }
  | {
      kind: 'LINE_ENDPOINT';
      elementId: string;
      endpoint: 'start' | 'end';
      initialElement: DraftElement;
      initialSnapshot: DraftElement[];
      moved: boolean;
    }
  | {
      kind: 'ROTATE';
      elementId: string;
      centerX: number;
      centerY: number;
      initialSnapshot: DraftElement[];
      moved: boolean;
    }
  | {
      kind: 'MARQUEE';
      startMetersX: number;
      startMetersY: number;
      currentMetersX: number;
      currentMetersY: number;
      additive: boolean;
    }
  | {
      kind: 'DRAW_BOX';
      tool: Exclude<EditorToolMode, 'SELECT' | 'PAN'>;
      startMetersX: number;
      startMetersY: number;
      currentMetersX: number;
      currentMetersY: number;
    };

interface ContextMenuState {
  readonly elementId: string;
  readonly clientX: number;
  readonly clientY: number;
}

interface FloorPlanCanvasProps {
  readonly widthMeters: number;
  readonly heightMeters: number;
  readonly gridSizeMeters: number;
  readonly unit: FloorPlanMeasurementUnit;
  readonly gridEnabled: boolean;
  readonly snapEnabled: boolean;
  readonly readOnly: boolean;
  readonly activeTool: EditorToolMode;
  readonly elements: readonly DraftElement[];
  readonly selectedIds: readonly string[];
  readonly validationIssues: readonly FloorPlanValidationIssue[];
  readonly viewBox: CanvasViewBox;
  readonly zoomPercent: number;
  readonly onViewBoxChange: (vb: CanvasViewBox) => void;
  readonly onZoomStep: (deltaFactor: number, pivotMeters?: { x: number; y: number }) => void;
  readonly onSelectIds: (ids: string[]) => void;
  readonly onPreviewElements: (next: DraftElement[]) => void;
  readonly onCommitElements: (next: DraftElement[], nextSelectedIds?: string[]) => void;
  readonly onToolReset: () => void;
  readonly onContextAction: (
    action: 'duplicate' | 'front' | 'back' | 'lock' | 'hide' | 'resetRotation' | 'delete',
    elementId: string,
  ) => void;
}

export function FloorPlanCanvas({
  widthMeters,
  heightMeters,
  gridSizeMeters,
  unit,
  gridEnabled,
  snapEnabled,
  readOnly,
  activeTool,
  elements,
  selectedIds,
  validationIssues,
  viewBox,
  zoomPercent,
  onViewBoxChange,
  onZoomStep,
  onSelectIds,
  onPreviewElements,
  onCommitElements,
  onToolReset,
  onContextAction,
}: FloorPlanCanvasProps) {
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [interaction, setInteraction] = React.useState<InteractionState | null>(null);
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);
  const [cursorMeters, setCursorMeters] = React.useState<{ x: number; y: number } | null>(null);
  const [guides, setGuides] = React.useState<AlignmentGuide[]>([]);
  const [contextMenu, setContextMenu] = React.useState<ContextMenuState | null>(null);
  const [spacePressed, setSpacePressed] = React.useState(false);

  const errorIds = React.useMemo(() => {
    const set = new Set<string>();
    for (const issue of validationIssues) {
      if (issue.severity === 'ERROR' && issue.elementId) set.add(issue.elementId);
    }
    return set;
  }, [validationIssues]);

  const warningIds = React.useMemo(() => {
    const set = new Set<string>();
    for (const issue of validationIssues) {
      if (issue.severity === 'WARNING' && issue.elementId) set.add(issue.elementId);
    }
    return set;
  }, [validationIssues]);

  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  const sortedElements = React.useMemo(
    () => [...elements].sort((a, b) => a.zIndex - b.zIndex),
    [elements],
  );

  const singleSelected =
    selectedIds.length === 1 ? (elements.find((e) => e.id === selectedIds[0]) ?? null) : null;

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)
      ) {
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  React.useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const clientToMeters = React.useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
      const rx = (clientX - rect.left) / rect.width;
      const ry = (clientY - rect.top) / rect.height;
      return {
        x: roundMeters(viewBox.x + rx * viewBox.w),
        y: roundMeters(viewBox.y + ry * viewBox.h),
      };
    },
    [viewBox],
  );

  const maybeSnap = React.useCallback(
    (value: number) => (snapEnabled ? snapMetersToGrid(value, gridSizeMeters) : roundMeters(value)),
    [snapEnabled, gridSizeMeters],
  );

  const safeSetPointerCapture = React.useCallback(
    (target: Element | null | undefined, pointerId: number) => {
      if (!target || typeof target.setPointerCapture !== 'function') return;
      try {
        target.setPointerCapture(pointerId);
      } catch {
        // Ignore synthetic events or already-released pointers
      }
    },
    [],
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    setContextMenu(null);
    const meters = clientToMeters(e.clientX, e.clientY);

    if (e.button === 1 || activeTool === 'PAN' || spacePressed || (readOnly && e.button === 0)) {
      safeSetPointerCapture(e.currentTarget, e.pointerId);
      setInteraction({
        kind: 'PAN',
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialVb: viewBox,
      });
      return;
    }

    if (e.button !== 0) return;

    if (!readOnly && activeTool !== 'SELECT') {
      const snappedX = maybeSnap(meters.x);
      const snappedY = maybeSnap(meters.y);
      safeSetPointerCapture(e.currentTarget, e.pointerId);
      setInteraction({
        kind: 'DRAW_BOX',
        tool: activeTool,
        startMetersX: snappedX,
        startMetersY: snappedY,
        currentMetersX: snappedX,
        currentMetersY: snappedY,
      });
      return;
    }

    safeSetPointerCapture(e.currentTarget, e.pointerId);
    if (!e.shiftKey) {
      onSelectIds([]);
    }
    setInteraction({
      kind: 'MARQUEE',
      startMetersX: meters.x,
      startMetersY: meters.y,
      currentMetersX: meters.x,
      currentMetersY: meters.y,
      additive: e.shiftKey,
    });
  };

  const handleElementPointerDown = React.useCallback(
    (e: React.PointerEvent<SVGGElement>, el: DraftElement) => {
      e.stopPropagation();
      setContextMenu(null);

      if (e.button === 1 || activeTool === 'PAN' || spacePressed) {
        safeSetPointerCapture(svgRef.current, e.pointerId);
        setInteraction({
          kind: 'PAN',
          startClientX: e.clientX,
          startClientY: e.clientY,
          initialVb: viewBox,
        });
        return;
      }

      if (e.button !== 0) return;

      let nextSelected: string[];
      if (e.shiftKey) {
        nextSelected = selectedSet.has(el.id)
          ? selectedIds.filter((id) => id !== el.id)
          : [...selectedIds, el.id];
      } else {
        nextSelected = selectedSet.has(el.id) ? [...selectedIds] : [el.id];
      }
      onSelectIds(nextSelected);

      if (readOnly || el.isLocked || activeTool !== 'SELECT') return;

      const meters = clientToMeters(e.clientX, e.clientY);
      safeSetPointerCapture(svgRef.current, e.pointerId);
      setInteraction({
        kind: 'DRAG',
        startMetersX: meters.x,
        startMetersY: meters.y,
        initialElements: [...elements],
        anchorId: el.id,
        moved: false,
      });
    },
    [
      activeTool,
      clientToMeters,
      elements,
      onSelectIds,
      readOnly,
      safeSetPointerCapture,
      selectedIds,
      selectedSet,
      spacePressed,
      viewBox,
    ],
  );

  const handleResizePointerDown = (e: React.PointerEvent, handle: ResizeHandleId) => {
    e.stopPropagation();
    if (!singleSelected || readOnly || singleSelected.isLocked) return;
    safeSetPointerCapture(svgRef.current, e.pointerId);
    setInteraction({
      kind: 'RESIZE',
      elementId: singleSelected.id,
      handle,
      initialElement: singleSelected,
      initialSnapshot: [...elements],
      moved: false,
    });
  };

  const handleLineEndpointPointerDown = (e: React.PointerEvent, endpoint: 'start' | 'end') => {
    e.stopPropagation();
    if (!singleSelected || readOnly || singleSelected.isLocked) return;
    safeSetPointerCapture(svgRef.current, e.pointerId);
    setInteraction({
      kind: 'LINE_ENDPOINT',
      elementId: singleSelected.id,
      endpoint,
      initialElement: singleSelected,
      initialSnapshot: [...elements],
      moved: false,
    });
  };

  const handleRotatePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!singleSelected || readOnly || singleSelected.isLocked) return;
    safeSetPointerCapture(svgRef.current, e.pointerId);
    setInteraction({
      kind: 'ROTATE',
      elementId: singleSelected.id,
      centerX: singleSelected.x + singleSelected.width / 2,
      centerY: singleSelected.y + singleSelected.height / 2,
      initialSnapshot: [...elements],
      moved: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const meters = clientToMeters(e.clientX, e.clientY);
    setCursorMeters(meters);

    if (!interaction) return;

    if (interaction.kind === 'PAN') {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dx = ((e.clientX - interaction.startClientX) / rect.width) * interaction.initialVb.w;
      const dy = ((e.clientY - interaction.startClientY) / rect.height) * interaction.initialVb.h;
      onViewBoxChange({
        ...interaction.initialVb,
        x: roundMeters(interaction.initialVb.x - dx),
        y: roundMeters(interaction.initialVb.y - dy),
      });
      return;
    }

    if (interaction.kind === 'MARQUEE') {
      setInteraction({
        ...interaction,
        currentMetersX: meters.x,
        currentMetersY: meters.y,
      });
      return;
    }

    if (interaction.kind === 'DRAW_BOX') {
      setInteraction({
        ...interaction,
        currentMetersX: maybeSnap(meters.x),
        currentMetersY: maybeSnap(meters.y),
      });
      return;
    }

    if (interaction.kind === 'DRAG') {
      const rawDx = meters.x - interaction.startMetersX;
      const rawDy = meters.y - interaction.startMetersY;
      if (Math.hypot(rawDx, rawDy) < 0.01 && !interaction.moved) return;

      const anchor = interaction.initialElements.find((el) => el.id === interaction.anchorId);
      if (!anchor) return;

      let targetX = maybeSnap(anchor.x + rawDx);
      let targetY = maybeSnap(anchor.y + rawDy);

      const others = interaction.initialElements.filter((el) => !selectedSet.has(el.id));
      const guideCheck = computeAlignmentGuides(
        { id: anchor.id, x: targetX, y: targetY, width: anchor.width, height: anchor.height },
        others,
        Math.min(0.3, gridSizeMeters * 0.4),
      );
      if (guideCheck.guides.length > 0) {
        targetX = guideCheck.snappedX;
        targetY = guideCheck.snappedY;
      }
      setGuides(guideCheck.guides);

      const dx = roundMeters(targetX - anchor.x);
      const dy = roundMeters(targetY - anchor.y);

      const nextElements = interaction.initialElements.map((el) =>
        selectedSet.has(el.id) && !el.isLocked ? translateElement(el, dx, dy) : el,
      );
      if (!interaction.moved) {
        setInteraction({ ...interaction, moved: true });
      }
      onPreviewElements(nextElements);
      return;
    }

    if (interaction.kind === 'RESIZE') {
      const init = interaction.initialElement;
      const sx = maybeSnap(meters.x);
      const sy = maybeSnap(meters.y);

      let nx = init.x;
      let ny = init.y;
      let nw = init.width;
      let nh = init.height;

      const h = interaction.handle;
      if (h.includes('e')) nw = Math.max(0.15, sx - init.x);
      if (h.includes('s')) nh = Math.max(0.15, sy - init.y);
      if (h.includes('w')) {
        const right = init.x + init.width;
        nx = Math.min(right - 0.15, sx);
        nw = right - nx;
      }
      if (h.includes('n')) {
        const bottom = init.y + init.height;
        ny = Math.min(bottom - 0.15, sy);
        nh = bottom - ny;
      }

      const resized = resizeElementBox(init, nx, ny, nw, nh);
      const nextElements = interaction.initialSnapshot.map((el) =>
        el.id === init.id ? resized : el,
      );
      if (!interaction.moved) setInteraction({ ...interaction, moved: true });
      onPreviewElements(nextElements);
      return;
    }

    if (interaction.kind === 'LINE_ENDPOINT') {
      const init = interaction.initialElement;
      const endpoints = getLineEndpointsFromBox(init);
      const sx = maybeSnap(meters.x);
      const sy = maybeSnap(meters.y);
      const x1 = interaction.endpoint === 'start' ? sx : endpoints.x1;
      const y1 = interaction.endpoint === 'start' ? sy : endpoints.y1;
      const x2 = interaction.endpoint === 'end' ? sx : endpoints.x2;
      const y2 = interaction.endpoint === 'end' ? sy : endpoints.y2;
      if (Math.hypot(x2 - x1, y2 - y1) < 0.2) return;

      const synced = syncBoxFromLineEndpoints({
        x1,
        y1,
        x2,
        y2,
        thickness: endpoints.thickness,
      });
      const updated = { ...init, ...synced };
      const nextElements = interaction.initialSnapshot.map((el) =>
        el.id === init.id ? updated : el,
      );
      if (!interaction.moved) setInteraction({ ...interaction, moved: true });
      onPreviewElements(nextElements);
      return;
    }

    if (interaction.kind === 'ROTATE') {
      const rawDeg =
        (Math.atan2(meters.y - interaction.centerY, meters.x - interaction.centerX) * 180) /
          Math.PI +
        90;
      const snappedDeg = e.shiftKey ? Math.round(rawDeg / 15) * 15 : rawDeg;
      const finalDeg = normalizeAngleDeg(snappedDeg);
      const nextElements = interaction.initialSnapshot.map((el) =>
        el.id === interaction.elementId ? { ...el, rotation: finalDeg } : el,
      );
      if (!interaction.moved) setInteraction({ ...interaction, moved: true });
      onPreviewElements(nextElements);
    }
  };

  const handlePointerUp = () => {
    if (!interaction) return;
    setGuides([]);

    if (interaction.kind === 'MARQUEE') {
      const minX = Math.min(interaction.startMetersX, interaction.currentMetersX);
      const maxX = Math.max(interaction.startMetersX, interaction.currentMetersX);
      const minY = Math.min(interaction.startMetersY, interaction.currentMetersY);
      const maxY = Math.max(interaction.startMetersY, interaction.currentMetersY);

      if (maxX - minX > 0.15 || maxY - minY > 0.15) {
        const hitIds = elements
          .filter(
            (el) =>
              el.isVisible &&
              el.x + el.width >= minX &&
              el.x <= maxX &&
              el.y + el.height >= minY &&
              el.y <= maxY,
          )
          .map((el) => el.id);
        const merged = interaction.additive ? [...new Set([...selectedIds, ...hitIds])] : hitIds;
        onSelectIds(merged);
      }
      setInteraction(null);
      return;
    }

    if (interaction.kind === 'DRAW_BOX') {
      const minX = Math.min(interaction.startMetersX, interaction.currentMetersX);
      const minY = Math.min(interaction.startMetersY, interaction.currentMetersY);
      const spanW = Math.abs(interaction.currentMetersX - interaction.startMetersX);
      const spanH = Math.abs(interaction.currentMetersY - interaction.startMetersY);
      const maxZ = elements.reduce((m, e) => Math.max(m, e.zIndex), 0) + 1;

      let created: DraftElement;
      if (interaction.tool === 'WALL') {
        const dx = interaction.currentMetersX - interaction.startMetersX;
        const dy = interaction.currentMetersY - interaction.startMetersY;
        const len = Math.hypot(dx, dy);
        if (len >= 0.3) {
          const synced = syncBoxFromLineEndpoints({
            x1: interaction.startMetersX,
            y1: interaction.startMetersY,
            x2: interaction.currentMetersX,
            y2: interaction.currentMetersY,
            thickness: 0.2,
          });
          created = {
            ...createDefaultElement({
              elementType: 'WALL',
              name: `Wall ${elements.filter((e) => e.elementType === 'WALL').length + 1}`,
              x: synced.x,
              y: synced.y,
              zIndex: maxZ,
            }),
            ...synced,
          };
        } else {
          created = createDefaultElement({
            elementType: 'WALL',
            name: `Wall ${elements.filter((e) => e.elementType === 'WALL').length + 1}`,
            x: interaction.startMetersX,
            y: interaction.startMetersY,
            zIndex: maxZ,
          });
        }
      } else {
        const labelPrefix: Record<string, string> = {
          DOOR: 'Door',
          WINDOW: 'Window',
          COLUMN: 'Column',
          AISLE: 'Aisle',
          RESTRICTED_ZONE: 'Restricted Area',
          UTILITY_ZONE: 'Utility Area',
          ANNOTATION: 'Label',
        };
        created = createDefaultElement({
          elementType: interaction.tool,
          name: `${labelPrefix[interaction.tool] ?? interaction.tool} ${
            elements.filter((e) => e.elementType === interaction.tool).length + 1
          }`,
          x: spanW >= 0.4 ? minX : interaction.startMetersX,
          y: spanH >= 0.4 ? minY : interaction.startMetersY,
          ...(spanW >= 0.4 ? { width: spanW } : {}),
          ...(spanH >= 0.4 ? { height: spanH } : {}),
          zIndex: maxZ,
        });
      }

      onCommitElements([...elements, created], [created.id]);
      onToolReset();
      setInteraction(null);
      return;
    }

    if (
      (interaction.kind === 'DRAG' ||
        interaction.kind === 'RESIZE' ||
        interaction.kind === 'LINE_ENDPOINT' ||
        interaction.kind === 'ROTATE') &&
      interaction.moved
    ) {
      onCommitElements([...elements]);
    }

    setInteraction(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const pivot = clientToMeters(e.clientX, e.clientY);
    onZoomStep(factor, pivot);
  };

  const handleElementContextMenu = React.useCallback(
    (e: React.MouseEvent<SVGGElement>, el: DraftElement) => {
      e.preventDefault();
      e.stopPropagation();
      if (!selectedSet.has(el.id)) {
        onSelectIds([el.id]);
      }
      setContextMenu({ elementId: el.id, clientX: e.clientX, clientY: e.clientY });
    },
    [onSelectIds, selectedSet],
  );

  const handleSize = Math.max(0.18, Math.min(0.65, viewBox.w * 0.012));

  const renderSelectionHandles = () => {
    if (!singleSelected || readOnly || !singleSelected.isVisible) return null;

    if (singleSelected.shapeType === 'LINE') {
      const pts = getLineEndpointsFromBox(singleSelected);
      return (
        <g data-testid="line-handles">
          <circle
            cx={pts.x1}
            cy={pts.y1}
            r={handleSize * 0.7}
            fill="#ffffff"
            stroke="#0284c7"
            strokeWidth={handleSize * 0.25}
            style={{ cursor: singleSelected.isLocked ? 'not-allowed' : 'crosshair' }}
            onPointerDown={(e) => handleLineEndpointPointerDown(e, 'start')}
          />
          <circle
            cx={pts.x2}
            cy={pts.y2}
            r={handleSize * 0.7}
            fill="#ffffff"
            stroke="#0284c7"
            strokeWidth={handleSize * 0.25}
            style={{ cursor: singleSelected.isLocked ? 'not-allowed' : 'crosshair' }}
            onPointerDown={(e) => handleLineEndpointPointerDown(e, 'end')}
          />
        </g>
      );
    }

    const cx = singleSelected.x + singleSelected.width / 2;
    const cy = singleSelected.y + singleSelected.height / 2;
    const transform =
      Math.abs(singleSelected.rotation) > 1e-4
        ? `rotate(${singleSelected.rotation} ${cx} ${cy})`
        : undefined;

    const handlePositions: Array<{ id: ResizeHandleId; hx: number; hy: number; cursor: string }> = [
      { id: 'nw', hx: singleSelected.x, hy: singleSelected.y, cursor: 'nwse-resize' },
      { id: 'n', hx: cx, hy: singleSelected.y, cursor: 'ns-resize' },
      {
        id: 'ne',
        hx: singleSelected.x + singleSelected.width,
        hy: singleSelected.y,
        cursor: 'nesw-resize',
      },
      {
        id: 'e',
        hx: singleSelected.x + singleSelected.width,
        hy: cy,
        cursor: 'ew-resize',
      },
      {
        id: 'se',
        hx: singleSelected.x + singleSelected.width,
        hy: singleSelected.y + singleSelected.height,
        cursor: 'nwse-resize',
      },
      {
        id: 's',
        hx: cx,
        hy: singleSelected.y + singleSelected.height,
        cursor: 'ns-resize',
      },
      {
        id: 'sw',
        hx: singleSelected.x,
        hy: singleSelected.y + singleSelected.height,
        cursor: 'nesw-resize',
      },
      { id: 'w', hx: singleSelected.x, hy: cy, cursor: 'ew-resize' },
    ];

    const rotY = singleSelected.y - handleSize * 2.4;

    return (
      <g transform={transform} data-testid="selection-handles">
        <rect
          x={singleSelected.x}
          y={singleSelected.y}
          width={singleSelected.width}
          height={singleSelected.height}
          fill="none"
          stroke="#0284c7"
          strokeWidth={handleSize * 0.2}
          strokeDasharray={`${handleSize * 0.5} ${handleSize * 0.35}`}
          pointerEvents="none"
        />
        {!singleSelected.isLocked ? (
          <>
            <line
              x1={cx}
              y1={singleSelected.y}
              x2={cx}
              y2={rotY}
              stroke="#0284c7"
              strokeWidth={handleSize * 0.18}
            />
            <circle
              data-testid="rotate-handle"
              cx={cx}
              cy={rotY}
              r={handleSize * 0.65}
              fill="#0284c7"
              stroke="#ffffff"
              strokeWidth={handleSize * 0.2}
              style={{ cursor: 'grab' }}
              onPointerDown={handleRotatePointerDown}
            />
            {handlePositions.map((hp) => (
              <rect
                key={hp.id}
                data-testid={`resize-handle-${hp.id}`}
                x={hp.hx - handleSize / 2}
                y={hp.hy - handleSize / 2}
                width={handleSize}
                height={handleSize}
                rx={handleSize * 0.15}
                fill="#ffffff"
                stroke="#0284c7"
                strokeWidth={handleSize * 0.2}
                style={{ cursor: hp.cursor }}
                onPointerDown={(e) => handleResizePointerDown(e, hp.id)}
              />
            ))}
          </>
        ) : null}
      </g>
    );
  };

  const contextEl = contextMenu
    ? (elements.find((e) => e.id === contextMenu.elementId) ?? null)
    : null;

  return (
    <div className="relative flex h-full min-h-[460px] w-full flex-1 select-none overflow-hidden rounded-lg border border-border bg-slate-100 dark:bg-slate-900">
      <svg
        ref={svgRef}
        data-testid="floor-plan-svg-canvas"
        role="img"
        aria-label="Interactive facility floor plan canvas"
        className="h-full w-full touch-none"
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        preserveAspectRatio="xMidYMid meet"
        style={{
          cursor:
            activeTool === 'PAN' || spacePressed
              ? 'grab'
              : activeTool !== 'SELECT'
                ? 'crosshair'
                : 'default',
        }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <defs>
          <pattern
            id="fp-grid-minor"
            width={gridSizeMeters}
            height={gridSizeMeters}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${gridSizeMeters} 0 L 0 0 0 ${gridSizeMeters}`}
              fill="none"
              stroke="#cbd5e1"
              strokeWidth={Math.max(0.015, viewBox.w * 0.0005)}
            />
          </pattern>
          <pattern
            id="fp-grid-major"
            width={gridSizeMeters * 5}
            height={gridSizeMeters * 5}
            patternUnits="userSpaceOnUse"
          >
            <rect
              width={gridSizeMeters * 5}
              height={gridSizeMeters * 5}
              fill="url(#fp-grid-minor)"
            />
            <path
              d={`M ${gridSizeMeters * 5} 0 L 0 0 0 ${gridSizeMeters * 5}`}
              fill="none"
              stroke="#94a3b8"
              strokeWidth={Math.max(0.025, viewBox.w * 0.001)}
            />
          </pattern>
          <pattern
            id="dcam-restricted-hatch"
            width="0.6"
            height="0.6"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="0.6"
              stroke="#dc2626"
              strokeWidth="0.08"
              strokeOpacity="0.32"
            />
          </pattern>
        </defs>

        {/* Physical Floor Slab */}
        <rect x={0} y={0} width={widthMeters} height={heightMeters} fill="#ffffff" />
        {gridEnabled ? (
          <rect x={0} y={0} width={widthMeters} height={heightMeters} fill="url(#fp-grid-major)" />
        ) : null}
        <rect
          x={0}
          y={0}
          width={widthMeters}
          height={heightMeters}
          fill="none"
          stroke="#1e293b"
          strokeWidth={Math.max(0.08, viewBox.w * 0.0025)}
        />

        {/* Physical Dimension Labels */}
        <text
          x={widthMeters / 2}
          y={-Math.max(0.45, viewBox.h * 0.022)}
          fontSize={Math.max(0.45, viewBox.h * 0.024)}
          fill="#475569"
          textAnchor="middle"
          fontFamily="monospace"
        >
          {formatPhysicalLength(widthMeters, unit)}
        </text>
        <text
          x={-Math.max(0.45, viewBox.w * 0.02)}
          y={heightMeters / 2}
          fontSize={Math.max(0.45, viewBox.h * 0.024)}
          fill="#475569"
          textAnchor="middle"
          fontFamily="monospace"
          transform={`rotate(-90 ${-Math.max(0.45, viewBox.w * 0.02)} ${heightMeters / 2})`}
        >
          {formatPhysicalLength(heightMeters, unit)}
        </text>

        {/* Render Spatial Objects */}
        {sortedElements.map((el) => (
          <FloorPlanElementSvg
            key={el.id}
            element={el}
            isSelected={selectedSet.has(el.id)}
            isHovered={hoveredId === el.id}
            hasError={errorIds.has(el.id)}
            hasWarning={warningIds.has(el.id)}
            onPointerDown={handleElementPointerDown}
            onMouseEnter={setHoveredId}
            onMouseLeave={(id) => setHoveredId((prev) => (prev === id ? null : prev))}
            onContextMenu={handleElementContextMenu}
          />
        ))}

        {/* Multi-selection outlines */}
        {selectedIds.length > 1
          ? elements
              .filter((e) => selectedSet.has(e.id) && e.isVisible)
              .map((el) => (
                <rect
                  key={`multi-${el.id}`}
                  x={el.x}
                  y={el.y}
                  width={el.width}
                  height={el.height}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={handleSize * 0.22}
                  strokeDasharray={`${handleSize * 0.4} ${handleSize * 0.3}`}
                  pointerEvents="none"
                />
              ))
          : null}

        {/* Smart Alignment Guides */}
        {guides.map((g, idx) =>
          g.orientation === 'VERTICAL' ? (
            <line
              key={`guide-v-${idx}`}
              x1={g.positionMeters}
              y1={Math.min(0, g.startMeters)}
              x2={g.positionMeters}
              y2={Math.max(heightMeters, g.endMeters)}
              stroke="#ec4899"
              strokeWidth={handleSize * 0.16}
              strokeDasharray={`${handleSize * 0.4} ${handleSize * 0.3}`}
              pointerEvents="none"
            />
          ) : (
            <line
              key={`guide-h-${idx}`}
              x1={Math.min(0, g.startMeters)}
              y1={g.positionMeters}
              x2={Math.max(widthMeters, g.endMeters)}
              y2={g.positionMeters}
              stroke="#ec4899"
              strokeWidth={handleSize * 0.16}
              strokeDasharray={`${handleSize * 0.4} ${handleSize * 0.3}`}
              pointerEvents="none"
            />
          ),
        )}

        {/* Single-selection resize & rotation handles */}
        {renderSelectionHandles()}

        {/* Marquee selection preview */}
        {interaction?.kind === 'MARQUEE' ? (
          <rect
            x={Math.min(interaction.startMetersX, interaction.currentMetersX)}
            y={Math.min(interaction.startMetersY, interaction.currentMetersY)}
            width={Math.abs(interaction.currentMetersX - interaction.startMetersX)}
            height={Math.abs(interaction.currentMetersY - interaction.startMetersY)}
            fill="#0284c7"
            fillOpacity={0.12}
            stroke="#0284c7"
            strokeWidth={handleSize * 0.18}
            strokeDasharray={`${handleSize * 0.4} ${handleSize * 0.25}`}
            pointerEvents="none"
          />
        ) : null}

        {/* Interactive draw preview */}
        {interaction?.kind === 'DRAW_BOX' ? (
          interaction.tool === 'WALL' ? (
            <line
              x1={interaction.startMetersX}
              y1={interaction.startMetersY}
              x2={interaction.currentMetersX}
              y2={interaction.currentMetersY}
              stroke="#0f172a"
              strokeWidth={0.2}
              strokeOpacity={0.75}
              pointerEvents="none"
            />
          ) : (
            <rect
              x={Math.min(interaction.startMetersX, interaction.currentMetersX)}
              y={Math.min(interaction.startMetersY, interaction.currentMetersY)}
              width={Math.max(0.2, Math.abs(interaction.currentMetersX - interaction.startMetersX))}
              height={Math.max(
                0.2,
                Math.abs(interaction.currentMetersY - interaction.startMetersY),
              )}
              fill="#0284c7"
              fillOpacity={0.18}
              stroke="#0284c7"
              strokeWidth={handleSize * 0.2}
              pointerEvents="none"
            />
          )
        ) : null}
      </svg>

      {/* Bottom Spatial Telemetry HUD */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card/90 px-2.5 py-1 font-mono text-[11px] text-foreground shadow-xs backdrop-blur-xs">
        <span>Zoom: {Math.round(zoomPercent)}%</span>
        <span className="text-muted-foreground">•</span>
        <span>
          Cursor:{' '}
          {cursorMeters
            ? `${formatPhysicalLength(cursorMeters.x, unit)}, ${formatPhysicalLength(cursorMeters.y, unit)}`
            : '—'}
        </span>
        {singleSelected ? (
          <>
            <span className="text-muted-foreground">•</span>
            <span>
              {singleSelected.name}: {formatPhysicalLength(singleSelected.width, unit)} ×{' '}
              {formatPhysicalLength(singleSelected.height, unit)} @ {singleSelected.rotation}°
            </span>
          </>
        ) : null}
      </div>

      {/* Right-Click Context Menu */}
      {contextEl && contextMenu && !readOnly ? (
        <div
          role="menu"
          className="fixed z-50 min-w-[180px] rounded-md border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
          style={{ left: contextMenu.clientX, top: contextMenu.clientY }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextEl.elementType !== 'ROOM' && contextEl.elementType !== 'ROW_OUTLINE' ? (
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left hover:bg-muted"
              onClick={() => {
                onContextAction('duplicate', contextEl.id);
                setContextMenu(null);
              }}
            >
              Duplicate
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              onContextAction('front', contextEl.id);
              setContextMenu(null);
            }}
          >
            Bring to Front
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              onContextAction('back', contextEl.id);
              setContextMenu(null);
            }}
          >
            Send to Back
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              onContextAction('lock', contextEl.id);
              setContextMenu(null);
            }}
          >
            {contextEl.isLocked ? 'Unlock Element' : 'Lock Element'}
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              onContextAction('hide', contextEl.id);
              setContextMenu(null);
            }}
          >
            Hide Element
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              onContextAction('resetRotation', contextEl.id);
              setContextMenu(null);
            }}
          >
            Reset Rotation (0°)
          </button>
          <div className="my-1 border-t border-border" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left text-destructive hover:bg-destructive/10"
            onClick={() => {
              onContextAction('delete', contextEl.id);
              setContextMenu(null);
            }}
          >
            Remove from Floor Plan
          </button>
        </div>
      ) : null}
    </div>
  );
}
