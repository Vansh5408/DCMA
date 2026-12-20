'use client';

import {
  AISLE_TYPES,
  DOOR_SWING_DIRECTIONS,
  FLOOR_PLAN_ELEMENT_TYPE_LABELS,
  type FloorPlanElementMetadata,
  type FloorPlanFacilityContextPayload,
  type FloorPlanMeasurementUnit,
  type FloorPlanSummary,
  type FloorPlanValidationResult,
  RESTRICTED_ZONE_STATUSES,
  UTILITY_ZONE_TYPES,
  convertFromCanonicalMeters,
  convertToCanonicalMeters,
  formatPhysicalArea,
  formatPhysicalLength,
  normalizeAngleDeg,
  roundMeters,
} from '@dcam/contracts';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  Layers,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { type DraftElement, resizeElementBox, translateElement } from '../floor-plan-editor.state';

interface FloorPlanPropertiesPanelProps {
  readonly floorPlan: FloorPlanSummary;
  readonly facilityContext?: FloorPlanFacilityContextPayload;
  readonly elements: readonly DraftElement[];
  readonly selectedIds: readonly string[];
  readonly unit: FloorPlanMeasurementUnit;
  readonly readOnly: boolean;
  readonly validation: FloorPlanValidationResult;
  readonly onUpdateElement: (
    elementId: string,
    updater: (el: DraftElement) => DraftElement,
  ) => void;
  readonly onAlignSelected: (
    mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => void;
  readonly onDuplicateSelected: () => void;
  readonly onDeleteSelected: () => void;
  readonly onBatchLock: (locked: boolean) => void;
  readonly onBatchVisibility: (visible: boolean) => void;
  readonly onSelectElement: (id: string) => void;
}

function UnitNumberInput({
  id,
  label,
  metersValue,
  unit,
  disabled,
  minMeters,
  maxMeters = 5000,
  onCommitMeters,
}: {
  id: string;
  label: string;
  metersValue: number;
  unit: FloorPlanMeasurementUnit;
  disabled: boolean;
  minMeters: number;
  maxMeters?: number;
  onCommitMeters: (meters: number) => void;
}) {
  const displayVal = roundMeters(convertFromCanonicalMeters(metersValue, unit), 2);
  const [draftText, setDraftText] = React.useState<string | null>(null);
  const text = draftText ?? String(displayVal);

  const commit = () => {
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) {
      setDraftText(null);
      return;
    }
    const canonical = roundMeters(
      Math.min(maxMeters, Math.max(minMeters, convertToCanonicalMeters(parsed, unit))),
    );
    onCommitMeters(canonical);
    setDraftText(null);
  };

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-[11px] text-muted-foreground">
        {label} ({unit === 'FEET' ? 'ft' : 'm'})
      </Label>
      <Input
        id={id}
        type="number"
        step="0.05"
        disabled={disabled}
        className="h-8 font-mono text-xs"
        value={text}
        onFocus={() => setDraftText(String(displayVal))}
        onChange={(e) => setDraftText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
          }
        }}
      />
    </div>
  );
}

export function FloorPlanPropertiesPanel({
  floorPlan,
  facilityContext,
  elements,
  selectedIds,
  unit,
  readOnly,
  validation,
  onUpdateElement,
  onAlignSelected,
  onDuplicateSelected,
  onDeleteSelected,
  onBatchLock,
  onBatchVisibility,
  onSelectElement,
}: FloorPlanPropertiesPanelProps) {
  const selectedElements = elements.filter((e) => selectedIds.includes(e.id));
  const selected = selectedElements.length === 1 ? selectedElements[0]! : null;
  const walls = elements.filter((e) => e.elementType === 'WALL');

  if (selectedElements.length === 0) {
    const placedRoomsCount = elements.filter((e) => e.elementType === 'ROOM').length;
    const placedRowsCount = elements.filter((e) => e.elementType === 'ROW_OUTLINE').length;
    const totalRoomsCount = facilityContext?.rooms.length ?? 0;
    const totalRowsCount = facilityContext?.rooms.reduce((sum, r) => sum + r.rows.length, 0) ?? 0;

    return (
      <aside className="flex w-full shrink-0 flex-col gap-4 rounded-lg border border-border bg-card p-3 shadow-xs lg:w-72">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Floor Plan Properties
          </p>
          <p className="mt-1 text-sm font-semibold">{floorPlan.name}</p>
          <p className="text-xs text-muted-foreground">
            Select an object on the canvas or in the element tree to inspect or edit its geometry.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/30 p-2.5 text-xs">
          <div>
            <p className="text-[11px] text-muted-foreground">Width</p>
            <p className="font-mono font-medium">
              {formatPhysicalLength(floorPlan.widthMeters, unit)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">Depth</p>
            <p className="font-mono font-medium">
              {formatPhysicalLength(floorPlan.heightMeters, unit)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">Gross Area</p>
            <p className="font-mono font-medium">
              {formatPhysicalArea(floorPlan.widthMeters * floorPlan.heightMeters, unit)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">Elements</p>
            <p className="font-mono font-medium">{elements.length}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">Rooms Linked</p>
            <p className="font-mono font-medium">
              {placedRoomsCount} / {totalRoomsCount}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">Rows Linked</p>
            <p className="font-mono font-medium">
              {placedRowsCount} / {totalRowsCount}
            </p>
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Spatial Validation
            </p>
            <Badge variant={validation.valid ? 'healthy' : 'warning'}>
              {validation.valid ? 'Valid' : `${validation.errors.length} Errors`}
            </Badge>
          </div>
          {validation.errors.length === 0 && validation.warnings.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              All physical boundaries, overlaps, and facility links pass deterministic checks.
            </p>
          ) : (
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {validation.errors.map((err, idx) => (
                <button
                  key={`err-${idx}`}
                  type="button"
                  onClick={() => err.elementId && onSelectElement(err.elementId)}
                  className="w-full rounded-md border border-red-500/30 bg-red-500/10 p-2 text-left text-xs text-red-800 dark:text-red-200"
                >
                  <p className="font-mono text-[10px] font-semibold">{err.code}</p>
                  <p>{err.message}</p>
                </button>
              ))}
              {validation.warnings.map((warn, idx) => (
                <button
                  key={`warn-${idx}`}
                  type="button"
                  onClick={() => warn.elementId && onSelectElement(warn.elementId)}
                  className="w-full rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-left text-xs text-amber-800 dark:text-amber-200"
                >
                  <p className="font-mono text-[10px] font-semibold">{warn.code}</p>
                  <p>{warn.message}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  if (selectedElements.length > 1) {
    return (
      <aside className="flex w-full shrink-0 flex-col gap-4 rounded-lg border border-border bg-card p-3 shadow-xs lg:w-72">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Multi-Selection
          </p>
          <p className="mt-1 text-sm font-semibold">{selectedElements.length} elements selected</p>
        </div>

        {!readOnly ? (
          <>
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Align Elements
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAlignSelected('left')}
                  title="Align Left"
                >
                  <AlignStartVertical className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAlignSelected('centerX')}
                  title="Align Center Horizontal"
                >
                  <AlignCenterVertical className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAlignSelected('right')}
                  title="Align Right"
                >
                  <AlignEndVertical className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAlignSelected('top')}
                  title="Align Top"
                >
                  <AlignStartHorizontal className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAlignSelected('centerY')}
                  title="Align Middle Vertical"
                >
                  <AlignCenterHorizontal className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAlignSelected('bottom')}
                  title="Align Bottom"
                >
                  <AlignEndHorizontal className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => onBatchLock(true)}
              >
                Lock Selected
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => onBatchLock(false)}
              >
                Unlock Selected
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => onBatchVisibility(false)}
              >
                Hide Selected
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={onDuplicateSelected}
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Duplicate Eligible</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="w-full"
                onClick={onDeleteSelected}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove Selected</span>
              </Button>
            </div>
          </>
        ) : null}
      </aside>
    );
  }

  const el = selected!;
  const locked = readOnly || el.isLocked;
  const meta: FloorPlanElementMetadata = el.metadataJson ?? {};
  const elementIssues = [...validation.errors, ...validation.warnings].filter(
    (issue) => issue.elementId === el.id,
  );

  const updateMeta = (patch: Partial<FloorPlanElementMetadata>) => {
    onUpdateElement(el.id, (curr) => {
      const next = { ...(curr.metadataJson ?? {}), ...patch };
      for (const [k, v] of Object.entries(next)) {
        if (v === undefined) {
          delete next[k as keyof FloorPlanElementMetadata];
        }
      }
      return {
        ...curr,
        metadataJson: Object.keys(next).length > 0 ? next : null,
      };
    });
  };

  return (
    <aside
      data-testid="floor-plan-properties-panel"
      className="flex w-full shrink-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-xs lg:w-72"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {FLOOR_PLAN_ELEMENT_TYPE_LABELS[el.elementType]}
          </p>
          <p className="font-mono text-[10px] text-muted-foreground">{el.id.slice(0, 8)}…</p>
        </div>
        <Badge variant="outline">{el.shapeType}</Badge>
      </div>

      {elementIssues.length > 0 ? (
        <div className="space-y-1">
          {elementIssues.map((iss, idx) => (
            <div
              key={`iss-${idx}`}
              className={
                iss.severity === 'ERROR'
                  ? 'rounded border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-800 dark:text-red-200'
                  : 'rounded border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200'
              }
            >
              {iss.message}
            </div>
          ))}
        </div>
      ) : null}

      <div className="space-y-2">
        <div className="space-y-1">
          <Label htmlFor="prop-name" className="text-[11px] text-muted-foreground">
            Label / Name
          </Label>
          <Input
            id="prop-name"
            disabled={locked}
            className="h-8 text-xs"
            value={el.name}
            onChange={(e) => onUpdateElement(el.id, (curr) => ({ ...curr, name: e.target.value }))}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <UnitNumberInput
            id="prop-x"
            label="X Position"
            metersValue={el.x}
            unit={unit}
            disabled={locked}
            minMeters={el.elementType === 'ANNOTATION' ? -1000 : 0}
            onCommitMeters={(nextX) =>
              onUpdateElement(el.id, (curr) => translateElement(curr, nextX - curr.x, 0))
            }
          />
          <UnitNumberInput
            id="prop-y"
            label="Y Position"
            metersValue={el.y}
            unit={unit}
            disabled={locked}
            minMeters={el.elementType === 'ANNOTATION' ? -1000 : 0}
            onCommitMeters={(nextY) =>
              onUpdateElement(el.id, (curr) => translateElement(curr, 0, nextY - curr.y))
            }
          />
          <UnitNumberInput
            id="prop-width"
            label={el.shapeType === 'LINE' ? 'Length' : 'Width'}
            metersValue={el.width}
            unit={unit}
            disabled={locked}
            minMeters={0.15}
            onCommitMeters={(nextW) =>
              onUpdateElement(el.id, (curr) =>
                resizeElementBox(curr, curr.x, curr.y, nextW, curr.height),
              )
            }
          />
          <UnitNumberInput
            id="prop-height"
            label={el.shapeType === 'LINE' ? 'Thickness' : 'Height'}
            metersValue={el.height}
            unit={unit}
            disabled={locked}
            minMeters={0.05}
            onCommitMeters={(nextH) =>
              onUpdateElement(el.id, (curr) =>
                resizeElementBox(curr, curr.x, curr.y, curr.width, nextH),
              )
            }
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="prop-rotation" className="text-[11px] text-muted-foreground">
              Rotation (°)
            </Label>
            <Input
              id="prop-rotation"
              type="number"
              step="1"
              disabled={locked}
              className="h-8 font-mono text-xs"
              value={el.rotation}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) {
                  onUpdateElement(el.id, (curr) => ({
                    ...curr,
                    rotation: normalizeAngleDeg(val),
                  }));
                }
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prop-layer" className="text-[11px] text-muted-foreground">
              Layer
            </Label>
            <Input
              id="prop-layer"
              disabled={locked}
              className="h-8 font-mono text-xs"
              value={el.layer}
              onChange={(e) =>
                onUpdateElement(el.id, (curr) => ({ ...curr, layer: e.target.value }))
              }
            />
          </div>
        </div>
      </div>

      {/* Linked Facility Records */}
      {el.roomId || el.rowId ? (
        <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2 text-xs">
          {el.roomId ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-muted-foreground">Linked Room</p>
                <p className="truncate font-medium">
                  {el.linkedRoomCode ? `${el.linkedRoomCode} · ` : ''}
                  {el.linkedRoomName ?? el.roomId.slice(0, 8)}
                </p>
              </div>
              <Link
                href={`/sites/${floorPlan.siteId}/rooms/${el.roomId}`}
                className="inline-flex shrink-0 items-center gap-1 text-[11px] text-sky-600 hover:underline"
              >
                <span>Open</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          ) : null}
          {el.rowId ? (
            <div>
              <p className="text-[10px] uppercase text-muted-foreground">Linked Physical Row</p>
              <p className="truncate font-medium">
                {el.linkedRowCode ? `${el.linkedRowCode} · ` : ''}
                {el.linkedRowName ?? el.rowId.slice(0, 8)}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Type-Specific Metadata Controls */}
      <div className="space-y-2 border-t border-border pt-2">
        {el.elementType === 'DOOR' ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="prop-swing" className="text-[11px] text-muted-foreground">
                Door Swing
              </Label>
              <select
                id="prop-swing"
                disabled={locked}
                className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                value={meta.swingDirection ?? 'LEFT_IN'}
                onChange={(e) =>
                  updateMeta({
                    swingDirection: e.target.value as FloorPlanElementMetadata['swingDirection'],
                  })
                }
              >
                {DOOR_SWING_DIRECTIONS.map((dir) => (
                  <option key={dir} value={dir}>
                    {dir.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="prop-door-wall" className="text-[11px] text-muted-foreground">
                Linked Wall
              </Label>
              <select
                id="prop-door-wall"
                disabled={locked}
                className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                value={meta.linkedWallId ?? ''}
                onChange={(e) => updateMeta({ linkedWallId: e.target.value || undefined })}
              >
                <option value="">Unlinked</option>
                {walls.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : null}

        {el.elementType === 'WINDOW' ? (
          <div className="space-y-1">
            <Label htmlFor="prop-win-wall" className="text-[11px] text-muted-foreground">
              Linked Wall
            </Label>
            <select
              id="prop-win-wall"
              disabled={locked}
              className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={meta.linkedWallId ?? ''}
              onChange={(e) => updateMeta({ linkedWallId: e.target.value || undefined })}
            >
              <option value="">Unlinked</option>
              {walls.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {el.elementType === 'COLUMN' ? (
          <div className="space-y-1">
            <Label htmlFor="prop-col-shape" className="text-[11px] text-muted-foreground">
              Column Footprint
            </Label>
            <select
              id="prop-col-shape"
              disabled={locked}
              className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={meta.columnShape ?? 'RECTANGLE'}
              onChange={(e) =>
                updateMeta({
                  columnShape: e.target.value as 'RECTANGLE' | 'CIRCLE',
                })
              }
            >
              <option value="RECTANGLE">Rectangular</option>
              <option value="CIRCLE">Circular</option>
            </select>
          </div>
        ) : null}

        {el.elementType === 'AISLE' ? (
          <div className="space-y-1">
            <Label htmlFor="prop-aisle-type" className="text-[11px] text-muted-foreground">
              Aisle Classification
            </Label>
            <select
              id="prop-aisle-type"
              disabled={locked}
              className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={meta.aisleType ?? 'COLD'}
              onChange={(e) =>
                updateMeta({
                  aisleType: e.target.value as FloorPlanElementMetadata['aisleType'],
                })
              }
            >
              {AISLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {el.elementType === 'RESTRICTED_ZONE' ? (
          <div className="space-y-1">
            <Label htmlFor="prop-zone-status" className="text-[11px] text-muted-foreground">
              Restriction Status
            </Label>
            <select
              id="prop-zone-status"
              disabled={locked}
              className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={meta.zoneStatus ?? 'RESTRICTED'}
              onChange={(e) =>
                updateMeta({
                  zoneStatus: e.target.value as FloorPlanElementMetadata['zoneStatus'],
                })
              }
            >
              {RESTRICTED_ZONE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {el.elementType === 'UTILITY_ZONE' ? (
          <div className="space-y-1">
            <Label htmlFor="prop-utility-type" className="text-[11px] text-muted-foreground">
              Utility System Type
            </Label>
            <select
              id="prop-utility-type"
              disabled={locked}
              className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={meta.utilityType ?? 'POWER'}
              onChange={(e) =>
                updateMeta({
                  utilityType: e.target.value as FloorPlanElementMetadata['utilityType'],
                })
              }
            >
              {UTILITY_ZONE_TYPES.map((ut) => (
                <option key={ut} value={ut}>
                  {ut.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {el.elementType === 'ANNOTATION' ? (
          <div className="space-y-1">
            <Label htmlFor="prop-font-size" className="text-[11px] text-muted-foreground">
              Text Height (m)
            </Label>
            <Input
              id="prop-font-size"
              type="number"
              step="0.05"
              min="0.2"
              max="5"
              disabled={locked}
              className="h-8 font-mono text-xs"
              value={meta.fontSize ?? 0.55}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 0.2 && val <= 5) {
                  updateMeta({ fontSize: val });
                }
              }}
            />
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="prop-color" className="text-[11px] text-muted-foreground">
              Accent Color
            </Label>
            <Input
              id="prop-color"
              type="color"
              disabled={locked}
              className="h-8 w-full cursor-pointer p-1"
              value={meta.color ?? '#0284c7'}
              onChange={(e) => updateMeta({ color: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Z-Order ({el.zIndex})</Label>
            <div className="flex gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 flex-1"
                disabled={locked}
                title="Bring Forward"
                onClick={() =>
                  onUpdateElement(el.id, (curr) => ({ ...curr, zIndex: curr.zIndex + 1 }))
                }
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 flex-1"
                disabled={locked}
                title="Send Backward"
                onClick={() =>
                  onUpdateElement(el.id, (curr) => ({ ...curr, zIndex: curr.zIndex - 1 }))
                }
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="prop-notes" className="text-[11px] text-muted-foreground">
            Notes
          </Label>
          <Input
            id="prop-notes"
            disabled={locked}
            className="h-8 text-xs"
            placeholder="Operational notes..."
            value={meta.notes ?? ''}
            onChange={(e) => updateMeta({ notes: e.target.value || undefined })}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 text-xs">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={el.isVisible}
              onChange={(e) =>
                onUpdateElement(el.id, (curr) => ({ ...curr, isVisible: e.target.checked }))
              }
            />
            <span>Visible</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={el.isLocked}
              onChange={(e) =>
                onUpdateElement(el.id, (curr) => ({ ...curr, isLocked: e.target.checked }))
              }
            />
            <span>Locked</span>
          </label>
        </div>
      </div>

      {!readOnly ? (
        <div className="space-y-1.5 border-t border-border pt-2">
          {el.elementType !== 'ROOM' && el.elementType !== 'ROW_OUTLINE' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={onDuplicateSelected}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Duplicate Element</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove from Floor Plan</span>
          </Button>
          {el.roomId || el.rowId ? (
            <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <Layers className="h-3 w-3 shrink-0" />
              <span>Removing from the layout preserves the underlying Room/Row record.</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
