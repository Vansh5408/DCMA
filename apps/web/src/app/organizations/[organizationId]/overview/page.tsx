import type { Metadata } from 'next';
import { OrganizationOverviewView } from '@/features/organizations/components/OrganizationOverviewView';

export const metadata: Metadata = {
  title: 'Organization Overview | DCAM',
  description: 'Verified organization profile, business details, and membership summary.',
};

export default async function OrganizationOverviewPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <OrganizationOverviewView organizationId={organizationId} />;
}
