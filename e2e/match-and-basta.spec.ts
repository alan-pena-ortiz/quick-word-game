import { expect, test, type Browser, type Page } from '@playwright/test';

async function enterName(page: Page, name: string): Promise<void> {
  await page.getByTestId('name-input').fill(name);
  await page.getByTestId('name-submit').click();
}

/** Alan creates a room with the given options; Andrea joins through the link. */
async function openRoom(
  browser: Browser,
  choose: (page: Page) => Promise<void>,
  summary: string[],
): Promise<{ alan: Page; andrea: Page; close: () => Promise<void> }> {
  const alanContext = await browser.newContext();
  const andreaContext = await browser.newContext();
  const alan = await alanContext.newPage();
  const andrea = await andreaContext.newPage();

  await alan.goto('/');
  await enterName(alan, 'Alan');
  await choose(alan);
  await alan.getByTestId('create-room').click();
  const link = (await alan.getByTestId('room-link').textContent())?.trim() ?? '';
  // The waiting room summarizes the settings until the opponent arrives.
  for (const text of summary) await expect(alan.getByTestId('match-summary')).toContainText(text);
  await andrea.goto(link);
  await enterName(andrea, 'Andrea');

  return {
    alan,
    andrea,
    close: async () => {
      await alanContext.close();
      await andreaContext.close();
    },
  };
}

async function expectPhase(pages: Page[], phase: string): Promise<void> {
  for (const page of pages) {
    await expect(page.getByTestId('phase')).toHaveAttribute('data-phase', phase, {
      timeout: 15_000,
    });
  }
}

/** Score shown on `page` for the player whose row contains `name`. */
function scoreOf(page: Page, name: string) {
  return page.locator('.scoreboard__row', { hasText: name }).locator('[data-testid^="score-"]');
}

test('a 3-round match keeps score and announces the winner', async ({ browser }) => {
  const { alan, andrea, close } = await openRoom(
    browser,
    async (page) => {
      await page.getByTestId('rounds-3').click();
      await page.getByTestId('write-4').click();
    },
    ['3 rondas', '4 s para escribir'],
  );
  const both = [alan, andrea];

  /** Plays one round: Alan picks K for Andrea, Andrea picks M for Alan; `winner` sends a right word. */
  async function playRound(winner: Page, word: string): Promise<void> {
    await expectPhase(both, 'PICKING');
    await alan.getByTestId('letter-K').click();
    await andrea.getByTestId('letter-M').click();
    await expectPhase(both, 'ANSWERING');
    await winner.getByTestId('answer-input').fill(word);
    await winner.getByTestId('answer-input').press('Enter');
    await expectPhase(both, 'REVEAL');
  }

  // Round 1: Alan wins.
  await playRound(alan, 'mango');
  for (const page of both) {
    await expect(page.getByTestId('match-progress')).toHaveText('Ronda 1 de 3');
    await expect(scoreOf(page, 'Alan')).toHaveText('1');
    await expect(scoreOf(page, 'Andrea')).toHaveText('0');
    await expect(page.getByTestId('match-winner')).toHaveCount(0);
    await page.getByTestId('play-again').click();
  }

  // Round 2: Andrea wins.
  await playRound(andrea, 'kiwi');
  for (const page of both) {
    await expect(page.getByTestId('match-progress')).toHaveText('Ronda 2 de 3');
    await expect(scoreOf(page, 'Alan')).toHaveText('1');
    await expect(scoreOf(page, 'Andrea')).toHaveText('1');
    await page.getByTestId('play-again').click();
  }

  // Round 3: Alan wins the round and the match, 2 to 1.
  await playRound(alan, 'mesa');
  for (const page of both) {
    await expect(page.getByTestId('match-progress')).toHaveText('Ronda 3 de 3');
    await expect(scoreOf(page, 'Alan')).toHaveText('2');
    await expect(scoreOf(page, 'Andrea')).toHaveText('1');
    await expect(page.getByTestId('play-again')).toHaveText('Nueva partida');
  }
  await expect(alan.getByTestId('match-winner')).toHaveAttribute('data-result', 'you');
  await expect(alan.getByTestId('match-winner')).toContainText('¡Ganaste la partida!');
  await expect(andrea.getByTestId('match-winner')).toHaveAttribute('data-result', 'opponent');
  await expect(andrea.getByTestId('match-winner')).toContainText('¡Alan ganó la partida!');

  // A new match starts from zero.
  for (const page of both) await page.getByTestId('play-again').click();
  await expectPhase(both, 'PICKING');
  await alan.getByTestId('letter-K').click();
  await andrea.getByTestId('letter-M').click();
  await expectPhase(both, 'ANSWERING');
  await alan.getByTestId('answer-input').fill('mar');
  await alan.getByTestId('answer-input').press('Enter');
  await expectPhase(both, 'REVEAL');
  await expect(alan.getByTestId('match-progress')).toHaveText('Ronda 1 de 3');
  await expect(scoreOf(alan, 'Andrea')).toHaveText('0');
  await expect(scoreOf(alan, 'Alan')).toHaveText('1');

  await close();
});

test('Basta: both players get the same letter and topic, and can skip them together', async ({
  browser,
}) => {
  const { alan, andrea, close } = await openRoom(
    browser,
    async (page) => {
      await page.getByTestId('mode-basta').click();
      // The computer cannot play Basta.
      await expect(page.getByTestId('play-bot')).toHaveCount(0);
    },
    ['¡Basta!'],
  );
  const both = [alan, andrea];

  // There is no picking phase: the round goes straight to the countdown.
  // Both players skip the first letter and topic: a new pair is dealt.
  const skipped = (await alan.getByTestId('round-topic').textContent()) ?? '';
  await alan.getByTestId('skip-button').click();
  await expect(andrea.getByTestId('skip-button')).toHaveAttribute('data-opponent-voted', 'true');
  await expect(alan.getByTestId('skip-button')).toHaveAttribute('data-voted', 'true');
  await andrea.getByTestId('skip-button').click();
  for (const page of both) {
    await expect(page.getByTestId('round-topic')).not.toHaveText(skipped);
  }

  await expectPhase(both, 'ANSWERING');
  const topic = (await alan.getByTestId('round-topic').textContent()) ?? '';
  expect(topic.length).toBeGreaterThan(0);
  await expect(andrea.getByTestId('round-topic')).toHaveText(topic);

  const letter = ((await alan.getByTestId('your-letter').textContent()) ?? '').trim();
  expect(letter).toMatch(/^[A-Z]$/);
  expect('KQWXY').not.toContain(letter);
  await expect(andrea.getByTestId('your-letter')).toHaveText(letter);

  await andrea.getByTestId('answer-input').fill(`${letter.toLowerCase()}ojo`);
  await andrea.getByTestId('answer-input').press('Enter');
  await expectPhase(both, 'REVEAL');
  for (const page of both) {
    await expect(page.getByTestId('round-outcome')).toHaveAttribute('data-reason', 'VALID_WORD');
    await expect(page.getByTestId('reveal-topic')).toContainText(`Letra ${letter}`);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
  }
  await expect(andrea.getByTestId('round-outcome')).toHaveAttribute('data-result', 'you');
  await expect(scoreOf(alan, 'Andrea')).toHaveText('1');

  await close();
});
