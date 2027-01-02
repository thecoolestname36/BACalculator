// CO: the two optional inputs added after height — tape measurements and food.
//
// Body fat comes from the DoD circumference equations (inches):
//   men    %fat = 86.010*log10(waist - neck) - 70.041*log10(height) + 36.76
//   women  %fat = 163.205*log10(waist + hip - neck) - 97.684*log10(height) - 78.387
// and r follows mechanistically: fat-free mass is 72.4% water, blood is 80% water
// (Forrest's assumptions), so r = (0.724/0.80) * lean fraction.
//
// Food scales how much ethanol reaches the blood rather than when it gets there.
// The coefficients are written out here independently of the page's own copy.
import { open, ok, done, closeAll, near } from './lib.mjs';

const navyMale = (waist, neck, h) => 86.010 * Math.log10(waist - neck) - 70.041 * Math.log10(h) + 36.76;
const navyFemale = (waist, hip, neck, h) => 163.205 * Math.log10(waist + hip - neck) - 97.684 * Math.log10(h) - 78.387;
const rFromFat = pct => (0.724 / 0.80) * (1 - pct / 100);

await closeAll();
const A = await open();

const setBody = async ({ lb = 200, sex = 'male', ft = 5, inch = 10, neck = '', waist = '', hip = '' } = {}) => {
  await A.setValue('#bodyWeight', String(lb));
  await A.setValue('#genderFactor', sex);
  await A.setValue('#heightFt', String(ft));
  await A.setValue('#heightIn', String(inch));
  await A.setValue('#measureNeck', String(neck));
  await A.setValue('#measureWaist', String(waist));
  await A.setValue('#measureHip', String(hip));
};
const shownPeak = () => A.ev(`parseFloat(document.getElementById('metricPeakCentral').textContent)`);
const bounds = async () => {
  const text = await A.ev(`document.getElementById('metricPeakBounds').textContent`);
  const [lo, hi] = text.replace(/[()%]/g, '').split('–').map(s => parseFloat(s));
  return { lo, hi, text };
};
const peakFor = (lb, r, food) => A.ev(`(() => {
  const { drinks } = getDrinksData();
  const lastFinish = Math.max(...drinks.map(d => d.finishMinutes));
  return simulateCurve(drinks, ${lb} * 453.59237, ${r}, 0.0155, Math.min(...drinks.map(d => d.startMinutes)) - 60, lastFinish + 36 * 60, lastFinish, ${food}).peak;
})()`);

await A.click('#addDrinkNowBtn'); // one beer can, 12oz 4.2%

// --- Body fat from the tape -------------------------------------------------
const mFat = navyMale(38, 16, 70);
await setBody({ neck: 16, waist: 38 });
ok('CO.1 the page computes the same body fat as the DoD equation',
  near(Number((await A.ev(`getBodyFatPercent()`)).toFixed(4)), Number(mFat.toFixed(4)), 1e-4), `page vs ${mFat.toFixed(2)}%`);
ok('CO.2 and reports it on the panel', (await A.ev(`document.getElementById('bodyFatReadout').textContent`)) === `${mFat.toFixed(1)}% body fat`,
  await A.ev(`document.getElementById('bodyFatReadout').textContent`));
ok('CO.3 r comes from the lean fraction, not from height and weight',
  near(await shownPeak(), Number((await peakFor(200, rFromFat(mFat), 1)).toFixed(3)), 1e-9),
  `r=${rFromFat(mFat).toFixed(4)} (Seidl would give ${(await A.ev(`widmarkRFromBody('male', 200, 177.8)`)).toFixed(4)})`);

// The measured band is derived, not a constant. Hodgdon & Beckett's own
// standard error for these equations is 3.5 points of body fat for men and 3.6
// for women, and r = 0.905 x (1 - bodyfat), so that error carries across to r:
//   band = 1.96 x 0.905 x SEE / r
// Written out here independently of the page's copy. Because the error is a
// fixed number of FAT points, the band it implies widens as body fat rises -
// it is not the flat figure it used to be.
const K = 0.724 / 0.80;
const derivedBand = (see, r) => Math.min(0.20, Math.max(0.05, 1.96 * K * see / r));
const bandFromPods = async () => {
  const b = await bounds();
  const c = await shownPeak();
  return { lo: b.lo, hi: b.hi, c };
};
await setBody({ neck: 16, waist: 38 });
const fatHere = navyMale(38, 16, 70), rHere = rFromFat(fatHere);
const expectBand = derivedBand(0.035, rHere);
ok('CO.4a the measured band comes from the equation\u2019s own standard error',
  near(await A.ev(`resolveDistributionVolume('male', 200).band`), expectBand, 1e-9),
  `page ${(await A.ev(`resolveDistributionVolume('male', 200).band`) * 100).toFixed(2)}% vs ${(expectBand * 100).toFixed(2)}% at ${fatHere.toFixed(1)}% fat`);

// A fixed error in fat points costs more of r on a heavier build, so the band
// must widen with body fat rather than staying put.
await setBody({ neck: 16, waist: 34 });
const leanBand = await A.ev(`resolveDistributionVolume('male', 200).band`);
await setBody({ neck: 16, waist: 46 });
const heavyBand = await A.ev(`resolveDistributionVolume('male', 200).band`);
ok('CO.4b and it widens as body fat rises, instead of being one flat figure',
  heavyBand > leanBand + 0.005,
  `lean +/-${(leanBand * 100).toFixed(1)}%  heavy +/-${(heavyBand * 100).toFixed(1)}%`);
await setBody({ neck: 16, waist: 38 });

// The whole point: measurements narrow the band that a height alone leaves.
// The pod rounds to three decimals, and one beer is too small a dose for the
// two bands to print differently, so this check uses a heavier one and puts it
// back afterwards.
await A.setValue('.drink-row .drink-vol', '24');
await A.setValue('.drink-row .drink-abv', '12');
const measured = await bounds();
await setBody({}); // same body, measurements cleared
const heightOnly = await bounds();
ok('CO.4 measurements narrow the band a height alone leaves',
  (measured.hi - measured.lo) < (heightOnly.hi - heightOnly.lo),
  `measured ${measured.text} vs height-only ${heightOnly.text}`);
await A.setValue('.drink-row .drink-vol', '16');
await A.setValue('.drink-row .drink-abv', '5');

// Two bodies of identical height and weight but different composition: the whole
// reason height+weight is not enough. Seidl hands both of them the same r.
await setBody({ neck: 15, waist: 31 });
const leanPeak = await shownPeak();
const leanFat = await A.ev(`getBodyFatPercent()`);
await setBody({ neck: 17, waist: 44 });
const heavyPeak = await shownPeak();
const heavyFat = await A.ev(`getBodyFatPercent()`);
ok('CO.5 same height and weight, different composition, different peak',
  heavyPeak > leanPeak && heavyFat > leanFat,
  `${leanFat.toFixed(1)}% fat → ${leanPeak}%, ${heavyFat.toFixed(1)}% fat → ${heavyPeak}%`);

// Women use the equation with the hip term, and the field only shows for them.
const fFat = navyFemale(32, 40, 13, 65);
await setBody({ lb: 150, sex: 'female', ft: 5, inch: 5, neck: 13, waist: 32, hip: 40 });
ok('CO.6 a woman uses the equation with the hip term',
  near(Number((await A.ev(`getBodyFatPercent()`)).toFixed(4)), Number(fFat.toFixed(4)), 1e-4), `page vs ${fFat.toFixed(2)}%`);
ok('CO.7 the hip field is shown for her and hidden for a man',
  (await A.ev(`document.getElementById('measureHipWrap').classList.contains('hidden')`)) === false);
await setBody({ neck: 16, waist: 38 });
ok('CO.8 ... and hidden again for a man', (await A.ev(`document.getElementById('measureHipWrap').classList.contains('hidden')`)) === true);

// Incomplete or impossible measurements fall back rather than guessing.
await setBody({ lb: 150, sex: 'female', ft: 5, inch: 5, neck: 13, waist: 32 }); // no hip
ok('CO.9 a woman without a hip measurement falls back to the height regression', await A.ev(`getBodyFatPercent()`) === null);
await setBody({ neck: 16, waist: 15 }); // waist under neck: log of a negative
ok('CO.10 a waist at or under the neck has no answer rather than NaN', await A.ev(`getBodyFatPercent()`) === null);
await setBody({ neck: 16, waist: 38, ft: '', inch: '' }); // no height
ok('CO.11 measurements without a height cannot be used', await A.ev(`getBodyFatPercent()`) === null);
ok('CO.12 and the panel says a height is needed first',
  (await A.ev(`document.getElementById('compositionEffect').textContent`)).includes('Add a height first'));
// 10in neck against an 80in waist puts the equation past 65% fat, where it has
// left the bodies it was fitted on. (A 12/70 pair still lands at 59%, which is
// extreme but answerable, so the guard has to be set well out.)
const absurd = await A.ev(`navyBodyFatPercent('male', { neck: 10, waist: 80, hip: null, heightIn: 70 })`);
ok('CO.13 a body fat the equation has no business predicting is refused', absurd === null,
  `${absurd} (the raw equation gives ${navyMale(80, 10, 70).toFixed(1)}%)`);

// --- Food: a meal logged at a time, crediting each drink by the gap ---------
// Decay is linear to nothing over FOOD_EFFECT_MINUTES, written out here:
//   factor(gap) = 1 - (1 - atFull) * (1 - gap/180),  for 0 <= gap < 180
const EFFECT = 180;
const AT_FULL = { snack: [1, 0.93, 0.86], meal: [0.97, 0.82, 0.67] };
const factorAt = (gap, size, band) => (gap >= 0 && gap < EFFECT)
  ? 1 - (1 - AT_FULL[size][band]) * (1 - gap / EFFECT) : 1;

ok('CO.14 the page uses the decay window and factors this script assumes',
  await A.ev(`FOOD_EFFECT_MINUTES`) === EFFECT
  && JSON.stringify(await A.ev(`FOOD_SIZES.meal.factors`)) === JSON.stringify(AT_FULL.meal),
  `${await A.ev(`FOOD_EFFECT_MINUTES`)} min, ${JSON.stringify(await A.ev(`FOOD_SIZES.meal.factors`))}`);

await setBody({ neck: 16, waist: 38 });
const noFoodPeak = await shownPeak();
const meals = () => A.ev(`document.querySelectorAll('.meal-row').length`);
const setMeal = async (hhmm, size) => {
  await A.setValue('[data-meal-index="0"] .meal-time', hhmm);
  await A.setValue('[data-meal-index="0"] .meal-size', size);
};

// Food is a preset like any other: select it and the same Add now button logs
// it, at the clock, exactly as it would log a drink.
await A.ev(`selectPresetGroup('food')`);
await A.click('#addDrinkNowBtn');
ok('CO.15 food is logged at the current time, like the drink button beside it',
  await meals() === 1 && (await A.ev(`document.querySelector('.meal-time').value`)) === '20:00',
  await A.ev(`document.querySelector('.meal-time').value`));

// One list, in time order: the meal takes its place among the drinks rather
// than sitting in a section of its own, and retiming it moves it. A second
// drink joins for this, so there is something to interleave with, then goes.
await A.ev(`selectPresetGroup('shot'); addDrinkRow('plan')`);
const order = () => A.ev(`[...document.getElementById('timelineContainer').children].map(r =>
  (r.classList.contains('meal-row') ? 'meal ' : 'drink ') + (r.querySelector('.meal-time') ?? r.querySelector('.drink-start')).value)`);
ok('CO.15b the meal sits in time order among the drinks, not in a section of its own',
  JSON.stringify(await order()) === JSON.stringify(['meal 20:00', 'drink 20:00', 'drink 20:30']),
  JSON.stringify(await order()));
await A.setValue('[data-meal-index="0"] .meal-time', '20:15');
ok('CO.15c retiming the meal moves it down the list',
  JSON.stringify(await order()) === JSON.stringify(['drink 20:00', 'meal 20:15', 'drink 20:30']),
  JSON.stringify(await order()));
ok('CO.15d the drink rows are renumbered as they move',
  (await A.ev(`document.querySelector('[data-drink-index="1"] .drink-start').value`)) === '20:30',
  await A.ev(`document.querySelector('[data-drink-index="1"] .drink-start').value`));
await A.ev(`removeDrinkRow(document.querySelector('[data-drink-index="1"]').id.split('_')[1])`);
await A.setValue('[data-meal-index="0"] .meal-time', '19:00');

// The food mark takes width from the head row now, but the row it used to sit
// in is still three fields in a phone's width. On the narrowest phone this has
// to work on, with the widest realistic volume, no field in either row may
// clip: measured against what each one's own content needs, not eyeballed.
// Two separate overflows have shipped from the second row.
await A.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 1400, deviceScaleFactor: 1, mobile: true });
await A.setValue('.drink-row .drink-vol', '1.5');
const fitsIn = async sel => A.ev(`(() => {
  const slot = document.querySelector('.drink-row ${sel}');
  if (!slot) return { ok: false, why: 'no slot' };
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const need = pill => {
    const cs = getComputedStyle(pill), lbl = pill.querySelector('span:last-child'), inp = pill.querySelector('input');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:' + getComputedStyle(inp).font;
    probe.textContent = inp.value || '08:30 PM';
    return Math.ceil(parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2 * parseFloat(cs.borderLeftWidth)
      + probe.getBoundingClientRect().width + 4 + lbl.getBoundingClientRect().width);
  };
  const right = Math.round(slot.getBoundingClientRect().right);
  const tight = [...slot.children].filter(k => k.querySelector('input')).map(k => ({
    w: Math.round(k.getBoundingClientRect().width), need: need(k),
    over: Math.round(k.getBoundingClientRect().right) > right + 1 }));
  probe.remove();
  return { ok: tight.every(t => t.w >= t.need && !t.over), tight };
})()`);
const fitsHead = await fitsIn('.drink-head-slot'), fitsMeta = await fitsIn('.drink-meta-slot');
ok('CO.17f at 360px the food mark does not squeeze any field in either row past its content',
  fitsHead.ok === true && fitsMeta.ok === true,
  `head ${JSON.stringify(fitsHead.tight)} meta ${JSON.stringify(fitsMeta.tight)}`);

// The mark lives beside the name, and the start time still lines up with the
// Eaten field of every meal row: that column is shared down the whole list.
const columnsLine = await A.ev(`(() => {
  const d = document.querySelector('.drink-row .drink-start')?.closest('div');
  const m = document.querySelector('.meal-row .meal-time')?.closest('div');
  if (!d || !m) return { ok: false, why: 'missing row' };
  const a = d.getBoundingClientRect(), b = m.getBoundingClientRect();
  return { ok: Math.abs(a.left - b.left) <= 1 && Math.abs(a.right - b.right) <= 1,
    drink: Math.round(a.left), meal: Math.round(b.left) };
})()`);
ok('CO.17g the mark beside the name leaves the time column aligned with the meal rows',
  columnsLine.ok === true, JSON.stringify(columnsLine));
await A.setValue('.drink-row .drink-vol', '16');
await A.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });

// Eating and drinking in the same minute must still credit the drink. A real
// clock has seconds and the frozen one does not, so the meal's instant is
// staged by hand here: that is exactly the case the app got wrong, and the
// frozen clock is why nothing caught it.
await A.setValue('[data-meal-index="0"] .meal-time', '20:00');
await A.ev(`document.querySelector('.meal-row')._prevStartIso =
  new Date(new Date('2026-06-15T20:00:00').getTime() + 37000).toISOString(); updateCalculations()`);
ok('CO.15e a meal logged in the same minute as a drink still credits it',
  (await A.ev(`document.querySelectorAll('.drink-food-note').length`)) > 0,
  `notes: ${await A.ev(`document.querySelectorAll('.drink-food-note').length`)}`);

// The drink starts at 20:00, so the gap is 60 minutes: a third of the way
// through the window, the meal has two thirds of its effect left.
await setMeal('19:00', 'meal');
const gap60 = factorAt(60, 'meal', 1);
ok('CO.16 the drink is credited by the gap since the meal, not in full',
  near(await shownPeak(), Number((await peakFor(200, rFromFat(mFat), gap60)).toFixed(3)), 1e-9),
  `x${gap60.toFixed(4)} at a 60 min gap (x0.82 would be the full-meal value)`);
// The figure is a tap target, not a line of text under the fields: the whole
// point is that a row is the same height whether or not food reached it.
const noteState = () => A.ev(`(() => {
  const n = document.querySelector('.drink-row .drink-food-note');
  const pop = document.querySelector('.drink-row .drink-food-popover');
  if (!n || !pop) return { present: false };
  const r = pop.getBoundingClientRect();
  return { present: true, open: !pop.classList.contains('hidden'),
    expanded: n.querySelector('button').getAttribute('aria-expanded'),
    onScreen: r.left >= 0 && r.right <= window.innerWidth,
    text: pop.textContent.replace(/\\s+/g, ' ').trim() };
})()`);
const rowHeight = () => A.ev(`Math.round(document.querySelector('.drink-row').getBoundingClientRect().height)`);
ok('CO.17 the drink carries a food note, shut until asked',
  (await noteState()).present === true && (await noteState()).open === false && (await noteState()).expanded === 'false',
  JSON.stringify(await noteState()));

const creditedHeight = await rowHeight();
await A.ev(`document.querySelector('.drink-row .drink-food-note button').click()`);
const opened = await noteState();
ok('CO.17b tapping it opens the figure, naming the meal and the gap, fully on screen',
  opened.open === true && opened.expanded === 'true' && opened.onScreen === true
  && /less alcohol/.test(opened.text) && /before it/.test(opened.text),
  `onScreen=${opened.onScreen} ${opened.text}`);
ok('CO.17c opening it does not change the row height', await rowHeight() === creditedHeight, `${creditedHeight}px`);
await A.ev(`document.body.click()`);
ok('CO.17d a tap elsewhere puts it away', (await noteState()).open === false);

// The panel must not swallow the mark that opens it, now that both are on the
// head row: an open note with its own control hidden under it reads as stuck.
await A.ev(`document.querySelector('.drink-row .drink-food-note button').click()`);
const markClear = await A.ev(`(() => {
  const b = document.querySelector('.drink-row .drink-food-note button').getBoundingClientRect();
  const p = document.querySelector('.drink-row .drink-food-popover').getBoundingClientRect();
  return { ok: p.left >= b.right, mark: Math.round(b.right), panel: Math.round(p.left) };
})()`);
ok('CO.17h the open note clears the mark that opened it', markClear.ok === true, JSON.stringify(markClear));
await A.ev(`document.body.click()`);

// The height must also match a row that food never reached.
await setMeal('17:00', 'meal');            // out of the window, so no note at all
const plainHeight = await rowHeight();
await setMeal('19:00', 'meal');
ok('CO.17e a credited row is the same height as an uncredited one',
  creditedHeight === plainHeight && creditedHeight === await rowHeight(),
  `credited ${creditedHeight}px vs plain ${plainHeight}px`);

// The same meal further back does less; past the window it does nothing.
await setMeal('18:30', 'meal');
const peak90 = await shownPeak();
await setMeal('17:00', 'meal');
const peak180 = await shownPeak();
ok('CO.18 the credit fades with the gap and is gone by the window',
  peak90 > noFoodPeak * 0.5 && peak180 === noFoodPeak,
  `${peak90}% at a 90min gap, ${peak180}% at 180min, ${noFoodPeak}% with no meal`);
ok('CO.19 a worn-off meal leaves the drink row unmarked and says so',
  (await A.ev(`document.querySelectorAll('.drink-food-note').length`)) === 0
  && /worn off/.test(await A.ev(`document.getElementById('foodEffect').textContent`)),
  await A.ev(`document.getElementById('foodEffect').textContent`));

// A meal after a drink cannot retroactively help it.
await setMeal('21:30', 'meal');
ok('CO.20 a meal eaten after a drink does not credit it', await shownPeak() === noFoodPeak, `${await shownPeak()}% vs ${noFoodPeak}%`);

// Two meals do not stack: the strongest still-working one wins.
await setMeal('19:00', 'meal');
const onlyDinner = await shownPeak();
await A.ev(`addMealRow()`);
await A.setValue('[data-meal-index="1"] .meal-time', '19:45');
await A.setValue('[data-meal-index="1"] .meal-size', 'snack');
ok('CO.21 a later snack does not cancel the residue of an earlier meal',
  await meals() === 2 && await shownPeak() === onlyDinner, `${await shownPeak()}% vs ${onlyDinner}% for the dinner alone`);

// Food must not move the worst case much: how much it helped is not reportable.
await A.ev(`document.querySelectorAll('.meal-row').forEach((r, i) => i && r.remove()); updateCalculations()`);
await setMeal('20:00', 'meal'); // same minute as the drink: the strongest case
const mealHigh = (await bounds()).hi;
await A.ev(`document.querySelectorAll('.meal-row').forEach(r => r.remove()); updateCalculations()`);
const noFoodHigh = (await bounds()).hi;
ok('CO.22 even a meal eaten at the first sip barely moves the upper curve',
  mealHigh <= noFoodHigh && mealHigh > noFoodHigh * 0.95, `upper bound ${noFoodHigh}% -> ${mealHigh}%`);

// It scales the dose, not the clock: the peak does not stay at exactly the same
// minute (Michaelis-Menten is non-linear, so a smaller dose turns over sooner)
// but the shift is a few minutes, not the half-hour a delay model would give.
const peakMinuteFor = food => A.ev(`(() => {
  const { drinks } = getDrinksData();
  const lastFinish = Math.max(...drinks.map(d => d.finishMinutes));
  return simulateCurve(drinks, 200 * 453.59237, 0.7, 0.0155, Math.min(...drinks.map(d => d.startMinutes)) - 60, lastFinish + 36 * 60, lastFinish, ${food}).peakMinute;
})()`);
const [peakEmpty, peakMeal] = [await peakMinuteFor(1), await peakMinuteFor(0.67)];
ok('CO.23 food scales the dose and barely moves the peak, rather than delaying it',
  Math.abs(peakEmpty - peakMeal) <= 10, `peak minute ${peakEmpty} vs ${peakMeal}`);

// Standard drinks count what was poured, not what reaches the blood.
const stdDrinks = () => A.ev(`document.getElementById('metricStandardDrinks').textContent`);
const noFoodDrinks = await stdDrinks();
await A.ev(`addMealRow()`);
await setMeal('20:00', 'meal');
const expected = `${(16 * 29.5735 * 0.05 * 0.789 / 14).toFixed(1)} Std Drinks`;
ok('CO.24 the standard-drinks pod counts what was poured, whatever was eaten',
  noFoodDrinks === await stdDrinks() && noFoodDrinks === expected, `${noFoodDrinks} vs ${await stdDrinks()}, expected ${expected}`);

// A meal is part of the evening: it is stored with an absolute instant and
// comes back with the drinks, and ages out on the same horizon they do.
const stored = await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_meals'))`);
ok('CO.25 the meal is stored with an absolute instant',
  Array.isArray(stored) && stored.length === 1 && stored[0].size === 'meal'
  && new Date(stored[0].start).getTime() === new Date('2026-06-15T20:00:00').getTime(), JSON.stringify(stored));

await A.close();
let B = await open({ fresh: false });
ok('CO.26 the meal comes back on a reload, with its time and size',
  await B.ev(`document.querySelectorAll('.meal-row').length`) === 1
  && (await B.ev(`document.querySelector('.meal-time').value`)) === '20:00'
  && (await B.ev(`document.querySelector('.meal-size').value`)) === 'meal',
  await B.ev(`document.querySelector('.meal-time').value`));

await B.click('#resetDrinksBtn');
await B.click('#resetDrinksBtn');
const cleared = await B.ev(`({ meals: localStorage.getItem('bac_simulator_meals'), drinks: localStorage.getItem('bac_simulator_drinks'), rows: document.querySelectorAll('.meal-row').length })`);
ok('CO.27 Clear list removes the meals with the drinks', cleared.meals === null && cleared.drinks === null && cleared.rows === 0, JSON.stringify(cleared));

await B.close();
B = await open({ init: `localStorage.setItem('bac_simulator_meals', JSON.stringify([
  { label: 'Ancient', size: 'meal', start: '2026-06-13T19:00:00' },
  { label: 'Tonight', size: 'snack', start: '2026-06-15T19:00:00' }
]))` });
ok('CO.28 a meal older than the horizon is dropped, a recent one kept',
  await B.ev(`document.querySelectorAll('.meal-row').length`) === 1
  && (await B.ev(`document.querySelector('.meal-name').value`)) === 'Tonight',
  await B.ev(`document.querySelector('.meal-name').value`));

await B.close();
B = await open({ init: `localStorage.setItem('bac_simulator_meals', JSON.stringify([{ size: 'banquet', start: 'nonsense' }, 'nope']))` });
ok('CO.29 rubbish in meal storage leaves the list empty without error',
  await B.ev(`document.querySelectorAll('.meal-row').length`) === 0 && B.errors().length === 0, B.errors().join(' | '));

const errs = [...A.errors(), ...B.errors()];
ok('CO.30 no page errors', errs.length === 0, errs.join(' | '));

await B.ev(`localStorage.clear()`);
await B.close();
await A.close();
done();
