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

const setBody = async ({ lb = 200, sex = 'male', ft = 5, inch = 10, neck = '', waist = '', hip = '', food = 'empty' } = {}) => {
  await A.setValue('#bodyWeight', String(lb));
  await A.setValue('#genderFactor', sex);
  await A.setValue('#heightFt', String(ft));
  await A.setValue('#heightIn', String(inch));
  await A.setValue('#measureNeck', String(neck));
  await A.setValue('#measureWaist', String(waist));
  await A.setValue('#measureHip', String(hip));
  await A.setValue('#foodState', food);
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

await A.click('#addDrinkNowBtn'); // one craft beer, 16oz 6.7%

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

// The whole point: measurements narrow the band that a height alone leaves.
const measured = await bounds();
await setBody({}); // same body, measurements cleared
const heightOnly = await bounds();
ok('CO.4 measurements narrow the band a height alone leaves',
  (measured.hi - measured.lo) < (heightOnly.hi - heightOnly.lo),
  `measured ${measured.text} vs height-only ${heightOnly.text}`);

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

// --- Food -------------------------------------------------------------------
await setBody({ neck: 16, waist: 38, food: 'empty' });
const emptyPeak = await shownPeak();
ok('CO.14 an empty stomach assumes every gram reaches the blood',
  near(emptyPeak, Number((await peakFor(200, rFromFat(mFat), 1)).toFixed(3)), 1e-9), String(emptyPeak));

await setBody({ neck: 16, waist: 38, food: 'snack' });
const snackPeak = await shownPeak();
await setBody({ neck: 16, waist: 38, food: 'meal' });
const mealPeak = await shownPeak();
ok('CO.15 a snack lowers the peak and a meal lowers it further', mealPeak < snackPeak && snackPeak < emptyPeak,
  `empty ${emptyPeak}%, snack ${snackPeak}%, meal ${mealPeak}%`);
ok('CO.16 the central meal factor matches the one this script expects',
  near(mealPeak, Number((await peakFor(200, rFromFat(mFat), 0.82)).toFixed(3)), 1e-9), `${mealPeak}% at 0.82`);

// Food must not move the worst case much: how much it helped is not reportable.
await setBody({ neck: 16, waist: 38, food: 'empty' });
const emptyHigh = (await bounds()).hi;
await setBody({ neck: 16, waist: 38, food: 'meal' });
const mealHigh = (await bounds()).hi;
ok('CO.17 a declared meal barely moves the upper curve', mealHigh <= emptyHigh && mealHigh > emptyHigh * 0.95,
  `upper bound ${emptyHigh}% → ${mealHigh}%`);

// It scales the dose, not the clock. The peak does not stay at exactly the same
// minute — elimination is Michaelis-Menten, so a smaller dose sits lower on the
// rate curve and turns over slightly sooner — but the shift is a few minutes,
// not the half-hour-plus a gastric-emptying delay would produce. That is the
// property worth pinning: the absorption kernel is untouched.
const peakMinuteFor = food => A.ev(`(() => {
  const { drinks } = getDrinksData();
  const lastFinish = Math.max(...drinks.map(d => d.finishMinutes));
  return simulateCurve(drinks, 200 * 453.59237, 0.7, 0.0155, Math.min(...drinks.map(d => d.startMinutes)) - 60, lastFinish + 36 * 60, lastFinish, ${food}).peakMinute;
})()`);
const [peakEmpty, peakMeal] = [await peakMinuteFor(1), await peakMinuteFor(0.67)];
ok('CO.18 food scales the dose and barely moves the peak, rather than delaying it',
  Math.abs(peakEmpty - peakMeal) <= 10, `peak minute ${peakEmpty} vs ${peakMeal}`);

// Standard drinks count what was poured, not what reaches the blood, so the
// food selector must not touch the pod. Checked against the closed form as well
// as across the states: 16oz at 6.7% is 16*29.5735*0.067*0.789/14 drinks.
const stdDrinks = () => A.ev(`document.getElementById('metricStandardDrinks').textContent`);
const mealDrinks = await stdDrinks();
await setBody({ neck: 16, waist: 38, food: 'empty' });
const expected = `${(16 * 29.5735 * 0.067 * 0.789 / 14).toFixed(1)} Std Drinks`;
ok('CO.19 the standard-drinks pod counts what was poured, whatever was eaten',
  mealDrinks === await stdDrinks() && mealDrinks === expected, `${mealDrinks} vs ${await stdDrinks()}, expected ${expected}`);

// Food belongs to an evening: it comes back on a reload only while one is open.
await setBody({ neck: 16, waist: 38, food: 'meal' });
await A.close();
let B = await open({ fresh: false });
ok('CO.20 food comes back on a reload while the drinks are still there',
  (await B.ev(`document.getElementById('foodState').value`)) === 'meal' && await B.ev(`document.querySelectorAll('#drinksListContainer > div').length`) > 0,
  await B.ev(`document.getElementById('foodState').value`));
await B.click('#resetDrinksBtn');
await B.click('#resetDrinksBtn'); // clears the evening, leaves the body
await B.close();
B = await open({ fresh: false });
ok('CO.21 but not once that evening is gone, so last night cannot lower tonight',
  (await B.ev(`document.getElementById('foodState').value`)) === 'empty' && (await B.ev(`document.getElementById('measureWaist').value`)) === '38',
  `food ${await B.ev(`document.getElementById('foodState').value`)}, waist kept ${await B.ev(`document.getElementById('measureWaist').value`)}`);

const errs = [...A.errors(), ...B.errors()];
ok('CO.22 no page errors', errs.length === 0, errs.join(' | '));

await B.ev(`localStorage.clear()`);
await B.close();
await A.close();
done();
