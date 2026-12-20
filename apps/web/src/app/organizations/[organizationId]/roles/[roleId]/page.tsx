import type { Metadata } from 'next';
import { CustomRoleBuilderView } from '@/features/iam/components/CustomRoleBuilderView';

export const metadata: Metadata = {
  title: 'Role Configuration | DCAM',
  description: 'Inspect or update organization RBAC role permissions.',
};

export default async function OrganizationRoleDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; roleId: string }>;
}) {
  const { organizationId, roleId } = await params;
  return <CustomRoleBuilderView organizationId={organizationId} mode="detail" roleId={roleId} />;
}
