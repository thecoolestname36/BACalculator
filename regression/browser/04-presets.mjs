// PS: the drink presets — the defaults, selecting one, live editing with persistence, and what loads from a broken or
// hostile localStorage.
import { open, ok, done, closeAll, row } from './lib.mjs';

await closeAll();
let A = await open();

const buttons = () => A.ev(`[...document.querySelectorAll('#presetsButtonGroup button span:first-child')].map(s => s.textContent.trim()).join(',')`);
ok('PS.1 the four default presets', await buttons() === 'Craft Beer,Beer Can,Wine,Shot', await buttons());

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
ok('PS.6 localStorage "null" falls back to the defaults', await buttons() === 'Craft Beer,Beer Can,Wine,Shot', await buttons());

await A.close();
A = await open({ init: `localStorage.setItem('bac_simulator_presets', JSON.stringify({ good: { label: 'Good', volume: 10, abv: 5 }, bad: { label: '', volume: -2, abv: 400 } }))` });
ok('PS.7 invalid preset entries are dropped, valid ones kept', await buttons() === 'Good', await buttons());

const errs = A.errors();
ok('PS.8 no page errors', errs.length === 0, errs.join(' | '));

await A.ev(`localStorage.clear()`); // leave the profile clean for the next script
await A.close();
done();
