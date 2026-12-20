'use client';

import {
  type CreateFloorPlanFormInput,
  type CreateFloorPlanRequest,
  CreateFloorPlanRequestSchema,
  FLOOR_PLAN_MEASUREMENT_UNITS,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Map, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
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
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { FacilityTenantGate } from '@/features/facilities/components/FacilityTenantGate';
import {
  facilityKeys,
  fetchBuildings,
  fetchFloors,
  fetchSites,
} from '@/features/facilities/facilities-api';
import { formatFloorLevelLabel } from '@/features/facilities/facilities-ui.helpers';
import { ApiClientError } from '@/lib/api-client';
import {
  createFloorPlan,
  deleteFloorPlan,
  fetchFloorPlans,
  floorPlanKeys,
} from '../floor-plans-api';

export function FloorPlansDirectoryView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const tenantId = authState?.activeTenantId ?? null;

  const [siteId, setSiteId] = React.useState('');
  const [buildingId, setBuildingId] = React.useState('');
  const [floorId, setFloorId] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [banner, setBanner] = React.useState<string | null>(null);

  const canCreate = hasPermission('floor_plans:create');
  const canDelete = hasPermission('floor_plans:delete');

  const sitesQuery = useQuery({
    queryKey: facilityKeys.sites({ limit: 50 }),
    queryFn: ({ signal }) => fetchSites({ limit: 50 }, signal),
    enabled: Boolean(tenantId && hasPermission('sites:read')),
  });

  const effectiveSiteId = React.useMemo(() => {
    const items = sitesQuery.data?.items ?? [];
    if (items.length === 0) return '';
    return siteId && items.some((s) => s.id === siteId) ? siteId : items[0]!.id;
  }, [siteId, sitesQuery.data]);

  const buildingsQuery = useQuery({
    queryKey: facilityKeys.buildings(effectiveSiteId, { limit: 50 }),
    queryFn: ({ signal }) => fetchBuildings(effectiveSiteId, { limit: 50 }, signal),
    enabled: Boolean(tenantId && effectiveSiteId && hasPermission('buildings:read')),
  });

  const effectiveBuildingId = React.useMemo(() => {
    const items = buildingsQuery.data?.items ?? [];
    if (items.length === 0) return '';
    return buildingId && items.some((b) => b.id === buildingId) ? buildingId : items[0]!.id;
  }, [buildingId, buildingsQuery.data]);

  const floorsQuery = useQuery({
    queryKey: facilityKeys.floors(effectiveBuildingId, { limit: 50 }),
    queryFn: ({ signal }) => fetchFloors(effectiveBuildingId, { limit: 50 }, signal),
    enabled: Boolean(tenantId && effectiveBuildingId && hasPermission('floors:read')),
  });

  const effectiveFloorId = React.useMemo(() => {
    const items = floorsQuery.data?.items ?? [];
    if (items.length === 0) return '';
    return floorId && items.some((f) => f.id === floorId) ? floorId : items[0]!.id;
  }, [floorId, floorsQuery.data]);

  const plansQuery = useQuery({
    queryKey: floorPlanKeys.byFloor(tenantId, effectiveFloorId, {
      search: search.trim() || undefined,
      limit: 50,
    }),
    queryFn: ({ signal }) =>
      fetchFloorPlans(
        effectiveFloorId,
        {
          search: search.trim() || undefined,
          limit: 50,
        },
        signal,
      ),
    enabled: Boolean(tenantId && effectiveFloorId && hasPermission('floor_plans:read')),
  });

  const createForm = useForm<CreateFloorPlanFormInput, unknown, CreateFloorPlanRequest>({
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

  const createMutation = useMutation({
    mutationFn: (payload: CreateFloorPlanRequest) => createFloorPlan(effectiveFloorId, payload),
    onSuccess: async (created) => {
      setCreateOpen(false);
      createForm.reset();
      await queryClient.invalidateQueries({ queryKey: floorPlanKeys.all });
      router.push(`/floor-plans/${created.id}`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (planId: string) => deleteFloorPlan(planId),
    onSuccess: async (deleted) => {
      setBanner(`Deleted unpublished draft floor plan "${deleted.name}".`);
      await queryClient.invalidateQueries({ queryKey: floorPlanKeys.all });
    },
  });

  return (
    <AppShell appName="DCAM" breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Floor Plans' }]}>
      <FacilityTenantGate requiredPermission="floor_plans:read">
        <div className="space-y-6">
          {banner ? <NotificationBanner tone="success" title={banner} /> : null}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Map className="h-6 w-6 text-sky-500" />
                <span>Interactive Floor Plans</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Select a data center site, building, and floor to open, design, publish, or export
                2D physical facility layouts.
              </p>
            </div>
            {canCreate && effectiveFloorId ? (
              <Button
                type="button"
                onClick={() => {
                  createMutation.reset();
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                <span>Create Floor Plan</span>
              </Button>
            ) : null}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="h-4 w-4 text-sky-500" />
                <span>Facility Hierarchy Selector</span>
              </CardTitle>
              <CardDescription>
                Floor plans attach directly to existing physical floors and link to real rooms and
                rows.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="fp-site-sel">
                  Site
                </label>
                <select
                  id="fp-site-sel"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  value={effectiveSiteId}
                  onChange={(e) => {
                    setSiteId(e.target.value);
                    setBuildingId('');
                    setFloorId('');
                  }}
                >
                  <option value="">Select Site...</option>
                  {sitesQuery.data?.items.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.siteCode} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="fp-bldg-sel">
                  Building
                </label>
                <select
                  id="fp-bldg-sel"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  value={effectiveBuildingId}
                  disabled={!effectiveSiteId}
                  onChange={(e) => {
                    setBuildingId(e.target.value);
                    setFloorId('');
                  }}
                >
                  <option value="">Select Building...</option>
                  {buildingsQuery.data?.items.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.buildingCode} — {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="fp-floor-sel">
                  Floor
                </label>
                <select
                  id="fp-floor-sel"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  value={effectiveFloorId}
                  disabled={!effectiveBuildingId}
                  onChange={(e) => setFloorId(e.target.value)}
                >
                  <option value="">Select Floor...</option>
                  {floorsQuery.data?.items.map((f) => (
                    <option key={f.id} value={f.id}>
                      {formatFloorLevelLabel(f.floorLevel)} · {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="fp-search">
                  Search Plans
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="fp-search"
                    className="pl-9"
                    placeholder="Filter by plan name..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {!effectiveFloorId ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                {sitesQuery.isPending
                  ? 'Loading sites...'
                  : 'Select a Site, Building, and Floor above (or register them under Sites & Facilities) to view floor plans.'}
              </CardContent>
            </Card>
          ) : plansQuery.isPending ? (
            <LoadingState label="Loading floor plans..." />
          ) : plansQuery.error ? (
            <ErrorState
              title="Failed to load floor plans"
              message={
                plansQuery.error instanceof ApiClientError
                  ? plansQuery.error.message
                  : 'Unable to retrieve floor plans.'
              }
              onRetry={() => void plansQuery.refetch()}
            />
          ) : (plansQuery.data?.items.length ?? 0) === 0 ? (
            <Card>
              <CardContent className="space-y-3 p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  No floor plans exist on this floor yet.
                </p>
                {canCreate ? (
                  <Button type="button" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" />
                    <span>Create First Floor Plan</span>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {plansQuery.data?.items.map((plan) => (
                <Card key={plan.id} className="flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base">{plan.name}</CardTitle>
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
                    <CardDescription>
                      {plan.widthMeters}m × {plan.heightMeters}m · {plan.versionCount} version(s) ·
                      Latest v{plan.latestVersionNumber}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-2">
                    <Button asChild size="sm">
                      <Link href={`/floor-plans/${plan.id}`}>Open Editor</Link>
                    </Button>
                    {canDelete && plan.publishedVersionId === null && plan.versionCount <= 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(plan.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Floor Plan</DialogTitle>
              <DialogDescription>
                Initialize a 2D spatial layout with canonical dimensions in meters.
              </DialogDescription>
            </DialogHeader>
            {createMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to create floor plan"
                description={
                  createMutation.error instanceof ApiClientError
                    ? createMutation.error.message
                    : 'Creation failed.'
                }
              />
            ) : null}
            <form
              className="mt-2 space-y-4"
              onSubmit={createForm.handleSubmit((vals) => createMutation.mutate(vals))}
            >
              <FormField
                id="create-fp-name"
                label="Floor Plan Name"
                required
                error={createForm.formState.errors.name?.message}
              >
                <Input
                  id="create-fp-name"
                  placeholder="Ground Concourse Master Layout"
                  {...createForm.register('name')}
                />
              </FormField>

              <div className="grid grid-cols-3 gap-2">
                <FormField
                  id="create-fp-width"
                  label="Width (m)"
                  required
                  error={createForm.formState.errors.widthMeters?.message}
                >
                  <Input
                    id="create-fp-width"
                    type="number"
                    step="0.5"
                    {...createForm.register('widthMeters')}
                  />
                </FormField>
                <FormField
                  id="create-fp-height"
                  label="Height (m)"
                  required
                  error={createForm.formState.errors.heightMeters?.message}
                >
                  <Input
                    id="create-fp-height"
                    type="number"
                    step="0.5"
                    {...createForm.register('heightMeters')}
                  />
                </FormField>
                <FormField
                  id="create-fp-grid"
                  label="Grid (m)"
                  error={createForm.formState.errors.gridSizeMeters?.message}
                >
                  <Input
                    id="create-fp-grid"
                    type="number"
                    step="0.05"
                    {...createForm.register('gridSizeMeters')}
                  />
                </FormField>
              </div>

              <FormField id="create-fp-unit" label="Display Measurement Unit">
                <select
                  id="create-fp-unit"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  {...createForm.register('measurementUnit')}
                >
                  {FLOOR_PLAN_MEASUREMENT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u === 'METERS' ? 'Meters (m)' : 'Feet (ft)'}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField
                id="create-fp-desc"
                label="Description"
                error={createForm.formState.errors.description?.message}
              >
                <Input
                  id="create-fp-desc"
                  placeholder="Initial buildout plan..."
                  {...createForm.register('description')}
                />
              </FormField>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creating...' : 'Create & Open Editor'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
