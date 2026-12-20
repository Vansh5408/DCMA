import type { Metadata } from 'next';
import * as React from 'react';
import { LoadingState } from '@/components/ui/feedback-states';
import { AcceptInvitationView } from '@/features/iam/components/AcceptInvitationView';

export const metadata: Metadata = {
  title: 'Accept Organization Invitation | DCAM',
  description: 'Join a DCAM organization using an authenticated single-use invitation token.',
};

export default function AcceptInvitationPage() {
  return (
    <React.Suspense fallback={<LoadingState label="Loading invitation acceptance workspace..." />}>
      <AcceptInvitationView />
    </React.Suspense>
  );
}
