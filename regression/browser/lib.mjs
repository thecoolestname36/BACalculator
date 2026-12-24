// Shared helpers for the regression scripts: drive headless Chromium over the DevTools protocol and record PASS/FAIL
// lines. Configuration (all optional): CDP_PORT (9444), APP_PORT (8321), REG_RUN (../run).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT = path.resolve(here, '..');
export const RUN = process.env.REG_RUN ?? path.join(PROJECT, 'run');
export const CDP = `http://127.0.0.1:${process.env.CDP_PORT ?? 9444}`;
export const APP_URL = `http://127.0.0.1:${process.env.APP_PORT ?? 8321}/alcohol_absorption_elimination_simulator.html`;
/** The frozen clock most scripts run on (the app's ?time= debug override): 8 PM local time on a fixed date. */
export const T0 = '2026-06-15T20:00:00';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

let failures = 0;
/** Records one check. Every line also goes to run/results.log, which run-all.sh summarises. */
export function ok(id, pass, detail = '') {
  const line = `${pass ? 'PASS' : 'FAIL'}  ${id}${detail ? '  — ' + String(detail).replace(/\s*\n\s*/g, ' | ') : ''}`;
  console.log(line);
  fs.mkdirSync(RUN, { recursive: true });
  fs.appendFileSync(path.join(RUN, 'results.log'), line + '\n');
  if (!pass) failures++;
}
/** Ends a script: exit code 1 when any check failed. */
export function done() { process.exit(failures ? 1 : 0); }

/** Approximate equality for the math checks: |a-b| <= tol. */
export const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

/**
 * Opens a new tab (phone-sized) on the app and waits until it has initialised. Options:
 * { time: 'YYYY-MM-DDTHH:MM:SS' | 'HH:MM' } freezes the app's clock (the ?time= debug override); T0 by default.
 * { query: 'a=b' } appends more query parameters. { init: '<js>' } runs a script before the app starts (e.g. to stage
 * localStorage). { chart: true } also waits for Chart.js (a CDN script) to be ready.
 *
 * { fresh: false } keeps whatever the profile already holds. By default a tab starts from empty localStorage, because
 * the app now remembers the drink list and the presets, and one script's leftovers would otherwise reappear in the
 * next. Pass fresh: false when the point of the check is that something survived a reload; `init` runs after the
 * clear, so staging storage works either way.
 */
export async function open({ time = T0, query = '', init = '', chart = false, fresh = true } = {}) {
  const url = APP_URL + '?' + [time ? `time=${encodeURIComponent(time)}` : '', query].filter(Boolean).join('&');
  const t = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0; const pending = {}; const listeners = {};
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending[m.id]) pending[m.id](m.result ?? m.error); else if (m.method) for (const f of listeners[m.method] ?? []) f(m.params); };
  await new Promise(r => ws.onopen = r);
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 892, deviceScaleFactor: 1, mobile: true });

  // Page errors: every uncaught exception and console.error, so scripts can show the page ran clean.
  const errors = [];
  await send('Runtime.enable');
  listeners['Runtime.exceptionThrown'] = [p => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'exception')];
  listeners['Runtime.consoleAPICalled'] = [p => { if (p.type === 'error') errors.push(p.args?.map(a => a.value ?? a.description).join(' ')); }];

  await send('Page.enable');
  const bootstrap = (fresh ? 'try { localStorage.clear(); } catch (e) {}\n' : '') + init;
  if (bootstrap) await send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrap });
  await send('Page.navigate', { url });

  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }))?.result?.value;
  const page = {
    ev,
    send,
    errors: () => errors.slice(),
    text: () => ev('document.body.innerText'),
    /** Sets an input's value as a user would: value, then an input event (the app recalculates on input). */
    setValue: (sel, value) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.value=${JSON.stringify(String(value))}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return true})()`),
    click: sel => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true})()`),
    waitFor: async (expr, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return true; await sleep(250); } return false; },
    close: () => fetch(`${CDP}/json/close/${t.id}`),
  };
  // updateCalculations is a hoisted function declaration and timelineContainer
  // is static markup, so both exist the moment the script parses — before
  // DOMContentLoaded has loaded the presets or restored the saved evening.
  // Waiting for a preset button is waiting for that handler to have run.
  const up = await page.waitFor(`typeof updateCalculations === 'function'
    && !!document.getElementById('timelineContainer')
    && document.querySelectorAll('#presetsButtonGroup button').length > 0`, 30000);
  if (!up) throw new Error(`The app did not initialise at ${url}`);
  if (chart) {
    const ready = await page.waitFor(`typeof Chart !== 'undefined'`, 30000);
    if (!ready) throw new Error('Chart.js (CDN) did not load: the chart checks need the internet.');
  }
  return page;
}

/** The nth drink row's inputs (0-based), as 'sel' prefixes for setValue/ev. */
export const row = n => `[data-drink-index="${n}"]`;

/** Closes every tab, so no page from an earlier script keeps its state. */
export async function closeAll() {
  for (const t of (await (await fetch(`${CDP}/json`)).json()).filter(t => t.type === 'page')) await fetch(`${CDP}/json/close/${t.id}`);
  await sleep(300);
}
