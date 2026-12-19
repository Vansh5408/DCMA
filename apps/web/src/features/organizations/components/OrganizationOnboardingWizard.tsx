'use client';

import {
  type CreateOrganizationFormInput,
  type CreateOrganizationRequest,
  CreateOrganizationRequestSchema,
  ORGANIZATION_DATE_FORMATS,
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_LABELS,
  normalizeOrganizationSlug,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Globe2,
  Info,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/feedback-states';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { authKeys } from '@/features/auth/auth-api';
import { ApiClientError } from '@/lib/api-client';
import {
  checkOrganizationSlugAvailability,
  createOrganization,
  organizationKeys,
} from '../organizations-api';

const WIZARD_STEPS = [
  { id: 1, title: 'Organization Info', subtitle: 'Name, slug & classification' },
  { id: 2, title: 'Business Details', subtitle: 'Legal entity & contact points' },
  { id: 3, title: 'Location & Locale', subtitle: 'Address & regional settings' },
  { id: 4, title: 'Review & Create', subtitle: 'Confirm atomic provisioning' },
] as const;

const STEP_FIELDS: Record<number, Array<keyof CreateOrganizationFormInput>> = {
  1: ['name', 'slug', 'organizationType', 'description'],
  2: ['legalName', 'organizationCode', 'website', 'primaryEmail', 'contactPhone', 'logoUrl'],
  3: [
    'country',
    'state',
    'city',
    'postalCode',
    'businessAddress',
    'timezone',
    'defaultLocale',
    'defaultCurrency',
    'dateFormat',
  ],
};

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Frankfurt',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Sydney',
] as const;

export function OrganizationOnboardingWizard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status: authStatus, authState, setAuthenticatedState } = useOptionalAuth();
  const [step, setStep] = React.useState(1);
  const [slugTouched, setSlugTouched] = React.useState(false);

  const form = useForm<CreateOrganizationFormInput, unknown, CreateOrganizationRequest>({
    resolver: zodResolver(CreateOrganizationRequestSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      slug: '',
      organizationType: 'ENTERPRISE_IT',
      description: '',
      legalName: '',
      organizationCode: '',
      website: '',
      primaryEmail: '',
      contactPhone: '',
      logoUrl: '',
      country: '',
      state: '',
      city: '',
      postalCode: '',
      businessAddress: '',
      timezone: 'UTC',
      defaultLocale: 'en-US',
      defaultCurrency: 'USD',
      dateFormat: 'YYYY-MM-DD',
      activateInSession: true,
    },
  });

  const watchedName = useWatch({ control: form.control, name: 'name' }) ?? '';
  const watchedSlug = useWatch({ control: form.control, name: 'slug' }) ?? '';

  React.useEffect(() => {
    if (!slugTouched) {
      form.setValue('slug', normalizeOrganizationSlug(watchedName || ''), {
        shouldValidate: false,
      });
    }
  }, [watchedName, slugTouched, form]);

  const trimmedSlug = watchedSlug.trim().toLowerCase();

  const slugQuery = useQuery({
    queryKey: organizationKeys.slugAvailability(trimmedSlug),
    queryFn: ({ signal }) => checkOrganizationSlugAvailability(trimmedSlug, signal),
    enabled: authStatus === 'authenticated' && trimmedSlug.length >= 3,
    staleTime: 10_000,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateOrganizationRequest) => createOrganization(payload),
    onSuccess: async (result) => {
      if (result.authState) {
        setAuthenticatedState(result.authState);
      }
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      router.push(`/organizations/${result.organization.id}`);
    },
  });

  const handleNextStep = async () => {
    const fields = STEP_FIELDS[step];
    if (!fields) {
      setStep((s) => Math.min(4, s + 1));
      return;
    }
    const valid = await form.trigger(fields);
    if (!valid) {
      return;
    }
    if (step === 1 && trimmedSlug.length >= 3 && slugQuery.data && !slugQuery.data.available) {
      form.setError('slug', { message: slugQuery.data.reason });
      return;
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const onSubmit = form.handleSubmit((values) => {
    createMutation.mutate(values);
  });

  const valuesSnapshot = form.getValues();
  const apiError =
    createMutation.error instanceof ApiClientError
      ? createMutation.error.message
      : createMutation.error instanceof Error
        ? createMutation.error.message
        : null;

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: 'Create Organization' },
      ]}
    >
      {authStatus === 'loading' ? (
        <LoadingState label="Checking authenticated session..." />
      ) : authStatus !== 'authenticated' || !authState ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-500" />
              <span>Sign In Required to Create an Organization</span>
            </CardTitle>
            <CardDescription>
              Your authenticated user becomes the initial Organization Owner upon provisioning.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3">
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/register">Register Account</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="mx-auto max-w-3xl space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Create Organization</h1>
            <p className="text-sm text-muted-foreground">
              Provision an isolated tenant boundary and assign your account ({authState.user.email})
              as initial Organization Owner atomically.
            </p>
          </div>

          <nav aria-label="Organization setup progress" className="grid gap-2 sm:grid-cols-4">
            {WIZARD_STEPS.map((wizardStep) => {
              const isCurrent = wizardStep.id === step;
              const isComplete = wizardStep.id < step;
              return (
                <button
                  key={wizardStep.id}
                  type="button"
                  disabled={wizardStep.id > step}
                  onClick={() => {
                    if (wizardStep.id < step) setStep(wizardStep.id);
                  }}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    isCurrent
                      ? 'border-sky-500 bg-sky-500/10'
                      : isComplete
                        ? 'border-emerald-500/40 bg-emerald-500/5 hover:bg-muted'
                        : 'border-border bg-card opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Step {wizardStep.id}</span>
                    {isComplete ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : null}
                  </div>
                  <p className="mt-1 text-sm font-medium">{wizardStep.title}</p>
                  <p className="text-[11px] text-muted-foreground">{wizardStep.subtitle}</p>
                </button>
              );
            })}
          </nav>

          {apiError ? (
            <NotificationBanner
              tone="error"
              title="Organization provisioning failed"
              description={apiError}
            />
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {step <= 2 ? (
                  <Building2 className="h-4 w-4 text-sky-500" />
                ) : (
                  <Globe2 className="h-4 w-4 text-sky-500" />
                )}
                <span>{WIZARD_STEPS[step - 1]?.title}</span>
              </CardTitle>
              <CardDescription>{WIZARD_STEPS[step - 1]?.subtitle}</CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={onSubmit} className="space-y-5" noValidate>
                {step === 1 ? (
                  <div className="space-y-4">
                    <FormField
                      id="org-name"
                      label="Organization Name"
                      error={form.formState.errors.name?.message}
                      required
                    >
                      <Input
                        id="org-name"
                        placeholder="Equinix Metro Core Ops"
                        {...form.register('name')}
                      />
                    </FormField>

                    <FormField
                      id="org-slug"
                      label="Organization URL Slug"
                      hint="Lowercase letters, numbers, and single hyphens only. Reserved platform names are blocked."
                      error={form.formState.errors.slug?.message}
                    >
                      <Input
                        id="org-slug"
                        placeholder="equinix-metro-core-ops"
                        {...form.register('slug', {
                          onChange: () => setSlugTouched(true),
                        })}
                      />
                      {trimmedSlug.length >= 3 && slugQuery.data ? (
                        <p
                          className={`text-xs ${
                            slugQuery.data.available ? 'text-emerald-600' : 'text-destructive'
                          }`}
                        >
                          {slugQuery.data.reason}
                        </p>
                      ) : null}
                    </FormField>

                    <FormField
                      id="org-type"
                      label="Organization Type"
                      error={form.formState.errors.organizationType?.message}
                      required
                    >
                      <select
                        id="org-type"
                        {...form.register('organizationType')}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {ORGANIZATION_TYPES.map((orgType) => (
                          <option key={orgType} value={orgType}>
                            {ORGANIZATION_TYPE_LABELS[orgType]}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField
                      id="org-description"
                      label="Description"
                      error={form.formState.errors.description?.message}
                    >
                      <textarea
                        id="org-description"
                        rows={3}
                        placeholder="Multi-region production colocation and enterprise infrastructure operations."
                        {...form.register('description')}
                        className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </FormField>
                  </div>
                ) : null}

                {step === 2 ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      id="org-legal-name"
                      label="Legal Company Name"
                      error={form.formState.errors.legalName?.message}
                    >
                      <Input
                        id="org-legal-name"
                        placeholder="Acme Infrastructure Holdings LLC"
                        {...form.register('legalName')}
                      />
                    </FormField>

                    <FormField
                      id="org-code"
                      label="Organization Code"
                      hint="2-40 uppercase alphanumeric characters"
                      error={form.formState.errors.organizationCode?.message}
                    >
                      <Input
                        id="org-code"
                        placeholder="ACME_DC"
                        {...form.register('organizationCode')}
                      />
                    </FormField>

                    <FormField
                      id="org-email"
                      label="Primary Business Email"
                      error={form.formState.errors.primaryEmail?.message}
                    >
                      <Input
                        id="org-email"
                        type="email"
                        placeholder="infra-ops@company.com"
                        {...form.register('primaryEmail')}
                      />
                    </FormField>

                    <FormField
                      id="org-phone"
                      label="Contact Phone"
                      error={form.formState.errors.contactPhone?.message}
                    >
                      <Input
                        id="org-phone"
                        placeholder="+1-555-0142"
                        {...form.register('contactPhone')}
                      />
                    </FormField>

                    <FormField
                      id="org-website"
                      label="Website"
                      error={form.formState.errors.website?.message}
                    >
                      <Input
                        id="org-website"
                        placeholder="https://company.com"
                        {...form.register('website')}
                      />
                    </FormField>

                    <FormField
                      id="org-logo"
                      label="Logo URL"
                      error={form.formState.errors.logoUrl?.message}
                    >
                      <Input
                        id="org-logo"
                        placeholder="https://cdn.company.com/logo.png"
                        {...form.register('logoUrl')}
                      />
                    </FormField>
                  </div>
                ) : null}

                {step === 3 ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      id="org-country"
                      label="Country"
                      error={form.formState.errors.country?.message}
                    >
                      <Input
                        id="org-country"
                        placeholder="United States"
                        {...form.register('country')}
                      />
                    </FormField>

                    <FormField
                      id="org-state"
                      label="State / Region"
                      error={form.formState.errors.state?.message}
                    >
                      <Input id="org-state" placeholder="Virginia" {...form.register('state')} />
                    </FormField>

                    <FormField
                      id="org-city"
                      label="City"
                      error={form.formState.errors.city?.message}
                    >
                      <Input id="org-city" placeholder="Ashburn" {...form.register('city')} />
                    </FormField>

                    <FormField
                      id="org-postal"
                      label="Postal Code"
                      error={form.formState.errors.postalCode?.message}
                    >
                      <Input id="org-postal" placeholder="20147" {...form.register('postalCode')} />
                    </FormField>

                    <div className="sm:col-span-2">
                      <FormField
                        id="org-address"
                        label="Business Address"
                        error={form.formState.errors.businessAddress?.message}
                      >
                        <Input
                          id="org-address"
                          placeholder="21715 Filigree Court, Ashburn, VA"
                          {...form.register('businessAddress')}
                        />
                      </FormField>
                    </div>

                    <FormField
                      id="org-timezone"
                      label="IANA Timezone"
                      error={form.formState.errors.timezone?.message}
                      required
                    >
                      <Input
                        id="org-timezone"
                        list="dcam-common-timezones"
                        placeholder="America/New_York"
                        {...form.register('timezone')}
                      />
                      <datalist id="dcam-common-timezones">
                        {COMMON_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz} />
                        ))}
                      </datalist>
                    </FormField>

                    <FormField
                      id="org-locale"
                      label="Default Locale"
                      error={form.formState.errors.defaultLocale?.message}
                      required
                    >
                      <Input
                        id="org-locale"
                        placeholder="en-US"
                        {...form.register('defaultLocale')}
                      />
                    </FormField>

                    <FormField
                      id="org-currency"
                      label="Default Currency (ISO 4217)"
                      error={form.formState.errors.defaultCurrency?.message}
                      required
                    >
                      <Input
                        id="org-currency"
                        placeholder="USD"
                        {...form.register('defaultCurrency')}
                      />
                    </FormField>

                    <FormField
                      id="org-date-format"
                      label="Preferred Date Format"
                      error={form.formState.errors.dateFormat?.message}
                      required
                    >
                      <select
                        id="org-date-format"
                        {...form.register('dateFormat')}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {ORGANIZATION_DATE_FORMATS.map((fmt) => (
                          <option key={fmt} value={fmt}>
                            {fmt}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </div>
                ) : null}

                {step === 4 ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">Provisioning Summary</span>
                        <Badge variant="healthy">Initial Owner: {authState.user.displayName}</Badge>
                      </div>
                      <dl className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-muted-foreground">Organization Name</dt>
                          <dd className="font-medium">{valuesSnapshot.name || '—'}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Normalized Slug</dt>
                          <dd className="font-mono text-xs">
                            {valuesSnapshot.slug || 'Auto-derived'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Classification</dt>
                          <dd>
                            {ORGANIZATION_TYPE_LABELS[valuesSnapshot.organizationType] ??
                              valuesSnapshot.organizationType}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Legal Name / Code</dt>
                          <dd>
                            {valuesSnapshot.legalName || '—'}
                            {valuesSnapshot.organizationCode
                              ? ` (${String(valuesSnapshot.organizationCode).toUpperCase()})`
                              : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Business Contact</dt>
                          <dd>
                            {valuesSnapshot.primaryEmail || '—'}
                            {valuesSnapshot.contactPhone ? ` • ${valuesSnapshot.contactPhone}` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Location &amp; Timezone</dt>
                          <dd>
                            {[valuesSnapshot.city, valuesSnapshot.state, valuesSnapshot.country]
                              .filter(Boolean)
                              .join(', ') || '—'}{' '}
                            • {valuesSnapshot.timezone}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="flex items-start gap-2 rounded-md border border-border bg-card p-3 text-xs text-muted-foreground">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
                      <span>
                        Provisioning creates only your Tenant, initial active Organization Owner
                        membership, RBAC owner role assignment, and regional settings. Sample sites,
                        racks, and assets are not fabricated.
                      </span>
                    </div>

                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-input"
                        {...form.register('activateInSession')}
                      />
                      <span>Switch my active session to this organization immediately</span>
                    </label>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <div>
                    {step > 1 ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setStep((s) => Math.max(1, s - 1))}
                      >
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </Button>
                    ) : (
                      <Button asChild variant="ghost">
                        <Link href="/organizations">Cancel</Link>
                      </Button>
                    )}
                  </div>

                  <div>
                    {step < 4 ? (
                      <Button type="button" onClick={() => void handleNextStep()}>
                        <span>Continue</span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button type="submit" disabled={createMutation.isPending}>
                        <span>
                          {createMutation.isPending ? 'Provisioning...' : 'Create Organization'}
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
