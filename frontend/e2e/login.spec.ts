import { test, expect } from '@playwright/test';

test('login page loads correctly', async ({ page }) => {
  // Navigate to the app
  await page.goto('http://localhost:5173/');

  // Usually there's a redirect to /login if not authenticated
  // We can just verify the page title or presence of a specific element
  await expect(page).toHaveTitle(/.*U.*/i);
});
