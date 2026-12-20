import { expect, test } from '@playwright/test';

const PLAN_ID = '99999999-9999-4999-8999-999999999991';

test.describe('Module 05 Interactive Floor Plan Responsive Smoke', () => {
  test('renders floor-plans directory and editor routes cleanly on mobile and desktop without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const routes = ['/floor-plans', `/floor-plans/${PLAN_ID}`];

    for (const route of routes) {
      await page.goto(route);
      await expect(page.getByText('Authentication Required')).toBeVisible();
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(mobileOverflow).toBe(false);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of routes) {
      await page.goto(route);
      await expect(page.getByText('Authentication Required')).toBeVisible();
      const desktopOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(desktopOverflow).toBe(false);
    }
  });
});
