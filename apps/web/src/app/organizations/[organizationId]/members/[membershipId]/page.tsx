import type { Metadata } from 'next';
import { MemberDetailView } from '@/features/iam/components/MemberDetailView';

export const metadata: Metadata = {
  title: 'Member Access Detail | DCAM',
  description: 'Inspect organization member roles, permissions, lifecycle controls, and audit log.',
};

export default async function OrganizationMemberDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; membershipId: string }>;
}) {
  const { organizationId, membershipId } = await params;
  return <MemberDetailView organizationId={organizationId} membershipId={membershipId} />;
}
