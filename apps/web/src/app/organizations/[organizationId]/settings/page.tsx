import type { Metadata } from 'next';
import { OrganizationSettingsView } from '@/features/organizations/components/OrganizationSettingsView';

export const metadata: Metadata = {
  title: 'Organization Settings | DCAM',
  description: 'Manage organization profile, regional preferences, lifecycle, and ownership.',
};

export default async function OrganizationSettingsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <OrganizationSettingsView organizationId={organizationId} />;
}
