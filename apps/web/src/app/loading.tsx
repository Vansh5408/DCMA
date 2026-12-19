import { LoadingState } from '@/components/ui/feedback-states';

export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl p-6">
      <LoadingState label="Initializing DCAM workspace..." />
    </div>
  );
}
