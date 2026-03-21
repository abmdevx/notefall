import { test, expect } from '@playwright/test';

test('Open Google and search', async ({ page }) => {
  await page.goto('https://www.google.com');

  await page.fill('textarea[name="q"]', 'Playwright automation');
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/search/);
});