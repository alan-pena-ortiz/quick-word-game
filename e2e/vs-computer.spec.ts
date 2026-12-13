import { expect, test } from '@playwright/test';

test('one player plays a round against the computer and leaves', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('name-input').fill('Alan');
  await page.getByTestId('name-submit').click();

  // No invite link: the round starts at once against the computer.
  await page.getByTestId('play-bot').click();
  await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'PICKING');
  await expect(page.getByText('Compu 🤖').first()).toBeVisible();

  await page.getByTestId('letter-T').click();
  await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'ANSWERING', {
    timeout: 10_000,
  });
  const input = page.getByTestId('answer-input');
  const letter = ((await input.getAttribute('aria-label')) ?? '').trim().slice(-1);
  await input.fill(`${letter}aco`);
  await input.press('Enter');

  // The computer answered with a T word; it then asks for another round by itself.
  await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', /REVEAL|READY_CHECK/, {
    timeout: 10_000,
  });
  const cards = page.locator('[data-testid^="reveal-card-"]');
  await expect(cards).toHaveCount(2);
  await expect(page.getByTestId('ready-status')).toContainText('Compu 🤖', { timeout: 5_000 });

  // Leaving from the results goes back home.
  await page.getByTestId('reveal-leave').click();
  await expect(page.getByTestId('home')).toBeVisible();
});
