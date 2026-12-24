// DR: the drink list — Add now, Add next, editing times, cloning (keeping the drink's own duration), deleting, and a
// finish past midnight. The clock is frozen at 20:00 (lib.mjs T0).
import { open, ok, done, closeAll, row } from './lib.mjs';

await closeAll();
const A = await open();

const times = n => A.ev(`(r => r ? r.querySelector('.drink-start').value + '-' + r.querySelector('.drink-finish').value : '')(document.querySelector('${row(n)}'))`);
const rows = () => A.ev(`document.querySelectorAll('.drink-row').length`);

await A.click('#addDrinkNowBtn');
ok('DR.1 Add now: starts at the frozen clock, 30 minutes long', await times(0) === '20:00-20:30', await times(0));

// How long a drink takes to put away belongs to the preset: a shot goes down
// in one, a pint does not, and the difference changes the shape of the curve.
await A.ev(`selectPresetGroup('shot')`);
await A.click('#addDrinkNowBtn');
ok('DR.1b a shot takes its own five minutes, not the thirty a pint takes', await times(1) === '20:00-20:05', await times(1));
await A.ev(`removeDrinkRow(document.querySelector('[data-drink-index="1"]').id.split('_')[1]); selectPresetGroup('beer')`);

await A.click('#planDrinkBtn');
ok('DR.2 Add next: starts when the last drink ends, same length', await times(1) === '20:30-21:00', await times(1));

// Stretch the second drink to an hour. Add next still starts where that drink
// ends, but takes its length from the preset rather than inheriting the hour:
// otherwise a shot poured after a slow pint is logged as a slow shot.
await A.setValue(`${row(1)} .drink-finish`, '21:30');
await A.click('#planDrinkBtn');
ok('DR.3 Add next starts at the latest finish and takes the preset\u2019s length, not that drink\u2019s',
  await times(2) === '21:30-22:00', await times(2));
await A.ev(`selectPresetGroup('shot')`);
await A.click('#planDrinkBtn');
ok('DR.3b so a shot after a long drink is still five minutes', await times(3) === '22:00-22:05', await times(3));
await A.ev(`removeDrinkRow(document.querySelector('[data-drink-index="3"]').id.split('_')[1]); selectPresetGroup('beer')`);

// Clone keeps the drink's own start, duration, volume, ABV and name. The list
// is in time order now, so the copy lands beside its source rather than at the
// end: same start time, and a drink sorts after the row it was cloned from.
await A.setValue(`${row(1)} .drink-vol`, '9');
await A.setValue(`${row(1)} .drink-abv`, '8');
await A.setValue(`${row(1)} .drink-name`, 'Tripel');
await A.ev(`cloneDrinkRow(document.querySelector('${row(1)}').id.split('_')[1])`);
const clone = await A.ev(`(r => [r.querySelector('.drink-name').value, r.querySelector('.drink-vol').value, r.querySelector('.drink-abv').value, r.querySelector('.drink-start').value, r.querySelector('.drink-finish').value].join('|'))(document.querySelector('${row(2)}'))`);
ok('DR.4 a clone is the same drink and lands beside it, not at the end', clone === 'Tripel|9|8|20:30|21:30', clone);

ok('DR.5 four rows so far', await rows() === 4);
await A.ev(`removeDrinkRow(document.querySelector('${row(3)}').id.split('_')[1])`);
await A.ev(`removeDrinkRow(document.querySelector('${row(2)}').id.split('_')[1])`);
ok('DR.6 deleting removes the rows and keeps the rest', await rows() === 2 && await times(1) === '20:30-21:30', await times(1));

// Moving a start keeps the duration: the finish follows.
await A.setValue(`${row(1)} .drink-start`, '21:00');
ok('DR.7 moving the start moves the finish with it (the hour is kept)', await times(1) === '21:00-22:00', await times(1));

// A finish before the start means past midnight: the drink still computes (its minutes stay ordered).
await A.setValue(`${row(1)} .drink-start`, '23:45');
await A.setValue(`${row(1)} .drink-finish`, '00:15');
const spans = await A.ev(`(() => { const { drinks } = getDrinksData(); const d = drinks[drinks.length - 1]; return d.finishMinutes - d.startMinutes; })()`);
ok('DR.8 a finish past midnight runs into the next day (30 minutes, not negative)', spans === 30, String(spans));
ok('DR.9 the pods still show a result', await A.ev(`document.getElementById('metricPeakCentral').textContent`) !== '—');

// Everything gone: the pods and chart empty out.
await A.ev(`[...document.querySelectorAll('.drink-row')].forEach(r => removeDrinkRow(r.id.split('_')[1]))`);
const empty = await A.ev(`['metricClearCentral','metricPeakCentral','metricStandardDrinks'].map(i=>document.getElementById(i).textContent.trim()).join('|')`);
ok('DR.10 removing every drink empties the pods', empty === '—|—|0.0 Std Drinks', empty);

const errs = A.errors();
ok('DR.11 no page errors', errs.length === 0, errs.join(' | '));

await A.close();
done();
