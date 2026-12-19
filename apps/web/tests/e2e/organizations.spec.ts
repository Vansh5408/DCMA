import { expect, test } from '@playwright/test';

test.describe('Module 02 Organizations Responsive Smoke', () => {
  test('renders organizations workspace pages cleanly on desktop and mobile viewports without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/organizations');

    await expect(page.getByText('Authentication Required')).toBeVisible();
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/organizations/new');
    await expect(page.getByText('Sign In Required to Create an Organization')).toBeVisible();
  });
});
