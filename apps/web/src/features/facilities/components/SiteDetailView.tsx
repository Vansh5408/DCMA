'use client';

import {
  SITE_TYPE_LABELS,
  type SiteHierarchyPayload,
  type SiteStatus,
  type UpdateSiteStatusRequest,
  UpdateSiteStatusRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronRight,
  Edit,
  Layers,
  Lock,
  MapPin,
  Phone,
  Plus,
  Server,
  Settings,
} from 'lucide-react';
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
import {
  facilityKeys,
  fetchSiteAuditHistory,
  fetchSiteDetail,
  fetchSiteHierarchy,
  updateSiteStatus,
} from '../facilities-api';
import {
  formatFacilityTimestamp,
  formatFloorLevelLabel,
  getEntityStatusBadgeVariant,
  getSiteStatusBadgeVariant,
} from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

type SiteTab = 'overview' | 'buildings' | 'technical' | 'contacts' | 'settings' | 'activity';

function ExpandableHierarchyTree({
  hierarchy,
  siteId,
}: {
  hierarchy: SiteHierarchyPayload;
  siteId: string;
}) {
  const [expandedNodes, setExpandedNodes] = React.useState<Record<string, boolean>>({});
  const toggle = (id: string) => setExpandedNodes((prev) => ({ ...prev, [id]: !prev[id] }));

  if (hierarchy.buildings.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No buildings provisioned in this site yet. Add a building to define floors, rooms, and
        cabinet rows.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      {hierarchy.buildings.map((b) => {
        const bOpen = expandedNodes[`b:${b.id}`] ?? true;
        return (
          <div key={b.id} className="rounded-md border border-border bg-card/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                className="flex items-center gap-1.5 text-left text-sm font-medium"
                onClick={() => toggle(`b:${b.id}`)}
              >
                {bOpen ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
                <Building2 className="h-4 w-4 text-sky-500" />
                <span>{b.name}</span>
                <span className="font-mono text-xs text-muted-foreground">({b.buildingCode})</span>
              </button>
              <div className="flex items-center gap-2">
                <Badge variant={getEntityStatusBadgeVariant(b.status)}>{b.status}</Badge>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/sites/${siteId}/buildings/${b.id}`}>Open Building</Link>
                </Button>
              </div>
            </div>

            {bOpen && b.floors.length > 0 ? (
              <div className="mt-2.5 space-y-2 border-l border-border pl-4">
                {b.floors.map((fl) => {
                  const flOpen = expandedNodes[`f:${fl.id}`] ?? true;
                  return (
                    <div key={fl.id} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          className="flex items-center gap-1.5 font-medium"
                          onClick={() => toggle(`f:${fl.id}`)}
                        >
                          {flOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          <Layers className="h-3.5 w-3.5 text-emerald-500" />
                          <span>
                            {fl.name} • {formatFloorLevelLabel(fl.floorLevel)}
                          </span>
                        </button>
                        <Link
                          href={`/sites/${siteId}/buildings/${b.id}/floors/${fl.id}`}
                          className="text-sky-500 hover:underline"
                        >
                          Manage Rooms ({fl.roomCount})
                        </Link>
                      </div>

                      {flOpen && fl.rooms.length > 0 ? (
                        <div className="space-y-1 border-l border-border pl-4">
                          {fl.rooms.map((rm) => (
                            <div
                              key={rm.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/30 px-2.5 py-1.5 text-xs"
                            >
                              <div>
                                <Link
                                  href={`/sites/${siteId}/rooms/${rm.id}`}
                                  className="font-medium hover:text-sky-500 hover:underline"
                                >
                                  {rm.name} ({rm.roomCode})
                                </Link>
                                <span className="ml-2 text-muted-foreground">
                                  {rm.rows.length} rows
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {rm.rows.map((rw) => (
                                  <Badge
                                    key={rw.id}
                                    variant="outline"
                                    className="font-mono text-[10px]"
                                  >
                                    {rw.rowCode}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function SiteDetailView({ siteId }: { siteId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const [activeTab, setActiveTab] = React.useState<SiteTab>('overview');
  const [statusModalTarget, setStatusModalTarget] = React.useState<SiteStatus | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);

  const canUpdate = hasPermission('sites:update');
  const canCreateBuilding = hasPermission('buildings:create');
  const canSuspend = hasPermission('sites:suspend') || hasPermission('sites:manage');
  const canArchive = hasPermission('sites:archive') || hasPermission('sites:delete');
  const canReadAudit = hasPermission('audit:read');

  const detailQuery = useQuery({
    queryKey: facilityKeys.siteDetail(siteId),
    queryFn: ({ signal }) => fetchSiteDetail(siteId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('sites:read')),
  });

  const hierarchyQuery = useQuery({
    queryKey: facilityKeys.siteHierarchy(siteId, false),
    queryFn: ({ signal }) => fetchSiteHierarchy(siteId, false, signal),
    enabled:
      Boolean(authState?.activeTenantId && hasPermission('sites:read')) &&
      (activeTab === 'overview' || activeTab === 'buildings'),
  });

  const auditQuery = useQuery({
    queryKey: facilityKeys.siteAudit(siteId, { page: 1, limit: 25 }),
    queryFn: ({ signal }) => fetchSiteAuditHistory(siteId, { page: 1, limit: 25 }, signal),
    enabled: Boolean(authState?.activeTenantId && canReadAudit && activeTab === 'activity'),
  });

  const statusForm = useForm<UpdateSiteStatusRequest>({
    resolver: zodResolver(UpdateSiteStatusRequestSchema),
    defaultValues: { status: 'ACTIVE', reason: '' },
  });

  const statusMutation = useMutation({
    mutationFn: (payload: UpdateSiteStatusRequest) => updateSiteStatus(siteId, payload),
    onSuccess: async (updated) => {
      setStatusModalTarget(null);
      statusForm.reset({ status: 'ACTIVE', reason: '' });
      setStatusMessage(`Site status transitioned cleanly to ${updated.status}.`);
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
    },
  });

  const site = detailQuery.data;

  const canSelectNextStatus = (next: SiteStatus): boolean => {
    if (!canUpdate) return false;
    if (next === 'SUSPENDED' || site?.status === 'SUSPENDED') return canSuspend;
    if (next === 'DECOMMISSIONED' || next === 'ARCHIVED') return canArchive;
    return true;
  };

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: site?.name ?? 'Site Detail' },
      ]}
    >
      <FacilityTenantGate requiredPermission="sites:read">
        {detailQuery.isPending ? (
          <LoadingState label="Loading site details and facility summary..." />
        ) : detailQuery.error || !site ? (
          <ErrorState
            title="Unable to inspect data center site"
            message={
              detailQuery.error instanceof ApiClientError
                ? detailQuery.error.message
                : 'Site record was not found or access was denied.'
            }
            onRetry={() => void detailQuery.refetch()}
          />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                    <Server className="h-6 w-6 text-sky-500" />
                    <span>{site.name}</span>
                  </h1>
                  <Badge variant={getSiteStatusBadgeVariant(site.status)}>{site.status}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-mono">{site.siteCode}</span> •{' '}
                  {SITE_TYPE_LABELS[site.siteType]} • {site.city}, {site.country}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {canUpdate && site.status !== 'ARCHIVED' ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/sites/${site.id}/edit`}>
                      <Edit className="h-4 w-4" />
                      <span>Edit Site</span>
                    </Link>
                  </Button>
                ) : null}
                <Button asChild size="sm">
                  <Link href={`/sites/${site.id}/buildings`}>
                    <Building2 className="h-4 w-4" />
                    <span>Buildings ({site.buildingCount})</span>
                  </Link>
                </Button>
              </div>
            </div>

            {statusMessage ? <NotificationBanner tone="success" title={statusMessage} /> : null}

            <div className="flex flex-wrap gap-2 border-b border-border pb-2">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'buildings', label: 'Buildings' },
                  { id: 'technical', label: 'Facility Information' },
                  { id: 'contacts', label: 'Contacts' },
                  { id: 'settings', label: 'Settings & Lifecycle' },
                  { id: 'activity', label: 'Activity' },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={activeTab === tab.id ? 'default' : 'ghost'}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            {activeTab === 'overview' ? (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Buildings</CardDescription>
                      <CardTitle className="text-xl">{site.buildingCount}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Floors</CardDescription>
                      <CardTitle className="text-xl">{site.floorCount}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Rooms &amp; Data Halls</CardDescription>
                      <CardTitle className="text-xl">{site.roomCount}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Cabinet Rows</CardDescription>
                      <CardTitle className="text-xl">{site.rowCount}</CardTitle>
                    </CardHeader>
                  </Card>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <MapPin className="h-4 w-4 text-sky-500" />
                        <span>Location &amp; Coordinates</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <p>
                        {[
                          site.addressLine1,
                          site.addressLine2,
                          site.city,
                          site.state,
                          site.postalCode,
                          site.country,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        Coordinates:{' '}
                        {site.latitude && site.longitude
                          ? `${site.latitude}, ${site.longitude}`
                          : 'Not recorded'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Effective Timezone:{' '}
                        <span className="font-mono">{site.effectiveTimezone}</span>
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Facility Hierarchy Snapshot</CardTitle>
                      <CardDescription>
                        Site → Building → Floor → Room → Row drill-down
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {hierarchyQuery.isPending ? (
                        <p className="text-xs text-muted-foreground">Loading hierarchy...</p>
                      ) : hierarchyQuery.data ? (
                        <ExpandableHierarchyTree hierarchy={hierarchyQuery.data} siteId={site.id} />
                      ) : null}
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : null}

            {activeTab === 'buildings' ? (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Facility Hierarchy &amp; Buildings</CardTitle>
                    <CardDescription>
                      Navigate buildings, floors, rooms, and rows inside {site.name}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    {canCreateBuilding ? (
                      <Button asChild size="sm">
                        <Link href={`/sites/${site.id}/buildings`}>
                          <Plus className="h-4 w-4" />
                          <span>Manage Buildings</span>
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  {hierarchyQuery.isPending ? (
                    <LoadingState label="Loading site buildings and rooms..." />
                  ) : hierarchyQuery.data ? (
                    <ExpandableHierarchyTree hierarchy={hierarchyQuery.data} siteId={site.id} />
                  ) : null}
                </CardContent>
              </Card>
            ) : null}

            {activeTab === 'technical' ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Configured Facility Design Specifications
                  </CardTitle>
                  <CardDescription>
                    Configured engineering capacity values (static site specifications, not live
                    telemetry sensors)
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Total Facility Area</p>
                    <p className="font-mono">
                      {site.totalAreaSqm ? `${site.totalAreaSqm} m²` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Usable Technical Floor Area</p>
                    <p className="font-mono">
                      {site.usableAreaSqm ? `${site.usableAreaSqm} m²` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Configured Power</p>
                    <p className="font-mono">
                      {site.totalPowerCapacityKw ? `${site.totalPowerCapacityKw} kW` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Available Configured Power</p>
                    <p className="font-mono">
                      {site.availablePowerCapacityKw ? `${site.availablePowerCapacityKw} kW` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Cooling Capacity</p>
                    <p className="font-mono">
                      {site.coolingCapacityKw ? `${site.coolingCapacityKw} kW` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Floor Weight Load Rating</p>
                    <p className="font-mono">
                      {site.floorLoadCapacityKgPerSqm
                        ? `${site.floorLoadCapacityKgPerSqm} kg/m²`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Operational Hours</p>
                    <p>{site.operationalHours ?? 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Documentation Reference</p>
                    <p className="font-mono text-xs">{site.documentationReference ?? 'None'}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">Internal Notes</p>
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                      {site.internalNotes ?? 'No internal operational notes recorded.'}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {activeTab === 'contacts' ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Phone className="h-4 w-4 text-sky-500" />
                    <span>Primary &amp; Emergency Facility Contacts</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!site.contactsVisible ? (
                    <NotificationBanner
                      tone="warning"
                      title="Contact details restricted"
                      description="Your active role does not hold sites:contacts:read permission. Sensitive contact names, emails, and phone numbers are redacted by the backend."
                    />
                  ) : (
                    <div className="grid gap-4 text-sm sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-muted-foreground">Primary Contact</p>
                        <p className="font-medium">{site.primaryContactName ?? 'Not configured'}</p>
                        <p className="text-xs text-muted-foreground">
                          {site.primaryContactEmail ?? '—'} • {site.primaryContactPhone ?? '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">24x7 Emergency Escalation</p>
                        <p className="font-medium">
                          {site.emergencyContactName ?? 'Not configured'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {site.emergencyContactPhone ?? '—'}
                        </p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {activeTab === 'settings' ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Settings className="h-4 w-4 text-sky-500" />
                    <span>Site Configuration &amp; Lifecycle Transitions</span>
                  </CardTitle>
                  <CardDescription>
                    Archiving or decommissioning preserves all historical buildings, floors, rooms,
                    rows, and audit trails.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Effective Timezone</p>
                      <p className="font-mono">{site.effectiveTimezone}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Effective Locale</p>
                      <p className="font-mono">{site.effectiveLocale}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Created At</p>
                      <p>{formatFacilityTimestamp(site.createdAt)}</p>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-border pt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Allowed Lifecycle Transitions
                    </p>
                    {site.allowedNextStatuses.length === 0 ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Site is permanently ARCHIVED and immutable.</span>
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {site.allowedNextStatuses.map((next) => (
                          <Button
                            key={next}
                            type="button"
                            size="sm"
                            variant={
                              next === 'SUSPENDED' ||
                              next === 'DECOMMISSIONED' ||
                              next === 'ARCHIVED'
                                ? 'destructive'
                                : 'outline'
                            }
                            disabled={!canSelectNextStatus(next)}
                            onClick={() => {
                              statusMutation.reset();
                              statusForm.reset({ status: next, reason: '' });
                              setStatusModalTarget(next);
                            }}
                          >
                            Transition to {next}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {activeTab === 'activity' ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Activity className="h-4 w-4 text-sky-500" />
                    <span>Facility Audit Trail</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!canReadAudit ? (
                    <p className="text-sm text-muted-foreground">
                      Hold <code className="font-mono text-xs">audit:read</code> permission to view
                      site audit history.
                    </p>
                  ) : auditQuery.isPending ? (
                    <LoadingState label="Loading site audit trail..." />
                  ) : !auditQuery.data || auditQuery.data.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No facility audit events logged.
                    </p>
                  ) : (
                    <div className="divide-y divide-border">
                      {auditQuery.data.items.map((evt) => (
                        <div
                          key={evt.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold">{evt.eventCategory}</span>{' '}
                            <Badge variant="outline" className="text-[10px]">
                              {evt.reasonCode}
                            </Badge>
                            <p className="text-muted-foreground">
                              Actor: {evt.actorDisplayName ?? 'System'} • Resource: {evt.resource}
                            </p>
                          </div>
                          <span className="text-muted-foreground">
                            {formatFacilityTimestamp(evt.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        )}

        <Dialog
          open={statusModalTarget !== null}
          onOpenChange={(open) => {
            if (!open) setStatusModalTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Site Lifecycle Transition</DialogTitle>
              <DialogDescription>
                Transition site status to <strong className="font-mono">{statusModalTarget}</strong>
                . Provide an audit justification.
              </DialogDescription>
            </DialogHeader>

            {statusMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Lifecycle transition rejected"
                description={
                  statusMutation.error instanceof ApiClientError
                    ? statusMutation.error.message
                    : 'Status change failed.'
                }
              />
            ) : null}

            <form
              className="mt-3 space-y-4"
              onSubmit={statusForm.handleSubmit((values) => statusMutation.mutate(values))}
            >
              <FormField
                id="site-status-reason"
                label="Audit Reason"
                required
                error={statusForm.formState.errors.reason?.message}
              >
                <Input
                  id="site-status-reason"
                  placeholder="Scheduled maintenance window, decommissioning, etc..."
                  {...statusForm.register('reason')}
                />
              </FormField>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setStatusModalTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={statusMutation.isPending}>
                  {statusMutation.isPending ? 'Updating...' : 'Confirm Transition'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
