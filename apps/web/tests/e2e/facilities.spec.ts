import { expect, test } from '@playwright/test';

const SITE_ID = '44444444-4444-4444-8444-444444444444';
const BLDG_ID = '55555555-5555-4555-8555-555555555555';
const FLOOR_ID = '66666666-6666-4666-8666-666666666666';
const ROOM_ID = '77777777-7777-4777-8777-777777777777';

test.describe('Module 04 Data Center Site & Facility Management Responsive Smoke', () => {
  test('renders site, building, floor, and room routes cleanly on mobile and desktop without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const routes = [
      '/sites',
      '/sites/new',
      `/sites/${SITE_ID}`,
      `/sites/${SITE_ID}/edit`,
      `/sites/${SITE_ID}/buildings`,
      `/sites/${SITE_ID}/buildings/${BLDG_ID}`,
      `/sites/${SITE_ID}/buildings/${BLDG_ID}/floors/${FLOOR_ID}`,
      `/sites/${SITE_ID}/rooms/${ROOM_ID}`,
    ];

    for (const route of routes) {
      await page.goto(route);
      await expect(page.getByText('Authentication Required')).toBeVisible();
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(mobileOverflow).toBe(false);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/sites');
    await expect(page.getByText('Authentication Required')).toBeVisible();
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(desktopOverflow).toBe(false);
  });
});
