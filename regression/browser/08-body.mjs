// BD: the optional height input. Given one, the Widmark factor r is regressed on mass and height per Seidl, Jensen &
// Alt (2000), Int J Legal Med 114:71-77, instead of a single constant per sex:
//   men    r = 0.31608 - 0.004821 x kg + 0.004632 x cm
//   women  r = 0.31223 - 0.006446 x kg + 0.004466 x cm
// The coefficients are written out here independently of the page's own copy.
import { open, ok, done, closeAll, near } from './lib.mjs';

const LB_PER_KG = 0.45359237;
const seidl = (sex, lb, cm) => sex === 'female'
  ? 0.31223 - 0.006446 * (lb * LB_PER_KG) + 0.004466 * cm
  : 0.31608 - 0.004821 * (lb * LB_PER_KG) + 0.004632 * cm;
const cmOf = (ft, inch) => (ft * 12 + inch) * 2.54;

await closeAll();
const A = await open();

const setBody = async (lb, sex, ft = '', inch = '') => {
  await A.setValue('#bodyWeight', String(lb));
  await A.setValue('#genderFactor', sex);
  await A.setValue('#heightFt', String(ft));
  await A.setValue('#heightIn', String(inch));
};
// The peak the page reports for the drink currently entered, and the peak the engine gives for an explicit r.
const shownPeak = () => A.ev(`parseFloat(document.getElementById('metricPeakCentral').textContent)`);
const peakForR = (lb, r) => A.ev(`(() => {
  const { drinks } = getDrinksData();
  const lastFinish = Math.max(...drinks.map(d => d.finishMinutes));
  return simulateCurve(drinks, ${lb} * 453.592, ${r}, 0.015, Math.min(...drinks.map(d => d.startMinutes)) - 60, lastFinish + 36 * 60, lastFinish).peak;
})()`);

await A.click('#addDrinkNowBtn'); // one craft beer, 16oz 6.7%

// With no height the sex constants still apply, exactly as before this feature.
await setBody(200, 'male');
ok('BD.1 with no height, a male uses the 0.68 sex average', near(await shownPeak(), Number((await peakForR(200, 0.68)).toFixed(3)), 1e-9), `${await shownPeak()} vs r=0.68`);
await setBody(150, 'female');
ok('BD.2 with no height, a female uses the 0.55 sex average', near(await shownPeak(), Number((await peakForR(150, 0.55)).toFixed(3)), 1e-9), `${await shownPeak()} vs r=0.55`);

// With a height the regression takes over, for both sexes.
await setBody(200, 'male', 5, 10);
const rMale = seidl('male', 200, cmOf(5, 10));
ok('BD.3 a 200 lb 5ft10 male uses the regressed r, not 0.68', near(await shownPeak(), Number((await peakForR(200, rMale)).toFixed(3)), 1e-9), `r=${rMale.toFixed(4)} (vs 0.68), peak ${await shownPeak()}`);
await setBody(150, 'female', 5, 5);
const rFemale = seidl('female', 150, cmOf(5, 5));
ok('BD.4 a 150 lb 5ft5 female uses the regressed r, not 0.55', near(await shownPeak(), Number((await peakForR(150, rFemale)).toFixed(3)), 1e-9), `r=${rFemale.toFixed(4)} (vs 0.55), peak ${await shownPeak()}`);

// Direction: taller at the same mass means more body water, so a lower peak; heavier at the same height means a
// lower r but more mass overall, and the mass wins, so also a lower peak.
await setBody(200, 'male', 5, 6);
const shortPeak = await shownPeak();
await setBody(200, 'male', 6, 4);
const tallPeak = await shownPeak();
ok('BD.5 at the same weight, a taller person peaks lower', tallPeak < shortPeak, `5ft6 ${shortPeak}%, 6ft4 ${tallPeak}%`);
await setBody(260, 'male', 5, 10);
const heavyPeak = await shownPeak();
await setBody(170, 'male', 5, 10);
ok('BD.6 at the same height, a heavier person peaks lower', heavyPeak < await shownPeak(), `260lb ${heavyPeak}%, 170lb ${await shownPeak()}%`);

// The regression keeps extrapolating past any believable body; the page clamps instead of trusting it.
const clamped = await A.ev(`widmarkRFromBody('male', 650, ${cmOf(4, 6)})`);
ok('BD.7 an extreme build is clamped to a possible r rather than extrapolated',
  clamped >= 0.40 && clamped <= 0.90 && seidl('male', 650, cmOf(4, 6)) < 0.40,
  `clamped to ${clamped}, raw regression would give ${seidl('male', 650, cmOf(4, 6)).toFixed(4)}`);

// A blank or nonsense height falls back to the sex average rather than guessing.
await setBody(200, 'male', '', '');
ok('BD.8 clearing the height returns to the sex average', near(await shownPeak(), Number((await peakForR(200, 0.68)).toFixed(3)), 1e-9), String(await shownPeak()));
await setBody(200, 'male', 2, 0);
ok('BD.9 an impossible height is ignored, not used', near(await shownPeak(), Number((await peakForR(200, 0.68)).toFixed(3)), 1e-9), String(await shownPeak()));

// The band still brackets the central estimate once r comes from the body.
await setBody(200, 'male', 5, 10);
const bounds = await A.ev(`document.getElementById('metricPeakBounds').textContent`);
const [lo, hi] = bounds.replace(/[()%]/g, '').split('–').map(s => parseFloat(s));
ok('BD.10 the band still brackets the central estimate', lo < await shownPeak() && await shownPeak() < hi, `${lo} < ${await shownPeak()} < ${hi}`);

// The panel says what the height changed.
const explain = await A.ev(`document.getElementById('heightEffect').textContent`);
ok('BD.11 the panel reports the fraction it is using', explain.includes(`${(rMale * 100).toFixed(0)}%`) && explain.includes('68%'), explain);
await setBody(200, 'male', '', '');
ok('BD.12 and goes back to inviting a height when cleared', (await A.ev(`document.getElementById('heightEffect').textContent`)).includes('Add your height'));

const errs = A.errors();
ok('BD.13 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
