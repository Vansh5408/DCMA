import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppShell } from '../AppShell';

describe('AppShell', () => {
  it('renders application brand, breadcrumbs, and child content', () => {
    render(
      <AppShell
        appName="DCAM"
        breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Foundation' }]}
      >
        <div>Shell Content Ready</div>
      </AppShell>,
    );

    expect(screen.getAllByText('DCAM')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'DCAM' })).toBeInTheDocument();
    expect(screen.getByText('Foundation')).toBeInTheDocument();
    expect(screen.getByText('Shell Content Ready')).toBeInTheDocument();
  });

  it('toggles mobile navigation drawer when menu button is clicked', () => {
    render(
      <AppShell appName="DCAM" breadcrumbs={[{ label: 'Home' }]}>
        <div>Body</div>
      </AppShell>,
    );

    const toggle = screen.getByRole('button', { name: 'Toggle navigation menu' });
    fireEvent.click(toggle);

    expect(screen.getAllByText('Foundation Status')).toHaveLength(2);
  });
});
