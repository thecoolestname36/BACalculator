// PE: the drink list survives a reload, stale drinks do not, and "Clear list" empties it on a deliberate second press.
// The clock is frozen at 2026-06-15 20:00 (lib.mjs T0), so "stale" is measured against that.
import { open, ok, done, closeAll, row, sleep } from './lib.mjs';

const KEY = 'bac_simulator_drinks';
const fields = n => `(r => r ? [r.querySelector('.drink-name').value, r.querySelector('.drink-vol').value, r.querySelector('.drink-abv').value, r.querySelector('.drink-start').value, r.querySelector('.drink-finish').value].join('|') : null)(document.querySelector('${row(n)}'))`;
const rows = p => p.ev(`document.querySelectorAll('.drink-row').length`);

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

// The "Clear list" button: hidden with nothing to clear, and a two-step press so a stray tap costs nothing.
const resetState = () => A.ev(`(b => ({ hidden: b.classList.contains('hidden'), label: b.textContent.trim() }))(document.getElementById('resetDrinksBtn'))`);
await A.close();
A = await open({ init: 'localStorage.clear()' });
ok('PE.7 Clear list is hidden while there are no drinks', (await resetState()).hidden === true, JSON.stringify(await resetState()));
await A.click('#addDrinkNowBtn');
await A.click('#planDrinkBtn');
ok('PE.8 Clear list appears once there are drinks', (await resetState()).hidden === false, JSON.stringify(await resetState()));

await A.click('#resetDrinksBtn');
const armed = await resetState();
ok('PE.9 the first press only arms it: the drinks are still there', armed.label === 'Tap again to clear' && await rows(A) === 2, JSON.stringify(armed));

await A.click('#resetDrinksBtn');
const cleared = await A.ev(`({ rows: document.querySelectorAll('.drink-row').length, stored: localStorage.getItem('${KEY}'), pods: ['metricClearCentral','metricPeakCentral','metricStandardDrinks'].map(i=>document.getElementById(i).textContent.trim()).join('|'), hidden: document.getElementById('resetDrinksBtn').classList.contains('hidden') })`);
ok('PE.10 the second press clears the drinks, the storage and the pods, and hides itself',
  cleared.rows === 0 && cleared.stored === null && cleared.pods === '—|—|0.0 Std Drinks' && cleared.hidden === true, JSON.stringify(cleared));

await A.close();
A = await open({ fresh: false }); // prove the clear really emptied storage
ok('PE.11 the list is still empty after a reload', await rows(A) === 0);

// Arming it and then leaving it alone disarms it rather than staying primed.
await A.click('#addDrinkNowBtn');
await A.click('#resetDrinksBtn');
ok('PE.12 it arms', (await resetState()).label === 'Tap again to clear');
await sleep(4600);
ok('PE.13 and disarms itself if the second press never comes', (await resetState()).label === 'Clear list' && await rows(A) === 1, JSON.stringify(await resetState()));

// --- The body details: weight, sex and height, kept under their own key ------
const BODY = 'bac_simulator_body';
const bodyFields = () => A.ev(`({ weight: document.getElementById('bodyWeight').value, sex: document.getElementById('genderFactor').value, ft: document.getElementById('heightFt').value, inch: document.getElementById('heightIn').value })`);
const setBody = async (lb, sex, ft, inch) => {
  await A.setValue('#bodyWeight', String(lb));
  await A.setValue('#genderFactor', sex);
  await A.setValue('#heightFt', String(ft));
  await A.setValue('#heightIn', String(inch));
};

await A.close();
A = await open({ init: 'localStorage.clear()' });
ok('PE.14 an untouched page stores no body details', await A.ev(`localStorage.getItem('${BODY}')`) === null);

await setBody(165, 'female', 5, 4);
const savedBody = await A.ev(`JSON.parse(localStorage.getItem('${BODY}'))`);
ok('PE.15 editing the body details writes all of them to storage',
  savedBody && savedBody.weightLb === 165 && savedBody.sex === 'female' && savedBody.heightFt === 5 && savedBody.heightIn === 4,
  JSON.stringify(savedBody));

await A.close();
A = await open({ fresh: false });
const restored = await bodyFields();
ok('PE.16 they come back after a reload', restored.weight === '165' && restored.sex === 'female' && restored.ft === '5' && restored.inch === '4', JSON.stringify(restored));
// The restored height must actually be in use, not just sitting in the field.
await A.click('#addDrinkNowBtn');
ok('PE.17 the restored height is the one the model uses',
  (await A.ev(`document.getElementById('heightEffect').textContent`)).includes('Using your build'),
  await A.ev(`document.getElementById('heightEffect').textContent`));

// Clearing is about the evening, not the person: it must not wipe the profile.
await A.click('#resetDrinksBtn');
await A.click('#resetDrinksBtn');
const afterReset = await A.ev(`({ drinks: localStorage.getItem('${KEY}'), body: localStorage.getItem('${BODY}') })`);
ok('PE.18 Clear list empties the drinks and leaves the body details alone', afterReset.drinks === null && afterReset.body !== null, JSON.stringify(afterReset));

// "Reset details": the profile's own two-press button, which leaves the evening alone.
const detailsBtn = () => A.ev(`(b => ({ hidden: b.classList.contains('hidden'), label: b.textContent.trim() }))(document.getElementById('resetDetailsBtn'))`);
await A.close();
A = await open({ init: 'localStorage.clear()' });
const untouched = await detailsBtn();
await setBody(165, 'female', 5, 4);
ok('PE.23 Reset details is hidden on an untouched page and appears after an edit',
  untouched.hidden === true && (await detailsBtn()).hidden === false, JSON.stringify(untouched));
await A.click('#addDrinkNowBtn');
await A.click('#resetDetailsBtn');
ok('PE.24 the first press only arms it', (await detailsBtn()).label === 'Tap again to reset' && (await bodyFields()).weight === '165', JSON.stringify(await detailsBtn()));
await A.click('#resetDetailsBtn');
const reset = { ...await bodyFields(), stored: await A.ev(`localStorage.getItem('${BODY}')`), btn: await detailsBtn(), drinks: await rows(A) };
ok('PE.25 the second press restores the defaults, forgets the profile and keeps the drinks',
  reset.weight === '200' && reset.sex === 'male' && reset.ft === '' && reset.inch === '' && reset.stored === null && reset.btn.hidden && reset.btn.label === 'Reset details' && reset.drinks === 1,
  JSON.stringify(reset));
await setBody(165, 'female', 5, 4);

// Folded away, the profile offers no reset, so it cannot be hit on the way to "Clear list".
await A.click('#resetDetailsBtn'); // armed, to show that folding also disarms
await A.click('#editDetailsBtn');
const folded = await detailsBtn();
await A.close();
A = await open({ fresh: false });
const reloaded = await detailsBtn();
await A.click('#editDetailsBtn');
const unfolded = await detailsBtn();
ok('PE.26 Reset details is offered only while the user details are open',
  folded.hidden && reloaded.hidden && !unfolded.hidden && unfolded.label === 'Reset details' && (await bodyFields()).weight === '165',
  JSON.stringify({ folded, reloaded, unfolded }));

// A height cleared on purpose stays cleared; a value the model refuses is not kept at all.
await A.setValue('#heightFt', '');
await A.setValue('#heightIn', '');
const clearedHeight = await A.ev(`JSON.parse(localStorage.getItem('${BODY}'))`);
await A.setValue('#bodyWeight', '9000');
const refusedWeight = await A.ev(`JSON.parse(localStorage.getItem('${BODY}'))`);
ok('PE.19 a cleared height is remembered as cleared, and a weight the model refuses is not stored',
  clearedHeight.heightFt === undefined && clearedHeight.heightIn === undefined && refusedWeight.weightLb === undefined && refusedWeight.sex === 'female',
  `${JSON.stringify(clearedHeight)} / ${JSON.stringify(refusedWeight)}`);

// Rubbish or impossible values in storage are ignored rather than handed to the model.
for (const [label, value] of [
  ['rubbish', '"nope"'],
  ['an out-of-range weight and an impossible height', `JSON.stringify({ weightLb: 9000, sex: 'nonsense', heightFt: 2, heightIn: 0 })`]
]) {
  await A.close();
  A = await open({ init: `localStorage.setItem('${BODY}', ${value})` });
  const fallback = await bodyFields();
  ok(`PE.20 ${label} in body storage falls back to the defaults`,
    fallback.weight === '200' && fallback.sex === 'male' && fallback.ft === '' && fallback.inch === '' && A.errors().length === 0,
    `${JSON.stringify(fallback)} ${A.errors().join(' | ')}`);
}

const errs = A.errors();
ok('PE.21 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
