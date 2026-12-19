'use client';

import { type ForgotPasswordRequest, ForgotPasswordRequestSchema } from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { ApiClientError } from '@/lib/api-client';
import { forgotPassword } from '../auth-api';
import { AuthCardLayout } from './AuthCardLayout';

export function ForgotPasswordForm() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordRequest>({
    resolver: zodResolver(ForgotPasswordRequestSchema),
    defaultValues: { email: '' },
  });

  const forgotMutation = useMutation({
    mutationFn: forgotPassword,
  });

  const onSubmit = handleSubmit((values) => {
    forgotMutation.mutate(values);
  });

  const errorMessage =
    forgotMutation.error instanceof ApiClientError
      ? forgotMutation.error.message
      : forgotMutation.error instanceof Error
        ? forgotMutation.error.message
        : null;

  return (
    <AuthCardLayout
      title="Reset Your Password"
      description="Enter your email address to request a single-use password reset link."
      footer={
        <div className="flex items-center justify-between">
          <Link href="/login" className="text-sky-700 hover:underline dark:text-sky-400">
            Back to sign in
          </Link>
          <Link href="/reset-password" className="text-sky-700 hover:underline dark:text-sky-400">
            Have a reset token?
          </Link>
        </div>
      }
    >
      {forgotMutation.isSuccess ? (
        <NotificationBanner
          tone="info"
          title="Request submitted"
          description={forgotMutation.data.message}
        />
      ) : null}

      {errorMessage ? (
        <NotificationBanner tone="error" title="Request failed" description={errorMessage} />
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormField id="forgot-email" label="Work Email" error={errors.email?.message} required>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="engineer@company.com"
            {...register('email')}
          />
        </FormField>

        <Button type="submit" className="w-full" disabled={forgotMutation.isPending}>
          {forgotMutation.isPending ? 'Submitting...' : 'Send Reset Instructions'}
        </Button>
      </form>
    </AuthCardLayout>
  );
}
