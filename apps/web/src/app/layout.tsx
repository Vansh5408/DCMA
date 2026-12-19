import type { Metadata } from 'next';
import * as React from 'react';
import { webEnv } from '@/config/env';
import { AppProviders } from '@/features/auth/AuthProvider';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: `${webEnv.NEXT_PUBLIC_APP_NAME} — Data Center Asset Management`,
  description: 'Enterprise Data Center Asset Management Platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
