// CH: the chart — the three curves, the timeline markers (a drink's uptake in gold and a meal in blue, painted at the
// right minute on or off the sample grid and past midnight on a long night), and tapping the canvas to read values.
// Needs the internet once: Chart.js is a CDN script.
import { open, ok, done, closeAll, row, sleep } from './lib.mjs';

await closeAll();
const A = await open({ init: 'localStorage.clear()', chart: true });

await A.click('#addDrinkNowBtn'); // craft beer at the frozen 20:00
await A.waitFor(`bacChartInstance && bacChartInstance.data.labels.length > 0`);

const shape = await A.ev(`({ sets: bacChartInstance.data.datasets.length, labels: bacChartInstance.data.labels.length, same: bacChartInstance.data.datasets.every(d => d.data.length === bacChartInstance.data.labels.length) })`);
ok('CH.1 three curves, one value per label', shape.sets === 3 && shape.labels > 0 && shape.same, JSON.stringify(shape));

// Where the plugin puts a drink's box, and whether its paint is really there.
// One hue, one meaning, and each of the two things you can log carries its own
// across the preset, the row and the chart: alcohol is gold, food is blue. So a
// drink's window lays WARM paint over the slate surface, and the meal marker
// below is the blue one.
// A drink is not a flat box. It is drawn as the alcohol going IN — the curve
// already shows it coming back out — so it is solid while the glass is in your
// hand and fades to nothing as the last of it clears the gut. The probe
// samples both ends of that: inside the drinking window, where it is at full
// strength, and at the finish plus the 45-minute absorption window, where it
// should have faded back to the bare surface.
const probe = `(di => {
  const o = bacChartInstance.options.plugins.timelineMarkersPlugin;
  const d = o.drinks[di];
  const xAt = m => bacChartInstance.scales.x.getPixelForValue((m - o.timelineStart) / 5);
  const x = xAt(d.startMinutes);
  const y = (bacChartInstance.scales.y.top + bacChartInstance.scales.y.bottom) / 2;
  const px = at => { const p = document.getElementById('bacChart').getContext('2d').getImageData(Math.round(at), Math.round(y), 1, 1).data; return { r: p[0], b: p[2] }; };
  return { x, pouring: px(x + 3), absorbed: px(xAt(d.finishMinutes + 45)),
    inside: px(x + 3), outside: px(bacChartInstance.scales.x.right - 4) };
})`;
let box = await A.ev(`${probe}(0)`);
// The surface is slate, so it is already blue-tinted and red is the channel
// that moves: the gold window adds red over the background and leaves it warmer
// than it is blue, which the bare surface at the far right never is.
ok('CH.2 the drink lays gold over the background while it is being drunk, and not at the far right',
  Number.isFinite(box.x) && box.inside.r > box.inside.b && box.inside.r > box.outside.r + 20, JSON.stringify(box));
ok('CH.2c the shade is the uptake: solid while pouring, faded out once absorbed',
  box.pouring.r > box.absorbed.r + 20 && Math.abs(box.absorbed.r - box.outside.r) <= 6,
  `pouring r=${box.pouring.r}, absorbed r=${box.absorbed.r}, bare surface r=${box.outside.r}`);

// Food is marked at its own minute in its own blue, the colour it wears on the
// preset and the row. Probed at the tab on the top edge, which is solid where
// the line is dashed.
await A.ev(`selectPresetGroup('food'); addSelectedPreset('now'); selectPresetGroup('beer')`);
await A.waitFor(`bacChartInstance.options.plugins.timelineMarkersPlugin.meals.length === 1`);
await sleep(250);
const mealPaint = await A.ev(`(() => {
  const o = bacChartInstance.options.plugins.timelineMarkersPlugin;
  const x = bacChartInstance.scales.x.getPixelForValue((o.meals[0].startMinutes - o.timelineStart) / 5);
  const y = bacChartInstance.scales.y.top + 3;
  const p = document.getElementById('bacChart').getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data;
  return { x, r: p[0], g: p[1], b: p[2] };
})()`);
ok('CH.2b a meal is marked in blue at its own minute, not gold like a drink',
  Number.isFinite(mealPaint.x) && mealPaint.b > mealPaint.r + 80 && mealPaint.b >= 180,
  JSON.stringify(mealPaint));
await A.ev(`document.querySelectorAll('.meal-row').forEach(r => removeMealRow(r.id.split('_')[1]))`);

// A drink off the 5-minute sample grid (20:07) still gets its box: positions come from minutes, not label lookup.
await A.click('#planDrinkBtn');
await A.setValue(`${row(1)} .drink-start`, '20:07');
await A.waitFor(`bacChartInstance.options.plugins.timelineMarkersPlugin.drinks.length === 2`);
await sleep(250); // the options update before the canvas repaints
box = await A.ev(`${probe}(1)`);
ok('CH.3 a drink between samples is still painted at its minute', Number.isFinite(box.x) && box.inside.r > box.inside.b, JSON.stringify(box));

// A long night: with enough alcohol the timeline passes 24 hours, so clock labels repeat. Each drink's box must still
// sit at its own minute, in order, strictly to the right of the last.
for (let i = 0; i < 6; i++) await A.click('#planDrinkBtn');
await A.ev(`[...document.querySelectorAll('.drink-vol')].forEach(e => { e.value = '16'; }); [...document.querySelectorAll('.drink-abv')].forEach(e => { e.value = '12'; }); updateCalculations()`);
const longNight = await A.ev(`(() => {
  const o = bacChartInstance.options.plugins.timelineMarkersPlugin;
  const xs = o.drinks.map(d => bacChartInstance.scales.x.getPixelForValue((d.startMinutes - o.timelineStart) / 5));
  return { xs, over24h: bacChartInstance.data.labels.length * 5 > 24 * 60, ordered: xs.every((x, i) => Number.isFinite(x) && (i === 0 || x > xs[i - 1])) };
})()`);
ok('CH.4 past 24 hours every drink box is finite and in order (no label-collision jumps)', longNight.over24h && longNight.ordered, JSON.stringify(longNight));

// Reading the chart must not fight scrolling the page. The canvas is touch-action: pan-y, so a finger sliding down
// the page from the chart belongs to the browser and must leave the readout alone, while a tap or a sideways slide
// is a deliberate read. This helper plays one gesture and reports what the legend did.
await A.ev(`window.__gesture = (o) => {
  const canvas = document.getElementById('bacChart');
  const rect = canvas.getBoundingClientRect();
  const el = bacChartInstance.getDatasetMeta(1).data[o.index];
  const x = rect.left + el.x, y = rect.top + el.y;
  const fire = (type, cx, cy) => canvas.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: o.pointerId ?? 1, pointerType: o.pointerType ?? 'touch', clientX: cx, clientY: cy }));
  const before = document.getElementById('legendValCentral').textContent;
  fire('pointerdown', x, y);
  const onDown = document.getElementById('legendValCentral').textContent;
  const moves = o.moves ?? [];
  for (const [dx, dy] of moves) fire('pointermove', x + dx, y + dy);
  const [lx, ly] = moves.length ? moves[moves.length - 1] : [0, 0];
  fire(o.cancel ? 'pointercancel' : 'pointerup', x + lx, y + ly);
  const active = bacChartInstance.getActiveElements()[0];
  return { before, onDown, after: document.getElementById('legendValCentral').textContent,
    activeIndex: active?.index ?? null,
    atActive: active ? bacChartInstance.data.datasets[1].data[active.index].toFixed(3) + '%' : null };
}`);

const mid = await A.ev(`Math.floor(bacChartInstance.data.labels.length / 2)`);

// A tap: no movement, so it is a deliberate read. It must work on the first touch, with no focusing tap first.
const tap = await A.ev(`window.__gesture({ index: ${mid} })`);
ok('CH.5 the first tap selects a point and the legend shows that point’s exact value',
  tap.activeIndex !== null && Math.abs(tap.activeIndex - mid) <= 1 && tap.after === tap.atActive && tap.after !== '0.000%' && tap.after !== tap.before,
  JSON.stringify(tap));

// A finger scrolling the page down from the chart: the readout must not move with it. This is what the canvas's
// focus gate used to protect, and removing that gate once shipped a regression.
const scroll = await A.ev(`window.__gesture({ index: ${mid - 40}, moves: [[0, 25], [0, 70], [0, 140]] })`);
ok('CH.6 a vertical drag scrolls the page and leaves the readout untouched',
  scroll.after === scroll.before && scroll.onDown === scroll.before, JSON.stringify(scroll));

// The same, but the browser claims the gesture part-way through (what really happens on a touch device). The tap
// first puts the readout on a point well away from where the drag starts, so an unchanged legend means something.
await A.ev(`window.__gesture({ index: ${mid} })`);
const cancelled = await A.ev(`window.__gesture({ index: ${mid - 40}, moves: [[2, 30], [3, 90]], cancel: true })`);
ok('CH.7 a drag the browser takes over for scrolling reads nothing', cancelled.after === cancelled.before, JSON.stringify(cancelled));

// A sideways slide is a deliberate scrub: it takes over and the readout follows the finger.
const scrub = await A.ev(`window.__gesture({ index: ${mid - 40}, moves: [[14, 1], [48, 2], [96, 3]] })`);
ok('CH.8 a horizontal drag scrubs the curve and the legend follows',
  scrub.after !== scrub.before && scrub.after === scrub.atActive && scrub.activeIndex > mid - 40, JSON.stringify(scrub));

// A mouse has no scrolling conflict, so it reads on press rather than waiting for release.
const mouse = await A.ev(`window.__gesture({ index: ${mid + 20}, pointerType: 'mouse' })`);
ok('CH.9 a mouse press reads the point immediately', mouse.onDown !== mouse.before && mouse.onDown === mouse.after, JSON.stringify(mouse));

// The 0.01% floor: a wash from the x-axis up to the threshold, painted once
// per frame rather than left for the curves to imply by crawling toward it. A
// fresh tab with exactly one drink, so the probe x (well before that drink
// starts) is guaranteed free of any drink/meal shading — the only thing that
// can paint at that height is the floor itself. The canvas is otherwise
// transparent (alpha 0) wherever nothing is drawn, so a lit pixel is
// unambiguous.
const F = await open({ init: 'localStorage.clear()', chart: true });
await F.click('#addDrinkNowBtn');
await F.waitFor(`bacChartInstance && bacChartInstance.data.labels.length > 0`);
const floor = await F.ev(`(() => {
  const ys = bacChartInstance.scales.y;
  const area = bacChartInstance.chartArea;
  const yFloor = ys.getPixelForValue(BAC_CLEAR_THRESHOLD);
  const yBottom = ys.getPixelForValue(ys.min);
  const yInside = Math.round((yFloor + yBottom) / 2);
  const yOutside = Math.max(area.top + 2, Math.round(yFloor) - 20);
  const x = Math.round(area.left + 8);
  const px = (xx, yy) => [...document.getElementById('bacChart').getContext('2d').getImageData(xx, yy, 1, 1).data];
  const collidingTick = ys.ticks.some(t => Math.abs(t.value - BAC_CLEAR_THRESHOLD) < 1e-6);
  const hatch = px(Math.round(area.left - 4), Math.round(yFloor));
  const labels = ys.ticks.map(t => Number(t.value).toFixed(2));
  return { yFloor, top: area.top, bottom: area.bottom, inside: px(x, yInside), outside: px(x, yOutside),
    collidingTick, hatch, labels };
})()`);
ok('CH.9b the 0.01% floor sits inside the plotted range',
  floor.yFloor > floor.top && floor.yFloor < floor.bottom, JSON.stringify(floor));
ok('CH.9c the band below the floor is painted; just above it, nothing is',
  floor.inside[3] > 0 && floor.outside[3] === 0, JSON.stringify(floor));
// The axis mark is the only one at 0.01%: no auto tick left sitting behind it,
// and a hatch actually painted in the margin, left of the plot area, where no
// auto tick ever draws.
ok('CH.9e the axis’s own ticks have nothing left at 0.01%', !floor.collidingTick, JSON.stringify(floor));
ok('CH.9f the floor’s hatch is painted in the axis margin', floor.hatch[3] > 0, JSON.stringify(floor));
// On a short session the axis used to pick a step (0.005) too fine for its own
// two-decimal label, so adjacent ticks rounded to the same text (0.04%, 0.04%,
// 0.03%, 0.03%...). niceYAxisStep is what fixed it: every label on the axis
// must read as its own number.
ok('CH.9g no two y-axis labels on a short session read the same',
  new Set(floor.labels).size === floor.labels.length, JSON.stringify(floor.labels));
const floorErrs = F.errors();
ok('CH.9d no page errors on the floor check tab', floorErrs.length === 0, floorErrs.join(' | '));

// A phone can discard a backgrounded tab's canvas bitmap under memory
// pressure while the page, and Chart.js's own instance, stay alive — so the
// chart comes back blank until something redraws it. clearRect stands in for
// that bitmap loss; the visibilitychange listener is what is supposed to
// notice the return and recalculate.
const chartId = await F.ev(`bacChartInstance.id`);
// A JS property rather than an attribute: cloneNode copies attributes, so only
// a property proves whether the element itself was replaced versus reused.
await F.ev(`(() => { document.getElementById('bacChart').__beforeBackground = true; document.getElementById('bacChart').focus({ preventScroll: true }); return true; })()`);
await F.ev(`(() => { const c = document.getElementById('bacChart'); c.getContext('2d').clearRect(0, 0, c.width, c.height); return true; })()`);
const blanked = await F.ev(`(() => {
  const area = bacChartInstance.chartArea;
  return [...document.getElementById('bacChart').getContext('2d')
    .getImageData(Math.round(area.left + 8), Math.round((area.top + area.bottom) / 2), 1, 1).data];
})()`);
ok('CH.11a the simulated bitmap loss actually blanked the canvas', blanked[3] === 0, JSON.stringify(blanked));
await F.ev(`(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  return true;
})()`);
await F.waitFor(`bacChartInstance && bacChartInstance.id !== ${chartId}`);
await sleep(300); // the redrawn chart paints on its own next frame, not synchronously with the dispatch
const repainted = await F.ev(`(() => {
  const ys = bacChartInstance.scales.y;
  const area = bacChartInstance.chartArea;
  const yInside = Math.round((ys.getPixelForValue(BAC_CLEAR_THRESHOLD) + ys.getPixelForValue(ys.min)) / 2);
  return [...document.getElementById('bacChart').getContext('2d')
    .getImageData(Math.round(area.left + 8), yInside, 1, 1).data];
})()`);
ok('CH.11b coming back to the foreground redraws the chart onto the blanked canvas',
  repainted[3] > 0, JSON.stringify(repainted));
// Seen once in the field: the chart came back from a long background with its
// drawn content shrunk into a corner of an otherwise correctly sized canvas,
// and only a full page reload (not just rebuilding the Chart.js instance)
// fixed it. The fix replaces the <canvas> element itself on return, so the
// next chart gets a brand new backing store rather than the old element's —
// this is what actually distinguishes it from a reload; a passing CH.11b
// alone would not catch a regression back to reusing the old element.
const afterReturn = await F.ev(`(() => {
  const c = document.getElementById('bacChart');
  return { replaced: c.__beforeBackground !== true, tabindex: c.getAttribute('tabindex'), focused: document.activeElement === c };
})()`);
ok('CH.11d the canvas element itself is replaced on return, not just repainted', afterReturn.replaced, JSON.stringify(afterReturn));
ok('CH.11e the replacement keeps the attributes the chart depends on (tabindex for keyboard scrubbing)',
  afterReturn.tabindex === '0', JSON.stringify(afterReturn));
ok('CH.11f focus moves to the replacement when the old canvas had it, so a keyboard user is not dropped',
  afterReturn.focused, JSON.stringify(afterReturn));
const visErrs = F.errors();
ok('CH.11c no page errors after the simulated background/foreground cycle', visErrs.length === 0, visErrs.join(' | '));

await F.ev(`localStorage.clear()`);
await F.close();

const errs = A.errors();
ok('CH.10 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`);
await A.close();
done();
