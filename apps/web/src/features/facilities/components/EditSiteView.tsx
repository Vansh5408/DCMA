'use client';

import {
  SITE_TYPES,
  SITE_TYPE_LABELS,
  type SiteDetail,
  type UpdateSiteRequest,
  UpdateSiteRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { ApiClientError } from '@/lib/api-client';
import { facilityKeys, fetchSiteDetail, updateSite } from '../facilities-api';
import { FacilityTenantGate } from './FacilityTenantGate';

function EditSiteFormInner({ site }: { site: SiteDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const form = useForm<z.input<typeof UpdateSiteRequestSchema>, unknown, UpdateSiteRequest>({
    resolver: zodResolver(UpdateSiteRequestSchema),
    defaultValues: {
      name: site.name,
      siteCode: site.siteCode,
      slug: site.slug,
      siteType: site.siteType,
      description: site.description ?? '',
      country: site.country,
      state: site.state ?? '',
      city: site.city,
      postalCode: site.postalCode ?? '',
      addressLine1: site.addressLine1,
      addressLine2: site.addressLine2 ?? '',
      latitude: site.latitude ?? '',
      longitude: site.longitude ?? '',
      ...(site.contactsVisible
        ? {
            primaryContactName: site.primaryContactName ?? '',
            primaryContactEmail: site.primaryContactEmail ?? '',
            primaryContactPhone: site.primaryContactPhone ?? '',
            emergencyContactName: site.emergencyContactName ?? '',
            emergencyContactPhone: site.emergencyContactPhone ?? '',
          }
        : {}),
      totalAreaSqm: site.totalAreaSqm ?? '',
      usableAreaSqm: site.usableAreaSqm ?? '',
      totalPowerCapacityKw: site.totalPowerCapacityKw ?? '',
      availablePowerCapacityKw: site.availablePowerCapacityKw ?? '',
      coolingCapacityKw: site.coolingCapacityKw ?? '',
      floorLoadCapacityKgPerSqm: site.floorLoadCapacityKgPerSqm ?? '',
      timezone: site.timezone ?? '',
      locale: site.locale ?? '',
      operationalHours: site.operationalHours ?? '',
      documentationReference: site.documentationReference ?? '',
      internalNotes: site.internalNotes ?? '',
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateSiteRequest) => updateSite(site.id, payload),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
      router.push(`/sites/${updated.id}`);
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Edit Site: {site.name}</h1>
          <p className="font-mono text-xs text-muted-foreground">{site.siteCode}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/sites/${site.id}`}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Site Overview</span>
          </Link>
        </Button>
      </div>

      {updateMutation.error ? (
        <NotificationBanner
          tone="error"
          title="Unable to update site"
          description={
            updateMutation.error instanceof ApiClientError
              ? updateMutation.error.message
              : 'Site update failed.'
          }
        />
      ) : null}

      <form
        className="space-y-6"
        onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Identity &amp; Address</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="edit-site-name"
              label="Site Name"
              required
              error={form.formState.errors.name?.message}
            >
              <Input id="edit-site-name" {...form.register('name')} />
            </FormField>
            <FormField
              id="edit-site-code"
              label="Site Code"
              required
              error={form.formState.errors.siteCode?.message}
            >
              <Input id="edit-site-code" {...form.register('siteCode')} />
            </FormField>
            <FormField
              id="edit-site-slug"
              label="URL Slug"
              required
              error={form.formState.errors.slug?.message}
            >
              <Input id="edit-site-slug" {...form.register('slug')} />
            </FormField>
            <FormField id="edit-site-type" label="Site Type" required>
              <select
                id="edit-site-type"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                {...form.register('siteType')}
              >
                {SITE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {SITE_TYPE_LABELS[st]}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              id="edit-site-country"
              label="Country"
              required
              error={form.formState.errors.country?.message}
            >
              <Input id="edit-site-country" {...form.register('country')} />
            </FormField>
            <FormField
              id="edit-site-city"
              label="City"
              required
              error={form.formState.errors.city?.message}
            >
              <Input id="edit-site-city" {...form.register('city')} />
            </FormField>
            <FormField id="edit-site-state" label="State / Province">
              <Input id="edit-site-state" {...form.register('state')} />
            </FormField>
            <FormField id="edit-site-postal" label="Postal Code">
              <Input id="edit-site-postal" {...form.register('postalCode')} />
            </FormField>
            <FormField
              id="edit-site-addr1"
              label="Address Line 1"
              required
              className="sm:col-span-2"
              error={form.formState.errors.addressLine1?.message}
            >
              <Input id="edit-site-addr1" {...form.register('addressLine1')} />
            </FormField>
            <FormField
              id="edit-site-lat"
              label="Latitude (Optional)"
              error={form.formState.errors.latitude?.message}
            >
              <Input id="edit-site-lat" {...form.register('latitude')} />
            </FormField>
            <FormField
              id="edit-site-lng"
              label="Longitude (Optional)"
              error={form.formState.errors.longitude?.message}
            >
              <Input id="edit-site-lng" {...form.register('longitude')} />
            </FormField>
          </CardContent>
        </Card>

        {site.contactsVisible ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Site Contacts</CardTitle>
              <CardDescription>Protected contact details</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <FormField id="edit-p-name" label="Primary Contact Name">
                <Input id="edit-p-name" {...form.register('primaryContactName')} />
              </FormField>
              <FormField
                id="edit-p-email"
                label="Primary Contact Email"
                error={form.formState.errors.primaryContactEmail?.message}
              >
                <Input id="edit-p-email" type="email" {...form.register('primaryContactEmail')} />
              </FormField>
              <FormField id="edit-p-phone" label="Primary Contact Phone">
                <Input id="edit-p-phone" {...form.register('primaryContactPhone')} />
              </FormField>
              <FormField id="edit-e-name" label="Emergency Contact Name">
                <Input id="edit-e-name" {...form.register('emergencyContactName')} />
              </FormField>
              <FormField id="edit-e-phone" label="Emergency Contact Phone">
                <Input id="edit-e-phone" {...form.register('emergencyContactPhone')} />
              </FormField>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Facility Technical Capacities &amp; Notes</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="edit-total-area"
              label="Total Facility Area (m²)"
              error={form.formState.errors.totalAreaSqm?.message}
            >
              <Input id="edit-total-area" {...form.register('totalAreaSqm')} />
            </FormField>
            <FormField
              id="edit-usable-area"
              label="Usable Technical Area (m²)"
              error={form.formState.errors.usableAreaSqm?.message}
            >
              <Input id="edit-usable-area" {...form.register('usableAreaSqm')} />
            </FormField>
            <FormField
              id="edit-total-kw"
              label="Total Power Capacity (kW)"
              error={form.formState.errors.totalPowerCapacityKw?.message}
            >
              <Input id="edit-total-kw" {...form.register('totalPowerCapacityKw')} />
            </FormField>
            <FormField
              id="edit-avail-kw"
              label="Available Power Capacity (kW)"
              error={form.formState.errors.availablePowerCapacityKw?.message}
            >
              <Input id="edit-avail-kw" {...form.register('availablePowerCapacityKw')} />
            </FormField>
            <FormField id="edit-cooling" label="Cooling Capacity (kW)">
              <Input id="edit-cooling" {...form.register('coolingCapacityKw')} />
            </FormField>
            <FormField id="edit-load" label="Floor Load (kg/m²)">
              <Input id="edit-load" {...form.register('floorLoadCapacityKgPerSqm')} />
            </FormField>
            <FormField
              id="edit-tz"
              label="Timezone Override"
              error={form.formState.errors.timezone?.message}
            >
              <Input
                id="edit-tz"
                placeholder="Leave blank for organization default"
                {...form.register('timezone')}
              />
            </FormField>
            <FormField id="edit-hours" label="Operational Hours">
              <Input id="edit-hours" {...form.register('operationalHours')} />
            </FormField>
            <FormField id="edit-notes" label="Internal Notes" className="sm:col-span-2">
              <textarea
                id="edit-notes"
                rows={3}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                {...form.register('internalNotes')}
              />
            </FormField>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button asChild variant="outline">
            <Link href={`/sites/${site.id}`}>Cancel</Link>
          </Button>
          <Button type="submit" disabled={updateMutation.isPending}>
            <Save className="h-4 w-4" />
            <span>{updateMutation.isPending ? 'Saving...' : 'Save Site Changes'}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}

export function EditSiteView({ siteId }: { siteId: string }) {
  const { authState, hasPermission } = useOptionalAuth();

  const detailQuery = useQuery({
    queryKey: facilityKeys.siteDetail(siteId),
    queryFn: ({ signal }) => fetchSiteDetail(siteId, signal),
    enabled: Boolean(authState?.activeTenantId && hasPermission('sites:update')),
  });

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: detailQuery.data?.name ?? 'Site', href: `/sites/${siteId}` },
        { label: 'Edit' },
      ]}
    >
      <FacilityTenantGate requiredPermission="sites:update">
        {detailQuery.isPending ? (
          <LoadingState label="Loading site configuration..." />
        ) : detailQuery.error || !detailQuery.data ? (
          <ErrorState
            title="Unable to load site for editing"
            message={
              detailQuery.error instanceof ApiClientError
                ? detailQuery.error.message
                : 'Site details unavailable.'
            }
            onRetry={() => void detailQuery.refetch()}
          />
        ) : (
          <EditSiteFormInner
            key={`${detailQuery.data.id}:${detailQuery.data.updatedAt}`}
            site={detailQuery.data}
          />
        )}
      </FacilityTenantGate>
    </AppShell>
  );
}
