'use client';

import { type LoginRequest, LoginRequestSchema } from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { ApiClientError } from '@/lib/api-client';
import { useOptionalAuth } from '../AuthProvider';
import { loginUser } from '../auth-api';
import { AuthCardLayout } from './AuthCardLayout';

export function LoginForm({ redirectTo = '/account' }: { redirectTo?: string }) {
  const router = useRouter();
  const { setAuthenticatedState, status } = useOptionalAuth();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginRequest>({
    resolver: zodResolver(LoginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  const loginMutation = useMutation({
    mutationFn: loginUser,
    onSuccess: (data) => {
      setAuthenticatedState(data);
      router.push(redirectTo);
    },
  });

  const onSubmit = handleSubmit((values) => {
    loginMutation.mutate(values);
  });

  const errorMessage =
    loginMutation.error instanceof ApiClientError
      ? loginMutation.error.message
      : loginMutation.error instanceof Error
        ? loginMutation.error.message
        : null;

  return (
    <AuthCardLayout
      title="Sign in to DCAM"
      description="Authenticate with your platform credentials. Sessions use HTTP-only cookies."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/forgot-password" className="text-sky-700 hover:underline dark:text-sky-400">
            Forgot password?
          </Link>
          <Link href="/register" className="text-sky-700 hover:underline dark:text-sky-400">
            Create an account
          </Link>
        </div>
      }
    >
      {status === 'expired' ? (
        <NotificationBanner
          tone="warning"
          title="Session expired"
          description="Your previous session expired or was revoked. Sign in again to continue."
        />
      ) : null}

      {errorMessage ? (
        <NotificationBanner tone="error" title="Authentication failed" description={errorMessage} />
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormField id="login-email" label="Work Email" error={errors.email?.message} required>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="engineer@company.com"
            {...register('email')}
          />
        </FormField>

        <FormField id="login-password" label="Password" error={errors.password?.message} required>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            {...register('password')}
          />
        </FormField>

        <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
          {loginMutation.isPending ? 'Signing in...' : 'Sign In'}
        </Button>
      </form>
    </AuthCardLayout>
  );
}
