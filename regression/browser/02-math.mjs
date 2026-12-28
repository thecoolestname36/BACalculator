// MA: the simulator's math, checked against closed-form predictions computed here (not against the page's own code).
// The model: ethanol grams = oz × 29.5735 × (abv/100) × 0.789; a drink's intake is uniform over its window (or
// instant); each minute's intake absorbs over 45 minutes with fraction 1-(1-a/45)²; absorbed grams raise BAC by
// grams/(weight_g × r) × 100; elimination is Michaelis-Menten, rate = Vmax × BAC / (Km + BAC), with Km = 0.008%.
//
// Two independent closed forms hold the engine to account. With Vmax = 0 the curve is pure absorption, so every point
// has an exact value. In the pure-decay phase Michaelis-Menten integrates exactly to
//   t₂ − t₁ = [Km·ln(C₁/C₂) + (C₁ − C₂)] / Vmax
// which checks the rate law and the engine's sub-minute integration at once, without re-running its code.
import { open, ok, done, closeAll, near, row } from './lib.mjs';

await closeAll();
const A = await open();

const OZ_ML = 29.5735, ETH_DENSITY = 0.789, LB_G = 453.59237, KM = 0.008;
// The model the page should be running, written out here rather than read from it.
// With no height given, r is Seidl's regression at the average height for the sex.
const VMAX = { upper: 0.010, central: 0.0155, lower: 0.022 };
const R_BAND_NO_HEIGHT = 0.13;
const AVG_HEIGHT_CM = { male: 175.0, female: 161.5 };
const seidl = (sex, lb, cm) => sex === 'female'
  ? 0.31223 - 0.006446 * (lb * LB_G / 1000) + 0.004466 * cm
  : 0.31608 - 0.004821 * (lb * LB_G / 1000) + 0.004632 * cm;
const grams = (oz, abv) => oz * OZ_ML * (abv / 100) * ETH_DENSITY;
const totalBacOf = (g, lb, r) => (g / (lb * LB_G * r)) * 100;
const frac = a => a <= 0 ? 0 : a >= 45 ? 1 : 1 - (1 - a / 45) ** 2;
const sim = (drinks, lb, r, vmax, t0, t1, lastFinish) =>
  A.ev(`simulateCurve(${JSON.stringify(drinks)}, ${lb * LB_G}, ${r}, ${vmax}, ${t0}, ${t1}, ${lastFinish})`);
/** The engine's sample at an exact minute. */
const at = (res, minute) => res.samples.find(s => s.minute === minute)?.bac;
/** Minutes Michaelis-Menten takes to fall from c1 to c2 (the analytic integral). */
const mmMinutes = (c1, c2, vmaxPerHour) => (KM * Math.log(c1 / c2) + (c1 - c2)) / (vmaxPerHour / 60);

ok('MA.0 the page uses the Michaelis-Menten constants this script assumes',
  await A.ev(`MM_KM`) === KM && await A.ev(`BAC_CLEAR_THRESHOLD`) === 0.01,
  `Km ${await A.ev(`MM_KM`)}, clear ${await A.ev(`BAC_CLEAR_THRESHOLD`)}`);
// The elimination band is the published 95% population span, not the +/-1 SD it
// used to be. Asserted outright: widening it was the point of the change, so a
// silent narrowing later should fail here rather than quietly shrink the curves.
const pageVmax = await A.ev(`VMAX_PER_HOUR`);
ok('MA.0b the elimination band is the 95% population span 0.010-0.022 %/h',
  pageVmax.upper === VMAX.upper && pageVmax.central === VMAX.central && pageVmax.lower === VMAX.lower,
  JSON.stringify(pageVmax));

const shotG = grams(1.5, 40);
ok('MA.1 ethanol mass: a 1.5 oz 40% shot is 14.00 g', near(shotG, 14.0, 0.01), shotG.toFixed(4));

// MA.2–MA.4 conservation and the absorption kernel: with Vmax = 0 nothing leaves, so the curve is exactly
// total × frac(age) and the final value is exactly grams/(weight × r) × 100.
const lb = 200, r = 0.68, vmax = 0.015;
const totalBac = totalBacOf(shotG, lb, r);
const instant = [{ startMinutes: 0, finishMinutes: 0, ethanolGrams: shotG }];
let res = await sim(instant, lb, r, 0, -60, 600, 0);
let finalBac = res.samples[res.samples.length - 1].bac;
ok('MA.2 conservation, instant drink: final BAC = total/(weight×r)×100 exactly', near(finalBac, totalBac, 1e-9), `${finalBac} vs ${totalBac}`);

res = await sim([{ startMinutes: 0, finishMinutes: 90, ethanolGrams: shotG }], lb, r, 0, -60, 600, 90);
finalBac = res.samples[res.samples.length - 1].bac;
ok('MA.3 conservation, 90-minute drink: the same total absorbs', near(finalBac, totalBac, 1e-9), `${finalBac} vs ${totalBac}`);

res = await sim(instant, lb, r, 0, -60, 600, 0);
const absOff = res.samples.reduce((worst, s) => Math.max(worst, Math.abs(s.bac - totalBac * frac(s.minute + 1))), 0);
ok('MA.4 with elimination off every sample equals the absorption closed form (within 1e-9)', absOff <= 1e-9, `worst off by ${absOff}`);

// A dose large enough to stay well above the threshold for hours: four shots.
const big = [{ startMinutes: 0, finishMinutes: 0, ethanolGrams: 4 * shotG }];
res = await sim(big, lb, r, vmax, -60, 2400, 0);

// MA.5 the analytic Michaelis-Menten integral over a long stretch of the decay phase (absorption ended at minute 45).
const c1 = at(res, 120), c2 = at(res, 300);
const predicted = mmMinutes(c1, c2, vmax);
ok('MA.5 the decay phase matches the analytic Michaelis-Menten integral over 3 hours',
  near(predicted, 180, 0.5), `C 120min=${c1.toFixed(6)} 300min=${c2.toFixed(6)} implies ${predicted.toFixed(2)} min, expected 180`);

// MA.6 the rate law at a point: the slope over a short window equals Vmax × C/(Km + C) at that concentration.
const w1 = at(res, 200), w2 = at(res, 210);
const observedPerMin = (w1 - w2) / 10;
const mid = (w1 + w2) / 2;
const expectedPerMin = (vmax / 60) * mid / (KM + mid);
ok('MA.6 the instantaneous rate equals Vmax × C/(Km + C)', near(observedPerMin, expectedPerMin, 1e-7),
  `observed ${observedPerMin.toExponential(4)} vs ${expectedPerMin.toExponential(4)} at BAC ${mid.toFixed(5)}`);

// MA.7 the signature of saturation: elimination is always slower than the old straight line, and markedly so in the
// tail. Zero-order would take 0.01/Vmax minutes to cross the last 0.01%; Michaelis-Menten must take longer.
const linearMinutes = 0.01 / (vmax / 60);
const tailMinutes = mmMinutes(0.02, 0.01, vmax);
ok('MA.7 the last 0.01% takes longer than a straight line would', tailMinutes > linearMinutes * 1.2,
  `${tailMinutes.toFixed(1)} min vs ${linearMinutes.toFixed(1)} min zero-order`);

// MA.8 clear time is the final crossing below 0.01%, and it agrees with the analytic integral from a decay sample.
const firstSampleAtOrAfterClear = at(res, res.clearMinute + ((5 - (res.clearMinute + 60) % 5) % 5));
ok('MA.8 the curve is at or below the 0.01% threshold from the reported clear minute on',
  firstSampleAtOrAfterClear !== undefined && firstSampleAtOrAfterClear <= 0.01,
  `clearMinute ${res.clearMinute}, next sample ${firstSampleAtOrAfterClear}`);
const analyticClear = 300 + mmMinutes(c2, 0.01, vmax);
ok('MA.9 the clear minute matches the analytic integral from the 300-minute sample', near(res.clearMinute, analyticClear, 1.5),
  `${res.clearMinute} vs ${analyticClear.toFixed(1)}`);

// MA.9b the clear time is the FINAL crossing. An instant drink finishes at minute 0, when BAC is still near zero and
// below the threshold on its way up: the clear time must be on the far side of the peak, not the drink's finish.
ok('MA.9b a drink that finishes before BAC reaches the threshold does not report clear at its finish',
  res.clearMinute > res.peakMinute && res.peakMinute > 0, `clear ${res.clearMinute}, peak at ${res.peakMinute}`);
// And a dose too small ever to reach 0.01% is clear once it is finished.
const tiny = await sim([{ startMinutes: 0, finishMinutes: 10, ethanolGrams: 1 }], lb, r, vmax, -60, 600, 10);
ok('MA.9c a dose that never reaches the threshold is clear when the drink is finished',
  tiny.peak < 0.01 && tiny.clearMinute === 10, `peak ${tiny.peak.toFixed(5)}, clear ${tiny.clearMinute}`);

// MA.10 peak and clear time must not depend on where the 5-minute chart sample grid happens to fall.
const shifted = await sim(big, lb, r, vmax, -58, 2400, 0);
ok('MA.10 peak and clear minute are independent of the sample grid',
  near(shifted.peak, res.peak, 1e-12) && shifted.clearMinute === res.clearMinute && shifted.peakMinute === res.peakMinute,
  `peak ${res.peak} vs ${shifted.peak}, clear ${res.clearMinute} vs ${shifted.clearMinute}`);
ok('MA.11 the tracked peak is at least the highest chart sample', res.peak >= Math.max(...res.samples.map(s => s.bac)) - 1e-12);

// MA.12 shape: never negative, never rising once absorption has ended.
const after = res.samples.filter(s => s.minute >= 45);
ok('MA.12 non-negative, and non-increasing after absorption ends',
  after.every((s, i) => i === 0 || s.bac <= after[i - 1].bac + 1e-12) && !res.samples.some(s => s.bac < 0));

// MA.13 spreading the same alcohol over time lowers the peak and ends no earlier.
const slow = await sim([{ startMinutes: 0, finishMinutes: 120, ethanolGrams: 2 * shotG }], lb, r, vmax, -60, 2400, 120);
const fast = await sim([{ startMinutes: 0, finishMinutes: 0, ethanolGrams: 2 * shotG }], lb, r, vmax, -60, 2400, 0);
ok('MA.13 a 2-hour drink peaks lower than the same alcohol at once, and clears no earlier',
  slow.peak < fast.peak && slow.clearMinute >= fast.clearMinute,
  `peaks ${slow.peak.toFixed(5)} vs ${fast.peak.toFixed(5)}; clear ${slow.clearMinute} vs ${fast.clearMinute}`);

// Now the page end to end: the pods must carry exactly what the engine computes.
await A.ev(`document.getElementById('bodyWeight').value = '200'`);
await A.click('#addDrinkNowBtn');
await A.setValue('.drink-row .drink-vol', '12');
await A.setValue('.drink-row .drink-abv', '5');

const beerG = grams(12, 5);
const std = await A.ev(`document.getElementById('metricStandardDrinks').textContent`);
ok('MA.14 standard drinks pod: 12 oz at 5% is 1.0', std === `${(beerG / 14).toFixed(1)} Std Drinks` && std === '1.0 Std Drinks', std);

// The r the page should be using for a 200 lb male with no height entered, and
// the band around it — both computed here, then fed to the engine. If the page
// resolved r differently the pod checks below would disagree with these.
const rNoHeight = seidl('male', 200, AVG_HEIGHT_CM.male);
// Every member of both band edges, plus the corner each edge is meant to stay
// inside, run here from the page's engine but combined by this file's own code.
const MEMBERS = 5;
const ellipse = (rEdge, vEdge) => Array.from({ length: MEMBERS }, (_, i) => {
  const a = (Math.PI / 2) * (i / (MEMBERS - 1));
  return { r: rNoHeight * Math.exp(Math.log(rEdge / rNoHeight) * Math.cos(a)),
           v: VMAX.central * Math.exp(Math.log(vEdge / VMAX.central) * Math.sin(a)) };
});
const rUpEdge = rNoHeight * (1 - R_BAND_NO_HEIGHT), rLoEdge = rNoHeight * (1 + R_BAND_NO_HEIGHT);
const engine = await A.ev(`(() => {
  const { drinks } = getDrinksData();
  const firstStart = Math.min(...drinks.map(d => d.startMinutes));
  const lastFinish = Math.max(...drinks.map(d => d.finishMinutes));
  const run = (r, v) => simulateCurve(drinks, 200 * ${LB_G}, r, v, firstStart - 60, lastFinish + 36 * 60, lastFinish);
  return {
    central: run(${rNoHeight}, ${VMAX.central}),
    upper: ${JSON.stringify(ellipse(rUpEdge, VMAX.upper))}.map(p => run(p.r, p.v)),
    lower: ${JSON.stringify(ellipse(rLoEdge, VMAX.lower))}.map(p => run(p.r, p.v)),
    cornerUp: run(${rUpEdge}, ${VMAX.upper}),
    cornerLo: run(${rLoEdge}, ${VMAX.lower}),
    firstStart
  };
})()`);
// The band is not the corner: the members sit on the 95% ellipse in r and Vmax,
// so each is a real drinker rather than every parameter at its extreme at once.
// The edge is the best of them at each instant — a curve someone could have,
// which the quadrature of log deviations this replaced was not.
const bandPeak = d => (d > 0 ? Math.max(...engine.upper.map(m => m.peak))
                             : Math.min(...engine.lower.map(m => m.peak)));
ok('MA.16b the band is inside the corner it replaced',
  bandPeak(1) < engine.cornerUp.peak && bandPeak(1) > engine.central.peak
  && bandPeak(-1) > engine.cornerLo.peak && bandPeak(-1) < engine.central.peak,
  `band ${bandPeak(-1).toFixed(4)}–${bandPeak(1).toFixed(4)} inside corner ${engine.cornerLo.peak.toFixed(4)}–${engine.cornerUp.peak.toFixed(4)}`);
const peakPod = await A.ev(`document.getElementById('metricPeakCentral').textContent`);
ok('MA.15 the peak pod equals the engine’s exact peak', peakPod === `${engine.central.peak.toFixed(3)}%`, `${peakPod} vs ${engine.central.peak.toFixed(3)}%`);
const boundsPod = await A.ev(`document.getElementById('metricPeakBounds').textContent`);
ok('MA.16 the peak bounds equal the ellipse envelope computed here',
  boundsPod === `(${bandPeak(-1).toFixed(3)}% – ${bandPeak(1).toFixed(3)}%)`, `${boundsPod} vs (${bandPeak(-1).toFixed(3)}% – ${bandPeak(1).toFixed(3)}%)`);
ok('MA.17 the bounds bracket the central estimate', bandPeak(-1) < engine.central.peak && engine.central.peak < bandPeak(1));

// The point of the change: the drawn edge is a real trajectory, so after its
// peak it falls the way a BAC curve falls — no flattening and re-steepening.
const edgeShape = await A.ev(`(() => {
  const ds = bacChartInstance.data.datasets[0].data.filter(v => v > 1e-6);
  const pk = ds.indexOf(Math.max(...ds));
  let rises = 0, turns = 0, prev = null;
  for (let i = pk + 2; i < ds.length; i++) {
    if (ds[i] > ds[i - 1] * 1.000001) rises++;
    const d2 = (ds[i] - ds[i - 1]) - (ds[i - 1] - ds[i - 2]);
    const sg = d2 > 1e-9 ? 1 : d2 < -1e-9 ? -1 : 0;
    if (!sg) continue;
    if (prev !== null && sg !== prev) turns++;
    prev = sg;
  }
  return { rises, turns, n: ds.length - pk };
})()`);
ok('MA.16c the upper edge falls smoothly after its peak, with no bump in the tail',
  edgeShape.rises === 0 && edgeShape.turns <= 1, JSON.stringify(edgeShape));

await A.click('#clearRangePod');
const dur = await A.ev(`document.getElementById('metricClearCentral').textContent`);
const mins = engine.central.clearMinute - engine.firstStart;
ok('MA.18 time-below-threshold duration is exact to the minute', dur === `${Math.floor(mins / 60)}h ${mins % 60}m`, `${dur} vs ${mins} min`);
await A.click('#clearRangePod');
const clock = await A.ev(`document.getElementById('metricClearCentral').textContent`);
const clearDate = new Date(new Date('2026-06-15T20:00:00').getTime() + engine.central.clearMinute * 60000);
ok('MA.19 the clock time matches the frozen 20:00 start', clock === `${clearDate.getHours() % 12 || 12}:${String(clearDate.getMinutes()).padStart(2, '0')} ${clearDate.getHours() >= 12 ? 'PM' : 'AM'}`,
  `${clock} vs clear minute ${engine.central.clearMinute}`);
ok('MA.20 the pod says what it measures', /Below 0\.01%/.test(await A.ev(`document.getElementById('clearRangePod').textContent`)));

// MA.21 heavier weight lowers the peak; the female presets raise it (smaller r).
const peakAt = () => A.ev(`parseFloat(document.getElementById('metricPeakCentral').textContent)`);
const p200 = await peakAt();
await A.setValue('#bodyWeight', '250');
const p250 = await peakAt();
await A.setValue('#bodyWeight', '200');
await A.setValue('#genderFactor', 'female');
const pF = await peakAt();
ok('MA.21 peak falls with weight and rises with the female r presets', p250 < p200 && pF > p200, `200lb ${p200}, 250lb ${p250}, female ${pF}`);
await A.setValue('#genderFactor', 'male');

await A.click('#planDrinkBtn');
await A.setValue(`${row(1)} .drink-vol`, '12');
await A.setValue(`${row(1)} .drink-abv`, '5');
ok('MA.22 two identical drinks double the standard drinks', await A.ev(`document.getElementById('metricStandardDrinks').textContent`) === '2.0 Std Drinks');
// The grams line used to be a static "(14g)" left over from the first commit —
// STANDARD_DRINK_GRAMS' own value, not the total — so it never moved with the
// drinks at all. Two beers should read close to 28g, not the unchanging 14g.
const gramsText = await A.ev(`document.getElementById('metricTotalGrams').textContent`);
ok('MA.22b and the grams beside it total both drinks, not the stuck "(14g)" it used to show',
  gramsText === `(${Math.round(2 * beerG)}g)` && gramsText !== '(14g)', gramsText);

const errs = A.errors();
ok('MA.23 no page errors during the math checks', errs.length === 0, errs.join(' | '));

await A.close();
done();
