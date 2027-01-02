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
// With no height given the same regression runs at the average height for the
// sex (CDC NCHS, adults 20+), rather than a separate per-sex constant. There is
// deliberately only one route to r, so entering a height cannot make it jump.
const AVG_HEIGHT_CM = { male: 175.0, female: 161.5 };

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
  return simulateCurve(drinks, ${lb} * ${LB_PER_KG * 1000}, ${r}, 0.0155, Math.min(...drinks.map(d => d.startMinutes)) - 60, lastFinish + 36 * 60, lastFinish).peak;
})()`);

await A.click('#addDrinkNowBtn'); // one beer can, 12oz 4.2%

// With no height, the regression runs at the average height for the sex.
await setBody(200, 'male');
const rMaleAvg = seidl('male', 200, AVG_HEIGHT_CM.male);
ok('BD.1 with no height, a male uses the regression at an average height',
  near(await shownPeak(), Number((await peakForR(200, rMaleAvg)).toFixed(3)), 1e-9), `${await shownPeak()} vs r=${rMaleAvg.toFixed(4)}`);
await setBody(150, 'female');
const rFemaleAvg = seidl('female', 150, AVG_HEIGHT_CM.female);
ok('BD.2 with no height, a female uses the regression at an average height',
  near(await shownPeak(), Number((await peakForR(150, rFemaleAvg)).toFixed(3)), 1e-9), `${await shownPeak()} vs r=${rFemaleAvg.toFixed(4)}`);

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
ok('BD.8 clearing the height returns to the sex average', near(await shownPeak(), Number((await peakForR(200, seidl('male', 200, AVG_HEIGHT_CM.male))).toFixed(3)), 1e-9), String(await shownPeak()));
await setBody(200, 'male', 2, 0);
ok('BD.9 an impossible height is ignored, not used', near(await shownPeak(), Number((await peakForR(200, seidl('male', 200, AVG_HEIGHT_CM.male))).toFixed(3)), 1e-9), String(await shownPeak()));

// The band still brackets the central estimate once r comes from the body.
await setBody(200, 'male', 5, 10);
const bounds = await A.ev(`document.getElementById('metricPeakBounds').textContent`);
const [lo, hi] = bounds.replace(/[()%]/g, '').split('–').map(s => parseFloat(s));
ok('BD.10 the band still brackets the central estimate', lo < await shownPeak() && await shownPeak() < hi, `${lo} < ${await shownPeak()} < ${hi}`);

// The panel says what the height changed, comparing against the same weight at
// an average height — the value actually used when no height is given, not a
// constant from somewhere else.
const explain = await A.ev(`document.getElementById('heightEffect').textContent`);
ok('BD.11 the panel reports the fraction in use and what it is being compared with',
  explain.includes(`${(rMale * 100).toFixed(0)}%`) && explain.includes(`${(seidl('male', 200, AVG_HEIGHT_CM.male) * 100).toFixed(0)}%`), explain);
await setBody(200, 'male', '', '');
ok('BD.12 and says it is assuming a height when none is given',
  (await A.ev(`document.getElementById('heightEffect').textContent`)).includes('assumes an average one'));

// The point of resolving every tier through one regression: the two must agree
// exactly where they meet. Typing in precisely the average height has to change
// nothing at all, because that is the height the no-height case assumed. Under
// Widmark's 1932 constants this was out by 10-20% — a woman's peak moved about
// 11% the moment she entered a height, on no new information about her at all.
//
// Away from the average the estimate does move, and should: a 6'2" man really
// does hold about 10% more water than an average-height one of his weight. That
// is the regression doing its job, not a seam between two models.
for (const [lb, sex] of [[200, 'male'], [150, 'female'], [240, 'male']]) {
  const avgInches = AVG_HEIGHT_CM[sex] / 2.54;
  await setBody(lb, sex, '', '');
  const assumed = await shownPeak();
  await setBody(lb, sex, 0, avgInches); // the same height, now stated outright
  const stated = await shownPeak();
  ok(`BD.12b stating the average height changes nothing (${lb}lb ${sex})`,
    stated === assumed, `assumed ${assumed}% vs stated ${stated}%`);
}

// Seidl's r is linear in mass, so the volume it implies - mass x r - is a
// downward parabola, and past its turning point the model used to say a
// heavier person gets drunker on the same drinks and takes longer to clear.
// A body does not lose water by gaining fat. Swept across real builds, from
// slight to very heavy, the peak must never rise with weight.
await setBody(200, 'male', 5, 9);
const sweep = [];
for (const lb of [140, 180, 220, 260, 300, 340, 380]) {
  await setBody(lb, 'male', 5, 9);
  sweep.push({ lb, peak: await shownPeak(), volume: Number((await A.ev(`widmarkRFromBody('male', ${lb}, 175.26)`) * lb * 0.45359237).toFixed(2)) });
}
ok('BD.19 a heavier person never peaks higher than a lighter one',
  sweep.every((s, i) => i === 0 || s.peak <= sweep[i - 1].peak),
  sweep.map(s => `${s.lb}lb ${s.peak}%`).join('  '));
ok('BD.20 and the distribution volume plateaus rather than shrinking',
  sweep.every((s, i) => i === 0 || s.volume >= sweep[i - 1].volume - 0.01),
  sweep.map(s => `${s.lb}lb ${s.volume}kg`).join('  '));

// The explanations live behind an info mark rather than as standing prose, so
// the card is not mostly paragraphs. They still say what they said.
const noteState = id => A.ev(`(() => {
  const pop = document.getElementById('${id}');
  const btn = document.querySelector('[data-info-target="${id}"]');
  if (!pop || !btn) return { present: false };
  const r = pop.getBoundingClientRect();
  return { present: true, open: !pop.classList.contains('hidden'), expanded: btn.getAttribute('aria-expanded'),
    onScreen: r.left >= 0 && r.right <= window.innerWidth, text: pop.textContent.replace(/\\s+/g, ' ').trim() };
})()`);
await setBody(200, 'male', 5, 10);
ok('BD.14 the height explanation is behind an info mark, shut until asked',
  (await noteState('heightEffect')).present === true && (await noteState('heightEffect')).open === false,
  JSON.stringify(await noteState('heightEffect')));
await A.ev(`document.querySelector('[data-info-target="heightEffect"]').click()`);
const heightNote = await noteState('heightEffect');
ok('BD.15 tapping it shows the figure in use, fully on screen',
  heightNote.open === true && heightNote.expanded === 'true' && heightNote.onScreen === true
  && heightNote.text.includes(`${(rMale * 100).toFixed(0)}%`),
  `onScreen=${heightNote.onScreen} ${heightNote.text}`);

// One at a time: opening the measurements note puts the height one away.
await A.ev(`document.querySelector('[data-info-target="compositionEffect"]').click()`);
const compNote = await noteState('compositionEffect');
ok('BD.16 opening another note closes the first, and it too is fully on screen',
  compNote.open === true && compNote.onScreen === true && (await noteState('heightEffect')).open === false,
  `onScreen=${compNote.onScreen} ${compNote.text}`);
await A.ev(`document.body.click()`);
ok('BD.17 and a tap elsewhere closes them all',
  (await noteState('compositionEffect')).open === false && (await noteState('heightEffect')).open === false);

const errs = A.errors();
ok('BD.18 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
