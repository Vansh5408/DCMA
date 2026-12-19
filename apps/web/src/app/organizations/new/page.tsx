import type { Metadata } from 'next';
import { OrganizationOnboardingWizard } from '@/features/organizations/components/OrganizationOnboardingWizard';

export const metadata: Metadata = {
  title: 'Create Organization | DCAM',
  description: 'Onboard a new multi-tenant organization on DCAM.',
};

export default function CreateOrganizationPage() {
  return <OrganizationOnboardingWizard />;
}
