import * as React from 'react';
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm';

export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={<div className="p-8 text-center text-sm">Loading reset form...</div>}>
      <ResetPasswordForm />
    </React.Suspense>
  );
}
