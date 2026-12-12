import type { Page } from '@playwright/test';

/** Wait for the result of the form submission, never the initial login URL. */
export async function submitWordPressLogin(
  page: Page,
  username: string,
  password: string,
) {
  await page.fill('#user_login', username);
  await page.fill('#user_pass', password);
  await page.locator('#wp-submit').press('Enter');
  await page.locator('body.wp-admin, #login_error').first().waitFor({
    state: 'attached',
    timeout: 20_000,
  });
  const errors = await page.locator('#login_error').allTextContents();
  if (errors.length) {
    throw new Error(`WordPress login failed: ${errors.join(' ')}`);
  }
}
