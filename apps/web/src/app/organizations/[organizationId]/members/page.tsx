import type { Metadata } from 'next';
import { MembersDirectoryView } from '@/features/iam/components/MembersDirectoryView';

export const metadata: Metadata = {
  title: 'Organization Members | DCAM',
  description: 'Manage organization member access, roles, and membership lifecycle.',
};

export default async function OrganizationMembersPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <MembersDirectoryView organizationId={organizationId} />;
}
