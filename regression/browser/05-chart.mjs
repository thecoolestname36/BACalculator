// CH: the chart — the three curves, the amber drink boxes (painted where the drink is, on or off the sample grid, and
// past midnight on a long night), and tapping the canvas to read values. Needs the internet once: Chart.js is a CDN script.
import { open, ok, done, closeAll, row } from './lib.mjs';

await closeAll();
const A = await open({ init: 'localStorage.clear()', chart: true });

await A.click('#addDrinkNowBtn'); // craft beer at the frozen 20:00
await A.waitFor(`bacChartInstance && bacChartInstance.data.labels.length > 0`);

const shape = await A.ev(`({ sets: bacChartInstance.data.datasets.length, labels: bacChartInstance.data.labels.length, same: bacChartInstance.data.datasets.every(d => d.data.length === bacChartInstance.data.labels.length) })`);
ok('CH.1 three curves, one value per label', shape.sets === 3 && shape.labels > 0 && shape.same, JSON.stringify(shape));

// Where the plugin puts a drink's box, and whether amber paint is really there: red beats blue inside, not outside.
const probe = `(di => {
  const o = bacChartInstance.options.plugins.drinkDurationBoxesPlugin;
  const d = o.drinks[di];
  const x = bacChartInstance.scales.x.getPixelForValue((d.startMinutes - o.timelineStart) / 5);
  const y = (bacChartInstance.scales.y.top + bacChartInstance.scales.y.bottom) / 2;
  const px = at => { const p = document.getElementById('bacChart').getContext('2d').getImageData(Math.round(at), Math.round(y), 1, 1).data; return { r: p[0], b: p[2] }; };
  return { x, inside: px(x + 3), outside: px(bacChartInstance.scales.x.right - 4) };
})`;
let box = await A.ev(`${probe}(0)`);
ok('CH.2 the drink box is painted amber where the drink is, and not at the far right',
  Number.isFinite(box.x) && box.inside.r > box.inside.b && box.outside.r <= box.outside.b, JSON.stringify(box));

// A drink off the 5-minute sample grid (20:07) still gets its box: positions come from minutes, not label lookup.
await A.click('#planDrinkBtn');
await A.setValue(`${row(1)} .drink-start`, '20:07');
await A.waitFor(`bacChartInstance.options.plugins.drinkDurationBoxesPlugin.drinks.length === 2`);
box = await A.ev(`${probe}(1)`);
ok('CH.3 a drink between samples is still painted at its minute', Number.isFinite(box.x) && box.inside.r > box.inside.b, JSON.stringify(box));

// A long night: with enough alcohol the timeline passes 24 hours, so clock labels repeat. Each drink's box must still
// sit at its own minute, in order, strictly to the right of the last.
for (let i = 0; i < 6; i++) await A.click('#planDrinkBtn');
await A.ev(`[...document.querySelectorAll('.drink-vol')].forEach(e => { e.value = '16'; }); [...document.querySelectorAll('.drink-abv')].forEach(e => { e.value = '12'; }); updateCalculations()`);
const longNight = await A.ev(`(() => {
  const o = bacChartInstance.options.plugins.drinkDurationBoxesPlugin;
  const xs = o.drinks.map(d => bacChartInstance.scales.x.getPixelForValue((d.startMinutes - o.timelineStart) / 5));
  return { xs, over24h: bacChartInstance.data.labels.length * 5 > 24 * 60, ordered: xs.every((x, i) => Number.isFinite(x) && (i === 0 || x > xs[i - 1])) };
})()`);
ok('CH.4 past 24 hours every drink box is finite and in order (no label-collision jumps)', longNight.over24h && longNight.ordered, JSON.stringify(longNight));

// Tapping the canvas reads the curves at that point — on the first tap (no focus needed first).
const tap = await A.ev(`(() => {
  const canvas = document.getElementById('bacChart');
  const i = Math.floor(bacChartInstance.data.labels.length / 2); // mid-curve: a non-zero value away from the preselected peak
  const before = document.getElementById('legendValCentral').textContent;
  const el = bacChartInstance.getDatasetMeta(1).data[i];
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, clientX: rect.left + el.x, clientY: rect.top + el.y }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, clientX: rect.left + el.x, clientY: rect.top + el.y }));
  // Which point the hit test actually chose: sub-pixel rounding can land on a neighbour, which is fine — the legend
  // must show that point's exact value, and it must be the one we aimed at or next to it.
  const active = bacChartInstance.getActiveElements()[0];
  return { i, before, active: active?.index ?? null, expected: active ? bacChartInstance.data.datasets[1].data[active.index].toFixed(3) + '%' : null, legend: document.getElementById('legendValCentral').textContent };
})()`);
ok('CH.5 the first tap selects a point and the legend shows that point’s exact value',
  tap.active !== null && Math.abs(tap.active - tap.i) <= 1 && tap.legend === tap.expected && tap.expected !== '0.000%' && tap.legend !== tap.before,
  JSON.stringify(tap));

const errs = A.errors();
ok('CH.6 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
