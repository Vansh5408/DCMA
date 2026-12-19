'use client';

import { Server } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { webEnv } from '@/config/env';

export function AuthCardLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-900 text-sky-400">
          <Server className="h-5 w-5" />
        </div>
        <div>
          <Link href="/" className="text-base font-semibold tracking-tight hover:underline">
            {webEnv.NEXT_PUBLIC_APP_NAME}
          </Link>
          <p className="text-xs text-muted-foreground">Data Center Asset Management</p>
        </div>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {children}
          {footer ? <div className="border-t border-border pt-4 text-sm">{footer}</div> : null}
        </CardContent>
      </Card>
    </div>
  );
}
