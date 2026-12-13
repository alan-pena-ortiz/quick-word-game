import { expect, test, type Page } from '@playwright/test';

async function enterName(page: Page, name: string): Promise<void> {
  await page.getByTestId('name-input').fill(name);
  await page.getByTestId('name-submit').click();
}

async function playerIdOf(page: Page): Promise<string> {
  const raw = await page.evaluate(() => localStorage.getItem('qwg.player'));
  const identity = JSON.parse(raw ?? '{}') as { playerId?: string };
  expect(identity.playerId).toBeTruthy();
  return identity.playerId as string;
}

test('two players play a full round and see each other’s answers', async ({ browser }) => {
  const alanContext = await browser.newContext();
  const andreaContext = await browser.newContext();
  const alan = await alanContext.newPage();
  const andrea = await andreaContext.newPage();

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

  const alanId = await playerIdOf(alan);
  const andreaId = await playerIdOf(andrea);

  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'REVEAL', {
      timeout: 10_000,
    });
    const alanCard = page.getByTestId(`reveal-card-${alanId}`);
    const andreaCard = page.getByTestId(`reveal-card-${andreaId}`);
    await expect(alanCard).toHaveAttribute('data-valid', 'true');
    await expect(alanCard).toContainText('ñandú');
    await expect(andreaCard).toHaveAttribute('data-valid', 'false');
    await expect(andreaCard).toContainText('mesa');
  }

  // Both ask for another round and a new picking phase starts.
  await alan.getByTestId('play-again').click();
  await andrea.getByTestId('play-again').click();
  for (const page of [alan, andrea]) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', 'PICKING');
  }

  await alanContext.close();
  await andreaContext.close();
});
