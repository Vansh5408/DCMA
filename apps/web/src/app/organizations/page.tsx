import type { Metadata } from 'next';
import { OrganizationListView } from '@/features/organizations/components/OrganizationListView';

export const metadata: Metadata = {
  title: 'Organizations | DCAM',
  description: 'Manage accessible multi-tenant DCAM customer organizations.',
};

export default function OrganizationsPage() {
  return <OrganizationListView />;
}
