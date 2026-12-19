import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FoundationEntryView } from '../FoundationEntryView';

describe('FoundationEntryView', () => {
  it('renders honest API status when reachable and unconfigured dependencies', () => {
    render(
      <FoundationEntryView
        initialProbe={{
          reachable: true,
          requestId: 'req-test',
          health: {
            status: 'ok',
            service: 'dcam-api',
            version: '0.1.0',
            environment: 'test',
            timestamp: '2026-12-20T00:00:00.000Z',
            uptimeSeconds: 1.5,
            dependencies: {
              database: 'unconfigured',
              redis: 'unconfigured',
              storage: 'unconfigured',
            },
          },
        }}
      />,
    );

    expect(screen.getByText('DCAM Platform Foundation')).toBeInTheDocument();
    expect(screen.getByText('OK')).toBeInTheDocument();
    expect(screen.getByText('unconfigured / unconfigured / unconfigured')).toBeInTheDocument();
  });

  it('opens environment info dialog showing public settings', () => {
    render(
      <FoundationEntryView
        initialProbe={{
          reachable: false,
          reason: 'API not started',
        }}
      />,
    );

    expect(screen.getByText('Unreachable')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Environment Info' }));
    expect(screen.getByText('Frontend Runtime Configuration')).toBeInTheDocument();
  });
});
