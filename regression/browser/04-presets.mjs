// PS: the presets — the defaults, selecting one, live editing with persistence, and what loads from a broken or
// hostile localStorage. A preset is a drink or food, and the same two buttons add whichever is selected.
import { open, ok, done, closeAll, row, sleep } from './lib.mjs';

await closeAll();
let A = await open();

const buttons = () => A.ev(`[...document.querySelectorAll('#presetsButtonGroup button > span:first-child')].map(s => s.textContent.trim()).join(',')`);
ok('PS.1 the default presets, food among them', await buttons() === 'Beer Can,Craft Beer,Wine,Shot,Food', await buttons());

// Selecting Wine makes it what Add now adds.
await A.ev(`selectPresetGroup('wine')`);
await A.click('#addDrinkNowBtn');
const added = await A.ev(`(r => [r.querySelector('.drink-name').value, r.querySelector('.drink-vol').value, r.querySelector('.drink-abv').value].join('|'))(document.querySelector('${row(0)}'))`);
ok('PS.2 Add now adds the selected preset (Wine, 5 oz, 12%)', added === 'Wine|5|12', added);

// Live edit: the button, the storage and the next drink all follow. The editor
// is open already — PS.16 covers that — so nothing has to open it first.
await A.setValue('#editPresetLabel', 'Port');
await A.setValue('#editPresetVolume', '3');
await A.setValue('#editPresetAbv', '20');
ok('PS.3 editing renames the preset button live', (await buttons()).includes('Port'), await buttons());
const saved = await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_presets')).wine`);
ok('PS.4 the edit is saved', saved && saved.label === 'Port' && saved.volume === 3 && saved.abv === 20, JSON.stringify(saved));

// A reload keeps it.
await A.close();
A = await open({ fresh: false }); // the point of PS.5 is that the edit survived
ok('PS.5 the edited preset survives a reload', (await buttons()).includes('Port'), await buttons());

// Broken storage: the defaults come back instead of a crash.
await A.close();
A = await open({ init: `localStorage.setItem('bac_simulator_presets', 'null')` });
ok('PS.6 localStorage "null" falls back to the defaults', await buttons() === 'Beer Can,Craft Beer,Wine,Shot,Food', await buttons());

await A.close();
A = await open({ init: `localStorage.setItem('bac_simulator_presets', JSON.stringify({ good: { label: 'Good', volume: 10, abv: 5 }, bad: { label: '', volume: -2, abv: 400 } }))` });
ok('PS.7 invalid preset entries are dropped, valid ones kept', await buttons() === 'Good', await buttons());
// Stored presets are taken as they are: before v1.0 nothing migrates saved
// state forward, so a set saved without food keeps none.
ok('PS.7b a saved set is used as-is, with no food preset added to it',
  (await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_presets')).food`)) === undefined,
  await A.ev(`localStorage.getItem('bac_simulator_presets')`));

// A preset can be switched to food, and then the same Add now button logs food.
await A.close();
A = await open();
await A.ev(`selectPresetGroup('wine')`);
await A.setValue('#editPresetKind', 'food');
await A.setValue('#editPresetLabel', 'Burrito');
await A.setValue('#editPresetSize', 'snack');
ok('PS.8 a drink preset can be redefined as food, with a size',
  (await buttons()).includes('Burrito')
  && (await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_presets')).wine.kind`)) === 'food'
  && (await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_presets')).wine.size`)) === 'snack',
  await A.ev(`JSON.stringify(JSON.parse(localStorage.getItem('bac_simulator_presets')).wine)`));
ok('PS.9 the editor swaps volume and ABV for a size',
  (await A.ev(`document.getElementById('editDrinkFields').classList.contains('hidden')`)) === true
  && (await A.ev(`document.getElementById('editFoodFields').classList.contains('hidden')`)) === false);
ok('PS.10 the preset button shows the size instead of oz and ABV',
  (await A.ev(`[...document.querySelectorAll('#presetsButtonGroup button')].map(b => b.textContent.trim()).find(t => t.startsWith('Burrito'))`)).includes('A snack'));

await A.click('#addDrinkNowBtn');
ok('PS.11 Add now logs food when a food preset is selected',
  await A.ev(`document.querySelectorAll('.meal-row').length`) === 1
  && await A.ev(`document.querySelectorAll('.drink-row').length`) === 0
  && (await A.ev(`document.querySelector('.meal-name').value`)) === 'Burrito'
  && (await A.ev(`document.querySelector('.meal-size').value`)) === 'snack',
  await A.ev(`document.querySelector('.meal-name')?.value`));
await A.ev(`selectPresetGroup('shot')`);
await A.click('#addDrinkNowBtn');
ok('PS.12 and goes back to logging a drink when a drink preset is selected',
  await A.ev(`document.querySelectorAll('.drink-row').length`) === 1, String(await A.ev(`document.querySelectorAll('.drink-row').length`)));

// ...and back again. Food has no volume or ABV, so crossing to Drink leaves
// both blank; the save used to refuse that and the switch did nothing, leaving
// a preset that said Drink in the editor and stayed food everywhere else.
// PS.12 moved the selection to Shot, so put it back on the food one first.
await A.ev(`selectPresetGroup('wine')`);
await A.setValue('#editPresetKind', 'drink');
const backToDrink = await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_presets')).wine`);
ok('PS.12b switching a food preset back to a drink takes effect, with a volume and ABV seeded',
  backToDrink && backToDrink.kind === undefined && backToDrink.volume > 0 && backToDrink.abv > 0,
  JSON.stringify(backToDrink));
ok('PS.12c and the editor shows the seeded values rather than empty fields',
  (await A.ev(`document.getElementById('editPresetVolume').value`)) !== ''
  && (await A.ev(`document.getElementById('editPresetAbv').value`)) !== '',
  `${await A.ev(`document.getElementById('editPresetVolume').value`)}oz / ${await A.ev(`document.getElementById('editPresetAbv').value`)}%`);
ok('PS.12d the preset button drops its food styling too',
  (await A.ev(`[...document.querySelectorAll('#presetsButtonGroup button')].map(b => b.textContent.trim()).find(t => t.startsWith('Burrito'))`)).includes('oz'),
  await A.ev(`[...document.querySelectorAll('#presetsButtonGroup button')].map(b => b.textContent.trim()).find(t => t.startsWith('Burrito'))`));

// The selection is part of the setup, so it is remembered like the presets are.
await A.close();
A = await open();
await A.ev(`selectPresetGroup('shot')`);
await A.close();
A = await open({ fresh: false });
ok('PS.13 the selected preset is remembered across a reload',
  (await A.ev(`selectedPresetKey`)) === 'shot'
  && (await A.ev(`document.querySelector('#presetsButtonGroup button[aria-pressed="true"] span').textContent.trim()`)) === 'Shot',
  await A.ev(`selectedPresetKey`));
await A.close();
A = await open({ init: `localStorage.setItem('bac_simulator_selected_preset', 'no_such_preset')` });
ok('PS.14 a selection naming a preset that is gone falls back to the first',
  (await A.ev(`selectedPresetKey`)) === 'beer', await A.ev(`selectedPresetKey`));

// The editor's own open/closed state is part of the setup as well. A new user
// gets it open — the first thing to do here is say what you actually drink —
// and collapsing it is a preference that comes back on the next visit.
await A.close();
A = await open();
const editorOpen = () => A.ev(`!document.getElementById('presetAccordionBody').classList.contains('hidden')`);
// What the button beside the heading says about its form: "Done" while open, "Edit" while closed.
const buttonSays = (id) => A.ev(`(b => b.textContent.trim() + ' ' + b.getAttribute('aria-expanded'))(document.getElementById('${id}'))`);
const chevronOpen = async () => (await buttonSays('editPresetBtn')) === 'Done true';
ok('PS.16 the preset editor starts open for a new user', await editorOpen());
ok('PS.16b and the button shows that state, so the markup and the script agree', await chevronOpen());
await A.click('#editPresetBtn');
ok('PS.17 collapsing it closes the form and records the choice',
  !(await editorOpen()) && !(await chevronOpen())
  && (await A.ev(`localStorage.getItem('bac_simulator_preset_form_open')`)) === '0',
  await A.ev(`localStorage.getItem('bac_simulator_preset_form_open')`));
await A.close();
A = await open({ fresh: false }); // the point of PS.18 is that the collapse survived
ok('PS.18 a returning user finds it collapsed, as they left it',
  !(await editorOpen()) && !(await chevronOpen()));
await A.ev(`togglePresetAccordion()`);
await A.close();
A = await open({ fresh: false });
ok('PS.19 and expanding it again is remembered the same way',
  (await editorOpen()) && (await chevronOpen()));
await A.close();
A = await open({ init: `localStorage.setItem('bac_simulator_preset_form_open', 'rubbish')` });
ok('PS.20 a junk stored state leaves the editor open rather than stuck shut', await editorOpen());

// The user details fold the same way, under their own key.
const detailsOpen = () => A.ev(`!document.getElementById('userDetailsBody').classList.contains('hidden')`);
await A.close();
A = await open();
ok('PS.21 the user details start open', await detailsOpen() && (await buttonSays('editDetailsBtn')) === 'Done true');
await A.click('#editDetailsBtn');
ok('PS.22 collapsing them hides the form and leaves the preset editor open',
  !(await detailsOpen()) && (await buttonSays('editDetailsBtn')) === 'Edit false' && await editorOpen());
await A.close();
A = await open({ fresh: false });
ok('PS.23 they are still collapsed after a reload', !(await detailsOpen()) && (await buttonSays('editDetailsBtn')) === 'Edit false' && await editorOpen());
await A.click('#editDetailsBtn');
await A.close();
A = await open({ fresh: false });
ok('PS.24 and expanding them is remembered too', await detailsOpen());

// The row reads as one thing at any width: drinks stack volume and strength all together or not at all, the lines
// run level across the buttons, and the row is the same height everywhere.
await A.close();
A = await open();
const layout = async width => {
  await A.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: true });
  await sleep(500);
  return A.ev(`(() => {
    const row = [...document.querySelectorAll('#presetsButtonGroup button')];
    const drinks = [...document.querySelectorAll('#presetsButtonGroup .preset-drink')];
    return {
      directions: [...new Set(drinks.map(d => d.style.flexDirection))],
      nameTops: [...new Set(row.map(b => Math.round(b.firstElementChild.getBoundingClientRect().top - b.getBoundingClientRect().top)))],
      widths: row.map(b => Math.round(b.getBoundingClientRect().width)),
      height: Math.round(row[0].getBoundingClientRect().height),
      fits: row.every(b => b.scrollHeight <= b.clientHeight)
    };
  })()`);
};
const wide = await layout(412), narrow = await layout(320);
const level = l => l.nameTops.length === 1 && l.fits && Math.max(...l.widths) - Math.min(...l.widths) <= 1;
ok('PS.25 with room, every drink has volume and strength side by side', wide.directions.join() === 'row' && level(wide), JSON.stringify(wide));
ok('PS.26 without it, every drink stacks them', narrow.directions.join() === 'column' && level(narrow), JSON.stringify(narrow));
await A.send('Emulation.setDeviceMetricsOverride', { width: 412, height: 900, deviceScaleFactor: 1, mobile: true });
await sleep(500);
await A.setValue('#editPresetVolume', '128.5');
await A.setValue('#editPresetAbv', '12.55');
const one = await layout(412);
ok('PS.27 one drink needing two lines stacks them all', one.directions.join() === 'column', JSON.stringify(one));
ok('PS.28 the buttons are the same height in every layout', new Set([wide.height, narrow.height, one.height]).size === 1,
  `${wide.height} / ${narrow.height} / ${one.height}`);

const errs = A.errors();
ok('PS.15 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`); // leave the profile clean for the next script
await A.close();
done();
