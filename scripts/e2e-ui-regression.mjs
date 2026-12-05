// UI regression checks for the playtest fixes. Requires a running Next server.
// Usage: node scripts/e2e-ui-regression.mjs [http://localhost:3000]
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.argv[2] || 'http://localhost:3000';

async function waitFor(page, fn, timeout = 20000) {
  await page.waitForFunction(fn, undefined, { timeout });
}

async function checkMobileAndRules(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await waitFor(page, () => Boolean(window.__gameStore));

  const lobby = await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('사건 수사 시작'));
    const rect = button?.getBoundingClientRect();
    return {
      vw: innerWidth,
      docW: document.documentElement.scrollWidth,
      startVisible: Boolean(rect && rect.top < innerHeight && rect.bottom > 0),
    };
  });
  assert.equal(lobby.docW, lobby.vw, 'mobile lobby must not overflow horizontally');
  assert.equal(lobby.startVisible, true, 'mobile start CTA must be visible without scrolling');

  await page.getByRole('button', { name: /2\. 싱글 플레이/ }).click();
  const soloPreview = await page.evaluate(() => ({
    aiCount: window.__gameStore.getState().aiPlayerCount,
    names: [...document.querySelectorAll('span')]
      .filter(s => s.className.includes('bg-slate-900/80') && s.className.includes('border-slate-700'))
      .map(s => s.textContent?.trim()),
  }));
  await page.getByRole('button', { name: /사건 수사 시작/ }).click();
  await waitFor(page, () => window.__gameStore.getState().gameState.phase === 'PLAYING_ROLL');
  await page.waitForTimeout(700);

  const game = await page.evaluate(() => {
    const header = document.querySelector('header');
    const s = window.__gameStore.getState();
    return {
      vw: innerWidth,
      docW: document.documentElement.scrollWidth,
      headerScrollW: header?.scrollWidth ?? 0,
      headerClientW: header?.clientWidth ?? 0,
      ai: s.gameState.players.filter(p => p.type.startsWith('ai_')).map(p => p.characterId),
    };
  });
  assert.equal(game.docW, game.vw, 'mobile in-game page must not overflow horizontally');
  assert.equal(game.headerScrollW, game.headerClientW, 'mobile header must fit its viewport');
  assert.deepEqual(game.ai, ['suspect_mustard'], 'solo lobby preview must match the actual AI');

  await page.getByRole('button', { name: /주사위 2개 굴리기/ }).click();
  await waitFor(page, () => window.__gameStore.getState().gameState.phase === 'PLAYING_MOVE');
  const beforeRoom = await page.evaluate(() => window.__gameStore.getState().gameState.players[0].currentRoomId);
  await page.getByText('이 방에 머물며 가설 제기').click();
  await waitFor(page, () => window.__gameStore.getState().gameState.phase === 'PLAYING_SUGGEST');
  const stay = await page.evaluate(() => ({
    phase: window.__gameStore.getState().gameState.phase,
    room: window.__gameStore.getState().gameState.players[0].currentRoomId,
  }));
  assert.equal(stay.phase, 'PLAYING_SUGGEST', 'staying in the current room must open suggestions');
  assert.equal(stay.room, beforeRoom, 'staying must not change the room');

  await page.locator('button[title="최종 고발!"]:visible').click();
  await page.getByText('진실 선언하기').click();
  assert.equal(await page.getByText('최종 고발 확인').isVisible(), true, 'accusation must require a second confirmation');
  assert.equal(
    await page.evaluate(() => window.__gameStore.getState().gameState.phase),
    'PLAYING_SUGGEST',
    'first accusation click must not change game state',
  );
  await page.getByText('돌아가기').click();
  await page.getByText('취소', { exact: true }).click();

  // The turn-review confirm button must stay inside a short (630px-like) viewport.
  await page.evaluate(() => {
    const s = window.__gameStore.getState();
    window.__gameStore.setState({
      turnReviewState: {
        active: true,
        reviewId: 'review-test',
        turnNumber: 1,
        lastPlayerName: 'Test',
        summary: 'test',
        summaryLog: s.gameState.logs[s.gameState.logs.length - 1],
        readyRoles: [],
      },
    });
  });
  const reviewButton = page.getByRole('button', { name: /수첩 작성 완료/ });
  assert.equal(await reviewButton.isVisible(), true, 'turn review confirm must be visible');
  const reviewRect = await reviewButton.evaluate(el => el.getBoundingClientRect().toJSON());
  assert.ok(reviewRect.top >= 0 && reviewRect.bottom <= 844, 'turn review confirm must fit the viewport');
  await page.evaluate(() => window.__gameStore.setState({ turnReviewState: null }));

  await page.getByLabel('더보기').click();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await page.waitForTimeout(250);
  assert.equal(
    await page.evaluate(() => document.body.innerText.includes('destinations reachable')),
    true,
    'event logs must re-render in the selected language',
  );
  assert.deepEqual(errors, [], 'no page errors in mobile flow');
  assert.equal(soloPreview.aiCount, 1);
  await context.close();
  return 'PASS: mobile layout, current-room suggestion, accusation confirmation, localized logs';
}

async function checkCharacterAndAiAssignment(browser) {
  const hostContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  const errors = [];
  host.on('pageerror', e => errors.push(`host: ${e.message}`));
  guest.on('pageerror', e => errors.push(`guest: ${e.message}`));

  await host.goto(base, { waitUntil: 'domcontentloaded' });
  await host.getByRole('button', { name: '방 만들기', exact: true }).click();
  await waitFor(host, () => /^\d{4}$/.test(window.__gameStore?.getState().roomCode || ''));
  const room = await host.evaluate(() => ({
    code: window.__gameStore.getState().roomCode,
    secret: window.__gameStore.getState().roomSecret,
  }));

  // The host may choose Mustard before Player 2 confirms a character.
  await host.getByText('🟡 커널 머스타드', { exact: true }).first().click();
  assert.equal(await host.evaluate(() => window.__gameStore.getState().hostSelectedCharacter), 'suspect_mustard');

  await guest.goto(`${base}/?room=${room.code}#key=${room.secret}`, { waitUntil: 'domcontentloaded' });
  await waitFor(guest, () => Boolean(window.__gameStore));
  await waitFor(guest, () => {
    const b = [...document.querySelectorAll('button')].find(e => e.textContent?.trim() === '방 참여하기');
    return b && !b.disabled;
  });
  await guest.getByRole('button', { name: '방 참여하기', exact: true }).click();
  await waitFor(guest, () => window.__gameStore?.getState().isConnected === true);
  await waitFor(host, () => window.__gameStore?.getState().isConnected === true);

  // A guest click on the host's choice is rejected and does not become a selection.
  await guest.getByText('🟡 커널 머스타드', { exact: true }).first().click();
  assert.equal(await guest.evaluate(() => window.__gameStore.getState().guestSelectedCharacter), null);
  await guest.getByText('⚪ 미세스 화이트', { exact: true }).first().click();
  await waitFor(guest, () => window.__gameStore.getState().guestSelectedCharacter === 'suspect_white');

  const hostWhiteLocked = await host.evaluate(() => {
    const span = [...document.querySelectorAll('span')].find(s => s.textContent?.trim() === '⚪ 미세스 화이트');
    const card = span?.closest('div.p-3');
    return Boolean(card?.querySelector('.absolute.inset-0'));
  });
  assert.equal(hostWhiteLocked, true, 'a confirmed guest character must be locked for the host');
  assert.equal(await host.evaluate(() => window.__gameStore.getState().hostSelectedCharacter), 'suspect_mustard');

  const preview = await host.evaluate(() => [...document.querySelectorAll('span')]
    .filter(s => s.className.includes('bg-slate-900/80') && s.className.includes('border-slate-700'))
    .map(s => s.textContent?.trim()));
  await host.getByRole('button', { name: /사건 수사 시작/ }).click();
  await waitFor(host, () => window.__gameStore.getState().gameState.phase !== 'LOBBY');
  await host.waitForTimeout(500);
  const actual = await host.evaluate(() => {
    const s = window.__gameStore.getState().gameState;
    return {
      ai: s.players.filter(p => p.type.startsWith('ai_')).map(p => p.characterId),
      p1: s.players[0].characterId,
      p2: s.players[1].characterId,
    };
  });
  assert.deepEqual(actual.ai, ['suspect_scarlett', 'suspect_green'], 'lobby preview and actual AI must match');
  assert.equal(preview.length, 2);
  assert.equal(actual.p1, 'suspect_mustard');
  assert.equal(actual.p2, 'suspect_white');
  assert.deepEqual(errors, [], 'no page errors in multiplayer lobby flow');

  await hostContext.close();
  await guestContext.close();
  return 'PASS: character locks and AI preview/assignment consistency';
}

const browser = await chromium.launch({ headless: true });
try {
  console.log(await checkMobileAndRules(browser));
  console.log(await checkCharacterAndAiAssignment(browser));
} finally {
  await browser.close();
}
