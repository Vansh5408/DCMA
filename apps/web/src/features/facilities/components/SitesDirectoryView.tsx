'use client';

import {
  FACILITY_ENTITY_STATUSES,
  ROOM_TYPES,
  ROOM_TYPE_LABELS,
  SITE_SORT_FIELDS,
  SITE_STATUSES,
  SITE_TYPES,
  SITE_TYPE_LABELS,
  type SiteSortField,
} from '@dcam/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownUp,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  Search,
  Server,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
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
import { facilityKeys, fetchSites } from '../facilities-api';
import { formatFacilityTimestamp, getSiteStatusBadgeVariant } from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

export function SitesDirectoryView() {
  const { authState, hasPermission } = useOptionalAuth();

  const [search, setSearch] = React.useState('');
  const [country, setCountry] = React.useState('');
  const [city, setCity] = React.useState('');
  const [siteType, setSiteType] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [roomType, setRoomType] = React.useState('');
  const [operationalStatus, setOperationalStatus] = React.useState('');
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<SiteSortField>('name');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('asc');
  const [page, setPage] = React.useState(1);

  const canCreate = hasPermission('sites:create');
  const canRead = hasPermission('sites:read');

  const queryParams = React.useMemo(
    () => ({
      search: search.trim() || undefined,
      country: country.trim() || undefined,
      city: city.trim() || undefined,
      siteType: siteType ? (siteType as (typeof SITE_TYPES)[number]) : undefined,
      status: status ? (status as (typeof SITE_STATUSES)[number]) : undefined,
      roomType: roomType ? (roomType as (typeof ROOM_TYPES)[number]) : undefined,
      operationalStatus: operationalStatus
        ? (operationalStatus as (typeof FACILITY_ENTITY_STATUSES)[number])
        : undefined,
      includeArchived,
      sortBy,
      sortOrder,
      page,
      limit: 15,
    }),
    [
      search,
      country,
      city,
      siteType,
      status,
      roomType,
      operationalStatus,
      includeArchived,
      sortBy,
      sortOrder,
      page,
    ],
  );

  const sitesQuery = useQuery({
    queryKey: facilityKeys.sites(queryParams),
    queryFn: ({ signal }) => fetchSites(queryParams, signal),
    enabled: Boolean(authState?.activeTenantId && canRead),
  });

  const activeOrg = authState?.memberships.find((m) => m.tenantId === authState.activeTenantId);

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Data Center Sites' }]}
    >
      <FacilityTenantGate requiredPermission="sites:read">
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Server className="h-6 w-6 text-sky-500" />
                <span>Data Center Sites &amp; Facilities</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Physical facility inventory and hierarchical locations for{' '}
                <span className="font-medium text-foreground">
                  {activeOrg?.tenantName ?? 'Active Organization'}
                </span>
                .
              </p>
            </div>

            {canCreate ? (
              <Button asChild size="sm">
                <Link href="/sites/new">
                  <Plus className="h-4 w-4" />
                  <span>Create Data Center Site</span>
                </Link>
              </Button>
            ) : null}
          </div>

          {sitesQuery.data?.restrictedSiteIds ? (
            <NotificationBanner
              tone="info"
              title="Site-scoped access policy active"
              description={`Your organization membership is scoped to ${sitesQuery.data.restrictedSiteIds.length} authorized site(s). Unassigned sites are hidden by backend security controls.`}
            />
          ) : null}

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Facility Search &amp; Filters</CardTitle>
              <CardDescription>
                Filter sites by name, code, geography, site type, room specialization, or
                operational status
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Search sites"
                  placeholder="Search site name or code..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <Input
                aria-label="Filter by country"
                placeholder="Country..."
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setPage(1);
                }}
              />

              <Input
                aria-label="Filter by city"
                placeholder="City..."
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setPage(1);
                }}
              />

              <select
                aria-label="Filter by site type"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={siteType}
                onChange={(e) => {
                  setSiteType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Site Types</option>
                {SITE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {SITE_TYPE_LABELS[st]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by site status"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Site Statuses</option>
                {SITE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by containing room type"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={roomType}
                onChange={(e) => {
                  setRoomType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Any Room Type</option>
                {ROOM_TYPES.map((rt) => (
                  <option key={rt} value={rt}>
                    {ROOM_TYPE_LABELS[rt]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by room operational status"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={operationalStatus}
                onChange={(e) => {
                  setOperationalStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Any Room Status</option>
                {FACILITY_ENTITY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <select
                  aria-label="Sort sites"
                  className="flex h-9 flex-1 rounded-md border border-input bg-background px-3 py-1 text-sm"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as SiteSortField);
                    setPage(1);
                  }}
                >
                  {SITE_SORT_FIELDS.map((field) => (
                    <option key={field} value={field}>
                      Sort: {field}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Toggle site sort order"
                  onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                >
                  <ArrowDownUp className="h-4 w-4" />
                </Button>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => {
                    setIncludeArchived(e.target.checked);
                    setPage(1);
                  }}
                />
                <span>Include archived data center sites in historical listing</span>
              </label>
            </CardContent>
          </Card>

          {sitesQuery.isPending ? (
            <LoadingState label="Loading authorized data center sites..." />
          ) : sitesQuery.error ? (
            <ErrorState
              title="Unable to load data center sites"
              message={
                sitesQuery.error instanceof ApiClientError
                  ? sitesQuery.error.message
                  : 'Site directory request failed.'
              }
              onRetry={() => void sitesQuery.refetch()}
            />
          ) : sitesQuery.data.items.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <Building2 className="h-8 w-8 text-muted-foreground" />
                <div>
                  <p className="font-medium">No data center sites found</p>
                  <p className="text-sm text-muted-foreground">
                    Create your first physical site record to build out buildings, floors, rooms,
                    and cabinet rows.
                  </p>
                </div>
                {canCreate ? (
                  <Button asChild size="sm">
                    <Link href="/sites/new">
                      <Plus className="h-4 w-4" />
                      <span>Create Data Center Site</span>
                    </Link>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Site Name</TableHead>
                        <TableHead>Code</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Buildings</TableHead>
                        <TableHead>Last Updated</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sitesQuery.data.items.map((site) => (
                        <TableRow key={site.id}>
                          <TableCell>
                            <Link
                              href={`/sites/${site.id}`}
                              className="font-medium hover:text-sky-500 hover:underline"
                            >
                              {site.name}
                            </Link>
                            <p className="font-mono text-xs text-muted-foreground">{site.slug}</p>
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold">
                            {site.siteCode}
                          </TableCell>
                          <TableCell className="text-xs">
                            {SITE_TYPE_LABELS[site.siteType]}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 shrink-0" />
                              {site.city}, {site.country}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant={getSiteStatusBadgeVariant(site.status)}>
                              {site.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {site.buildingCount} bldgs ({site.floorCount} flr • {site.roomCount} rm)
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatFacilityTimestamp(site.updatedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/sites/${site.id}`}>Open Site</Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="divide-y divide-border md:hidden">
                  {sitesQuery.data.items.map((site) => (
                    <div key={site.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/sites/${site.id}`}
                            className="text-sm font-medium hover:underline"
                          >
                            {site.name}
                          </Link>
                          <p className="font-mono text-xs text-muted-foreground">
                            {site.siteCode} • {site.city}, {site.country}
                          </p>
                        </div>
                        <Badge variant={getSiteStatusBadgeVariant(site.status)}>
                          {site.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {SITE_TYPE_LABELS[site.siteType]} • {site.buildingCount} buildings
                      </p>
                      <Button asChild variant="outline" size="sm" className="w-full">
                        <Link href={`/sites/${site.id}`}>Open Facility Hierarchy</Link>
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  <span>
                    Page {sitesQuery.data.page} • {sitesQuery.data.total} sites
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>Previous</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!sitesQuery.data.hasMore}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </FacilityTenantGate>
    </AppShell>
  );
}
