import { test, expect } from '@playwright/test';

test.describe('StageLink Dashboard — Real OBS Integration', () => {
  test('loads dashboard, displays live OBS connection and scenes, and switches scenes', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByTestId('companion-status-badge')).toContainText('Companion Online');
    await expect(page.getByTestId('obs-status-badge')).toContainText('OBS Connected');

    const programScene = page.getByTestId('current-program-scene');
    await expect(programScene).toBeVisible();
    const initialScene = (await programScene.textContent())?.trim() ?? '';
    expect(initialScene.length).toBeGreaterThan(0);

    const targetScene = initialScene === 'Scene 3' ? 'Scene 2' : 'Scene 3';

    await expect(page.getByTestId(`scene-button-${initialScene}`)).toHaveAttribute(
      'data-active',
      'true'
    );

    await page.getByTestId(`scene-button-${targetScene}`).click();

    await expect(programScene).toHaveText(targetScene, { timeout: 10000 });
    await expect(page.getByTestId(`scene-button-${targetScene}`)).toHaveAttribute(
      'data-active',
      'true'
    );

    // Restore original scene
    await page.getByTestId(`scene-button-${initialScene}`).click();
    await expect(programScene).toHaveText(initialScene, { timeout: 10000 });
  });

  test('synchronizes scene changes across two simultaneous browser clients', async ({
    browser,
  }) => {
    const context1 = await browser.newContext();
    const context2 = await browser.newContext();
    const page1 = await context1.newPage();
    const page2 = await context2.newPage();

    await page1.goto('/');
    await page2.goto('/');

    await expect(page1.getByTestId('obs-status-badge')).toContainText('OBS Connected');
    await expect(page2.getByTestId('obs-status-badge')).toContainText('OBS Connected');

    const initialScene =
      (await page1.getByTestId('current-program-scene').textContent())?.trim() ?? '';
    const targetScene = initialScene === 'Scene 3' ? 'Scene 2' : 'Scene 3';

    await page1.getByTestId(`scene-button-${targetScene}`).click();

    await expect(page2.getByTestId('current-program-scene')).toHaveText(targetScene, {
      timeout: 10000,
    });

    // Restore original scene
    await page1.getByTestId(`scene-button-${initialScene}`).click();
    await expect(page2.getByTestId('current-program-scene')).toHaveText(initialScene, {
      timeout: 10000,
    });

    await context1.close();
    await context2.close();
  });

  test('renders cleanly on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByTestId('obs-status-badge')).toContainText('OBS Connected');
    await expect(page.getByTestId('current-program-scene')).toBeVisible();
  });
});
