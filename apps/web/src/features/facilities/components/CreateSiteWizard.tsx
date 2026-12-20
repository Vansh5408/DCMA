'use client';

import {
  type CreateSiteFormInput,
  type CreateSiteRequest,
  CreateSiteRequestSchema,
  SITE_TYPES,
  SITE_TYPE_LABELS,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CheckCircle2, Server } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { ApiClientError } from '@/lib/api-client';
import { checkSiteSlugAvailability, createSite, facilityKeys } from '../facilities-api';
import { sanitizeSiteSlugInput } from '../facilities-ui.helpers';
import { FacilityTenantGate } from './FacilityTenantGate';

const SITE_WIZARD_STEPS = [
  { id: 1, title: 'Basic Information', subtitle: 'Name, code, slug & type' },
  { id: 2, title: 'Physical Address', subtitle: 'Street, city & optional coordinates' },
  { id: 3, title: 'Site Contacts', subtitle: 'Primary & emergency contacts' },
  { id: 4, title: 'Technical Specs', subtitle: 'Area, power, cooling & settings' },
  { id: 5, title: 'Review & Create', subtitle: 'Verify and persist facility' },
] as const;

const STEP_VALIDATION_FIELDS: Record<number, Array<keyof CreateSiteFormInput>> = {
  1: ['name', 'siteCode', 'slug', 'siteType', 'status', 'description'],
  2: [
    'country',
    'state',
    'city',
    'postalCode',
    'addressLine1',
    'addressLine2',
    'latitude',
    'longitude',
  ],
  3: [
    'primaryContactName',
    'primaryContactEmail',
    'primaryContactPhone',
    'emergencyContactName',
    'emergencyContactPhone',
  ],
  4: [
    'totalAreaSqm',
    'usableAreaSqm',
    'totalPowerCapacityKw',
    'availablePowerCapacityKw',
    'coolingCapacityKw',
    'floorLoadCapacityKgPerSqm',
    'timezone',
    'locale',
    'operationalHours',
    'documentationReference',
    'internalNotes',
  ],
};

export function CreateSiteWizard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = React.useState(1);
  const [slugManuallyEdited, setSlugManuallyEdited] = React.useState(false);

  const form = useForm<CreateSiteFormInput, unknown, CreateSiteRequest>({
    resolver: zodResolver(CreateSiteRequestSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      siteCode: '',
      slug: '',
      siteType: 'COLOCATION_DATA_CENTER',
      status: 'PLANNING',
      description: '',
      country: '',
      state: '',
      city: '',
      postalCode: '',
      addressLine1: '',
      addressLine2: '',
      latitude: '',
      longitude: '',
      primaryContactName: '',
      primaryContactEmail: '',
      primaryContactPhone: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      totalAreaSqm: '',
      usableAreaSqm: '',
      totalPowerCapacityKw: '',
      availablePowerCapacityKw: '',
      coolingCapacityKw: '',
      floorLoadCapacityKgPerSqm: '',
      timezone: '',
      locale: '',
      operationalHours: '',
      documentationReference: '',
      internalNotes: '',
    },
  });

  const values = useWatch({ control: form.control });
  const previewSlug = sanitizeSiteSlugInput(values.slug || values.name || '');

  const slugCheck = useQuery({
    queryKey: facilityKeys.slugAvailability(previewSlug),
    queryFn: ({ signal }) => checkSiteSlugAvailability(previewSlug, undefined, signal),
    enabled: previewSlug.length >= 2 && step === 1,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSiteRequest) => createSite(payload),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
      router.push(`/sites/${created.id}`);
    },
  });

  const handleNext = async () => {
    const fields = STEP_VALIDATION_FIELDS[step] ?? [];
    const ok = await form.trigger(fields);
    if (ok) {
      setStep((s) => Math.min(5, s + 1));
    }
  };

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Data Center Sites', href: '/sites' },
        { label: 'Create Site' },
      ]}
    >
      <FacilityTenantGate requiredPermission="sites:create">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Server className="h-6 w-6 text-sky-500" />
                <span>Create Data Center Site</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Structured physical facility onboarding for your active organization.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/sites">
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Sites</span>
              </Link>
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-5">
            {SITE_WIZARD_STEPS.map((item) => {
              const active = step === item.id;
              const completed = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id <= step) setStep(item.id);
                  }}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-500/10'
                      : completed
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-border bg-card/60 opacity-70'
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Step {item.id}
                  </p>
                  <p className="text-xs font-semibold">{item.title}</p>
                </button>
              );
            })}
          </div>

          {createMutation.error ? (
            <NotificationBanner
              tone="error"
              title="Site creation failed"
              description={
                createMutation.error instanceof ApiClientError
                  ? createMutation.error.message
                  : 'Unexpected error while creating site.'
              }
            />
          ) : null}

          <form
            onSubmit={form.handleSubmit((parsed) => createMutation.mutate(parsed))}
            className="space-y-6"
          >
            {step === 1 ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Step 1: Basic Site Information</CardTitle>
                  <CardDescription>
                    Core site identifiers, lifecycle starting status, and classification
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="site-name"
                    label="Site Name"
                    required
                    error={form.formState.errors.name?.message}
                  >
                    <Input
                      id="site-name"
                      placeholder="e.g. Equinix Ashburn DC11"
                      {...form.register('name', {
                        onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                          if (!slugManuallyEdited) {
                            form.setValue('slug', sanitizeSiteSlugInput(e.target.value));
                          }
                        },
                      })}
                    />
                  </FormField>

                  <FormField
                    id="site-code"
                    label="Site Code"
                    required
                    hint="Unique short facility code (uppercase, e.g. IAD-DC11)"
                    error={form.formState.errors.siteCode?.message}
                  >
                    <Input id="site-code" placeholder="IAD-DC11" {...form.register('siteCode')} />
                  </FormField>

                  <FormField
                    id="site-slug"
                    label="URL Slug"
                    hint={
                      slugCheck.data
                        ? slugCheck.data.available
                          ? `"${slugCheck.data.slug}" is available`
                          : slugCheck.data.reason
                        : 'Optional; derived from site name if left blank'
                    }
                    error={form.formState.errors.slug?.message}
                  >
                    <Input
                      id="site-slug"
                      placeholder="equinix-ashburn-dc11"
                      {...form.register('slug', {
                        onChange: () => setSlugManuallyEdited(true),
                      })}
                    />
                  </FormField>

                  <FormField
                    id="site-type"
                    label="Site Type"
                    required
                    error={form.formState.errors.siteType?.message}
                  >
                    <select
                      id="site-type"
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
                    id="site-initial-status"
                    label="Initial Lifecycle Status"
                    error={form.formState.errors.status?.message}
                  >
                    <select
                      id="site-initial-status"
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                      {...form.register('status')}
                    >
                      <option value="PLANNING">PLANNING</option>
                      <option value="UNDER_CONSTRUCTION">UNDER_CONSTRUCTION</option>
                      <option value="ACTIVE">ACTIVE</option>
                    </select>
                  </FormField>

                  <FormField
                    id="site-description"
                    label="Description"
                    className="sm:col-span-2"
                    error={form.formState.errors.description?.message}
                  >
                    <textarea
                      id="site-description"
                      rows={3}
                      placeholder="Facility purpose, redundancy tier context, and regional scope..."
                      className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-2xs"
                      {...form.register('description')}
                    />
                  </FormField>
                </CardContent>
              </Card>
            ) : null}

            {step === 2 ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Step 2: Physical Address &amp; Coordinates
                  </CardTitle>
                  <CardDescription>
                    Physical street address required; latitude and longitude remain optional
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="site-country"
                    label="Country"
                    required
                    error={form.formState.errors.country?.message}
                  >
                    <Input
                      id="site-country"
                      placeholder="United States"
                      {...form.register('country')}
                    />
                  </FormField>

                  <FormField
                    id="site-state"
                    label="State / Province"
                    error={form.formState.errors.state?.message}
                  >
                    <Input id="site-state" placeholder="Virginia" {...form.register('state')} />
                  </FormField>

                  <FormField
                    id="site-city"
                    label="City"
                    required
                    error={form.formState.errors.city?.message}
                  >
                    <Input id="site-city" placeholder="Ashburn" {...form.register('city')} />
                  </FormField>

                  <FormField
                    id="site-postal"
                    label="Postal Code"
                    error={form.formState.errors.postalCode?.message}
                  >
                    <Input id="site-postal" placeholder="20147" {...form.register('postalCode')} />
                  </FormField>

                  <FormField
                    id="site-address1"
                    label="Address Line 1"
                    required
                    className="sm:col-span-2"
                    error={form.formState.errors.addressLine1?.message}
                  >
                    <Input
                      id="site-address1"
                      placeholder="21715 Filigree Court"
                      {...form.register('addressLine1')}
                    />
                  </FormField>

                  <FormField
                    id="site-address2"
                    label="Address Line 2"
                    className="sm:col-span-2"
                    error={form.formState.errors.addressLine2?.message}
                  >
                    <Input
                      id="site-address2"
                      placeholder="Suite / Campus Gate (optional)"
                      {...form.register('addressLine2')}
                    />
                  </FormField>

                  <FormField
                    id="site-lat"
                    label="Latitude (Optional)"
                    hint="Range -90 to 90 (paired with longitude)"
                    error={form.formState.errors.latitude?.message}
                  >
                    <Input id="site-lat" placeholder="39.015600" {...form.register('latitude')} />
                  </FormField>

                  <FormField
                    id="site-lng"
                    label="Longitude (Optional)"
                    hint="Range -180 to 180"
                    error={form.formState.errors.longitude?.message}
                  >
                    <Input id="site-lng" placeholder="-77.459300" {...form.register('longitude')} />
                  </FormField>
                </CardContent>
              </Card>
            ) : null}

            {step === 3 ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Step 3: Primary &amp; Emergency Contacts
                  </CardTitle>
                  <CardDescription>
                    Protected facility contact details accessible only to roles holding
                    sites:contacts:read
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="site-primary-name"
                    label="Primary Contact Name"
                    error={form.formState.errors.primaryContactName?.message}
                  >
                    <Input
                      id="site-primary-name"
                      placeholder="Site Director Name"
                      {...form.register('primaryContactName')}
                    />
                  </FormField>

                  <FormField
                    id="site-primary-email"
                    label="Primary Contact Email"
                    error={form.formState.errors.primaryContactEmail?.message}
                  >
                    <Input
                      id="site-primary-email"
                      type="email"
                      placeholder="facility-ops@company.io"
                      {...form.register('primaryContactEmail')}
                    />
                  </FormField>

                  <FormField
                    id="site-primary-phone"
                    label="Primary Contact Phone"
                    error={form.formState.errors.primaryContactPhone?.message}
                  >
                    <Input
                      id="site-primary-phone"
                      placeholder="+1 703 555 0100"
                      {...form.register('primaryContactPhone')}
                    />
                  </FormField>

                  <FormField
                    id="site-emergency-name"
                    label="Emergency / 24x7 Escalation Contact"
                    error={form.formState.errors.emergencyContactName?.message}
                  >
                    <Input
                      id="site-emergency-name"
                      placeholder="24x7 NOC Duty Manager"
                      {...form.register('emergencyContactName')}
                    />
                  </FormField>

                  <FormField
                    id="site-emergency-phone"
                    label="Emergency Escalation Phone"
                    error={form.formState.errors.emergencyContactPhone?.message}
                  >
                    <Input
                      id="site-emergency-phone"
                      placeholder="+1 703 555 0911"
                      {...form.register('emergencyContactPhone')}
                    />
                  </FormField>
                </CardContent>
              </Card>
            ) : null}

            {step === 4 ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Step 4: Facility Technical Capacities &amp; Operations
                  </CardTitle>
                  <CardDescription>
                    Configured design capacities (not live telemetry) and optional site overrides
                    for organization defaults
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="site-total-area"
                    label="Total Facility Area (sq m)"
                    error={form.formState.errors.totalAreaSqm?.message}
                  >
                    <Input
                      id="site-total-area"
                      placeholder="12500.00"
                      {...form.register('totalAreaSqm')}
                    />
                  </FormField>

                  <FormField
                    id="site-usable-area"
                    label="Usable Technical Floor Area (sq m)"
                    error={form.formState.errors.usableAreaSqm?.message}
                  >
                    <Input
                      id="site-usable-area"
                      placeholder="8400.00"
                      {...form.register('usableAreaSqm')}
                    />
                  </FormField>

                  <FormField
                    id="site-total-power"
                    label="Total Configured Power Capacity (kW)"
                    error={form.formState.errors.totalPowerCapacityKw?.message}
                  >
                    <Input
                      id="site-total-power"
                      placeholder="16000.00"
                      {...form.register('totalPowerCapacityKw')}
                    />
                  </FormField>

                  <FormField
                    id="site-avail-power"
                    label="Available Configured Power Capacity (kW)"
                    error={form.formState.errors.availablePowerCapacityKw?.message}
                  >
                    <Input
                      id="site-avail-power"
                      placeholder="6400.00"
                      {...form.register('availablePowerCapacityKw')}
                    />
                  </FormField>

                  <FormField
                    id="site-cooling"
                    label="Configured Cooling Capacity (kW)"
                    error={form.formState.errors.coolingCapacityKw?.message}
                  >
                    <Input
                      id="site-cooling"
                      placeholder="14000.00"
                      {...form.register('coolingCapacityKw')}
                    />
                  </FormField>

                  <FormField
                    id="site-floor-load"
                    label="Raised Floor Load Capacity (kg / sq m)"
                    error={form.formState.errors.floorLoadCapacityKgPerSqm?.message}
                  >
                    <Input
                      id="site-floor-load"
                      placeholder="1500.00"
                      {...form.register('floorLoadCapacityKgPerSqm')}
                    />
                  </FormField>

                  <FormField
                    id="site-timezone"
                    label="Site Timezone Override (Optional)"
                    hint="Defaults to organization timezone when blank"
                    error={form.formState.errors.timezone?.message}
                  >
                    <Input
                      id="site-timezone"
                      placeholder="America/New_York"
                      {...form.register('timezone')}
                    />
                  </FormField>

                  <FormField
                    id="site-hours"
                    label="Operational Hours"
                    error={form.formState.errors.operationalHours?.message}
                  >
                    <Input
                      id="site-hours"
                      placeholder="24x7x365 Staffed"
                      {...form.register('operationalHours')}
                    />
                  </FormField>

                  <FormField
                    id="site-doc-ref"
                    label="Documentation Reference"
                    className="sm:col-span-2"
                    error={form.formState.errors.documentationReference?.message}
                  >
                    <Input
                      id="site-doc-ref"
                      placeholder="Tier-III Design Binder / SOP-IAD11"
                      {...form.register('documentationReference')}
                    />
                  </FormField>

                  <FormField
                    id="site-notes"
                    label="Internal Site Notes"
                    className="sm:col-span-2"
                    error={form.formState.errors.internalNotes?.message}
                  >
                    <textarea
                      id="site-notes"
                      rows={2}
                      placeholder="Gate security procedures, freight dock clearances..."
                      className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-2xs"
                      {...form.register('internalNotes')}
                    />
                  </FormField>
                </CardContent>
              </Card>
            ) : null}

            {step === 5 ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>Step 5: Review &amp; Confirm Facility Creation</span>
                  </CardTitle>
                  <CardDescription>
                    Inspect entered details before persisting the site record to PostgreSQL
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <div className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-muted-foreground">Site Name &amp; Code</p>
                      <p className="font-medium">
                        {values.name} ({String(values.siteCode ?? '').toUpperCase()})
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Type &amp; Starting Status</p>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        <Badge variant="outline">
                          {SITE_TYPE_LABELS[values.siteType ?? 'COLOCATION_DATA_CENTER']}
                        </Badge>
                        <Badge variant="warning">{values.status ?? 'PLANNING'}</Badge>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Physical Address</p>
                      <p>
                        {[
                          values.addressLine1,
                          values.city,
                          values.state,
                          values.postalCode,
                          values.country,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Configured Capacities</p>
                      <p className="font-mono text-xs">
                        Area: {values.totalAreaSqm || '—'} m² • Power:{' '}
                        {values.totalPowerCapacityKw || '—'} kW
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Previous</span>
              </Button>

              {step < 5 ? (
                <Button type="button" onClick={() => void handleNext()}>
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creating Site...' : 'Create Data Center Site'}
                </Button>
              )}
            </div>
          </form>
        </div>
      </FacilityTenantGate>
    </AppShell>
  );
}
