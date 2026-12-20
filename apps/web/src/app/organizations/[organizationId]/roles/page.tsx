import type { Metadata } from 'next';
import { RolesDirectoryView } from '@/features/iam/components/RolesDirectoryView';

export const metadata: Metadata = {
  title: 'Roles & Permissions | DCAM',
  description: 'Review built-in system templates and custom organization RBAC roles.',
};

export default async function OrganizationRolesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <RolesDirectoryView organizationId={organizationId} />;
}
