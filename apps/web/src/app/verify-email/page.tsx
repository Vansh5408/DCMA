import * as React from 'react';
import { VerifyEmailView } from '@/features/auth/components/VerifyEmailView';

export default function VerifyEmailPage() {
  return (
    <React.Suspense
      fallback={<div className="p-8 text-center text-sm">Loading verification...</div>}
    >
      <VerifyEmailView />
    </React.Suspense>
  );
}
