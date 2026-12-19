'use client';

import { PASSWORD_MIN_LENGTH, type RegisterRequest, RegisterRequestSchema } from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { ApiClientError } from '@/lib/api-client';
import { registerUser } from '../auth-api';
import { AuthCardLayout } from './AuthCardLayout';

export function RegisterForm() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterRequest>({
    resolver: zodResolver(RegisterRequestSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  });

  const registerMutation = useMutation({
    mutationFn: registerUser,
  });

  const onSubmit = handleSubmit((values) => {
    registerMutation.mutate(values);
  });

  const errorMessage =
    registerMutation.error instanceof ApiClientError
      ? registerMutation.error.message
      : registerMutation.error instanceof Error
        ? registerMutation.error.message
        : null;

  return (
    <AuthCardLayout
      title="Create DCAM Account"
      description="Register a global platform identity. Organization access is granted separately via verified membership."
      footer={
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Already have an account?</span>
          <Link href="/login" className="text-sky-700 hover:underline dark:text-sky-400">
            Sign in
          </Link>
        </div>
      }
    >
      {registerMutation.isSuccess ? (
        <NotificationBanner
          tone="success"
          title="Account registered"
          description={
            registerMutation.data.verificationDeliveryMode === 'provider'
              ? registerMutation.data.message
              : `${registerMutation.data.message} (No external SMTP provider is configured in this environment.)`
          }
        />
      ) : null}

      {errorMessage ? (
        <NotificationBanner tone="error" title="Registration failed" description={errorMessage} />
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormField
          id="register-display-name"
          label="Full Name"
          error={errors.displayName?.message}
          required
        >
          <Input
            id="register-display-name"
            type="text"
            autoComplete="name"
            placeholder="Alex Rivera"
            {...register('displayName')}
          />
        </FormField>

        <FormField id="register-email" label="Work Email" error={errors.email?.message} required>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="alex.rivera@company.com"
            {...register('email')}
          />
        </FormField>

        <FormField
          id="register-password"
          label="Password"
          hint={`Minimum ${PASSWORD_MIN_LENGTH} characters including upper, lower, digit, and special character.`}
          error={errors.password?.message}
          required
        >
          <Input
            id="register-password"
            type="password"
            autoComplete="new-password"
            {...register('password')}
          />
        </FormField>

        <Button type="submit" className="w-full" disabled={registerMutation.isPending}>
          {registerMutation.isPending ? 'Creating account...' : 'Create Account'}
        </Button>
      </form>
    </AuthCardLayout>
  );
}
