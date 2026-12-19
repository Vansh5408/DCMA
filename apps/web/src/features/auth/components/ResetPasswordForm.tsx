'use client';

import {
  PASSWORD_MIN_LENGTH,
  type ResetPasswordRequest,
  ResetPasswordRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { ApiClientError } from '@/lib/api-client';
import { resetPassword } from '../auth-api';
import { AuthCardLayout } from './AuthCardLayout';

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordRequest>({
    resolver: zodResolver(ResetPasswordRequestSchema),
    defaultValues: { token: initialToken, newPassword: '' },
  });

  const resetMutation = useMutation({
    mutationFn: resetPassword,
  });

  const onSubmit = handleSubmit((values) => {
    resetMutation.mutate(values);
  });

  const errorMessage =
    resetMutation.error instanceof ApiClientError
      ? resetMutation.error.message
      : resetMutation.error instanceof Error
        ? resetMutation.error.message
        : null;

  return (
    <AuthCardLayout
      title="Set New Password"
      description="Redeem your single-use reset token. All existing device sessions will be revoked."
      footer={
        <Link href="/login" className="text-sky-700 hover:underline dark:text-sky-400">
          Return to sign in
        </Link>
      }
    >
      {resetMutation.isSuccess ? (
        <NotificationBanner
          tone="success"
          title="Password reset"
          description={resetMutation.data.message}
        />
      ) : null}

      {errorMessage ? (
        <NotificationBanner tone="error" title="Reset failed" description={errorMessage} />
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormField id="reset-token" label="Reset Token" error={errors.token?.message} required>
          <Input id="reset-token" type="text" autoComplete="off" {...register('token')} />
        </FormField>

        <FormField
          id="reset-new-password"
          label="New Password"
          hint={`Minimum ${PASSWORD_MIN_LENGTH} characters with mixed case, number, and symbol.`}
          error={errors.newPassword?.message}
          required
        >
          <Input
            id="reset-new-password"
            type="password"
            autoComplete="new-password"
            {...register('newPassword')}
          />
        </FormField>

        <Button type="submit" className="w-full" disabled={resetMutation.isPending}>
          {resetMutation.isPending ? 'Updating password...' : 'Reset Password'}
        </Button>
      </form>
    </AuthCardLayout>
  );
}
