import { expect, test } from '@playwright/test';

test.describe('DCAM Frontend Foundation Smoke', () => {
  test('renders foundation landing page and opens environment info dialog', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'DCAM Platform Foundation' })).toBeVisible();
    await expect(page.getByText('Workspace Architecture Readiness')).toBeVisible();

    await page.getByRole('button', { name: 'Environment Info' }).click();
    await expect(
      page.getByRole('heading', { name: 'Frontend Runtime Configuration' }),
    ).toBeVisible();
  });
});
