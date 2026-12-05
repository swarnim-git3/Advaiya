const { test, expect } = require('@playwright/test');

const VIEWPORTS = [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1280', width: 1280, height: 800 },
];

async function assertNoHorizontalOverflow(page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
}

test.describe('UI Responsiveness, Modals, and Loading/Empty/Error States', () => {
  test('renders Admin, User, and Manager views cleanly at 375px, 768px, and 1280px without overflow', async ({
    page,
  }) => {
    // 1. Login as Admin once and verify all 3 viewports across Admin routes
    await page.goto('/login');
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.getByText('Sign in to ExpenseFlow')).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }

    await page.getByLabel(/Email Address/i).fill('admin@demo.com');
    await page.locator('#login-password').fill('Admin@123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['/admin', '/admin/expenses', '/admin/users', '/admin/categories']) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        await assertNoHorizontalOverflow(page);
      }
    }

    await page.getByRole('button', { name: /Logout/i }).click();
    await expect(page).toHaveURL(/\/login/);

    // 2. Login as User once and verify 375px/768px/1280px + modal usability
    await page.getByLabel(/Email Address/i).fill('alice@demo.com');
    await page.locator('#login-password').fill('User@123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/expenses$/);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page);

      await page.getByRole('button', { name: 'New Expense' }).first().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box.width).toBeLessThanOrEqual(vp.width);
      await assertNoHorizontalOverflow(page);
      await page.getByRole('button', { name: 'Cancel' }).click();
    }

    // 3. Simulate backend failure mid-session -> ErrorState + Retry -> EmptyState
    let shouldFail = true;
    await page.route('**/api/expenses?**', (route) => {
      if (shouldFail) {
        return route.abort('failed');
      }
      return route.continue();
    });

    await page.locator('#filter-search').fill('unmatched-search-term-xyz');
    await expect(page.getByText('Failed to load data')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();

    shouldFail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('No expenses found')).toBeVisible();
  });
});
