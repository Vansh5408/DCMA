'use client';

import {
  type CreateOrganizationInvitationFormInput,
  type CreateOrganizationInvitationRequest,
  CreateOrganizationInvitationRequestSchema,
  type OrganizationInvitationSummary,
  type OrganizationRoleSummary,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MailPlus, ShieldAlert } from 'lucide-react';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { ApiClientError } from '@/lib/api-client';
import {
  createOrganizationInvitation,
  fetchOrganizationPermissions,
  fetchOrganizationRoles,
  iamKeys,
} from '../iam-api';
import { canCallerDelegateRole } from '../iam-ui.helpers';

export interface InviteMemberDialogProps {
  organizationId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInvited?: (invitation: OrganizationInvitationSummary) => void;
}

export function InviteMemberDialog({
  organizationId,
  open,
  onOpenChange,
  onInvited,
}: InviteMemberDialogProps) {
  const queryClient = useQueryClient();
  const [createdBanner, setCreatedBanner] = React.useState<OrganizationInvitationSummary | null>(
    null,
  );

  const rolesQuery = useQuery({
    queryKey: iamKeys.roles(organizationId),
    queryFn: ({ signal }) => fetchOrganizationRoles(organizationId, signal),
    enabled: open,
  });

  const permissionsQuery = useQuery({
    queryKey: iamKeys.permissions(organizationId),
    queryFn: ({ signal }) => fetchOrganizationPermissions(organizationId, signal),
    enabled: open,
  });

  const form = useForm<
    CreateOrganizationInvitationFormInput,
    unknown,
    CreateOrganizationInvitationRequest
  >({
    resolver: zodResolver(CreateOrganizationInvitationRequestSchema),
    defaultValues: {
      email: '',
      roleIds: [],
      message: '',
    },
  });

  const selectedRoleIds = useWatch({ control: form.control, name: 'roleIds' }) ?? [];

  const delegableSet = React.useMemo(
    () => new Set(permissionsQuery.data?.delegablePermissionKeys ?? []),
    [permissionsQuery.data?.delegablePermissionKeys],
  );
  const callerIsOwner = Boolean(permissionsQuery.data?.callerIsOwner);

  const assignableRoles = React.useMemo(() => {
    const roles = rolesQuery.data ?? [];
    return roles.filter((role) => role.slug !== 'organization_owner');
  }, [rolesQuery.data]);

  const mutation = useMutation({
    mutationFn: (payload: CreateOrganizationInvitationRequest) =>
      createOrganizationInvitation(organizationId, payload),
    onSuccess: async (invitation) => {
      setCreatedBanner(invitation);
      form.reset({ email: '', roleIds: [], message: '' });
      await queryClient.invalidateQueries({ queryKey: ['iam', 'invitations', organizationId] });
      await queryClient.invalidateQueries({ queryKey: ['iam', 'org-audit', organizationId] });
      onInvited?.(invitation);
    },
  });

  const toggleRole = (role: OrganizationRoleSummary) => {
    if (!canCallerDelegateRole(role, delegableSet, callerIsOwner)) {
      return;
    }
    const next = selectedRoleIds.includes(role.id)
      ? selectedRoleIds.filter((id) => id !== role.id)
      : [...selectedRoleIds, role.id];
    form.setValue('roleIds', next, { shouldValidate: true, shouldDirty: true });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setCreatedBanner(null);
          mutation.reset();
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MailPlus className="h-4 w-4 text-sky-500" />
            <span>Invite Organization Member</span>
          </DialogTitle>
          <DialogDescription>
            Send a single-use, hashed invitation scoped strictly to this organization. Only roles
            within your delegable permission boundary may be assigned.
          </DialogDescription>
        </DialogHeader>

        {createdBanner ? (
          <NotificationBanner
            tone={createdBanner.deliveryMode === 'provider' ? 'success' : 'warning'}
            title={`Invitation created for ${createdBanner.normalizedEmail}`}
            description={
              createdBanner.deliveryMode === 'provider' ||
              createdBanner.deliveryMode === 'queue_enqueued'
                ? 'Invitation dispatch succeeded and the recipient can accept using the verified email address.'
                : `Invitation record saved securely, but outbound SMTP delivery is currently "${createdBanner.deliveryMode}". Share or test via configured verification delivery only.`
            }
          />
        ) : null}

        {mutation.error ? (
          <NotificationBanner
            tone="error"
            title="Unable to create invitation"
            description={
              mutation.error instanceof ApiClientError
                ? mutation.error.message
                : 'Invitation creation failed.'
            }
          />
        ) : null}

        <form
          className="mt-2 space-y-4"
          onSubmit={form.handleSubmit((values) => {
            setCreatedBanner(null);
            mutation.mutate(values);
          })}
        >
          <FormField
            id="invite-email"
            label="Work Email Address"
            required
            error={form.formState.errors.email?.message}
          >
            <Input
              id="invite-email"
              type="email"
              placeholder="colleague@enterprise-dc.io"
              autoComplete="email"
              {...form.register('email')}
            />
          </FormField>

          <FormField
            id="invite-roles"
            label="Assign Initial Organization Roles"
            required
            hint="Organization Owner cannot be granted by invitation; roles exceeding your permissions are locked."
            error={form.formState.errors.roleIds?.message}
          >
            {rolesQuery.isPending || permissionsQuery.isPending ? (
              <p className="text-xs text-muted-foreground">Loading delegable roles...</p>
            ) : rolesQuery.error ? (
              <NotificationBanner
                tone="error"
                title="Could not load roles"
                description="Verify you hold roles:read permission to list assignable roles."
              />
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border border-border p-2.5">
                {assignableRoles.map((role) => {
                  const allowed = canCallerDelegateRole(role, delegableSet, callerIsOwner);
                  const checked = selectedRoleIds.includes(role.id);
                  return (
                    <label
                      key={role.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2 text-sm transition-colors ${
                        !allowed
                          ? 'cursor-not-allowed border-border/50 bg-muted/40 opacity-60'
                          : checked
                            ? 'border-sky-500/60 bg-sky-500/10'
                            : 'border-border hover:bg-muted/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 rounded border-input"
                        checked={checked}
                        disabled={!allowed}
                        onChange={() => toggleRole(role)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{role.name}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {role.isSystemRole ? 'System' : 'Custom'}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            ({role.permissionKeys.length} perms)
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{role.description}</p>
                        {!allowed ? (
                          <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                            <ShieldAlert className="h-3 w-3" />
                            <span>Contains permissions outside your authority</span>
                          </p>
                        ) : null}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </FormField>

          <FormField
            id="invite-message"
            label="Optional Welcome Note"
            error={form.formState.errors.message?.message}
          >
            <textarea
              id="invite-message"
              rows={2}
              placeholder="Optional context included in the invitation record..."
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...form.register('message')}
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Sending Invitation...' : 'Send Invitation'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
