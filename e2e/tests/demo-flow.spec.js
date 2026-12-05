const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0XQAAAAASUVORK5CYII=',
  'base64'
);

async function loginThroughUI(page, email, password) {
  await page.goto('/login');
  await page.getByLabel(/Email Address/i).fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

async function logoutThroughUI(page) {
  await page.getByRole('button', { name: /Logout/i }).click();
  await expect(page).toHaveURL(/\/login/);
}

test.describe('End-to-End Demo Flow (Admin -> User -> Manager -> Admin)', () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const managerEmail = `e2e-mgr-${suffix}@demo.com`;
  const managerPass = 'ManagerPass@123';
  const managerName = `E2E Manager ${suffix}`;
  const userEmail = `e2e-usr-${suffix}@demo.com`;
  const userPass = 'UserPass@123';
  const userName = `E2E User ${suffix}`;

  test('completes full lifecycle a–g with zero console/page errors', async ({
    page,
    browser,
  }) => {
    const consoleErrors = [];
    const pageErrors = [];
    let expectingInactive403 = false;
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Browser logs network 403 when step (g) intentionally tests deactivated login
        if (expectingInactive403 && text.includes('403 (Forbidden)')) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // a. Admin logs in -> creates a new manager and a new user -> sees dashboard
    await loginThroughUI(page, 'admin@demo.com', 'Admin@123');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Admin Insights')).toBeVisible();

    await page.getByRole('link', { name: 'Users' }).click();
    await expect(page).toHaveURL(/\/admin\/users/);

    // Create manager
    await page.getByRole('button', { name: 'Create User' }).click();
    await page.locator('#admin-user-form').getByLabel(/Full Name/i).fill(managerName);
    await page.locator('#admin-user-form').getByLabel(/Email Address/i).fill(managerEmail);
    await page.locator('#admin-user-form').getByLabel(/^Role/i).selectOption('manager');
    await page.locator('#admin-user-form').getByLabel(/Password/i).fill(managerPass);
    await page.locator('button[form="admin-user-form"]').click();
    await expect(page.getByRole('table').getByText(managerEmail)).toBeVisible();

    // Create user assigned to new manager
    await page.getByRole('button', { name: 'Create User' }).click();
    await page.locator('#admin-user-form').getByLabel(/Full Name/i).fill(userName);
    await page.locator('#admin-user-form').getByLabel(/Email Address/i).fill(userEmail);
    await page.locator('#admin-user-form').getByLabel(/^Role/i).selectOption('user');
    const mgrSelect = page.locator('#admin-user-form').getByLabel(/Assigned Manager/i);
    await expect(mgrSelect.locator('option', { hasText: managerName })).toHaveCount(1);
    const mgrOptionVal = await mgrSelect
      .locator('option', { hasText: managerName })
      .getAttribute('value');
    await mgrSelect.selectOption(mgrOptionVal);
    await page.locator('#admin-user-form').getByLabel(/Password/i).fill(userPass);
    await page.locator('button[form="admin-user-form"]').click();
    await expect(page.getByRole('table').getByText(userEmail)).toBeVisible();

    // Go back to Dashboard
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Requests Today')).toBeVisible();

    await logoutThroughUI(page);

    // b. New user logs in -> submits expense #1 with receipt -> sees Pending
    await loginThroughUI(page, userEmail, userPass);
    await expect(page).toHaveURL(/\/expenses$/);

    const rejectedRemarks = `E2E Reject Claim ${suffix}`;
    await page.getByRole('button', { name: 'New Expense' }).first().click();
    await page.locator('#expense-form').getByLabel(/Amount/i).fill('150.00');
    await page.locator('#expense-remarks').fill(rejectedRemarks);
    await page.locator('#expense-receipt').setInputFiles({
      name: 'receipt.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    });
    await page.locator('button[form="expense-form"]').click();

    const rejectedRow = page.locator('tr', { hasText: rejectedRemarks });
    await expect(rejectedRow).toBeVisible();
    await expect(rejectedRow.getByText('pending')).toBeVisible();

    await logoutThroughUI(page);

    // c. Manager logs in -> tries reject WITHOUT remarks (blocked) -> rejects with remarks
    await loginThroughUI(page, managerEmail, managerPass);
    await expect(page).toHaveURL(/\/manager$/);

    const mgrPendingRow = page.locator('tr', { hasText: rejectedRemarks });
    await expect(mgrPendingRow).toBeVisible();
    await mgrPendingRow.getByRole('button', { name: 'Review' }).click();

    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(
      page.getByText(/Remarks \(at least 3 characters\) are required/i)
    ).toBeVisible();

    const rejectionNote = `Missing GST breakdown ${suffix}`;
    await page.locator('#manager-review-remarks').fill(rejectionNote);
    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, Reject', exact: true }).click();
    await expect(page.locator('tr', { hasText: rejectedRemarks })).toHaveCount(0);

    await logoutThroughUI(page);

    // d. User sees Rejected + remarks -> edits blocked -> submits new expense #2
    await loginThroughUI(page, userEmail, userPass);
    await expect(page).toHaveURL(/\/expenses$/);

    const userRejectedRow = page.locator('tr', { hasText: rejectedRemarks });
    await expect(userRejectedRow.getByText('rejected')).toBeVisible();
    await expect(userRejectedRow.getByText(rejectionNote)).toBeVisible();
    await expect(userRejectedRow.getByRole('button', { name: 'Edit' })).toHaveCount(0);

    // Verify detail modal also has no Edit / Cancel buttons
    await userRejectedRow.getByRole('button', { name: 'View' }).click();
    await expect(page.getByText('Expense Details')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel Expense' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    const approvedRemarks = `E2E Approve Claim ${suffix}`;
    await page.getByRole('button', { name: 'New Expense' }).first().click();
    await page.locator('#expense-form').getByLabel(/Amount/i).fill('275.50');
    await page.locator('#expense-remarks').fill(approvedRemarks);
    await page.locator('button[form="expense-form"]').click();
    await expect(page.locator('tr', { hasText: approvedRemarks })).toBeVisible();

    // Keep an extra context logged in as this user to test step (g) session invalidation
    const userContext = await browser.newContext();
    const activeUserPage = await userContext.newPage();
    await loginThroughUI(activeUserPage, userEmail, userPass);
    await expect(activeUserPage).toHaveURL(/\/expenses$/);

    await logoutThroughUI(page);

    // e. Manager approves the new expense
    await loginThroughUI(page, managerEmail, managerPass);
    await expect(page).toHaveURL(/\/manager$/);

    const mgrApproveRow = page.locator('tr', { hasText: approvedRemarks });
    await expect(mgrApproveRow).toBeVisible();
    await mgrApproveRow.getByRole('button', { name: 'Review' }).click();
    await page.locator('#manager-review-remarks').fill('Approved for sprint travel');
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, Approve', exact: true }).click();
    await expect(page.locator('tr', { hasText: approvedRemarks })).toHaveCount(0);

    await logoutThroughUI(page);

    // f. Admin dashboard shows updated insights & CSV export downloads with the rows
    await loginThroughUI(page, 'admin@demo.com', 'Admin@123');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Admin Insights')).toBeVisible();

    await page.getByRole('link', { name: 'All Expenses' }).click();
    await expect(page).toHaveURL(/\/admin\/expenses/);
    await expect(page.locator('tr', { hasText: approvedRemarks })).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    const csvPath = await download.path();
    const csvContent = fs.readFileSync(csvPath, 'utf8');
    expect(csvContent).toContain(approvedRemarks);
    expect(csvContent).toContain(rejectedRemarks);

    // g. Admin deactivates the user -> user cannot log in and existing session is rejected
    await page.getByRole('link', { name: 'Users' }).click();
    const adminUserRow = page.locator('tr', { hasText: userEmail });
    await expect(adminUserRow).toBeVisible();
    await adminUserRow.getByRole('button', { name: 'Deactivate', exact: true }).click();
    await page.getByRole('button', { name: 'Deactivate', exact: true }).last().click();
    await expect(adminUserRow.getByText('Inactive')).toBeVisible();

    // Existing session on activeUserPage must now be rejected (403 on /api/auth/me -> redirected to /login)
    const [apiRes] = await Promise.all([
      activeUserPage.waitForResponse((r) => r.url().includes('/api/auth/me')),
      activeUserPage.reload(),
    ]);
    expect(apiRes.status()).toBe(403);
    await expect(activeUserPage).toHaveURL(/\/login/);
    await userContext.close();

    // Deactivated user cannot log in
    expectingInactive403 = true;
    await logoutThroughUI(page);
    await loginThroughUI(page, userEmail, userPass);
    await expect(page.getByRole('alert')).toContainText(/deactivated/i);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
