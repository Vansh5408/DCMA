'use client';

import {
  ORGANIZATION_DATE_FORMATS,
  ORGANIZATION_POWER_UNITS,
  ORGANIZATION_TEMPERATURE_UNITS,
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_LABELS,
  ORGANIZATION_WEEK_START_DAYS,
  type TransferOrganizationOwnershipFormInput,
  type TransferOrganizationOwnershipRequest,
  TransferOrganizationOwnershipRequestSchema,
  type UpdateOrganizationFormInput,
  type UpdateOrganizationRequest,
  UpdateOrganizationRequestSchema,
  type UpdateOrganizationSettingsRequest,
  UpdateOrganizationSettingsRequestSchema,
  type UpdateOrganizationStatusRequest,
  UpdateOrganizationStatusRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Crown, PauseCircle, Save, Settings2, ShieldAlert } from 'lucide-react';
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
import { authKeys } from '@/features/auth/auth-api';
import { ApiClientError } from '@/lib/api-client';
import {
  fetchOrganizationDetail,
  fetchTransferCandidates,
  organizationKeys,
  transferOrganizationOwnership,
  updateOrganization,
  updateOrganizationSettings,
  updateOrganizationStatus,
} from '../organizations-api';

export function OrganizationSettingsView({ organizationId }: { organizationId: string }) {
  const queryClient = useQueryClient();
  const { status: authStatus, authState, invalidateAuth } = useOptionalAuth();
  const [feedbackBanner, setFeedbackBanner] = React.useState<{
    tone: 'success' | 'error';
    title: string;
    description: string;
  } | null>(null);
  const [suspendDialogOpen, setSuspendDialogOpen] = React.useState(false);

  const isActiveTenant = authState?.activeTenantId === organizationId;

  const detailQuery = useQuery({
    queryKey: organizationKeys.detail(organizationId),
    queryFn: ({ signal }) => fetchOrganizationDetail(organizationId, signal),
    enabled: authStatus === 'authenticated' && isActiveTenant,
  });

  const permissions = new Set(detailQuery.data?.callerMembership.permissions ?? []);
  const canUpdateProfile = permissions.has('organization:update');
  const canManageSettings = permissions.has('organization:settings:manage');
  const isOwner = Boolean(detailQuery.data?.callerMembership.isOwner);

  const candidatesQuery = useQuery({
    queryKey: organizationKeys.transferCandidates(organizationId),
    queryFn: ({ signal }) => fetchTransferCandidates(organizationId, signal),
    enabled: authStatus === 'authenticated' && isActiveTenant && isOwner && canManageSettings,
  });

  const profileForm = useForm<UpdateOrganizationFormInput, unknown, UpdateOrganizationRequest>({
    resolver: zodResolver(UpdateOrganizationRequestSchema),
  });

  const settingsForm = useForm<UpdateOrganizationSettingsRequest>({
    resolver: zodResolver(UpdateOrganizationSettingsRequestSchema),
  });

  const transferForm = useForm<
    TransferOrganizationOwnershipFormInput,
    unknown,
    TransferOrganizationOwnershipRequest
  >({
    resolver: zodResolver(TransferOrganizationOwnershipRequestSchema),
    defaultValues: { targetMembershipId: '', confirmationSlug: '', reason: '' },
  });

  const statusForm = useForm<UpdateOrganizationStatusRequest>({
    resolver: zodResolver(UpdateOrganizationStatusRequestSchema),
    defaultValues: { status: 'SUSPENDED', reason: '' },
  });

  React.useEffect(() => {
    if (!detailQuery.data) return;
    const org = detailQuery.data;
    profileForm.reset({
      name: org.name,
      slug: org.slug,
      organizationType: org.organizationType,
      description: org.description ?? '',
      legalName: org.legalName ?? '',
      organizationCode: org.organizationCode ?? '',
      logoUrl: org.logoUrl ?? '',
      website: org.website ?? '',
      primaryEmail: org.primaryEmail ?? '',
      contactPhone: org.contactPhone ?? '',
      country: org.country ?? '',
      state: org.state ?? '',
      city: org.city ?? '',
      postalCode: org.postalCode ?? '',
      businessAddress: org.businessAddress ?? '',
    });
    settingsForm.reset({
      timezone: org.settings.timezone,
      defaultLocale: org.settings.defaultLocale,
      defaultCurrency: org.settings.defaultCurrency,
      dateFormat: org.settings.dateFormat,
      powerUnit: org.settings.powerUnit,
      temperatureUnit: org.settings.temperatureUnit,
      weekStartsOn: org.settings.weekStartsOn,
    });
  }, [detailQuery.data, profileForm, settingsForm]);

  const updateProfileMutation = useMutation({
    mutationFn: (values: UpdateOrganizationRequest) => updateOrganization(organizationId, values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
      setFeedbackBanner({
        tone: 'success',
        title: 'Organization profile saved',
        description: 'General, business, and contact details were updated cleanly.',
      });
    },
    onError: (err) => {
      setFeedbackBanner({
        tone: 'error',
        title: 'Profile update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save profile.',
      });
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (values: UpdateOrganizationSettingsRequest) =>
      updateOrganizationSettings(organizationId, values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      setFeedbackBanner({
        tone: 'success',
        title: 'Regional & operational preferences updated',
        description: 'Timezone, locale, currency, and unit preferences saved.',
      });
    },
    onError: (err) => {
      setFeedbackBanner({
        tone: 'error',
        title: 'Settings update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save settings.',
      });
    },
  });

  const transferMutation = useMutation({
    mutationFn: (values: TransferOrganizationOwnershipRequest) =>
      transferOrganizationOwnership(organizationId, values),
    onSuccess: async () => {
      transferForm.reset({ targetMembershipId: '', confirmationSlug: '', reason: '' });
      await invalidateAuth();
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      setFeedbackBanner({
        tone: 'success',
        title: 'Ownership transferred',
        description:
          'Active owner permissions shifted atomically. Your membership remains active with administrative access.',
      });
    },
    onError: (err) => {
      setFeedbackBanner({
        tone: 'error',
        title: 'Ownership transfer rejected',
        description: err instanceof ApiClientError ? err.message : 'Unable to transfer ownership.',
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: (values: UpdateOrganizationStatusRequest) =>
      updateOrganizationStatus(organizationId, values),
    onSuccess: async () => {
      setSuspendDialogOpen(false);
      await invalidateAuth();
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      setFeedbackBanner({
        tone: 'success',
        title: 'Lifecycle status updated',
        description: 'Organization lifecycle state change has been applied and audited.',
      });
    },
    onError: (err) => {
      setFeedbackBanner({
        tone: 'error',
        title: 'Lifecycle update denied',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to update lifecycle status.',
      });
    },
  });

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        {
          label: detailQuery.data?.name ?? 'Organization',
          href: `/organizations/${organizationId}`,
        },
        { label: 'Settings' },
      ]}
    >
      {authStatus === 'loading' ? (
        <LoadingState label="Checking authenticated session..." />
      ) : authStatus !== 'authenticated' || !authState ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-500" />
              <span>Authentication Required</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
          </CardContent>
        </Card>
      ) : !isActiveTenant ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle>Active Context Required</CardTitle>
            <CardDescription>
              Switch active workspace context to this organization on its overview page first.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={`/organizations/${organizationId}`}>Go to Organization Overview</Link>
            </Button>
          </CardContent>
        </Card>
      ) : detailQuery.isPending ? (
        <LoadingState label="Loading organization settings..." />
      ) : detailQuery.error || !detailQuery.data ? (
        <ErrorState
          title="Unable to load organization settings"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Organization settings request failed.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight">Organization Settings</h1>
                <Badge variant={detailQuery.data.status === 'ACTIVE' ? 'healthy' : 'warning'}>
                  {detailQuery.data.status}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Configure organization profile, location, regional preferences, and administrative
                governance.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/organizations/${organizationId}`}>
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Overview</span>
              </Link>
            </Button>
          </div>

          {feedbackBanner ? (
            <NotificationBanner
              tone={feedbackBanner.tone}
              title={feedbackBanner.title}
              description={feedbackBanner.description}
            />
          ) : null}

          {!canUpdateProfile && !canManageSettings ? (
            <NotificationBanner
              tone="warning"
              title="Read-only membership access"
              description="Your current role grants read visibility only. Administrative mutations require organization:update or organization:settings:manage permissions enforced on the backend."
            />
          ) : null}

          {/* Profile, Business, Contact & Location Form */}
          <Card>
            <CardHeader>
              <CardTitle>General, Business &amp; Location Details</CardTitle>
              <CardDescription>
                Requires <span className="font-mono">organization:update</span> permission.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={profileForm.handleSubmit((vals) => updateProfileMutation.mutate(vals))}
                className="space-y-6"
                noValidate
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="settings-name"
                    label="Organization Name"
                    error={profileForm.formState.errors.name?.message}
                    required
                  >
                    <Input
                      id="settings-name"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('name')}
                    />
                  </FormField>

                  <FormField
                    id="settings-slug"
                    label="Organization URL Slug"
                    error={profileForm.formState.errors.slug?.message}
                    required
                  >
                    <Input
                      id="settings-slug"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('slug')}
                    />
                  </FormField>

                  <FormField
                    id="settings-type"
                    label="Organization Type"
                    error={profileForm.formState.errors.organizationType?.message}
                  >
                    <select
                      id="settings-type"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('organizationType')}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {ORGANIZATION_TYPES.map((orgType) => (
                        <option key={orgType} value={orgType}>
                          {ORGANIZATION_TYPE_LABELS[orgType]}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField
                    id="settings-code"
                    label="Organization Code"
                    error={profileForm.formState.errors.organizationCode?.message}
                  >
                    <Input
                      id="settings-code"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('organizationCode')}
                    />
                  </FormField>

                  <FormField
                    id="settings-legal-name"
                    label="Legal Name"
                    error={profileForm.formState.errors.legalName?.message}
                  >
                    <Input
                      id="settings-legal-name"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('legalName')}
                    />
                  </FormField>

                  <FormField
                    id="settings-website"
                    label="Website"
                    error={profileForm.formState.errors.website?.message}
                  >
                    <Input
                      id="settings-website"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('website')}
                    />
                  </FormField>

                  <FormField
                    id="settings-email"
                    label="Primary Business Email"
                    error={profileForm.formState.errors.primaryEmail?.message}
                  >
                    <Input
                      id="settings-email"
                      type="email"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('primaryEmail')}
                    />
                  </FormField>

                  <FormField
                    id="settings-phone"
                    label="Contact Phone"
                    error={profileForm.formState.errors.contactPhone?.message}
                  >
                    <Input
                      id="settings-phone"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('contactPhone')}
                    />
                  </FormField>

                  <FormField
                    id="settings-country"
                    label="Country"
                    error={profileForm.formState.errors.country?.message}
                  >
                    <Input
                      id="settings-country"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('country')}
                    />
                  </FormField>

                  <FormField
                    id="settings-state"
                    label="State / Province"
                    error={profileForm.formState.errors.state?.message}
                  >
                    <Input
                      id="settings-state"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('state')}
                    />
                  </FormField>

                  <FormField
                    id="settings-city"
                    label="City"
                    error={profileForm.formState.errors.city?.message}
                  >
                    <Input
                      id="settings-city"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('city')}
                    />
                  </FormField>

                  <FormField
                    id="settings-postal"
                    label="Postal Code"
                    error={profileForm.formState.errors.postalCode?.message}
                  >
                    <Input
                      id="settings-postal"
                      disabled={!canUpdateProfile}
                      {...profileForm.register('postalCode')}
                    />
                  </FormField>

                  <div className="sm:col-span-2">
                    <FormField
                      id="settings-address"
                      label="Business Address"
                      error={profileForm.formState.errors.businessAddress?.message}
                    >
                      <Input
                        id="settings-address"
                        disabled={!canUpdateProfile}
                        {...profileForm.register('businessAddress')}
                      />
                    </FormField>
                  </div>

                  <div className="sm:col-span-2">
                    <FormField
                      id="settings-description"
                      label="Description"
                      error={profileForm.formState.errors.description?.message}
                    >
                      <textarea
                        id="settings-description"
                        rows={2}
                        disabled={!canUpdateProfile}
                        {...profileForm.register('description')}
                        className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                      />
                    </FormField>
                  </div>
                </div>

                {canUpdateProfile ? (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={updateProfileMutation.isPending}>
                      <Save className="h-4 w-4" />
                      <span>
                        {updateProfileMutation.isPending ? 'Saving Profile...' : 'Save Profile'}
                      </span>
                    </Button>
                  </div>
                ) : null}
              </form>
            </CardContent>
          </Card>

          {/* Regional & Operational Settings */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-sky-500" />
                <span>Location &amp; Regional Preferences</span>
              </CardTitle>
              <CardDescription>
                Requires <span className="font-mono">organization:settings:manage</span> permission.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={settingsForm.handleSubmit((vals) => updateSettingsMutation.mutate(vals))}
                className="space-y-4"
                noValidate
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField
                    id="pref-timezone"
                    label="IANA Timezone"
                    error={settingsForm.formState.errors.timezone?.message}
                  >
                    <Input
                      id="pref-timezone"
                      disabled={!canManageSettings}
                      {...settingsForm.register('timezone')}
                    />
                  </FormField>

                  <FormField
                    id="pref-locale"
                    label="Default Locale"
                    error={settingsForm.formState.errors.defaultLocale?.message}
                  >
                    <Input
                      id="pref-locale"
                      disabled={!canManageSettings}
                      {...settingsForm.register('defaultLocale')}
                    />
                  </FormField>

                  <FormField
                    id="pref-currency"
                    label="Default Currency"
                    error={settingsForm.formState.errors.defaultCurrency?.message}
                  >
                    <Input
                      id="pref-currency"
                      disabled={!canManageSettings}
                      {...settingsForm.register('defaultCurrency')}
                    />
                  </FormField>

                  <FormField
                    id="pref-date-format"
                    label="Date Format"
                    error={settingsForm.formState.errors.dateFormat?.message}
                  >
                    <select
                      id="pref-date-format"
                      disabled={!canManageSettings}
                      {...settingsForm.register('dateFormat')}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {ORGANIZATION_DATE_FORMATS.map((fmt) => (
                        <option key={fmt} value={fmt}>
                          {fmt}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField
                    id="pref-power-unit"
                    label="Power Unit"
                    error={settingsForm.formState.errors.powerUnit?.message}
                  >
                    <select
                      id="pref-power-unit"
                      disabled={!canManageSettings}
                      {...settingsForm.register('powerUnit')}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {ORGANIZATION_POWER_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField
                    id="pref-temp-unit"
                    label="Temperature Unit"
                    error={settingsForm.formState.errors.temperatureUnit?.message}
                  >
                    <select
                      id="pref-temp-unit"
                      disabled={!canManageSettings}
                      {...settingsForm.register('temperatureUnit')}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {ORGANIZATION_TEMPERATURE_UNITS.map((u) => (
                        <option key={u} value={u}>
                          °{u}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField
                    id="pref-week-start"
                    label="Week Starts On"
                    error={settingsForm.formState.errors.weekStartsOn?.message}
                  >
                    <select
                      id="pref-week-start"
                      disabled={!canManageSettings}
                      {...settingsForm.register('weekStartsOn')}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {ORGANIZATION_WEEK_START_DAYS.map((day) => (
                        <option key={day} value={day}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>

                {canManageSettings ? (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={updateSettingsMutation.isPending}>
                      <Save className="h-4 w-4" />
                      <span>
                        {updateSettingsMutation.isPending
                          ? 'Saving Preferences...'
                          : 'Save Preferences'}
                      </span>
                    </Button>
                  </div>
                ) : null}
              </form>
            </CardContent>
          </Card>

          {/* Governance: Ownership Transfer & Lifecycle */}
          {isOwner && canManageSettings ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Crown className="h-4 w-4 text-amber-500" />
                    <span>Transfer Organization Ownership</span>
                  </CardTitle>
                  <CardDescription>
                    Promote another active organization member to Organization Owner atomically.
                    Your membership remains active as Organization Administrator.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!candidatesQuery.data || candidatesQuery.data.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No other active members are currently eligible in this organization. Add
                      another active member before transferring ownership.
                    </p>
                  ) : (
                    <form
                      onSubmit={transferForm.handleSubmit((vals) => transferMutation.mutate(vals))}
                      className="space-y-3"
                      noValidate
                    >
                      <FormField
                        id="transfer-member"
                        label="Target Active Member"
                        error={transferForm.formState.errors.targetMembershipId?.message}
                        required
                      >
                        <select
                          id="transfer-member"
                          {...transferForm.register('targetMembershipId')}
                          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                        >
                          <option value="">Select target member...</option>
                          {candidatesQuery.data.map((candidate) => (
                            <option key={candidate.membershipId} value={candidate.membershipId}>
                              {candidate.displayName} ({candidate.email})
                            </option>
                          ))}
                        </select>
                      </FormField>

                      <FormField
                        id="transfer-slug"
                        label={`Type "${detailQuery.data.slug}" to confirm`}
                        error={transferForm.formState.errors.confirmationSlug?.message}
                        required
                      >
                        <Input
                          id="transfer-slug"
                          placeholder={detailQuery.data.slug}
                          {...transferForm.register('confirmationSlug')}
                        />
                      </FormField>

                      <FormField
                        id="transfer-reason"
                        label="Audit Reason (Optional)"
                        error={transferForm.formState.errors.reason?.message}
                      >
                        <Input
                          id="transfer-reason"
                          placeholder="Scheduled governance handover"
                          {...transferForm.register('reason')}
                        />
                      </FormField>

                      <Button type="submit" variant="outline" disabled={transferMutation.isPending}>
                        {transferMutation.isPending ? 'Transferring...' : 'Transfer Ownership'}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card className="border-amber-500/30">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                    <PauseCircle className="h-4 w-4" />
                    <span>Organization Lifecycle Control</span>
                  </CardTitle>
                  <CardDescription>
                    Historical infrastructure, membership, and audit data are always retained. Only
                    Platform Administration may reactivate a suspended organization or archive a
                    tenant.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Current Lifecycle State</span>
                    <Badge variant={detailQuery.data.status === 'ACTIVE' ? 'healthy' : 'warning'}>
                      {detailQuery.data.status}
                    </Badge>
                  </div>

                  {detailQuery.data.status === 'ACTIVE' ? (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setSuspendDialogOpen(true)}
                    >
                      Suspend Organization
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          ) : null}

          <Dialog open={suspendDialogOpen} onOpenChange={setSuspendDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Confirm Organization Suspension</DialogTitle>
                <DialogDescription>
                  Suspending &ldquo;{detailQuery.data.name}&rdquo; restricts operational access
                  immediately while preserving all historical data. Lifting suspension requires
                  Platform Administration approval.
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={statusForm.handleSubmit((vals) =>
                  statusMutation.mutate({ ...vals, status: 'SUSPENDED' }),
                )}
                className="space-y-4"
              >
                <FormField
                  id="suspend-reason"
                  label="Suspension Reason"
                  error={statusForm.formState.errors.reason?.message}
                  required
                >
                  <Input
                    id="suspend-reason"
                    placeholder="Planned security hold or organizational freeze"
                    {...statusForm.register('reason')}
                  />
                </FormField>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSuspendDialogOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="destructive" disabled={statusMutation.isPending}>
                    {statusMutation.isPending ? 'Suspending...' : 'Confirm Suspension'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
