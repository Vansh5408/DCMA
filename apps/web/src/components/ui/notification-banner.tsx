import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export type NotificationTone = 'info' | 'success' | 'warning' | 'error';

const toneClasses: Record<NotificationTone, string> = {
  info: 'border-sky-500/30 bg-sky-500/10 text-sky-900 dark:text-sky-200',
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200',
  error: 'border-red-500/30 bg-red-500/10 text-red-900 dark:text-red-200',
};

const toneIcons: Record<NotificationTone, React.ComponentType<{ className?: string }>> = {
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  error: AlertCircle,
};

export interface NotificationBannerProps {
  tone?: NotificationTone;
  title: string;
  description?: string;
  className?: string;
}

export function NotificationBanner({
  tone = 'info',
  title,
  description,
  className,
}: NotificationBannerProps) {
  const Icon = toneIcons[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        toneClasses[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        <p className="font-medium">{title}</p>
        {description ? <p className="text-xs opacity-90">{description}</p> : null}
      </div>
    </div>
  );
}
