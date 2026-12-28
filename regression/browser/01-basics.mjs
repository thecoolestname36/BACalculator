// BS: the page loads clean and empty — no drink rows, placeholder pods, the disclaimer, the manifest, no service
// worker (registration from a blob: URL never worked and was removed), and no page errors.
import { open, ok, done, closeAll } from './lib.mjs';

await closeAll();
const A = await open();

ok('BS.1 no drink rows on load', await A.ev(`document.querySelectorAll('.drink-row').length`) === 0);
const pods = await A.ev(`['metricClearCentral','metricPeakCentral','metricStandardDrinks','metricTotalGrams'].map(i=>document.getElementById(i).textContent.trim()).join('|')`);
ok('BS.2 pods start empty: clear —, peak —, 0.0 Std Drinks, (0g)', pods === '—|—|0.0 Std Drinks|(0g)', pods);
ok('BS.3 the disclaimer is shown', /NOT FOR MEDICAL, LEGAL, OR DRIVING DECISIONS/.test(await A.text()));
ok('BS.4 the manifest link carries the injected manifest', /^data:application\/manifest\+json,/.test(await A.ev(`document.getElementById('dynamicManifest').getAttribute('href') ?? ''`)));
ok('BS.5 no service worker is registered', await A.ev(`'serviceWorker' in navigator ? navigator.serviceWorker.getRegistrations().then(r=>r.length) : 0`) === 0);
ok('BS.6 the legend starts at 0.000%', await A.ev(`['legendValUpper','legendValCentral','legendValLower'].every(i=>document.getElementById(i).textContent==='0.000%')`));

// The pill stays hidden while the full banner is visible, appears once it has
// scrolled completely out of view, and a tap scrolls back up to the banner —
// which is also what hides the pill again, so scrolling down from there shows
// it once more rather than leaving it stuck open.
const pillShown = () => A.ev(`document.getElementById('disclaimerPill').classList.contains('shown')`);
ok('BS.7 the pill is hidden while the full disclaimer is visible', !(await pillShown()));
await A.ev(`window.scrollTo(0, document.getElementById('disclaimerFull').getBoundingClientRect().bottom + window.scrollY + 10)`);
await A.waitFor(`document.getElementById('disclaimerPill').classList.contains('shown')`, 3000);
ok('BS.8 scrolling past the disclaimer shows the pill', await pillShown());
await A.ev(`document.getElementById('disclaimerPillBtn').click()`);
await A.waitFor(`!document.getElementById('disclaimerPill').classList.contains('shown')`, 3000);
ok('BS.9 tapping the pill scrolls back up and hides it', !(await pillShown()));
await A.ev(`window.scrollTo(0, document.getElementById('disclaimerFull').getBoundingClientRect().bottom + window.scrollY + 10)`);
await A.waitFor(`document.getElementById('disclaimerPill').classList.contains('shown')`, 3000);
ok('BS.10 scrolling down again shows the pill again, not stuck from the tap', await pillShown());

const errs = A.errors();
ok('BS.11 no page errors', errs.length === 0, errs.join(' | '));

await A.close();
done();
