'use client';

import {
  type ConfirmEmailVerificationInput,
  ConfirmEmailVerificationSchema,
  type RequestEmailVerificationInput,
  RequestEmailVerificationSchema,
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
import { confirmEmailVerification, requestEmailVerification } from '../auth-api';
import { AuthCardLayout } from './AuthCardLayout';

export function VerifyEmailView() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const confirmForm = useForm<ConfirmEmailVerificationInput>({
    resolver: zodResolver(ConfirmEmailVerificationSchema),
    defaultValues: { token: initialToken },
  });

  const resendForm = useForm<RequestEmailVerificationInput>({
    resolver: zodResolver(RequestEmailVerificationSchema),
    defaultValues: { email: '' },
  });

  const confirmMutation = useMutation({
    mutationFn: confirmEmailVerification,
  });

  const resendMutation = useMutation({
    mutationFn: requestEmailVerification,
  });

  const confirmError =
    confirmMutation.error instanceof ApiClientError
      ? confirmMutation.error.message
      : confirmMutation.error instanceof Error
        ? confirmMutation.error.message
        : null;

  const resendError =
    resendMutation.error instanceof ApiClientError
      ? resendMutation.error.message
      : resendMutation.error instanceof Error
        ? resendMutation.error.message
        : null;

  return (
    <AuthCardLayout
      title="Email Verification"
      description="Confirm your verification token to activate your account, or request a fresh token."
      footer={
        <Link href="/login" className="text-sky-700 hover:underline dark:text-sky-400">
          Proceed to sign in
        </Link>
      }
    >
      {confirmMutation.isSuccess ? (
        <NotificationBanner
          tone="success"
          title="Email verified"
          description={confirmMutation.data.message}
        />
      ) : null}
      {confirmError ? (
        <NotificationBanner tone="error" title="Verification failed" description={confirmError} />
      ) : null}

      <form
        onSubmit={confirmForm.handleSubmit((values) => confirmMutation.mutate(values))}
        className="space-y-3"
        noValidate
      >
        <FormField
          id="verify-token"
          label="Verification Token"
          error={confirmForm.formState.errors.token?.message}
          required
        >
          <Input
            id="verify-token"
            type="text"
            autoComplete="off"
            {...confirmForm.register('token')}
          />
        </FormField>

        <Button type="submit" className="w-full" disabled={confirmMutation.isPending}>
          {confirmMutation.isPending ? 'Verifying...' : 'Confirm Email'}
        </Button>
      </form>

      <div className="border-t border-border pt-4">
        <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Resend Verification Email
        </p>

        {resendMutation.isSuccess ? (
          <NotificationBanner
            tone="info"
            title="Verification queued"
            description={resendMutation.data.message}
            className="mb-3"
          />
        ) : null}
        {resendError ? (
          <NotificationBanner
            tone="error"
            title="Resend failed"
            description={resendError}
            className="mb-3"
          />
        ) : null}

        <form
          onSubmit={resendForm.handleSubmit((values) => resendMutation.mutate(values))}
          className="space-y-3"
          noValidate
        >
          <FormField
            id="resend-email"
            label="Work Email"
            error={resendForm.formState.errors.email?.message}
          >
            <Input
              id="resend-email"
              type="email"
              placeholder="engineer@company.com"
              {...resendForm.register('email')}
            />
          </FormField>
          <Button
            type="submit"
            variant="outline"
            className="w-full"
            disabled={resendMutation.isPending}
          >
            {resendMutation.isPending ? 'Sending...' : 'Request New Token'}
          </Button>
        </form>
      </div>
    </AuthCardLayout>
  );
}
