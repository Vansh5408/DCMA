'use client';

import { RefreshCw } from 'lucide-react';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { webEnv } from '@/config/env';
import { type ApiProbeResult, fetchApiHealth } from '@/lib/api-client';

interface FoundationLayerRow {
  layer: string;
  packageOrPath: string;
  status: 'Active' | 'Reserved';
  targetPhase: string;
}

const FOUNDATION_LAYERS: FoundationLayerRow[] = [
  {
    layer: 'Frontend Application Shell',
    packageOrPath: 'apps/web (Next.js App Router + Tailwind + shadcn/ui)',
    status: 'Active',
    targetPhase: 'Phase 1',
  },
  {
    layer: 'Backend API Gateway & Health',
    packageOrPath: 'apps/api (NestJS /api/v1 + Swagger + Helmet + Pino)',
    status: 'Active',
    targetPhase: 'Phase 1',
  },
  {
    layer: 'Shared Contracts & Config',
    packageOrPath: 'packages/contracts & packages/config',
    status: 'Active',
    targetPhase: 'Phase 1',
  },
  {
    layer: 'PostgreSQL, Prisma & Multi-Tenant RLS',
    packageOrPath: 'apps/api/src/database',
    status: 'Reserved',
    targetPhase: 'Phase 2',
  },
  {
    layer: 'Identity, AuthN & RBAC',
    packageOrPath: 'apps/api/src/security',
    status: 'Reserved',
    targetPhase: 'Phase 3',
  },
  {
    layer: 'Python AI Service Boundary',
    packageOrPath: 'services/ai',
    status: 'Reserved',
    targetPhase: 'Phase 12',
  },
];

export function FoundationEntryView({ initialProbe }: { initialProbe?: ApiProbeResult }) {
  const [probe, setProbe] = React.useState<ApiProbeResult | null>(initialProbe ?? null);
  const [isChecking, setIsChecking] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const runHealthCheck = React.useCallback(async () => {
    setIsChecking(true);
    try {
      const result = await fetchApiHealth();
      setProbe(result);
    } finally {
      setIsChecking(false);
    }
  }, []);

  React.useEffect(() => {
    if (initialProbe !== undefined) return;
    const controller = new AbortController();
    void fetchApiHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setProbe(result);
      }
    });

    return () => controller.abort();
  }, [initialProbe]);

  const isLoadingHealth = isChecking || probe === null;

  return (
    <AppShell
      appName={webEnv.NEXT_PUBLIC_APP_NAME}
      breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Phase 1 Foundation' }]}
      onOpenSystemDialog={() => setDialogOpen(true)}
    >
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">DCAM Platform Foundation</h1>
            <p className="text-sm text-muted-foreground">
              Enterprise project foundation & runtime verification shell. Business modules begin in
              Phases 2–15.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(true)}>
              Environment Info
            </Button>
            <Button size="sm" onClick={() => void runHealthCheck()} disabled={isLoadingHealth}>
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingHealth ? 'animate-spin' : ''}`} />
              <span>{isLoadingHealth ? 'Checking API...' : 'Check API Health'}</span>
            </Button>
          </div>
        </div>

        <NotificationBanner
          tone="info"
          title="Phase 1 Environment Ready"
          description="Frontend operates independently without database credentials. Unconfigured infrastructure dependencies report honestly as unconfigured."
        />

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Frontend Foundation</CardTitle>
              <CardDescription>
                Next.js App Router, Tailwind CSS v4 tokens & UI primitives
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Render Status</span>
                <Badge variant="healthy">Operational</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Configured API Base</span>
                <code className="rounded bg-muted px-2 py-0.5 text-xs">
                  {webEnv.NEXT_PUBLIC_API_URL}
                </code>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Backend API Probe (/api/v1/health)</CardTitle>
              <CardDescription>Live verification against NestJS REST service</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {probe === null ? (
                <p className="text-muted-foreground">Probing backend health endpoint...</p>
              ) : probe.reachable ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">API Process</span>
                    <Badge variant={probe.health.status === 'ok' ? 'healthy' : 'warning'}>
                      {probe.health.status.toUpperCase()}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Database / Redis / Storage</span>
                    <Badge variant="muted">
                      {probe.health.dependencies.database} / {probe.health.dependencies.redis} /{' '}
                      {probe.health.dependencies.storage}
                    </Badge>
                  </div>
                </>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">API Process</span>
                    <Badge variant="warning">Unreachable</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{probe.reason}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Workspace Architecture Readiness</CardTitle>
            <CardDescription>
              Actual implemented foundation layers vs. reserved directories for upcoming phases
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Layer</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Roadmap</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {FOUNDATION_LAYERS.map((row) => (
                  <TableRow key={row.layer}>
                    <TableCell className="font-medium">{row.layer}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {row.packageOrPath}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.status === 'Active' ? 'healthy' : 'muted'}>
                        {row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.targetPhase}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Frontend Runtime Configuration</DialogTitle>
            <DialogDescription>
              Validated public environment settings. Private backend secrets are never exposed to
              the browser.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-3">
            <FormField id="env-app-name" label="Application Name">
              <Input id="env-app-name" value={webEnv.NEXT_PUBLIC_APP_NAME} readOnly />
            </FormField>
            <FormField id="env-api-url" label="Configured API Origin">
              <Input id="env-api-url" value={webEnv.NEXT_PUBLIC_API_URL} readOnly />
            </FormField>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
