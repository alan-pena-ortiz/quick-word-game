import { expect, test, type Page } from '@playwright/test';

async function enterName(page: Page, name: string): Promise<void> {
  await page.getByTestId('name-input').fill(name);
  await page.getByTestId('name-submit').click();
}

test('a friend joins by typing the room code', async ({ browser }) => {
  const alan = await (await browser.newContext()).newPage();
  const andrea = await (await browser.newContext()).newPage();

  // Alan creates a room and reads the code aloud.
  await alan.goto('/');
  await enterName(alan, 'Alan');
  await alan.getByTestId('create-room').click();
  const shown = (await alan.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(shown).toMatch(/^[A-Z2-9]{6}$/);

  // Andrea first mistypes a code that does not exist.
  await andrea.goto('/');
  await enterName(andrea, 'Andrea');
  const wrong = shown === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA';
  await andrea.getByTestId('join-code-input').fill(wrong);
  await andrea.getByTestId('join-code-submit').click();
  await expect(andrea.getByTestId('room-not-found')).toBeVisible();

  // Back home, she types the right code in lowercase with a space in the middle.
  await andrea.goto('/');
  const typed = `${shown.slice(0, 3)} ${shown.slice(3)}`.toLowerCase();
  await andrea.getByTestId('join-code-input').fill(typed);
  await andrea.getByTestId('join-code-submit').click();

  await expect(andrea).toHaveURL(new RegExp(`/s/${shown.toLowerCase()}$`));
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'PICKING');
  }
});
