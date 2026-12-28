// HD: hostile and broken input — markup in names stays text (also through localStorage and a reload), and invalid
// numbers empty the pods instead of leaving stale or absurd values.
import { open, ok, done, closeAll, row } from './lib.mjs';

await closeAll();
let A = await open({ init: 'localStorage.clear()' });

// A drink name that tries to break out of the value attribute: cloning rebuilds the row from a template string.
const PAYLOAD = `"><img src=x onerror="window.__xss=1">`;
await A.click('#addDrinkNowBtn');
await A.setValue(`${row(0)} .drink-name`, PAYLOAD);
await A.ev(`cloneDrinkRow(document.querySelector('${row(0)}').id.split('_')[1])`);
const afterClone = await A.ev(`({ xss: window.__xss ?? null, imgs: document.querySelectorAll('#timelineContainer img').length, name: document.querySelector('${row(1)} .drink-name').value })`);
ok('HD.1 markup in a drink name stays text through a clone', afterClone.xss === null && afterClone.imgs === 0 && afterClone.name === PAYLOAD, JSON.stringify(afterClone));

// The same through a preset label, which is saved and re-rendered on every load.
// The preset editor opens by default, so the field is already there to type in.
await A.setValue('#editPresetLabel', PAYLOAD);
let presetBar = await A.ev(`({ xss: window.__xss ?? null, imgs: document.querySelectorAll('#presetsButtonGroup img').length, text: document.querySelector('#presetsButtonGroup button span').textContent })`);
ok('HD.2 markup in a preset label stays text', presetBar.xss === null && presetBar.imgs === 0 && presetBar.text === PAYLOAD, JSON.stringify(presetBar));
await A.close();
A = await open({ fresh: false }); // HD.3 is about what came back from localStorage
presetBar = await A.ev(`({ xss: window.__xss ?? null, imgs: document.querySelectorAll('#presetsButtonGroup img').length })`);
ok('HD.3 and still after a reload from localStorage', presetBar.xss === null && presetBar.imgs === 0, JSON.stringify(presetBar));
await A.ev(`localStorage.clear()`);

// Broken numbers: a drink with no volume shows its error and empties every pod, the legend included.
await A.close();
A = await open({ init: 'localStorage.clear()' });
await A.click('#addDrinkNowBtn');
await A.setValue(`${row(0)} .drink-vol`, '');
const errRow = await A.ev(`({ error: document.querySelector('${row(0)} .drink-error').classList.contains('hidden') ? '' : document.querySelector('${row(0)} .drink-error').textContent, pods: ['metricClearCentral','metricPeakCentral','metricStandardDrinks'].map(i=>document.getElementById(i).textContent.trim()).join('|'), legend: document.getElementById('legendValUpper').textContent })`);
ok('HD.4 a drink without a volume: the row says so and every pod empties', /valid/.test(errRow.error) && errRow.pods === '—|—|0.0 Std Drinks' && errRow.legend === '0.000%', JSON.stringify(errRow));
await A.setValue(`${row(0)} .drink-vol`, '16');

// A weight outside 50–700 lbs empties the pods too (and no epoch timestamp leaks into the legend).
await A.setValue('#bodyWeight', '30');
const badWeight = await A.ev(`({ pods: ['metricClearCentral','metricPeakCentral','metricStandardDrinks'].map(i=>document.getElementById(i).textContent.trim()).join('|'), legend: document.getElementById('legendValUpper').textContent })`);
ok('HD.5 an out-of-range weight empties the pods and legend', badWeight.pods === '—|—|0.0 Std Drinks' && badWeight.legend === '0.000%', JSON.stringify(badWeight));
await A.setValue('#bodyWeight', '200');
ok('HD.6 a good weight brings the result back', await A.ev(`document.getElementById('metricPeakCentral').textContent`) !== '—');

const errs = A.errors();
ok('HD.7 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
