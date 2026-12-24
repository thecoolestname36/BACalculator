// PS: the presets — the defaults, selecting one, live editing with persistence, and what loads from a broken or
// hostile localStorage. A preset is a drink or food, and the same two buttons add whichever is selected.
import { open, ok, done, closeAll, row } from './lib.mjs';

await closeAll();
let A = await open();

const buttons = () => A.ev(`[...document.querySelectorAll('#presetsButtonGroup button span:first-child')].map(s => s.textContent.trim()).join(',')`);
ok('PS.1 the default presets, food among them', await buttons() === 'Craft Beer,Beer Can,Wine,Shot,Food', await buttons());

// Selecting Wine makes it what Add now adds.
await A.ev(`selectPresetGroup('wine')`);
await A.click('#addDrinkNowBtn');
const added = await A.ev(`(r => [r.querySelector('.drink-name').value, r.querySelector('.drink-vol').value, r.querySelector('.drink-abv').value].join('|'))(document.querySelector('${row(0)}'))`);
ok('PS.2 Add now adds the selected preset (Wine, 5 oz, 12%)', added === 'Wine|5|12', added);

// Live edit: the button, the storage and the next drink all follow.
await A.ev(`togglePresetAccordion()`);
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
ok('PS.6 localStorage "null" falls back to the defaults', await buttons() === 'Craft Beer,Beer Can,Wine,Shot,Food', await buttons());

await A.close();
A = await open({ init: `localStorage.setItem('bac_simulator_presets', JSON.stringify({ good: { label: 'Good', volume: 10, abv: 5 }, bad: { label: '', volume: -2, abv: 400 } }))` });
// The food preset is added to a saved set that has none: it arrived after the
// first release, so without this anyone who had used the app would never see it.
ok('PS.7 invalid preset entries are dropped, valid ones kept', await buttons() === 'Good,Food', await buttons());
ok('PS.7b a saved set with no food preset gains the default one',
  (await A.ev(`JSON.parse(localStorage.getItem('bac_simulator_presets')).food`))?.kind === 'food',
  await A.ev(`localStorage.getItem('bac_simulator_presets')`));

// A preset can be switched to food, and then the same Add now button logs food.
await A.close();
A = await open();
await A.ev(`selectPresetGroup('wine'); togglePresetAccordion()`);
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

const errs = A.errors();
ok('PS.13 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`); // leave the profile clean for the next script
await A.close();
done();
