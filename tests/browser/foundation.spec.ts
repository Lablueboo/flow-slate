import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const localeLabels = { ja: '日本語', th: 'ไทย', en: 'English' } as const;
async function selectHeaderLocale(page: Page, locale: keyof typeof localeLabels) {
  await page.locator('.language-trigger').click();
  await page.getByRole('button', { name: localeLabels[locale], exact: true }).click();
}

const definition = JSON.stringify(
  {
    $schema: 'fixture',
    contentVersion: '1',
    triggers: { Start: {} },
    actions: { Compose: {} },
    future: { preserve: true },
  },
  null,
  2,
);
for (const locale of ['ja', 'th', 'en']) {
  test(`local assets, API and accessibility in ${locale}`, async ({ page, baseURL }) => {
    const external: string[] = [];
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== baseURL) {
        external.push(url.href);
        await route.abort();
      } else await route.continue();
    });
    await page.goto('/#/inspect');
    await selectHeaderLocale(page, locale as keyof typeof localeLabels);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await page.locator('textarea').fill(definition);
    await page.locator('button.inspect').click();
    await expect(page.locator('[role="status"]')).toContainText('1');
    await expect(page.locator('textarea')).toHaveValue(definition);
    await expect(page.locator('button.inspect')).toBeEnabled();
    await page.locator('button.inspect').evaluate(async (button) => {
      await Promise.allSettled(button.getAnimations().map((animation) => animation.finished));
    });
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(scan.violations).toEqual([]);
    expect(external).toEqual([]);
    await page.screenshot({ path: `test-results/foundation-${locale}.png`, fullPage: true });
  });
}
test('locale switching keeps text and persists only the locale', async ({ page }) => {
  await page.goto('/#/inspect');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await page.locator('textarea').fill(definition);
  await selectHeaderLocale(page, 'th');
  await expect(page.locator('textarea')).toHaveValue(definition);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['flowslate:locale']);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'th');
});
test('a delayed inspection cannot publish after a manual change', async ({ page }) => {
  let finish: (() => void) | undefined;
  const gated = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route('**/api/definition/inspect', async (route) => {
    await gated;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, summary: { triggers: 99, actions: 99 } }),
    });
  });
  await page.goto('/#/inspect');
  await page.locator('textarea').fill(definition);
  const request = page.waitForRequest('**/api/definition/inspect');
  await page.locator('button.inspect').click();
  await request;
  await page.locator('textarea').fill('new unsaved text');
  finish?.();
  await expect(page.locator('[role="status"]')).toBeEmpty();
  await expect(page.locator('textarea')).toHaveValue('new unsaved text');
});
