import type { Metadata } from 'next';
import { InvitationsManagementView } from '@/features/iam/components/InvitationsManagementView';

export const metadata: Metadata = {
  title: 'Organization Invitations | DCAM',
  description: 'Track pending, accepted, expired, and revoked organization invitations.',
};

export default async function OrganizationInvitationsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <InvitationsManagementView organizationId={organizationId} />;
}
