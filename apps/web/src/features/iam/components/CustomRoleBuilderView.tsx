'use client';

import {
  type CreateCustomRoleRequest,
  CreateCustomRoleRequestSchema,
  type OrganizationPermissionsPayload,
  type OrganizationRoleSummary,
  type PermissionSummary,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckSquare, Lock, Shield, ShieldAlert, Square } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { ApiClientError } from '@/lib/api-client';
import {
  createOrganizationRole,
  fetchOrganizationPermissions,
  fetchOrganizationRoleDetail,
  iamKeys,
  updateOrganizationRole,
} from '../iam-api';
import { sanitizeSlugPreview } from '../iam-ui.helpers';
import { TenantAccessGate } from './TenantAccessGate';

function groupPermissionsByModule(
  catalog: readonly PermissionSummary[],
): Array<{ module: string; permissions: PermissionSummary[] }> {
  const byModule = new Map<string, PermissionSummary[]>();
  for (const perm of catalog) {
    const bucket = byModule.get(perm.module);
    if (bucket) {
      bucket.push(perm);
    } else {
      byModule.set(perm.module, [perm]);
    }
  }
  return [...byModule.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mod, permissions]) => ({ module: mod, permissions }));
}

function RoleBuilderFormInner({
  organizationId,
  mode,
  permissionsData,
  existingRole,
  canEdit,
}: {
  organizationId: string;
  mode: 'create' | 'detail';
  permissionsData: OrganizationPermissionsPayload;
  existingRole?: OrganizationRoleSummary;
  canEdit: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [slugManuallyEdited, setSlugManuallyEdited] = React.useState(mode === 'detail');
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);

  const isSystemReadOnly = Boolean(existingRole?.isSystemRole);
  const readOnly = isSystemReadOnly || !canEdit;

  const delegableSet = React.useMemo(
    () => new Set(permissionsData.delegablePermissionKeys),
    [permissionsData.delegablePermissionKeys],
  );
  const callerIsOwner = permissionsData.callerIsOwner;

  const form = useForm<CreateCustomRoleRequest>({
    resolver: zodResolver(CreateCustomRoleRequestSchema),
    defaultValues: {
      name: existingRole?.name ?? '',
      slug: existingRole?.slug ?? '',
      description: existingRole?.description ?? '',
      permissionKeys: existingRole?.permissionKeys ?? [],
    },
  });

  const rawWatchedKeys = useWatch({ control: form.control, name: 'permissionKeys' });
  const watchedKeys = React.useMemo(() => rawWatchedKeys ?? [], [rawWatchedKeys]);
  const selectedSet = React.useMemo(() => new Set(watchedKeys), [watchedKeys]);
  const groupedCatalog = React.useMemo(
    () => groupPermissionsByModule(permissionsData.catalog),
    [permissionsData.catalog],
  );

  const createMutation = useMutation({
    mutationFn: (payload: CreateCustomRoleRequest) =>
      createOrganizationRole(organizationId, payload),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: iamKeys.roles(organizationId) });
      router.push(`/organizations/${organizationId}/roles/${created.id}`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: CreateCustomRoleRequest) =>
      updateOrganizationRole(organizationId, existingRole!.id, {
        name: payload.name,
        description: payload.description,
        permissionKeys: payload.permissionKeys,
      }),
    onSuccess: async (updated) => {
      setSavedMessage(`Updated custom role "${updated.name}".`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: iamKeys.roles(organizationId) }),
        queryClient.invalidateQueries({ queryKey: iamKeys.roleDetail(organizationId, updated.id) }),
      ]);
    },
  });

  const togglePermission = (permissionKey: string) => {
    if (readOnly) return;
    if (!callerIsOwner && !delegableSet.has(permissionKey)) return;
    const next = selectedSet.has(permissionKey)
      ? watchedKeys.filter((k) => k !== permissionKey)
      : [...watchedKeys, permissionKey];
    form.setValue('permissionKeys', next, { shouldValidate: true, shouldDirty: true });
  };

  const selectCategory = (perms: readonly PermissionSummary[]) => {
    if (readOnly) return;
    const nextSet = new Set(watchedKeys);
    for (const perm of perms) {
      if (callerIsOwner || delegableSet.has(perm.permissionKey)) {
        nextSet.add(perm.permissionKey);
      }
    }
    form.setValue('permissionKeys', [...nextSet].sort(), {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const clearCategory = (perms: readonly PermissionSummary[]) => {
    if (readOnly) return;
    const removeSet = new Set(perms.map((p) => p.permissionKey));
    form.setValue(
      'permissionKeys',
      watchedKeys.filter((k) => !removeSet.has(k)),
      { shouldValidate: true, shouldDirty: true },
    );
  };

  const mutationError = createMutation.error ?? updateMutation.error;
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Shield className="h-6 w-6 text-sky-500" />
              <span>
                {mode === 'create'
                  ? 'Create Custom Organization Role'
                  : (existingRole?.name ?? 'Role Details')}
              </span>
            </h1>
            {existingRole ? (
              <Badge variant={existingRole.isSystemRole ? 'muted' : 'outline'}>
                {existingRole.isSystemRole ? 'System Template' : 'Custom Role'}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {isSystemReadOnly
              ? 'Built-in system role templates are immutable across the DCAM platform.'
              : 'Select granular permissions across the 25 DCAM modules within your authority.'}
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href={`/organizations/${organizationId}/roles`}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Roles</span>
          </Link>
        </Button>
      </div>

      {isSystemReadOnly ? (
        <NotificationBanner
          tone="info"
          title="System role template (Read-only)"
          description="Built-in system roles cannot be renamed or edited. Create a custom role when organization-specific permission combinations are required."
        />
      ) : !canEdit ? (
        <NotificationBanner
          tone="warning"
          title="Read-only preview"
          description="Hold roles:create or roles:update permissions to modify custom roles."
        />
      ) : null}

      {savedMessage ? <NotificationBanner tone="success" title={savedMessage} /> : null}

      {mutationError ? (
        <NotificationBanner
          tone="error"
          title="Unable to save role"
          description={
            mutationError instanceof ApiClientError
              ? mutationError.message
              : 'Custom role operation failed.'
          }
        />
      ) : null}

      <form
        className="space-y-6"
        onSubmit={form.handleSubmit((values) => {
          setSavedMessage(null);
          if (mode === 'create') {
            createMutation.mutate(values);
          } else {
            updateMutation.mutate(values);
          }
        })}
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Role Metadata</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="role-name"
                  label="Role Name"
                  required
                  error={form.formState.errors.name?.message}
                >
                  <Input
                    id="role-name"
                    disabled={readOnly}
                    placeholder="e.g. Shift Cabling Supervisor"
                    {...form.register('name', {
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                        if (mode === 'create' && !slugManuallyEdited) {
                          form.setValue('slug', sanitizeSlugPreview(e.target.value), {
                            shouldValidate: true,
                          });
                        }
                      },
                    })}
                  />
                </FormField>

                <FormField
                  id="role-slug"
                  label="Role Slug (snake_case)"
                  required
                  hint={mode === 'detail' ? 'Slug cannot be modified after creation.' : undefined}
                  error={form.formState.errors.slug?.message}
                >
                  <Input
                    id="role-slug"
                    disabled={readOnly || mode === 'detail'}
                    placeholder="shift_cabling_supervisor"
                    {...form.register('slug', {
                      onChange: () => setSlugManuallyEdited(true),
                    })}
                  />
                </FormField>

                <FormField
                  id="role-description"
                  label="Description"
                  required
                  className="sm:col-span-2"
                  error={form.formState.errors.description?.message}
                >
                  <Input
                    id="role-description"
                    disabled={readOnly}
                    placeholder="Describe scope and operational responsibilities..."
                    {...form.register('description')}
                  />
                </FormField>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Granular Permission Matrix</CardTitle>
                <CardDescription>
                  Select permissions grouped by DCAM module. Permissions outside your authority
                  cannot be delegated.
                </CardDescription>
                {form.formState.errors.permissionKeys?.message ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {form.formState.errors.permissionKeys.message}
                  </p>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-4">
                {groupedCatalog.map(({ module: modName, permissions }) => (
                  <div key={modName} className="rounded-lg border border-border p-3.5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold uppercase tracking-wide">
                          {modName}
                        </span>
                        <Badge variant="muted" className="text-[10px]">
                          {permissions.filter((p) => selectedSet.has(p.permissionKey)).length}/
                          {permissions.length}
                        </Badge>
                      </div>

                      {!readOnly ? (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => selectCategory(permissions)}
                          >
                            <CheckSquare className="h-3.5 w-3.5" />
                            <span>Select All ({modName})</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => clearCategory(permissions)}
                          >
                            <Square className="h-3.5 w-3.5" />
                            <span>Clear ({modName})</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {permissions.map((perm) => {
                        const checked = selectedSet.has(perm.permissionKey);
                        const delegable = callerIsOwner || delegableSet.has(perm.permissionKey);
                        const disabled = readOnly || !delegable;
                        return (
                          <label
                            key={perm.id}
                            className={`flex items-start gap-2 rounded-md border p-2 text-xs ${
                              disabled
                                ? 'cursor-not-allowed border-border/50 bg-muted/30 opacity-65'
                                : checked
                                  ? 'cursor-pointer border-sky-500/60 bg-sky-500/10'
                                  : 'cursor-pointer border-border hover:bg-muted/40'
                            }`}
                          >
                            <input
                              type="checkbox"
                              aria-label={perm.permissionKey}
                              className="mt-0.5 h-3.5 w-3.5 rounded border-input"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => togglePermission(perm.permissionKey)}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 font-mono font-semibold">
                                <span>{perm.permissionKey}</span>
                                {!delegable && !readOnly ? (
                                  <Lock className="h-3 w-3 text-amber-500" />
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {perm.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Permission Summary</CardTitle>
                <CardDescription>
                  {watchedKeys.length} permission{watchedKeys.length === 1 ? '' : 's'} selected
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!callerIsOwner && !readOnly ? (
                  <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    <span>Restricted to permissions you personally hold.</span>
                  </p>
                ) : null}

                <div className="flex max-h-72 flex-wrap gap-1 overflow-y-auto">
                  {watchedKeys.length === 0 ? (
                    <span className="text-xs text-muted-foreground">No permissions selected</span>
                  ) : (
                    [...watchedKeys].sort().map((key) => (
                      <Badge key={key} variant="outline" className="font-mono text-[10px]">
                        {key}
                      </Badge>
                    ))
                  )}
                </div>

                {!readOnly ? (
                  <Button type="submit" className="w-full" disabled={isSubmitting}>
                    {isSubmitting
                      ? 'Saving Role...'
                      : mode === 'create'
                        ? 'Create Custom Role'
                        : 'Save Role Changes'}
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}

export function CustomRoleBuilderView({
  organizationId,
  mode,
  roleId,
}: {
  organizationId: string;
  mode: 'create' | 'detail';
  roleId?: string;
}) {
  const { authState, hasPermission } = useOptionalAuth();
  const orgName =
    authState?.memberships.find((m) => m.tenantId === organizationId)?.tenantName ?? 'Organization';

  const requiredPerm = mode === 'create' ? 'roles:create' : 'roles:read';
  const canEdit = mode === 'create' ? hasPermission('roles:create') : hasPermission('roles:update');

  const permissionsQuery = useQuery({
    queryKey: iamKeys.permissions(organizationId),
    queryFn: ({ signal }) => fetchOrganizationPermissions(organizationId, signal),
    enabled: authState?.activeTenantId === organizationId && hasPermission('roles:read'),
  });

  const roleDetailQuery = useQuery({
    queryKey: iamKeys.roleDetail(organizationId, roleId ?? ''),
    queryFn: ({ signal }) => fetchOrganizationRoleDetail(organizationId, roleId!, signal),
    enabled:
      mode === 'detail' &&
      Boolean(roleId) &&
      authState?.activeTenantId === organizationId &&
      hasPermission('roles:read'),
  });

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: orgName, href: `/organizations/${organizationId}` },
        { label: 'Roles & Access', href: `/organizations/${organizationId}/roles` },
        {
          label: mode === 'create' ? 'Create Custom Role' : (roleDetailQuery.data?.name ?? 'Role'),
        },
      ]}
    >
      <TenantAccessGate organizationId={organizationId} requiredPermission={requiredPerm}>
        {permissionsQuery.isPending || (mode === 'detail' && roleDetailQuery.isPending) ? (
          <LoadingState label="Loading role builder & permission matrix..." />
        ) : permissionsQuery.error || (mode === 'detail' && roleDetailQuery.error) ? (
          <ErrorState
            title="Unable to load role configuration"
            message={
              (permissionsQuery.error ?? roleDetailQuery.error) instanceof ApiClientError
                ? ((permissionsQuery.error ?? roleDetailQuery.error) as ApiClientError).message
                : 'Failed to load role or permission catalog.'
            }
            onRetry={() => {
              void permissionsQuery.refetch();
              if (mode === 'detail') void roleDetailQuery.refetch();
            }}
          />
        ) : !permissionsQuery.data ? null : (
          <RoleBuilderFormInner
            key={
              mode === 'detail'
                ? `${roleDetailQuery.data?.id}:${roleDetailQuery.data?.name}:${roleDetailQuery.data?.permissionKeys.length ?? 0}`
                : 'create-custom-role'
            }
            organizationId={organizationId}
            mode={mode}
            permissionsData={permissionsQuery.data}
            existingRole={roleDetailQuery.data}
            canEdit={canEdit}
          />
        )}
      </TenantAccessGate>
    </AppShell>
  );
}
