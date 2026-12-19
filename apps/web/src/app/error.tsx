'use client';

import { ErrorState } from '@/components/ui/feedback-states';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl p-6">
      <ErrorState
        title="Application Error"
        message={error.message || 'An unexpected error occurred while rendering this page.'}
        onRetry={reset}
      />
    </div>
  );
}
