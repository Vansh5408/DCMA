'use client';

import {
  type CreateFloorPlanFormInput,
  type CreateFloorPlanRequest,
  CreateFloorPlanRequestSchema,
  type CreateRoomFormInput,
  type CreateRoomRequest,
  CreateRoomRequestSchema,
  FACILITY_ENTITY_STATUSES,
  FLOOR_PLAN_MEASUREMENT_UNITS,
  type FacilityEntityStatus,
  ROOM_TYPES,
  ROOM_TYPE_LABELS,
  type RoomType,
  type UpdateFloorRequest,
  UpdateFloorRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, DoorOpen, Layers, Map as MapIcon, Pencil, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
import {
  createFloorPlan,
  fetchFloorPlans,
  floorPlanKeys,
} from '@/features/floor-plans/floor-plans-api';
import { ApiClientError } from '@/lib/api-client';
import {
  createRoom,
  facilityKeys,
  fetchBuildingDetail,
  fetchFloorDetail,
  fetchRooms,
  fetchSiteDetail,
  updateFloor,
} from '../facilities-api';
import {
  formatFacilityTimestamp,
  formatFloorLevelLabel,
  getEntityStatusBadgeVariant,
} from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

type UpdateFloorFormInput = z.input<typeof UpdateFloorRequestSchema>;

export function FloorDetailView({
  siteId,
  buildingId,
  floorId,
}: {
  siteId: string;
  buildingId: string;
  floorId: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const [search, setSearch] = React.useState('');
  const [roomTypeFilter, setRoomTypeFilter] = React.useState<RoomType | ''>('');
  const [statusFilter, setStatusFilter] = React.useState<FacilityEntityStatus | ''>('');
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createPlanOpen, setCreatePlanOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);

  const canEditFloor = hasPermission('floors:update');
  const canCreateRoom = hasPermission('rooms:create');
  const canReadFloorPlans = hasPermission('floor_plans:read');
  const canCreateFloorPlans = hasPermission('floor_plans:create');

  const siteQuery = useQuery({
    queryKey: facilityKeys.siteDetail(siteId),
    queryFn: ({ signal }) => fetchSiteDetail(siteId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('sites:read')),
  });

  const buildingQuery = useQuery({
    queryKey: facilityKeys.buildingDetail(buildingId),
    queryFn: ({ signal }) => fetchBuildingDetail(buildingId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('buildings:read')),
  });

  const floorQuery = useQuery({
    queryKey: facilityKeys.floorDetail(floorId),
    queryFn: ({ signal }) => fetchFloorDetail(floorId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('floors:read')),
  });

  const roomsQuery = useQuery({
    queryKey: facilityKeys.rooms(floorId, {
      search: search.trim() || undefined,
      roomType: roomTypeFilter || undefined,
      status: statusFilter || undefined,
      includeArchived,
      limit: 50,
    }),
    queryFn: ({ signal }) =>
      fetchRooms(
        floorId,
        {
          search: search.trim() || undefined,
          roomType: roomTypeFilter || undefined,
          status: statusFilter || undefined,
          includeArchived,
          limit: 50,
        },
        signal,
      ),
    enabled: Boolean(authState?.activeTenantId && hasPermission('rooms:read')),
  });

  const floorPlansQuery = useQuery({
    queryKey: floorPlanKeys.byFloor(authState?.activeTenantId ?? null, floorId, { limit: 20 }),
    queryFn: ({ signal }) => fetchFloorPlans(floorId, { limit: 20 }, signal),
    enabled: Boolean(authState?.activeTenantId && canReadFloorPlans),
  });

  const floorPlanForm = useForm<CreateFloorPlanFormInput, unknown, CreateFloorPlanRequest>({
    resolver: zodResolver(CreateFloorPlanRequestSchema),
    defaultValues: {
      name: '',
      description: '',
      measurementUnit: 'METERS',
      widthMeters: 40,
      heightMeters: 25,
      gridSizeMeters: 1,
    },
  });

  const createFloorPlanMutation = useMutation({
    mutationFn: (payload: CreateFloorPlanRequest) => createFloorPlan(floorId, payload),
    onSuccess: async (created) => {
      setCreatePlanOpen(false);
      floorPlanForm.reset();
      await queryClient.invalidateQueries({ queryKey: floorPlanKeys.all });
      router.push(`/floor-plans/${created.id}`);
    },
  });

  const editForm = useForm<UpdateFloorFormInput, unknown, UpdateFloorRequest>({
    resolver: zodResolver(UpdateFloorRequestSchema),
    defaultValues: {
      name: '',
      floorCode: '',
      floorLevel: 1,
      description: '',
      status: 'ACTIVE',
    },
  });

  const roomForm = useForm<CreateRoomFormInput, unknown, CreateRoomRequest>({
    resolver: zodResolver(CreateRoomRequestSchema),
    defaultValues: {
      name: '',
      roomCode: '',
      roomType: 'DATA_HALL',
      description: '',
      areaSqm: '',
      status: 'ACTIVE',
    },
  });

  const updateFloorMutation = useMutation({
    mutationFn: (payload: UpdateFloorRequest) => updateFloor(floorId, payload),
    onSuccess: async (updated) => {
      setEditOpen(false);
      setBannerMessage(`Floor "${updated.name}" updated.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const createRoomMutation = useMutation({
    mutationFn: (payload: CreateRoomRequest) => createRoom(floorId, payload),
    onSuccess: async (created) => {
      setCreateOpen(false);
      roomForm.reset({
        name: '',
        roomCode: '',
        roomType: 'DATA_HALL',
        description: '',
        areaSqm: '',
        status: 'ACTIVE',
      });
      setBannerMessage(`Room "${created.name}" registered.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const floor = floorQuery.data;
  const floorLocked = floor?.status === 'ARCHIVED' || floor?.status === 'DECOMMISSIONED';

  const openEditDialog = () => {
    if (!floor) return;
    editForm.reset({
      name: floor.name,
      floorCode: floor.floorCode,
      floorLevel: floor.floorLevel,
      description: floor.description ?? '',
      status: floor.status,
    });
    updateFloorMutation.reset();
    setEditOpen(true);
  };

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: siteQuery.data?.name ?? 'Site', href: `/sites/${siteId}` },
        {
          label: buildingQuery.data?.name ?? 'Building',
          href: `/sites/${siteId}/buildings/${buildingId}`,
        },
        { label: floor?.name ?? 'Floor' },
      ]}
    >
      <FacilityTenantGate requiredPermission="floors:read">
        {floorQuery.isPending ? (
          <LoadingState label="Loading floor profile..." />
        ) : floorQuery.error || !floor ? (
          <ErrorState
            title="Unable to load floor"
            message={
              floorQuery.error instanceof ApiClientError
                ? floorQuery.error.message
                : 'Floor record could not be loaded.'
            }
            onRetry={() => void floorQuery.refetch()}
          />
        ) : (
          <div className="space-y-6">
            {bannerMessage ? <NotificationBanner tone="success" title={bannerMessage} /> : null}

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                    <Layers className="h-6 w-6 text-sky-500" />
                    <span>{floor.name}</span>
                  </h1>
                  <Badge variant={getEntityStatusBadgeVariant(floor.status)}>{floor.status}</Badge>
                </div>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  {formatFloorLevelLabel(floor.floorLevel)} • Code: {floor.floorCode} •{' '}
                  {floor.roomCount} rooms • Updated {formatFacilityTimestamp(floor.updatedAt)}
                </p>
                {floor.description ? (
                  <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                    {floor.description}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {canEditFloor && floor.status !== 'ARCHIVED' ? (
                  <Button type="button" variant="outline" size="sm" onClick={openEditDialog}>
                    <Pencil className="h-4 w-4" />
                    <span>Edit Floor</span>
                  </Button>
                ) : null}
                <Button asChild variant="outline" size="sm">
                  <Link href={`/sites/${siteId}/buildings/${buildingId}`}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back to Building</span>
                  </Link>
                </Button>
              </div>
            </div>

            {floorLocked ? (
              <NotificationBanner
                tone="warning"
                title={`Floor is ${floor.status}`}
                description="Decommissioned and archived floors preserve historical rooms and reject new room creation."
              />
            ) : null}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <DoorOpen className="h-4 w-4 text-sky-500" />
                      <span>Rooms & Data Halls</span>
                    </CardTitle>
                    <CardDescription>
                      Logical and technical spaces on this floor. Arrange physical boundaries on the
                      interactive floor plan below.
                    </CardDescription>
                  </div>
                  {canCreateRoom ? (
                    <Button
                      type="button"
                      disabled={floorLocked}
                      onClick={() => {
                        createRoomMutation.reset();
                        setCreateOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add Room</span>
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="pl-9"
                      placeholder="Search room name or code..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Filter rooms by type"
                    className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
                    value={roomTypeFilter}
                    onChange={(e) => setRoomTypeFilter((e.target.value as RoomType) || '')}
                  >
                    <option value="">All Room Types</option>
                    {ROOM_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {ROOM_TYPE_LABELS[rt]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter rooms by status"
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

                {!hasPermission('rooms:read') ? (
                  <NotificationBanner
                    tone="warning"
                    title="Room read permission absent"
                    description="Your role grants floor access without rooms:read permission."
                  />
                ) : roomsQuery.isPending ? (
                  <LoadingState label="Loading rooms and data halls..." />
                ) : roomsQuery.error ? (
                  <ErrorState
                    title="Failed to load rooms"
                    message={
                      roomsQuery.error instanceof ApiClientError
                        ? roomsQuery.error.message
                        : 'Room records could not be retrieved.'
                    }
                    onRetry={() => void roomsQuery.refetch()}
                  />
                ) : (roomsQuery.data?.items.length ?? 0) === 0 ? (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No rooms or data halls registered on this floor yet.
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Room / Hall</TableHead>
                            <TableHead>Code</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Area</TableHead>
                            <TableHead>Rows</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {roomsQuery.data?.items.map((room) => (
                            <TableRow key={room.id}>
                              <TableCell className="font-medium">
                                <Link
                                  href={`/sites/${siteId}/rooms/${room.id}`}
                                  className="hover:text-sky-600 hover:underline"
                                >
                                  {room.name}
                                </Link>
                              </TableCell>
                              <TableCell className="font-mono text-xs">{room.roomCode}</TableCell>
                              <TableCell className="text-xs">
                                {ROOM_TYPE_LABELS[room.roomType]}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {room.areaSqm ? `${room.areaSqm} m²` : '—'}
                              </TableCell>
                              <TableCell className="font-mono text-xs">{room.rowCount}</TableCell>
                              <TableCell>
                                <Badge variant={getEntityStatusBadgeVariant(room.status)}>
                                  {room.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button asChild variant="outline" size="sm">
                                  <Link href={`/sites/${siteId}/rooms/${room.id}`}>Open Room</Link>
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="space-y-3 md:hidden">
                      {roomsQuery.data?.items.map((room) => (
                        <div key={room.id} className="space-y-2 rounded-lg border p-3 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold">{room.name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {room.roomCode} • {ROOM_TYPE_LABELS[room.roomType]}
                              </p>
                            </div>
                            <Badge variant={getEntityStatusBadgeVariant(room.status)}>
                              {room.status}
                            </Badge>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs text-muted-foreground">
                              {room.rowCount} rows {room.areaSqm ? `• ${room.areaSqm} m²` : ''}
                            </span>
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/sites/${siteId}/rooms/${room.id}`}>Open Room</Link>
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {canReadFloorPlans ? (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <MapIcon className="h-4 w-4 text-sky-500" />
                        <span>Interactive 2D Floor Plans</span>
                      </CardTitle>
                      <CardDescription>
                        Versioned vector floor plans mapping rooms, rows, walls, aisles, and zones
                        in physical meters.
                      </CardDescription>
                    </div>
                    {canCreateFloorPlans ? (
                      <Button
                        type="button"
                        disabled={floorLocked}
                        onClick={() => {
                          createFloorPlanMutation.reset();
                          setCreatePlanOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4" />
                        <span>Create Floor Plan</span>
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  {floorPlansQuery.isPending ? (
                    <LoadingState label="Loading floor plans..." />
                  ) : floorPlansQuery.error ? (
                    <ErrorState
                      title="Unable to load floor plans"
                      message={
                        floorPlansQuery.error instanceof ApiClientError
                          ? floorPlansQuery.error.message
                          : 'Floor plans could not be loaded.'
                      }
                      onRetry={() => void floorPlansQuery.refetch()}
                    />
                  ) : (floorPlansQuery.data?.items.length ?? 0) === 0 ? (
                    <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                      No interactive floor plans created on this floor yet.
                    </div>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {floorPlansQuery.data?.items.map((plan) => (
                        <div
                          key={plan.id}
                          className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-semibold">{plan.name}</p>
                              <Badge
                                variant={
                                  plan.status === 'PUBLISHED'
                                    ? 'healthy'
                                    : plan.status === 'DRAFT'
                                      ? 'warning'
                                      : 'muted'
                                }
                              >
                                {plan.status}
                              </Badge>
                            </div>
                            <p className="font-mono text-xs text-muted-foreground">
                              {plan.widthMeters}m × {plan.heightMeters}m • v
                              {plan.latestVersionNumber} ({plan.versionCount} version
                              {plan.versionCount === 1 ? '' : 's'})
                            </p>
                          </div>
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/floor-plans/${plan.id}`}>Open Editor</Link>
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        )}

        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Floor</DialogTitle>
              <DialogDescription>
                Update floor identity, numeric elevation, or status.
              </DialogDescription>
            </DialogHeader>
            {updateFloorMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to update floor"
                description={
                  updateFloorMutation.error instanceof ApiClientError
                    ? updateFloorMutation.error.message
                    : 'Floor update failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={editForm.handleSubmit((values) => updateFloorMutation.mutate(values))}
            >
              <FormField
                id="edit-floor-name"
                label="Floor Name"
                required
                error={editForm.formState.errors.name?.message}
              >
                <Input id="edit-floor-name" {...editForm.register('name')} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="edit-floor-code"
                  label="Floor Code"
                  required
                  error={editForm.formState.errors.floorCode?.message}
                >
                  <Input id="edit-floor-code" {...editForm.register('floorCode')} />
                </FormField>
                <FormField
                  id="edit-floor-level"
                  label="Numeric Floor Level"
                  required
                  error={editForm.formState.errors.floorLevel?.message}
                >
                  <Input
                    id="edit-floor-level"
                    type="number"
                    step="0.5"
                    {...editForm.register('floorLevel')}
                  />
                </FormField>
              </div>
              <FormField id="edit-floor-status" label="Operational Status">
                <select
                  id="edit-floor-status"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  {...editForm.register('status')}
                >
                  {FACILITY_ENTITY_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="edit-floor-desc" label="Description">
                <Input id="edit-floor-desc" {...editForm.register('description')} />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateFloorMutation.isPending}>
                  {updateFloorMutation.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Room / Data Hall</DialogTitle>
              <DialogDescription>
                Register a technical room or data hall on {floor?.name ?? 'this floor'}.
              </DialogDescription>
            </DialogHeader>
            {createRoomMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to create room"
                description={
                  createRoomMutation.error instanceof ApiClientError
                    ? createRoomMutation.error.message
                    : 'Room creation failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={roomForm.handleSubmit((values) => createRoomMutation.mutate(values))}
            >
              <FormField
                id="room-name"
                label="Room Name"
                required
                error={roomForm.formState.errors.name?.message}
              >
                <Input id="room-name" placeholder="Data Hall 1A" {...roomForm.register('name')} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="room-code"
                  label="Room Code"
                  required
                  error={roomForm.formState.errors.roomCode?.message}
                >
                  <Input id="room-code" placeholder="DH-1A" {...roomForm.register('roomCode')} />
                </FormField>
                <FormField
                  id="room-area"
                  label="Technical Area (m²)"
                  error={roomForm.formState.errors.areaSqm?.message}
                >
                  <Input id="room-area" placeholder="1250.00" {...roomForm.register('areaSqm')} />
                </FormField>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField id="room-type" label="Room Type" required>
                  <select
                    id="room-type"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...roomForm.register('roomType')}
                  >
                    {ROOM_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {ROOM_TYPE_LABELS[rt]}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="room-status" label="Operational Status">
                  <select
                    id="room-status"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    {...roomForm.register('status')}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="PLANNING">PLANNING</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </FormField>
              </div>
              <FormField id="room-desc" label="Description">
                <Input
                  id="room-desc"
                  placeholder="Cooling containment or caged space details..."
                  {...roomForm.register('description')}
                />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createRoomMutation.isPending}>
                  {createRoomMutation.isPending ? 'Creating...' : 'Create Room'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={createPlanOpen} onOpenChange={setCreatePlanOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Floor Plan</DialogTitle>
              <DialogDescription>
                Create a 2D spatial floor plan on {floor?.name ?? 'this floor'} using physical meter
                coordinates.
              </DialogDescription>
            </DialogHeader>
            {createFloorPlanMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to create floor plan"
                description={
                  createFloorPlanMutation.error instanceof ApiClientError
                    ? createFloorPlanMutation.error.message
                    : 'Floor plan creation failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={floorPlanForm.handleSubmit((vals) => createFloorPlanMutation.mutate(vals))}
            >
              <FormField
                id="floor-fp-name"
                label="Floor Plan Name"
                required
                error={floorPlanForm.formState.errors.name?.message}
              >
                <Input
                  id="floor-fp-name"
                  placeholder="Ground Concourse Master Layout"
                  {...floorPlanForm.register('name')}
                />
              </FormField>
              <div className="grid grid-cols-3 gap-2">
                <FormField
                  id="floor-fp-width"
                  label="Width (m)"
                  required
                  error={floorPlanForm.formState.errors.widthMeters?.message}
                >
                  <Input
                    id="floor-fp-width"
                    type="number"
                    step="0.5"
                    {...floorPlanForm.register('widthMeters')}
                  />
                </FormField>
                <FormField
                  id="floor-fp-height"
                  label="Height (m)"
                  required
                  error={floorPlanForm.formState.errors.heightMeters?.message}
                >
                  <Input
                    id="floor-fp-height"
                    type="number"
                    step="0.5"
                    {...floorPlanForm.register('heightMeters')}
                  />
                </FormField>
                <FormField
                  id="floor-fp-grid"
                  label="Grid (m)"
                  error={floorPlanForm.formState.errors.gridSizeMeters?.message}
                >
                  <Input
                    id="floor-fp-grid"
                    type="number"
                    step="0.05"
                    {...floorPlanForm.register('gridSizeMeters')}
                  />
                </FormField>
              </div>
              <FormField id="floor-fp-unit" label="Default Display Unit">
                <select
                  id="floor-fp-unit"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  {...floorPlanForm.register('measurementUnit')}
                >
                  {FLOOR_PLAN_MEASUREMENT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u === 'METERS' ? 'Meters (m)' : 'Feet (ft)'}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="floor-fp-desc" label="Description">
                <Input
                  id="floor-fp-desc"
                  placeholder="Optional layout notes..."
                  {...floorPlanForm.register('description')}
                />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreatePlanOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createFloorPlanMutation.isPending}>
                  {createFloorPlanMutation.isPending ? 'Creating...' : 'Create & Open Editor'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
