// PE: the drink list survives a reload, stale drinks do not, and Reset clears it on a deliberate second press.
// The clock is frozen at 2026-06-15 20:00 (lib.mjs T0), so "stale" is measured against that.
import { open, ok, done, closeAll, row, sleep } from './lib.mjs';

const KEY = 'bac_simulator_drinks';
const fields = n => `(r => r ? [r.querySelector('.drink-name').value, r.querySelector('.drink-vol').value, r.querySelector('.drink-abv').value, r.querySelector('.drink-start').value, r.querySelector('.drink-finish').value].join('|') : null)(document.querySelector('${row(n)}'))`;
const rows = p => p.ev(`document.querySelectorAll('#drinksListContainer > div').length`);

await closeAll();
let A = await open({ init: 'localStorage.clear()' });

// Two drinks, edited so they are clearly not defaults.
await A.click('#addDrinkNowBtn');
await A.setValue(`${row(0)} .drink-name`, 'Saison');
await A.setValue(`${row(0)} .drink-vol`, '11');
await A.setValue(`${row(0)} .drink-abv`, '6.4');
await A.click('#planDrinkBtn');
await A.setValue(`${row(1)} .drink-finish`, '22:15');
const before = [await A.ev(fields(0)), await A.ev(fields(1))];
const peakBefore = await A.ev(`document.getElementById('metricPeakCentral').textContent`);
const stored = await A.ev(`JSON.parse(localStorage.getItem('${KEY}'))`);
ok('PE.1 both drinks are written to storage with absolute times', Array.isArray(stored) && stored.length === 2 && /^\d{4}-/.test(stored[0].start), JSON.stringify(stored));

// A reload brings them back exactly, and the simulation agrees.
await A.close();
A = await open({ fresh: false }); // the reload must find the saved drinks
const after = [await A.ev(fields(0)), await A.ev(fields(1))];
ok('PE.2 both drinks come back after a reload, unchanged', await rows(A) === 2 && after[0] === before[0] && after[1] === before[1], `${before.join(' / ')}  →  ${after.join(' / ')}`);
ok('PE.3 the restored list produces the same peak', await A.ev(`document.getElementById('metricPeakCentral').textContent`) === peakBefore, peakBefore);

// Absolute instants, not times of day: a drink keeps its date, so reopening later does not replay it against today.
// The stored value is ISO (UTC), so it is compared as an instant rather than by its text.
const instant = await A.ev(`(() => {
  const s = JSON.parse(localStorage.getItem('${KEY}'))[0].start;
  return { stored: s, matchesFrozenLocal8pm: new Date(s).getTime() === new Date('2026-06-15T20:00:00').getTime() };
})()`);
ok('PE.4 the stored start is the absolute instant of the frozen 8 PM, not a time of day', instant.matchesFrozenLocal8pm, JSON.stringify(instant));

// Anything finishing further back than the simulation looks ahead (36h) is dropped; recent ones stay.
await A.close();
A = await open({ init: `localStorage.setItem('${KEY}', JSON.stringify([
  { name: 'Ancient', volumeOz: 12, abv: 5, start: '2026-06-13T20:00:00', finish: '2026-06-13T20:30:00' },
  { name: 'Recent',  volumeOz: 12, abv: 5, start: '2026-06-15T18:00:00', finish: '2026-06-15T18:30:00' }
]))` });
ok('PE.5 a drink older than the simulation horizon is dropped, a recent one kept',
  await rows(A) === 1 && (await A.ev(fields(0))).startsWith('Recent|'), await A.ev(fields(0)));

// Rubbish in storage is ignored rather than throwing.
for (const [label, value] of [['not an array', '"nope"'], ['a broken entry', `JSON.stringify([{ name: 'x', volumeOz: -1, abv: 500, start: 'nonsense', finish: 'nonsense' }])`]]) {
  await A.close();
  A = await open({ init: `localStorage.setItem('${KEY}', ${value})` });
  ok(`PE.6 ${label} in storage leaves the list empty without error`, await rows(A) === 0 && A.errors().length === 0, A.errors().join(' | '));
}

// The Reset button: hidden with nothing to clear, and a two-step press so a stray tap costs nothing.
const resetState = () => A.ev(`(b => ({ hidden: b.classList.contains('hidden'), label: b.textContent.trim() }))(document.getElementById('resetDrinksBtn'))`);
await A.close();
A = await open({ init: 'localStorage.clear()' });
ok('PE.7 Reset is hidden while there are no drinks', (await resetState()).hidden === true, JSON.stringify(await resetState()));
await A.click('#addDrinkNowBtn');
await A.click('#planDrinkBtn');
ok('PE.8 Reset appears once there are drinks', (await resetState()).hidden === false, JSON.stringify(await resetState()));

await A.click('#resetDrinksBtn');
const armed = await resetState();
ok('PE.9 the first press only arms it: the drinks are still there', armed.label === 'Sure?' && await rows(A) === 2, JSON.stringify(armed));

await A.click('#resetDrinksBtn');
const cleared = await A.ev(`({ rows: document.querySelectorAll('#drinksListContainer > div').length, stored: localStorage.getItem('${KEY}'), pods: ['metricClearCentral','metricPeakCentral','metricStandardDrinks'].map(i=>document.getElementById(i).textContent.trim()).join('|'), hidden: document.getElementById('resetDrinksBtn').classList.contains('hidden') })`);
ok('PE.10 the second press clears the drinks, the storage and the pods, and hides itself',
  cleared.rows === 0 && cleared.stored === null && cleared.pods === '—|—|0.0 Std Drinks' && cleared.hidden === true, JSON.stringify(cleared));

await A.close();
A = await open({ fresh: false }); // prove the reset really emptied storage
ok('PE.11 the list is still empty after a reload', await rows(A) === 0);

// Arming it and then leaving it alone disarms it rather than staying primed.
await A.click('#addDrinkNowBtn');
await A.click('#resetDrinksBtn');
ok('PE.12 it arms', (await resetState()).label === 'Sure?');
await sleep(4600);
ok('PE.13 and disarms itself if the second press never comes', (await resetState()).label === 'Reset' && await rows(A) === 1, JSON.stringify(await resetState()));

const errs = A.errors();
ok('PE.14 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
