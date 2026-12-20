'use client';

import {
  type CreateBuildingFormInput,
  type CreateBuildingRequest,
  CreateBuildingRequestSchema,
  FACILITY_ENTITY_STATUSES,
  type FacilityEntityStatus,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Building2, Plus, Search } from 'lucide-react';
import Link from 'next/link';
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
import { ApiClientError } from '@/lib/api-client';
import { createBuilding, facilityKeys, fetchBuildings, fetchSiteDetail } from '../facilities-api';
import { getEntityStatusBadgeVariant } from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

export function SiteBuildingsView({ siteId }: { siteId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<FacilityEntityStatus | ''>('');
  const [createOpen, setCreateOpen] = React.useState(false);

  const canCreate = hasPermission('buildings:create');

  const siteQuery = useQuery({
    queryKey: facilityKeys.siteDetail(siteId),
    queryFn: ({ signal }) => fetchSiteDetail(siteId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('sites:read')),
  });

  const buildingsQuery = useQuery({
    queryKey: facilityKeys.buildings(siteId, {
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      limit: 50,
    }),
    queryFn: ({ signal }) =>
      fetchBuildings(
        siteId,
        {
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          limit: 50,
        },
        signal,
      ),
    enabled: Boolean(authState?.activeTenantId && hasPermission('buildings:read')),
  });

  const form = useForm<CreateBuildingFormInput, unknown, CreateBuildingRequest>({
    resolver: zodResolver(CreateBuildingRequestSchema),
    defaultValues: { name: '', buildingCode: '', description: '', status: 'ACTIVE' },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateBuildingRequest) => createBuilding(siteId, payload),
    onSuccess: async () => {
      setCreateOpen(false);
      form.reset({ name: '', buildingCode: '', description: '', status: 'ACTIVE' });
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: siteQuery.data?.name ?? 'Site', href: `/sites/${siteId}` },
        { label: 'Buildings' },
      ]}
    >
      <FacilityTenantGate requiredPermission="buildings:read">
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Building2 className="h-6 w-6 text-sky-500" />
                <span>Site Buildings</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Physical structures inside {siteQuery.data?.name ?? 'this site'}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/sites/${siteId}`}>
                  <ArrowLeft className="h-4 w-4" />
                  <span>Site Overview</span>
                </Link>
              </Button>
              {canCreate ? (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" />
                  <span>Add Building</span>
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search buildings"
                placeholder="Search building name or code..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter buildings by status"
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FacilityEntityStatus | '')}
            >
              <option value="">All Statuses</option>
              {FACILITY_ENTITY_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {buildingsQuery.isPending ? (
            <LoadingState label="Loading site buildings..." />
          ) : buildingsQuery.error ? (
            <ErrorState
              title="Unable to load buildings"
              message={
                buildingsQuery.error instanceof ApiClientError
                  ? buildingsQuery.error.message
                  : 'Building query failed.'
              }
              onRetry={() => void buildingsQuery.refetch()}
            />
          ) : buildingsQuery.data.items.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                <p className="font-medium">No buildings recorded</p>
                <p className="text-sm text-muted-foreground">
                  Add a building inside this site before creating floors and data halls.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {buildingsQuery.data.items.map((b) => (
                <Card key={b.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{b.name}</CardTitle>
                        <CardDescription className="font-mono text-xs">
                          {b.buildingCode}
                        </CardDescription>
                      </div>
                      <Badge variant={getEntityStatusBadgeVariant(b.status)}>{b.status}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    {b.description ? (
                      <p className="text-xs text-muted-foreground">{b.description}</p>
                    ) : null}
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-muted-foreground">
                        {b.floorCount} floors • {b.roomCount} rooms
                      </span>
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/sites/${siteId}/buildings/${b.id}`}>Open Building</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Building</DialogTitle>
              <DialogDescription>
                Register a new building record scoped to {siteQuery.data?.name ?? 'this site'}.
              </DialogDescription>
            </DialogHeader>

            {createMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to add building"
                description={
                  createMutation.error instanceof ApiClientError
                    ? createMutation.error.message
                    : 'Building creation failed.'
                }
              />
            ) : null}

            <form
              className="mt-2 space-y-4"
              onSubmit={form.handleSubmit((values) => createMutation.mutate(values))}
            >
              <FormField
                id="bldg-name"
                label="Building Name"
                required
                error={form.formState.errors.name?.message}
              >
                <Input id="bldg-name" placeholder="Campus Building A" {...form.register('name')} />
              </FormField>

              <FormField
                id="bldg-code"
                label="Building Code"
                required
                error={form.formState.errors.buildingCode?.message}
              >
                <Input id="bldg-code" placeholder="BLDG-A" {...form.register('buildingCode')} />
              </FormField>

              <FormField id="bldg-status" label="Operational Status">
                <select
                  id="bldg-status"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                  {...form.register('status')}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="PLANNING">PLANNING</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </FormField>

              <FormField id="bldg-desc" label="Description">
                <Input
                  id="bldg-desc"
                  placeholder="Optional structural notes..."
                  {...form.register('description')}
                />
              </FormField>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creating...' : 'Create Building'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
