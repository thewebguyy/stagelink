import { test, expect } from '@playwright/test';

test.describe('StageLink Dashboard — Disconnection & Recovery', () => {
  test('two simultaneous clients reflect companion/OBS state and recover', async ({ browser }) => {
    const context1 = await browser.newContext();
    const context2 = await browser.newContext();
    const page1 = await context1.newPage();
    const page2 = await context2.newPage();

    await page1.goto('/');
    await page2.goto('/');

    await expect(page1.getByTestId('companion-status-badge')).toContainText('Companion Online');
    await expect(page2.getByTestId('companion-status-badge')).toContainText('Companion Online');
    await expect(page1.getByTestId('obs-status-badge')).toContainText('OBS Connected');
    await expect(page2.getByTestId('obs-status-badge')).toContainText('OBS Connected');

    // Simulate network/WebSocket interruption on page1
    await context1.setOffline(true);
    await expect(page1.getByTestId('companion-status-badge')).toContainText('Companion Offline', {
      timeout: 10000,
    });
    await expect(page1.getByTestId('companion-offline-banner')).toBeVisible();

    // Restore connectivity on page1 and verify automatic recovery
    await context1.setOffline(false);
    await expect(page1.getByTestId('companion-status-badge')).toContainText('Companion Online', {
      timeout: 10000,
    });
    await expect(page1.getByTestId('obs-status-badge')).toContainText('OBS Connected', {
      timeout: 10000,
    });

    await context1.close();
    await context2.close();
  });
});
