// BS: the page loads clean and empty — no drink rows, placeholder pods, the disclaimer, the manifest, no service
// worker (registration from a blob: URL never worked and was removed), and no page errors.
import { open, ok, done, closeAll } from './lib.mjs';

await closeAll();
const A = await open();

ok('BS.1 no drink rows on load', await A.ev(`document.querySelectorAll('.drink-row').length`) === 0);
const pods = await A.ev(`['metricClearCentral','metricPeakCentral','metricStandardDrinks'].map(i=>document.getElementById(i).textContent.trim()).join('|')`);
ok('BS.2 pods start empty: clear —, peak —, 0.0 Std Drinks', pods === '—|—|0.0 Std Drinks', pods);
ok('BS.3 the disclaimer is shown', /NOT FOR MEDICAL, LEGAL, OR DRIVING DECISIONS/.test(await A.text()));
ok('BS.4 the manifest link carries the injected manifest', /^data:application\/manifest\+json,/.test(await A.ev(`document.getElementById('dynamicManifest').getAttribute('href') ?? ''`)));
ok('BS.5 no service worker is registered', await A.ev(`'serviceWorker' in navigator ? navigator.serviceWorker.getRegistrations().then(r=>r.length) : 0`) === 0);
ok('BS.6 the legend starts at 0.000%', await A.ev(`['legendValUpper','legendValCentral','legendValLower'].every(i=>document.getElementById(i).textContent==='0.000%')`));

// The disclaimer starts expanded, shrinks to a pill past a small scroll, and a
// tap on the pill re-expands it and holds it open even while still scrolled.
ok('BS.7 the disclaimer starts expanded, not collapsed',
  await A.ev(`!document.getElementById('disclaimerShell').classList.contains('collapsed')`));
await A.ev(`window.scrollTo(0, 400)`);
await A.waitFor(`document.getElementById('disclaimerShell').classList.contains('collapsed')`, 3000);
ok('BS.8 scrolling down collapses the disclaimer to a pill',
  await A.ev(`document.getElementById('disclaimerShell').classList.contains('collapsed')`));
await A.ev(`document.getElementById('disclaimerMiniBtn').click()`);
ok('BS.9 tapping the pill re-expands the disclaimer',
  await A.ev(`!document.getElementById('disclaimerShell').classList.contains('collapsed')`));
await A.ev(`window.scrollTo(0, 0)`);
ok('BS.10 scrolling back to the top expands the disclaimer too',
  await A.ev(`!document.getElementById('disclaimerShell').classList.contains('collapsed')`));

const errs = A.errors();
ok('BS.11 no page errors', errs.length === 0, errs.join(' | '));

await A.close();
done();
