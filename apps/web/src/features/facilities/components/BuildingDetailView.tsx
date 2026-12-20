'use client';

import {
  type CreateFloorFormInput,
  type CreateFloorRequest,
  CreateFloorRequestSchema,
  FACILITY_ENTITY_STATUSES,
  type FacilityEntityStatus,
  type UpdateBuildingRequest,
  UpdateBuildingRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Building2, Layers, Pencil, Plus, Search } from 'lucide-react';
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
  createFloor,
  facilityKeys,
  fetchBuildingDetail,
  fetchFloors,
  fetchSiteDetail,
  updateBuilding,
} from '../facilities-api';
import {
  formatFacilityTimestamp,
  formatFloorLevelLabel,
  getEntityStatusBadgeVariant,
} from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

type UpdateBuildingFormInput = z.input<typeof UpdateBuildingRequestSchema>;

export function BuildingDetailView({ siteId, buildingId }: { siteId: string; buildingId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<FacilityEntityStatus | ''>('');
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);

  const canEditBuilding = hasPermission('buildings:update');
  const canCreateFloor = hasPermission('floors:create');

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

  const floorsQuery = useQuery({
    queryKey: facilityKeys.floors(buildingId, {
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      includeArchived,
      limit: 50,
    }),
    queryFn: ({ signal }) =>
      fetchFloors(
        buildingId,
        {
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          includeArchived,
          limit: 50,
        },
        signal,
      ),
    enabled: Boolean(authState?.activeTenantId && hasPermission('floors:read')),
  });

  const editForm = useForm<UpdateBuildingFormInput, unknown, UpdateBuildingRequest>({
    resolver: zodResolver(UpdateBuildingRequestSchema),
    defaultValues: {
      name: '',
      buildingCode: '',
      description: '',
      status: 'ACTIVE',
    },
  });

  const floorForm = useForm<CreateFloorFormInput, unknown, CreateFloorRequest>({
    resolver: zodResolver(CreateFloorRequestSchema),
    defaultValues: {
      name: '',
      floorCode: '',
      floorLevel: 1,
      description: '',
      status: 'ACTIVE',
    },
  });

  const updateBuildingMutation = useMutation({
    mutationFn: (payload: UpdateBuildingRequest) => updateBuilding(buildingId, payload),
    onSuccess: async (updated) => {
      setEditOpen(false);
      setBannerMessage(`Building "${updated.name}" updated.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const createFloorMutation = useMutation({
    mutationFn: (payload: CreateFloorRequest) => createFloor(buildingId, payload),
    onSuccess: async (created) => {
      setCreateOpen(false);
      floorForm.reset({
        name: '',
        floorCode: '',
        floorLevel: 1,
        description: '',
        status: 'ACTIVE',
      });
      setBannerMessage(`Floor "${created.name}" registered.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const building = buildingQuery.data;
  const buildingLocked = building?.status === 'ARCHIVED' || building?.status === 'DECOMMISSIONED';

  const openEditDialog = () => {
    if (!building) return;
    editForm.reset({
      name: building.name,
      buildingCode: building.buildingCode,
      description: building.description ?? '',
      status: building.status,
    });
    updateBuildingMutation.reset();
    setEditOpen(true);
  };

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: siteQuery.data?.name ?? 'Site', href: `/sites/${siteId}` },
        { label: 'Buildings', href: `/sites/${siteId}/buildings` },
        { label: building?.name ?? 'Building' },
      ]}
    >
      <FacilityTenantGate requiredPermission="buildings:read">
        {buildingQuery.isPending ? (
          <LoadingState label="Loading building profile..." />
        ) : buildingQuery.error || !building ? (
          <ErrorState
            title="Unable to load building"
            message={
              buildingQuery.error instanceof ApiClientError
                ? buildingQuery.error.message
                : 'Building record could not be loaded.'
            }
            onRetry={() => void buildingQuery.refetch()}
          />
        ) : (
          <div className="space-y-6">
            {bannerMessage ? <NotificationBanner tone="success" title={bannerMessage} /> : null}

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                    <Building2 className="h-6 w-6 text-sky-500" />
                    <span>{building.name}</span>
                  </h1>
                  <Badge variant={getEntityStatusBadgeVariant(building.status)}>
                    {building.status}
                  </Badge>
                </div>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  Code: {building.buildingCode} • {building.floorCount} floors •{' '}
                  {building.roomCount} rooms • Updated {formatFacilityTimestamp(building.updatedAt)}
                </p>
                {building.description ? (
                  <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                    {building.description}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {canEditBuilding && building.status !== 'ARCHIVED' ? (
                  <Button type="button" variant="outline" size="sm" onClick={openEditDialog}>
                    <Pencil className="h-4 w-4" />
                    <span>Edit Building</span>
                  </Button>
                ) : null}
                <Button asChild variant="outline" size="sm">
                  <Link href={`/sites/${siteId}/buildings`}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>All Buildings</span>
                  </Link>
                </Button>
              </div>
            </div>

            {buildingLocked ? (
              <NotificationBanner
                tone="warning"
                title={`Building is ${building.status}`}
                description="Decommissioned and archived buildings preserve historical floors and rooms, and reject new child floor creation."
              />
            ) : null}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Layers className="h-4 w-4 text-sky-500" />
                      <span>Floors & Mezzanines</span>
                    </CardTitle>
                    <CardDescription>
                      Sorted sequentially from lowest basement level to upper floors. Supports
                      mezzanine increments (e.g. 0.5, 1.5).
                    </CardDescription>
                  </div>
                  {canCreateFloor ? (
                    <Button
                      type="button"
                      disabled={buildingLocked}
                      onClick={() => {
                        createFloorMutation.reset();
                        setCreateOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add Floor</span>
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
                      placeholder="Search floor name or code..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Filter floors by status"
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

                {!hasPermission('floors:read') ? (
                  <NotificationBanner
                    tone="warning"
                    title="Floor read permission absent"
                    description="Your role grants building access without floors:read permission."
                  />
                ) : floorsQuery.isPending ? (
                  <LoadingState label="Loading building floors..." />
                ) : floorsQuery.error ? (
                  <ErrorState
                    title="Failed to load floors"
                    message={
                      floorsQuery.error instanceof ApiClientError
                        ? floorsQuery.error.message
                        : 'Floor records could not be retrieved.'
                    }
                    onRetry={() => void floorsQuery.refetch()}
                  />
                ) : (floorsQuery.data?.items.length ?? 0) === 0 ? (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No floors registered in this building yet.
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Level</TableHead>
                            <TableHead>Floor</TableHead>
                            <TableHead>Code</TableHead>
                            <TableHead>Rooms</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {floorsQuery.data?.items.map((floor) => (
                            <TableRow key={floor.id}>
                              <TableCell className="font-mono text-xs font-medium">
                                {formatFloorLevelLabel(floor.floorLevel)}
                              </TableCell>
                              <TableCell className="font-medium">
                                <Link
                                  href={`/sites/${siteId}/buildings/${buildingId}/floors/${floor.id}`}
                                  className="hover:text-sky-600 hover:underline"
                                >
                                  {floor.name}
                                </Link>
                              </TableCell>
                              <TableCell className="font-mono text-xs">{floor.floorCode}</TableCell>
                              <TableCell className="font-mono text-xs">{floor.roomCount}</TableCell>
                              <TableCell>
                                <Badge variant={getEntityStatusBadgeVariant(floor.status)}>
                                  {floor.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button asChild variant="outline" size="sm">
                                  <Link
                                    href={`/sites/${siteId}/buildings/${buildingId}/floors/${floor.id}`}
                                  >
                                    Open Floor
                                  </Link>
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="space-y-3 md:hidden">
                      {floorsQuery.data?.items.map((floor) => (
                        <div key={floor.id} className="space-y-2 rounded-lg border p-3 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-xs text-muted-foreground">
                                {formatFloorLevelLabel(floor.floorLevel)} • {floor.floorCode}
                              </p>
                              <p className="font-semibold">{floor.name}</p>
                            </div>
                            <Badge variant={getEntityStatusBadgeVariant(floor.status)}>
                              {floor.status}
                            </Badge>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs text-muted-foreground">
                              {floor.roomCount} rooms
                            </span>
                            <Button asChild variant="outline" size="sm">
                              <Link
                                href={`/sites/${siteId}/buildings/${buildingId}/floors/${floor.id}`}
                              >
                                Open Floor
                              </Link>
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Building</DialogTitle>
              <DialogDescription>
                Update building metadata or operational status within{' '}
                {siteQuery.data?.name ?? 'site'}.
              </DialogDescription>
            </DialogHeader>
            {updateBuildingMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to update building"
                description={
                  updateBuildingMutation.error instanceof ApiClientError
                    ? updateBuildingMutation.error.message
                    : 'Building update failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={editForm.handleSubmit((values) => updateBuildingMutation.mutate(values))}
            >
              <FormField
                id="edit-bldg-name"
                label="Building Name"
                required
                error={editForm.formState.errors.name?.message}
              >
                <Input id="edit-bldg-name" {...editForm.register('name')} />
              </FormField>
              <FormField
                id="edit-bldg-code"
                label="Building Code"
                required
                error={editForm.formState.errors.buildingCode?.message}
              >
                <Input id="edit-bldg-code" {...editForm.register('buildingCode')} />
              </FormField>
              <FormField id="edit-bldg-status" label="Operational Status">
                <select
                  id="edit-bldg-status"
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
              <FormField id="edit-bldg-desc" label="Description">
                <Input id="edit-bldg-desc" {...editForm.register('description')} />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateBuildingMutation.isPending}>
                  {updateBuildingMutation.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Floor</DialogTitle>
              <DialogDescription>
                Register a floor or mezzanine level under {building?.name ?? 'this building'}.
              </DialogDescription>
            </DialogHeader>
            {createFloorMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to add floor"
                description={
                  createFloorMutation.error instanceof ApiClientError
                    ? createFloorMutation.error.message
                    : 'Floor creation failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={floorForm.handleSubmit((values) => createFloorMutation.mutate(values))}
            >
              <FormField
                id="floor-name"
                label="Floor Name"
                required
                error={floorForm.formState.errors.name?.message}
              >
                <Input
                  id="floor-name"
                  placeholder="Level 1 Data Floor"
                  {...floorForm.register('name')}
                />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="floor-code"
                  label="Floor Code"
                  required
                  error={floorForm.formState.errors.floorCode?.message}
                >
                  <Input id="floor-code" placeholder="FL-01" {...floorForm.register('floorCode')} />
                </FormField>
                <FormField
                  id="floor-level"
                  label="Numeric Floor Level"
                  required
                  hint="Negative for basement (-1), 0 for ground, .5 for mezzanine."
                  error={floorForm.formState.errors.floorLevel?.message}
                >
                  <Input
                    id="floor-level"
                    type="number"
                    step="0.5"
                    {...floorForm.register('floorLevel')}
                  />
                </FormField>
              </div>
              <FormField id="floor-status" label="Operational Status">
                <select
                  id="floor-status"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  {...floorForm.register('status')}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="PLANNING">PLANNING</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </FormField>
              <FormField id="floor-desc" label="Description">
                <Input
                  id="floor-desc"
                  placeholder="Raised floor height or slab notes..."
                  {...floorForm.register('description')}
                />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createFloorMutation.isPending}>
                  {createFloorMutation.isPending ? 'Creating...' : 'Create Floor'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
