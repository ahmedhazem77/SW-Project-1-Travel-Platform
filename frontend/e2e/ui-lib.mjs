import { chromium } from 'playwright-core';
import { WEB, check } from './lib.mjs';
export async function launch() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME ?? `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome` });
  return browser;
}
export async function newCtx(browser, w = 1280, h = 900) { return browser.newContext({ viewport: { width: w, height: h } }); }
export async function dump(page) {
  return page.evaluate(() => {
    const t = (e) => (e.innerText || e.value || e.placeholder || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    return {
      url: location.pathname + location.search,
      h: [...document.querySelectorAll('h1,h2,h3')].map(t).slice(0, 12),
      inputs: [...document.querySelectorAll('input,textarea,select')].map((e) => `${e.tagName.toLowerCase()}[${e.type ?? ''}|${e.name || e.id || ''}|${e.labels?.[0]?.innerText?.trim().slice(0, 30) ?? e.placeholder ?? ''}]`).slice(0, 25),
      buttons: [...document.querySelectorAll('button,a[role=button]')].map(t).filter(Boolean).slice(0, 25),
      links: [...document.querySelectorAll('a[href]')].map((a) => t(a) + '>' + a.getAttribute('href')).slice(0, 25),
    };
  });
}
export { WEB };
