import { expect, test, type Page } from '@playwright/test';

async function enterName(page: Page, name: string): Promise<void> {
  await page.getByTestId('name-input').fill(name);
  await page.getByTestId('name-submit').click();
}

/** Collects Content-Security-Policy violations reported by the browser. */
function watchCsp(page: Page, violations: string[]): void {
  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) violations.push(message.text());
  });
}

function revealCard(page: Page, word: string) {
  return page.locator('[data-testid^="reveal-card-"]', { hasText: word });
}

test('two players play a full round and see each other’s answers', async ({ browser }) => {
  const alanContext = await browser.newContext();
  const andreaContext = await browser.newContext();
  const alan = await alanContext.newPage();
  const andrea = await andreaContext.newPage();
  const cspViolations: string[] = [];
  watchCsp(alan, cspViolations);
  watchCsp(andrea, cspViolations);

  // Alan creates a room and shares the link.
  await alan.goto('/');
  await enterName(alan, 'Alan');
  await alan.getByTestId('create-room').click();
  const link = (await alan.getByTestId('room-link').textContent())?.trim() ?? '';
  expect(link).toMatch(/\/s\/[a-z0-9]+$/);

  // Andrea opens the invitation link.
  await andrea.goto(link);
  await enterName(andrea, 'Andrea');

  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'PICKING');
  }

  // Alan picks K for Andrea; Andrea picks Ñ for Alan.
  await alan.getByTestId('letter-K').click();
  await andrea.getByTestId('letter-Ñ').click();

  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'ANSWERING', {
      timeout: 10_000,
    });
  }

  // Alan answers correctly with Enter; Andrea answers with the wrong letter
  // and relies on the auto-submit when the timer reaches 0.
  await alan.getByTestId('answer-input').fill('ñandú');
  await alan.getByTestId('answer-input').press('Enter');
  await andrea.getByTestId('answer-input').fill('mesa');

  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'REVEAL', {
      timeout: 10_000,
    });
    await expect(revealCard(page, 'ñandú')).toHaveAttribute('data-valid', 'true');
    await expect(revealCard(page, 'mesa')).toHaveAttribute('data-valid', 'false');
  }

  // Both ask for another round and a new picking phase starts.
  await alan.getByTestId('play-again').click();
  await andrea.getByTestId('play-again').click();
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'PICKING');
  }

  // The secret player id from localStorage must never be shown to the opponent.
  const alanSecret = await alan.evaluate(() => localStorage.getItem('qwg.player') ?? '');
  const alanId = (JSON.parse(alanSecret) as { playerId: string }).playerId;
  expect(await andrea.content()).not.toContain(alanId);

  expect(cspViolations).toEqual([]);
  await alanContext.close();
  await andreaContext.close();
});
