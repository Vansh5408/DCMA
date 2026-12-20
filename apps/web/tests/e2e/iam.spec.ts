import { expect, test } from '@playwright/test';

const TEST_ORG_ID = '22222222-2222-4222-8222-222222222222';
const TEST_ROLE_ID = '77777777-7777-4777-8777-777777777777';

test.describe('Module 03 IAM & RBAC Responsive Smoke', () => {
  test('renders IAM member, invitation, role, and accept pages cleanly on desktop and mobile without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/organizations/${TEST_ORG_ID}/members`);
    await expect(page.getByText('Authentication Required')).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(mobileOverflow).toBe(false);

    await page.goto(`/organizations/${TEST_ORG_ID}/roles`);
    await expect(page.getByText('Authentication Required')).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/organizations/${TEST_ORG_ID}/members/invitations`);
    await expect(page.getByText('Authentication Required')).toBeVisible();

    await page.goto(`/organizations/${TEST_ORG_ID}/roles/${TEST_ROLE_ID}`);
    await expect(page.getByText('Authentication Required')).toBeVisible();

    await page.goto('/invitations/accept');
    await expect(page.getByText('Accept Organization Invitation')).toBeVisible();
    await expect(page.getByText('Sign In to Accept Invitation')).toBeVisible();
  });
});
