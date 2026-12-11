/**
 * lang e2e inside the real ext host: launch Chrome for Testing with the
 * built extension (fresh profile per ext README), open the side-panel page,
 * click the Translate tab and run a full translate round-trip through the
 * MV3 service-worker relay (the net path the preview doesn't exercise).
 *
 * Run from ext/web-ext:  node ../../lang/tools/e2e-ext.mjs
 * Needs lang back on :8787 (and the engine behind it).
 */
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// puppeteer-core lives in ext/web-ext's node_modules — resolve from cwd
const require = createRequire(join(process.cwd(), 'package.json'));
const puppeteer = require('puppeteer-core');

const extensionId = 'bccfmbfkibdelfgfgmmgpebfbpbcmlap';
// resolve against cwd — run from ext/web-ext (like ext's own e2e)
const root = process.cwd();
const chromeBin = join(
    root, 'chrome/mac_arm-158.0.8127.36/chrome-mac-arm64',
    'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
);
const dist = join(root, 'dist');
const userDataDir = mkdtempSync(join(tmpdir(), 'lang-e2e-'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (page, name) =>
    await page.screenshot({ path: join(root, '.e2e', name) });

const browser = await puppeteer.launch({
    executablePath: chromeBin,
    headless: false,
    args: [
        `--user-data-dir=${userDataDir}`,
        `--disable-extensions-except=${dist}`,
        `--load-extension=${dist}`,
        '--remote-debugging-port=9223',
        '--no-first-run',
        '--window-size=500,900',
    ],
});

try {
    // the startup-tab URL opens before the extension registers (chrome-error);
    // open the sidepanel page in a fresh tab instead — CfT allows that via CDP
    const page = await browser.newPage();
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`, {
        waitUntil: 'load',
    });
    await sleep(1500);

    // nav must contain the translator tab
    const navBtns = await page.$$eval('.nav-item', (els) => els.map((e) => e.textContent.trim()));
    console.log('nav:', navBtns.join(' | '));
    if (!navBtns.includes('Translate')) throw new Error('no Translate tab in nav');

    await page.evaluate(() => {
        const btn = [...document.querySelectorAll('.nav-item')].find(
            (e) => e.textContent.trim() === 'Translate'
        );
        btn.click();
    });
    await sleep(2500);
    await shot(page, 'lang-ext-01-tab.png');

    const cardText = () =>
        page.evaluate(() => document.querySelector('[data-card-host]').textContent.replace(/\s+/g, ' '));
    console.log('card:', (await cardText()).slice(0, 120));

    // type into the card's contenteditable and click Translate
    await page.evaluate(() => {
        const host = document.querySelector('[data-card-host]');
        const el = [...host.querySelectorAll('*')].find((e) => e.isContentEditable);
        el.focus();
        document.execCommand('insertText', false, 'the extension test works');
    });
    await sleep(300);
    await page.evaluate(() => {
        const host = document.querySelector('[data-card-host]');
        [...host.querySelectorAll('button')]
            .find((b) => (b.textContent || '').trim().startsWith('Translate'))
            .click();
    });
    await sleep(6000);
    const after = await cardText();
    console.log('after translate:', after.slice(0, 220));
    await shot(page, 'lang-ext-02-translated.png');

    if (!after.includes('тест')) throw new Error('translation did not render in ext');
    console.log('E2E OK: envelope tab + full round-trip through the SW relay');
} finally {
    await browser.close();
}
