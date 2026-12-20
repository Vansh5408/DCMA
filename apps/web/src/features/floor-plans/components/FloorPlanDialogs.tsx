'use client';

import {
  FLOOR_PLAN_MEASUREMENT_UNITS,
  type FloorPlanFacilityContextPayload,
  type FloorPlanMeasurementUnit,
  type FloorPlanSummary,
  type FloorPlanValidationResult,
  type FloorPlanVersionSummary,
  ROOM_TYPE_LABELS,
  type UpdateFloorPlanRequest,
  UpdateFloorPlanRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, DoorOpen, GitBranch, Rows3, Search, ShieldAlert } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';

export function RoomPickerDialog({
  open,
  onOpenChange,
  facilityContext,
  placedRoomIds,
  onPickRoom,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  facilityContext?: FloorPlanFacilityContextPayload;
  placedRoomIds: ReadonlySet<string>;
  onPickRoom: (room: FloorPlanFacilityContextPayload['rooms'][number]) => void;
}) {
  const [search, setSearch] = React.useState('');
  const rooms = facilityContext?.rooms ?? [];
  const filtered = rooms.filter((rm) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${rm.name} ${rm.roomCode} ${rm.roomType}`.toLowerCase().includes(q);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DoorOpen className="h-4 w-4 text-sky-500" />
            <span>Place Existing Room on Floor Plan</span>
          </DialogTitle>
          <DialogDescription>
            Select an existing Room or Data Hall registered on{' '}
            {facilityContext?.floorName ?? 'this floor'}. This links to the real facility record
            without creating duplicates.
          </DialogDescription>
        </DialogHeader>

        <div className="relative mt-2">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search room name or code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="mt-2 max-h-72 space-y-2 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
              No rooms found on this floor. Register rooms in the Floor Detail page first.
            </p>
          ) : (
            filtered.map((rm) => {
              const alreadyPlaced = placedRoomIds.has(rm.id);
              return (
                <div
                  key={rm.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {rm.name}{' '}
                      <span className="font-mono text-xs text-muted-foreground">
                        ({rm.roomCode})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {ROOM_TYPE_LABELS[rm.roomType]} {rm.areaSqm ? `· ${rm.areaSqm} m²` : ''} ·{' '}
                      {rm.rows.length} rows
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={alreadyPlaced}
                    onClick={() => {
                      onPickRoom(rm);
                      onOpenChange(false);
                    }}
                  >
                    {alreadyPlaced ? 'Already Placed' : 'Place Room'}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RowPickerDialog({
  open,
  onOpenChange,
  facilityContext,
  placedRowIds,
  onPickRow,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  facilityContext?: FloorPlanFacilityContextPayload;
  placedRowIds: ReadonlySet<string>;
  onPickRow: (
    room: FloorPlanFacilityContextPayload['rooms'][number],
    row: FloorPlanFacilityContextPayload['rooms'][number]['rows'][number],
  ) => void;
}) {
  const [selectedRoomId, setSelectedRoomId] = React.useState('');
  const [search, setSearch] = React.useState('');
  const rooms = facilityContext?.rooms ?? [];

  const rowsList = rooms.flatMap((rm) =>
    rm.rows
      .filter((_rw) => !selectedRoomId || rm.id === selectedRoomId)
      .filter((rw) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return `${rw.name} ${rw.rowCode} ${rm.name} ${rm.roomCode}`.toLowerCase().includes(q);
      })
      .map((rw) => ({ room: rm, row: rw })),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Rows3 className="h-4 w-4 text-sky-500" />
            <span>Place Physical Row Outline</span>
          </DialogTitle>
          <DialogDescription>
            Link a visual row outline to an existing physical Row record in preparation for future
            Rack placement.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <select
            aria-label="Filter rows by room"
            className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
            value={selectedRoomId}
            onChange={(e) => setSelectedRoomId(e.target.value)}
          >
            <option value="">All Rooms on Floor</option>
            {rooms.map((rm) => (
              <option key={rm.id} value={rm.id}>
                {rm.roomCode} — {rm.name}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search row name or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="mt-2 max-h-72 space-y-2 overflow-y-auto pr-1">
          {rowsList.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
              No physical rows registered in the selected room(s) yet.
            </p>
          ) : (
            rowsList.map(({ room, row }) => {
              const alreadyPlaced = placedRowIds.has(row.id);
              return (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {row.name}{' '}
                      <span className="font-mono text-xs text-muted-foreground">
                        ({row.rowCode})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Room: {room.roomCode} · {room.name} · {row.orientation}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={alreadyPlaced}
                    onClick={() => {
                      onPickRow(room, row);
                      onOpenChange(false);
                    }}
                  >
                    {alreadyPlaced ? 'Already Placed' : 'Place Row'}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function VersionHistoryDialog({
  open,
  onOpenChange,
  versions,
  activeVersionId,
  canEdit,
  isRestoring,
  onSelectVersion,
  onRestoreAsDraft,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  versions: readonly FloorPlanVersionSummary[];
  activeVersionId: string;
  canEdit: boolean;
  isRestoring: boolean;
  onSelectVersion: (versionId: string) => void;
  onRestoreAsDraft: (versionId: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Floor Plan Version History</DialogTitle>
          <DialogDescription>
            Published versions are immutable snapshots. Restore any older version into a new draft
            for editing.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1">
          {versions.map((ver) => (
            <div
              key={ver.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3 text-sm"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Version {ver.versionNumber}</span>
                  <Badge
                    variant={
                      ver.status === 'PUBLISHED'
                        ? 'healthy'
                        : ver.status === 'DRAFT'
                          ? 'warning'
                          : 'muted'
                    }
                  >
                    {ver.status}
                  </Badge>
                  {ver.id === activeVersionId ? <Badge variant="secondary">Open</Badge> : null}
                  <span className="font-mono text-xs text-muted-foreground">
                    rev {ver.revision} · {ver.elementCount} elements
                  </span>
                </div>
                {ver.description ? (
                  <p className="text-xs text-muted-foreground">{ver.description}</p>
                ) : null}
                <p className="font-mono text-[11px] text-muted-foreground">
                  Created {new Date(ver.createdAt).toLocaleString()}
                  {ver.createdByDisplayName ? ` by ${ver.createdByDisplayName}` : ''}
                  {ver.publishedAt
                    ? ` · Published ${new Date(ver.publishedAt).toLocaleString()}${
                        ver.publishedByDisplayName ? ` by ${ver.publishedByDisplayName}` : ''
                      }`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onSelectVersion(ver.id);
                    onOpenChange(false);
                  }}
                >
                  Open
                </Button>
                {canEdit && ver.status !== 'DRAFT' ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isRestoring}
                    onClick={() => onRestoreAsDraft(ver.id)}
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>Restore Draft</span>
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PublishFloorPlanDialog({
  open,
  onOpenChange,
  version,
  validation,
  dirty,
  isPublishing,
  errorMessage,
  onConfirmPublish,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  version: FloorPlanVersionSummary;
  validation: FloorPlanValidationResult;
  dirty: boolean;
  isPublishing: boolean;
  errorMessage: string | null;
  onConfirmPublish: (description?: string) => void;
}) {
  const [notes, setNotes] = React.useState('');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Publish Floor Plan Version {version.versionNumber}</DialogTitle>
          <DialogDescription>
            Publishing creates an immutable official layout. Unsaved draft edits will be saved
            before publishing.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-3">
          {errorMessage ? (
            <NotificationBanner tone="error" title="Publish Failed" description={errorMessage} />
          ) : null}

          {dirty ? (
            <NotificationBanner
              tone="info"
              title="Unsaved local edits detected"
              description="Your pending draft changes will be persisted prior to publishing."
            />
          ) : null}

          {validation.errors.length > 0 ? (
            <div className="space-y-2 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4" />
                <span>{validation.errors.length} Blocking Spatial Error(s)</span>
              </p>
              <ul className="list-disc space-y-1 pl-4">
                {validation.errors.map((e, i) => (
                  <li key={i}>{e.message}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>All spatial geometry and facility constraints passed validation.</span>
            </div>
          )}

          {validation.warnings.length > 0 ? (
            <div className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              <p className="font-semibold">{validation.warnings.length} Advisory Warning(s)</p>
              <ul className="list-disc space-y-1 pl-4">
                {validation.warnings.map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <FormField id="publish-notes" label="Release Notes (optional)">
            <Input
              id="publish-notes"
              placeholder="Approved Phase 1 data hall layout..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!validation.valid || isPublishing}
              onClick={() => onConfirmPublish(notes.trim() || undefined)}
            >
              {isPublishing ? 'Publishing...' : 'Confirm & Publish'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type UpdateFloorPlanFormInput = z.input<typeof UpdateFloorPlanRequestSchema>;

export function FloorPlanSettingsDialog({
  open,
  onOpenChange,
  floorPlan,
  isSaving,
  errorMessage,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  floorPlan: FloorPlanSummary;
  isSaving: boolean;
  errorMessage: string | null;
  onSubmit: (payload: UpdateFloorPlanRequest) => void;
}) {
  const form = useForm<UpdateFloorPlanFormInput, unknown, UpdateFloorPlanRequest>({
    resolver: zodResolver(UpdateFloorPlanRequestSchema),
    defaultValues: {
      name: floorPlan.name,
      description: floorPlan.description ?? '',
      measurementUnit: floorPlan.measurementUnit,
      widthMeters: floorPlan.widthMeters,
      heightMeters: floorPlan.heightMeters,
      gridSizeMeters: floorPlan.gridSizeMeters,
    },
  });

  React.useEffect(() => {
    if (open) {
      form.reset({
        name: floorPlan.name,
        description: floorPlan.description ?? '',
        measurementUnit: floorPlan.measurementUnit,
        widthMeters: floorPlan.widthMeters,
        heightMeters: floorPlan.heightMeters,
        gridSizeMeters: floorPlan.gridSizeMeters,
      });
    }
  }, [floorPlan, form, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Floor Plan Metadata &amp; Dimensions</DialogTitle>
          <DialogDescription>
            Configure physical dimensions in canonical meters and default measurement display units.
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <NotificationBanner
            tone="error"
            title="Unable to update plan"
            description={errorMessage}
          />
        ) : null}

        <form className="mt-2 space-y-3" onSubmit={form.handleSubmit(onSubmit)}>
          <FormField
            id="fp-edit-name"
            label="Plan Name"
            required
            error={form.formState.errors.name?.message}
          >
            <Input id="fp-edit-name" {...form.register('name')} />
          </FormField>

          <div className="grid grid-cols-3 gap-2">
            <FormField
              id="fp-edit-width"
              label="Width (m)"
              required
              error={form.formState.errors.widthMeters?.message}
            >
              <Input
                id="fp-edit-width"
                type="number"
                step="0.5"
                {...form.register('widthMeters')}
              />
            </FormField>
            <FormField
              id="fp-edit-height"
              label="Height (m)"
              required
              error={form.formState.errors.heightMeters?.message}
            >
              <Input
                id="fp-edit-height"
                type="number"
                step="0.5"
                {...form.register('heightMeters')}
              />
            </FormField>
            <FormField
              id="fp-edit-grid"
              label="Grid (m)"
              error={form.formState.errors.gridSizeMeters?.message}
            >
              <Input
                id="fp-edit-grid"
                type="number"
                step="0.05"
                {...form.register('gridSizeMeters')}
              />
            </FormField>
          </div>

          <FormField id="fp-edit-unit" label="Default Display Unit">
            <select
              id="fp-edit-unit"
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              {...form.register('measurementUnit')}
            >
              {FLOOR_PLAN_MEASUREMENT_UNITS.map((u: FloorPlanMeasurementUnit) => (
                <option key={u} value={u}>
                  {u === 'METERS' ? 'Meters (m)' : 'Feet (ft)'}
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            id="fp-edit-desc"
            label="Description"
            error={form.formState.errors.description?.message}
          >
            <Input id="fp-edit-desc" {...form.register('description')} />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
