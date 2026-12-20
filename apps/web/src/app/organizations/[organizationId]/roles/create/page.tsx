import type { Metadata } from 'next';
import { CustomRoleBuilderView } from '@/features/iam/components/CustomRoleBuilderView';

export const metadata: Metadata = {
  title: 'Create Custom Role | DCAM',
  description: 'Build a custom tenant-scoped RBAC role with granular DCAM permissions.',
};

export default async function CreateOrganizationRolePage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <CustomRoleBuilderView organizationId={organizationId} mode="create" />;
}
