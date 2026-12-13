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

/** Reveal card of a player, found by the name in its header. */
function cardOf(page: Page, name: string) {
  return page
    .locator('[data-testid^="reveal-card-"]')
    .filter({ has: page.locator('.reveal-card__name', { hasText: name }) });
}

test('two players: a right first word wins, a wrong one loses, time up has no winner', async ({
  browser,
}) => {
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

  // Round 1. Andrea is still typing when Alan sends a right word: his word ends
  // the round for both and he wins. Andrea's unsent text is never sent.
  await andrea.getByTestId('answer-input').fill('mesa');
  await alan.getByTestId('answer-input').fill('ñandú');
  await alan.getByTestId('answer-input').press('Enter');

  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'REVEAL', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('round-outcome')).toHaveAttribute('data-reason', 'VALID_WORD');
    await expect(revealCard(page, 'ñandú')).toHaveAttribute('data-state', 'valid');
    await expect(revealCard(page, 'ñandú')).toHaveAttribute('data-winner', 'true');
    await expect(cardOf(page, 'Andrea')).toHaveAttribute('data-state', 'none');
    await expect(page.getByText('“mesa”')).toHaveCount(0);
  }
  await expect(alan.getByTestId('round-outcome')).toHaveAttribute('data-result', 'you');
  await expect(alan.getByTestId('round-outcome')).toContainText('¡Ganaste!');
  await expect(andrea.getByTestId('round-outcome')).toHaveAttribute('data-result', 'opponent');
  await expect(andrea.getByTestId('round-outcome')).toContainText('¡Ganó Alan!');

  // Both ask for another round and a new picking phase starts.
  await alan.getByTestId('play-again').click();
  await andrea.getByTestId('play-again').click();
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'PICKING');
  }

  // Round 2. Andrea rushes a word with the wrong letter: Alan wins without typing.
  await alan.getByTestId('letter-B').click();
  await andrea.getByTestId('letter-C').click();
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'ANSWERING', {
      timeout: 10_000,
    });
  }
  await andrea.getByTestId('answer-input').fill('Zapato');
  await andrea.getByTestId('answer-input').press('Enter');
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'REVEAL', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('round-outcome')).toHaveAttribute('data-reason', 'INVALID_WORD');
    await expect(revealCard(page, 'Zapato')).toHaveAttribute('data-state', 'invalid');
    await expect(revealCard(page, 'Zapato')).toHaveAttribute('data-winner', 'false');
  }
  await expect(alan.getByTestId('round-outcome')).toHaveAttribute('data-result', 'you');
  await expect(andrea.getByTestId('round-outcome')).toHaveAttribute('data-result', 'opponent');
  await expect(andrea.getByTestId('round-outcome')).toContainText('no empieza con B');

  // Round 3. Nobody sends a word: time runs out and nobody wins.
  await alan.getByTestId('play-again').click();
  await andrea.getByTestId('play-again').click();
  await alan.getByTestId('letter-D').click();
  await andrea.getByTestId('letter-E').click();
  await alan.getByTestId('answer-input').fill('sin enviar');
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('round-outcome')).toHaveAttribute('data-reason', 'TIME_UP', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('round-outcome')).toHaveAttribute('data-result', 'none');
    await expect(page.getByText('“sin enviar”')).toHaveCount(0);
  }

  // The secret player id from localStorage must never be shown to the opponent.
  const alanSecret = await alan.evaluate(() => localStorage.getItem('qwg.player') ?? '');
  const alanId = (JSON.parse(alanSecret) as { playerId: string }).playerId;
  expect(await andrea.content()).not.toContain(alanId);

  expect(cspViolations).toEqual([]);
  await alanContext.close();
  await andreaContext.close();
});
