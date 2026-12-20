'use client';

import {
  type CreateRowFormInput,
  type CreateRowRequest,
  CreateRowRequestSchema,
  FACILITY_ENTITY_STATUSES,
  type FacilityEntityStatus,
  ROOM_TYPES,
  ROOM_TYPE_LABELS,
  ROW_ORIENTATIONS,
  type RowSummary,
  type UpdateRoomRequest,
  UpdateRoomRequestSchema,
  type UpdateRowRequest,
  UpdateRowRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, DoorOpen, Pencil, Plus, Rows3, Search } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { ApiClientError } from '@/lib/api-client';
import {
  createRow,
  facilityKeys,
  fetchRoomDetail,
  fetchRows,
  fetchSiteDetail,
  updateRoom,
  updateRow,
} from '../facilities-api';
import { formatFacilityTimestamp, getEntityStatusBadgeVariant } from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

type UpdateRoomFormInput = z.input<typeof UpdateRoomRequestSchema>;
type UpdateRowFormInput = z.input<typeof UpdateRowRequestSchema>;

const ROW_ORIENTATION_LABELS: Readonly<Record<(typeof ROW_ORIENTATIONS)[number], string>> = {
  UNSPECIFIED: 'Unspecified',
  NORTH_SOUTH: 'North / South',
  EAST_WEST: 'East / West',
  HOT_AISLE_CONTAINMENT: 'Hot-Aisle Containment',
  COLD_AISLE_CONTAINMENT: 'Cold-Aisle Containment',
};

export function RoomDetailView({ siteId, roomId }: { siteId: string; roomId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<FacilityEntityStatus | ''>('');
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [editRoomOpen, setEditRoomOpen] = React.useState(false);
  const [createRowOpen, setCreateRowOpen] = React.useState(false);
  const [editingRow, setEditingRow] = React.useState<RowSummary | null>(null);
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);

  const canEditRoom = hasPermission('rooms:update');
  const canCreateRow = hasPermission('rows:create');
  const canEditRow = hasPermission('rows:update');

  const siteQuery = useQuery({
    queryKey: facilityKeys.siteDetail(siteId),
    queryFn: ({ signal }) => fetchSiteDetail(siteId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('sites:read')),
  });

  const roomQuery = useQuery({
    queryKey: facilityKeys.roomDetail(roomId),
    queryFn: ({ signal }) => fetchRoomDetail(roomId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('rooms:read')),
  });

  const rowsQuery = useQuery({
    queryKey: facilityKeys.rows(roomId, {
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      includeArchived,
      limit: 50,
    }),
    queryFn: ({ signal }) =>
      fetchRows(
        roomId,
        {
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          includeArchived,
          limit: 50,
        },
        signal,
      ),
    enabled: Boolean(authState?.activeTenantId && hasPermission('rows:read')),
  });

  const editRoomForm = useForm<UpdateRoomFormInput, unknown, UpdateRoomRequest>({
    resolver: zodResolver(UpdateRoomRequestSchema),
    defaultValues: {
      name: '',
      roomCode: '',
      roomType: 'DATA_HALL',
      areaSqm: '',
      description: '',
      status: 'ACTIVE',
    },
  });

  const createRowForm = useForm<CreateRowFormInput, unknown, CreateRowRequest>({
    resolver: zodResolver(CreateRowRequestSchema),
    defaultValues: {
      name: '',
      rowCode: '',
      description: '',
      orientation: 'UNSPECIFIED',
      status: 'ACTIVE',
    },
  });

  const editRowForm = useForm<UpdateRowFormInput, unknown, UpdateRowRequest>({
    resolver: zodResolver(UpdateRowRequestSchema),
    defaultValues: {
      name: '',
      rowCode: '',
      description: '',
      orientation: 'UNSPECIFIED',
      status: 'ACTIVE',
    },
  });

  const updateRoomMutation = useMutation({
    mutationFn: (payload: UpdateRoomRequest) => updateRoom(roomId, payload),
    onSuccess: async (updated) => {
      setEditRoomOpen(false);
      setBannerMessage(`Room "${updated.name}" updated.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const createRowMutation = useMutation({
    mutationFn: (payload: CreateRowRequest) => createRow(roomId, payload),
    onSuccess: async (created) => {
      setCreateRowOpen(false);
      createRowForm.reset({
        name: '',
        rowCode: '',
        description: '',
        orientation: 'UNSPECIFIED',
        status: 'ACTIVE',
      });
      setBannerMessage(`Physical row "${created.name}" registered.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const updateRowMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateRowRequest }) =>
      updateRow(id, payload),
    onSuccess: async (updated) => {
      setEditingRow(null);
      setBannerMessage(`Row "${updated.name}" updated.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const room = roomQuery.data;
  const roomLocked = room?.status === 'ARCHIVED' || room?.status === 'DECOMMISSIONED';
  const backHref =
    room?.buildingId && room?.floorId
      ? `/sites/${siteId}/buildings/${room.buildingId}/floors/${room.floorId}`
      : `/sites/${siteId}`;

  const openEditRoomDialog = () => {
    if (!room) return;
    editRoomForm.reset({
      name: room.name,
      roomCode: room.roomCode,
      roomType: room.roomType,
      areaSqm: room.areaSqm ?? '',
      description: room.description ?? '',
      status: room.status,
    });
    updateRoomMutation.reset();
    setEditRoomOpen(true);
  };

  const openEditRowDialog = (row: RowSummary) => {
    editRowForm.reset({
      name: row.name,
      rowCode: row.rowCode,
      orientation: row.orientation,
      description: row.description ?? '',
      status: row.status,
    });
    updateRowMutation.reset();
    setEditingRow(row);
  };

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: siteQuery.data?.name ?? 'Site', href: `/sites/${siteId}` },
        ...(room?.buildingId
          ? [
              {
                label: 'Building Floor',
                href: `/sites/${siteId}/buildings/${room.buildingId}/floors/${room.floorId}`,
              },
            ]
          : []),
        { label: room?.name ?? 'Room' },
      ]}
    >
      <FacilityTenantGate requiredPermission="rooms:read">
        {roomQuery.isPending ? (
          <LoadingState label="Loading room details..." />
        ) : roomQuery.error || !room ? (
          <ErrorState
            title="Unable to load room"
            message={
              roomQuery.error instanceof ApiClientError
                ? roomQuery.error.message
                : 'Room record could not be loaded.'
            }
            onRetry={() => void roomQuery.refetch()}
          />
        ) : (
          <div className="space-y-6">
            {bannerMessage ? <NotificationBanner tone="success" title={bannerMessage} /> : null}

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                    <DoorOpen className="h-6 w-6 text-sky-500" />
                    <span>{room.name}</span>
                  </h1>
                  <Badge variant={getEntityStatusBadgeVariant(room.status)}>{room.status}</Badge>
                </div>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  Code: {room.roomCode} • {ROOM_TYPE_LABELS[room.roomType]} •{' '}
                  {room.areaSqm ? `${room.areaSqm} m² • ` : ''}
                  {room.rowCount} rows • Updated {formatFacilityTimestamp(room.updatedAt)}
                </p>
                {room.description ? (
                  <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{room.description}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {canEditRoom && room.status !== 'ARCHIVED' ? (
                  <Button type="button" variant="outline" size="sm" onClick={openEditRoomDialog}>
                    <Pencil className="h-4 w-4" />
                    <span>Edit Room</span>
                  </Button>
                ) : null}
                <Button asChild variant="outline" size="sm">
                  <Link href={backHref}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back to Floor</span>
                  </Link>
                </Button>
              </div>
            </div>

            {roomLocked ? (
              <NotificationBanner
                tone="warning"
                title={`Room is ${room.status}`}
                description="Decommissioned and archived rooms preserve historical row records and block new row registration."
              />
            ) : null}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Rows3 className="h-4 w-4 text-sky-500" />
                      <span>Physical Rows</span>
                    </CardTitle>
                    <CardDescription>
                      Row hierarchy context for future rack placement (Module 06). Cabinet
                      coordinates and interactive canvases will attach in Phase 5–6.
                    </CardDescription>
                  </div>
                  {canCreateRow ? (
                    <Button
                      type="button"
                      disabled={roomLocked}
                      onClick={() => {
                        createRowMutation.reset();
                        setCreateRowOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add Row</span>
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="relative md:col-span-2">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="pl-9"
                      placeholder="Search row name or code..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Filter rows by status"
                    className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter((e.target.value as FacilityEntityStatus) || '')
                    }
                  >
                    <option value="">All Operational Statuses</option>
                    {FACILITY_ENTITY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={includeArchived}
                      onChange={(e) => setIncludeArchived(e.target.checked)}
                    />
                    <span>Include archived</span>
                  </label>
                </div>

                {!hasPermission('rows:read') ? (
                  <NotificationBanner
                    tone="warning"
                    title="Row read permission absent"
                    description="Your role grants room access without rows:read permission."
                  />
                ) : rowsQuery.isPending ? (
                  <LoadingState label="Loading physical rows..." />
                ) : rowsQuery.error ? (
                  <ErrorState
                    title="Failed to load physical rows"
                    message={
                      rowsQuery.error instanceof ApiClientError
                        ? rowsQuery.error.message
                        : 'Row records could not be retrieved.'
                    }
                    onRetry={() => void rowsQuery.refetch()}
                  />
                ) : (rowsQuery.data?.items.length ?? 0) === 0 ? (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No physical rows registered in this room yet.
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Row Name</TableHead>
                            <TableHead>Code</TableHead>
                            <TableHead>Orientation</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Updated</TableHead>
                            {canEditRow ? (
                              <TableHead className="text-right">Action</TableHead>
                            ) : null}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rowsQuery.data?.items.map((row) => (
                            <TableRow key={row.id}>
                              <TableCell className="font-medium">
                                <div>
                                  <p>{row.name}</p>
                                  {row.description ? (
                                    <p className="text-xs text-muted-foreground">
                                      {row.description}
                                    </p>
                                  ) : null}
                                </div>
                              </TableCell>
                              <TableCell className="font-mono text-xs">{row.rowCode}</TableCell>
                              <TableCell className="text-xs">
                                {ROW_ORIENTATION_LABELS[row.orientation]}
                              </TableCell>
                              <TableCell>
                                <Badge variant={getEntityStatusBadgeVariant(row.status)}>
                                  {row.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {formatFacilityTimestamp(row.updatedAt)}
                              </TableCell>
                              {canEditRow ? (
                                <TableCell className="text-right">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={row.status === 'ARCHIVED'}
                                    onClick={() => openEditRowDialog(row)}
                                  >
                                    Edit
                                  </Button>
                                </TableCell>
                              ) : null}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="space-y-3 md:hidden">
                      {rowsQuery.data?.items.map((row) => (
                        <div key={row.id} className="space-y-2 rounded-lg border p-3 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold">{row.name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {row.rowCode} • {ROW_ORIENTATION_LABELS[row.orientation]}
                              </p>
                            </div>
                            <Badge variant={getEntityStatusBadgeVariant(row.status)}>
                              {row.status}
                            </Badge>
                          </div>
                          {canEditRow && row.status !== 'ARCHIVED' ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditRowDialog(row)}
                            >
                              Edit Row
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <Dialog open={editRoomOpen} onOpenChange={setEditRoomOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Room</DialogTitle>
              <DialogDescription>
                Update room classification, usable floor area, or operational status.
              </DialogDescription>
            </DialogHeader>
            {updateRoomMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to update room"
                description={
                  updateRoomMutation.error instanceof ApiClientError
                    ? updateRoomMutation.error.message
                    : 'Room update failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={editRoomForm.handleSubmit((values) => updateRoomMutation.mutate(values))}
            >
              <FormField
                id="edit-room-name"
                label="Room Name"
                required
                error={editRoomForm.formState.errors.name?.message}
              >
                <Input id="edit-room-name" {...editRoomForm.register('name')} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="edit-room-code"
                  label="Room Code"
                  required
                  error={editRoomForm.formState.errors.roomCode?.message}
                >
                  <Input id="edit-room-code" {...editRoomForm.register('roomCode')} />
                </FormField>
                <FormField
                  id="edit-room-area"
                  label="Area (m²)"
                  error={editRoomForm.formState.errors.areaSqm?.message}
                >
                  <Input id="edit-room-area" {...editRoomForm.register('areaSqm')} />
                </FormField>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField id="edit-room-type" label="Room Type">
                  <select
                    id="edit-room-type"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...editRoomForm.register('roomType')}
                  >
                    {ROOM_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {ROOM_TYPE_LABELS[rt]}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="edit-room-status" label="Operational Status">
                  <select
                    id="edit-room-status"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...editRoomForm.register('status')}
                  >
                    {FACILITY_ENTITY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
              <FormField id="edit-room-desc" label="Description">
                <Input id="edit-room-desc" {...editRoomForm.register('description')} />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditRoomOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateRoomMutation.isPending}>
                  {updateRoomMutation.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={createRowOpen} onOpenChange={setCreateRowOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Physical Row</DialogTitle>
              <DialogDescription>
                Register a cabinet row inside {room?.name ?? 'this room'}.
              </DialogDescription>
            </DialogHeader>
            {createRowMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to create row"
                description={
                  createRowMutation.error instanceof ApiClientError
                    ? createRowMutation.error.message
                    : 'Row creation failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={createRowForm.handleSubmit((values) => createRowMutation.mutate(values))}
            >
              <FormField
                id="row-name"
                label="Row Name"
                required
                error={createRowForm.formState.errors.name?.message}
              >
                <Input id="row-name" placeholder="Row A" {...createRowForm.register('name')} />
              </FormField>
              <FormField
                id="row-code"
                label="Row Code"
                required
                error={createRowForm.formState.errors.rowCode?.message}
              >
                <Input id="row-code" placeholder="ROW-A" {...createRowForm.register('rowCode')} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField id="row-orientation" label="Aisle Orientation">
                  <select
                    id="row-orientation"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...createRowForm.register('orientation')}
                  >
                    {ROW_ORIENTATIONS.map((orient) => (
                      <option key={orient} value={orient}>
                        {ROW_ORIENTATION_LABELS[orient]}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="row-status" label="Operational Status">
                  <select
                    id="row-status"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...createRowForm.register('status')}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="PLANNING">PLANNING</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </FormField>
              </div>
              <FormField id="row-desc" label="Description">
                <Input
                  id="row-desc"
                  placeholder="Optional row notes..."
                  {...createRowForm.register('description')}
                />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateRowOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createRowMutation.isPending}>
                  {createRowMutation.isPending ? 'Creating...' : 'Create Row'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(editingRow)} onOpenChange={(open) => !open && setEditingRow(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Physical Row</DialogTitle>
              <DialogDescription>
                Update row identifier, aisle containment orientation, or lifecycle status.
              </DialogDescription>
            </DialogHeader>
            {updateRowMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to update row"
                description={
                  updateRowMutation.error instanceof ApiClientError
                    ? updateRowMutation.error.message
                    : 'Row update failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={editRowForm.handleSubmit((values) => {
                if (!editingRow) return;
                updateRowMutation.mutate({ id: editingRow.id, payload: values });
              })}
            >
              <FormField
                id="edit-row-name"
                label="Row Name"
                required
                error={editRowForm.formState.errors.name?.message}
              >
                <Input id="edit-row-name" {...editRowForm.register('name')} />
              </FormField>
              <FormField
                id="edit-row-code"
                label="Row Code"
                required
                error={editRowForm.formState.errors.rowCode?.message}
              >
                <Input id="edit-row-code" {...editRowForm.register('rowCode')} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField id="edit-row-orientation" label="Aisle Orientation">
                  <select
                    id="edit-row-orientation"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...editRowForm.register('orientation')}
                  >
                    {ROW_ORIENTATIONS.map((orient) => (
                      <option key={orient} value={orient}>
                        {ROW_ORIENTATION_LABELS[orient]}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="edit-row-status" label="Operational Status">
                  <select
                    id="edit-row-status"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...editRowForm.register('status')}
                  >
                    {FACILITY_ENTITY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
              <FormField id="edit-row-desc" label="Description">
                <Input id="edit-row-desc" {...editRowForm.register('description')} />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditingRow(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateRowMutation.isPending}>
                  {updateRowMutation.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
