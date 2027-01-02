# BACalculator (Alcohol Absorption & Elimination Educational Simulator)

A responsive, single-file Progressive Web App (PWA) designed to simulate illustrative alcohol absorption and elimination curves based on user physiological assumptions and drink profiles.

🌐 **Live Host:** [https://bac.sradzone.com](https://bac.sradzone.com)  
📂 **Repository:** [https://github.com/thecoolestname36/BACalculator](https://github.com/thecoolestname36/BACalculator)

---

## ⚠️ Important Disclaimer
**NOT FOR MEDICAL, LEGAL, OR DRIVING DECISIONS.**  
This simplified educational simulation cannot measure or reliably predict an individual's actual BAC, impairment, or time to become safe to drive. Do not use its output to decide whether to drive. If you've been drinking, use a sober ride.

---

## ✨ Features
* **Customizable User Profiles:** Input custom body weight (lbs) and biological sex factors, plus an **optional height** that replaces the sex-average distribution volume with one regressed on your own build, and **optional tape measurements** (neck, waist, and hip for women) that derive it from your actual body fat and narrow the uncertainty band. All of it is remembered across visits, so the optional inputs are entered once rather than every time; only values the model would accept are stored, and **Clear list** leaves the profile alone.
* **Food, in the same timeline:** Food is a preset like any other — pick it in the quick row and the same **Add now** / **Add next** buttons log it. Any preset can be redefined as food with a size, so the row is the one place you say what you are logging. It joins the one list, in time order, amber-tinted so it stays easy to pick out, with its time in the same column as the drinks' start times. Each drink is credited by the gap since you ate, fading to nothing over three hours, so a 7 PM dinner helps the 8 PM beer and not the midnight nightcap. Deliberately credited less than controlled trials report. Meals are part of the evening, not the profile: they persist and age out exactly as drinks do, and **Clear list** removes them together.
* **Flexible Drink Logging:** Add, clone, and manage customized drinks with adjustable volume (oz), ABV (%), and active start/finish windows. A preset carries how long that kind of drink takes to put away — a shot is 5 minutes, a pint 30 — and both **Add now** and **Add next** use it; only a clone copies the duration of the drink it came from.
* **The chart shows intake, the curve shows clearance:** each drink is shaded while it is being drunk and absorbed, fading out as the last of it clears the gut, so the shading stops exactly where the curve turns over. Meals fade over the three hours their credit lasts. Everything is translucent, so drinks close together darken where they overlap and the compounding is visible.
* **The List Is Remembered:** Drinks survive a refresh, stored as absolute instants so an evening reopened after midnight keeps its times rather than replaying them against today. Anything finishing further back than the 36-hour simulation horizon is dropped on load. A **Clear list** button beside the **Drinks & food** heading empties it, and **Reset details** beside **User Details**, offered only while that form is open, puts the profile back to its starting values. Both arm on the first press and act on the second.
* **Interactive Preset Management:** Five quick-select presets in one row — Beer Can (12 oz, 4.2%), Craft Beer (16 oz, 6.7%), Wine, Shot, Food — or edit the selected one in the form under the row. The **Edit** / **Done** button beside **Drinks & food** opens and closes that form, and the one beside **User Details** does the same for the profile; both are remembered. A preset is a drink (volume and ABV) or food (a size); switching its type swaps the fields. Edits and the current selection are both remembered across visits.
* **One Hue, One Meaning:** The two things you can log each carry one colour across all three places they appear — the preset you pick them with, their row in the list, and their mark on the chart. **Alcohol is gold**, the colour the chart has always drawn drinking windows in. **Food is blue.** Amber is not food's colour: it is the caution colour, wrong for the one thing in the model that helps. A preset wears its colour only while selected, so the quick row says which one is active rather than showing four competing blocks; a list row carries it as a soft glow just outside its neutral hairline, rather than as a drawn line or a fill — a filled row is a lot of colour for something you may have ten of, and a hard edge reads as a box you are being shown rather than a quiet label.
* **Uncertainty Envelope Modeling:** Renders an interactive Chart.js visualization capturing middle baseline estimates alongside upper and lower range boundaries to convey biological variation.
* **Glanceable Summary Pods:** 
  * *Simulated Peak:* Highlights central model peaks alongside full physiological bounds.
  * *Time Below 0.01% (Interactive):* Toggleable button that switches between the clock window and the total duration.
  * *Total Volume:* Tracks standard drinks (14g ethanol baseline).
* **Installable:** Injected web app manifest for standalone mobile/desktop usage.

---

## 🧪 The model
Ethanol mass is `oz × 29.5735 × (abv/100) × 0.789`. A drink's intake is spread uniformly between its start and finish
times, and each minute's intake absorbs over 45 minutes along a saturating curve. Absorbed ethanol raises BAC by
`grams / (body_mass_g × r) × 100`, the Widmark relation.

`r` is the fraction of body mass the alcohol spreads into — essentially body water over body mass. It is regressed on
mass and height per [Seidl, Jensen & Alt (2000)](https://www.researchgate.net/publication/12132718_The_calculation_of_blood_ethanol_concentrations_in_males_and_females),
*Int J Legal Med* 114:71–77:

```
men    r = 0.31608 − 0.004821 × kg + 0.004632 × cm
women  r = 0.31223 − 0.006446 × kg + 0.004466 × cm
```

**There is deliberately only one route to `r`.** With no height given, the same regression runs at the average height
for the sex (CDC NCHS measured means for adults 20+: 68.9 in and 63.6 in), so stating your actual height refines the
estimate instead of jumping it. The app used to fall back to Widmark's 1932 constants, 0.68 and 0.55, which disagreed
with every other figure in the model by 10–20% — a 150 lb woman's peak moved about 11% the moment she entered a
height, on no new information about her at all. The regression is fitted on ordinary builds and keeps extrapolating
past them — it returns a negative `r` for a 650 lb 4'6" body — so the result is clamped to 0.40–0.90.

It is also **bounded so the volume it implies cannot shrink**. The regression is linear in mass, so `mass × r` is a
downward parabola: past its turning point each extra kilogram takes away more volume than the mass puts back, and
the model reversed — a heavier person reached a *higher* peak and took *longer* to clear. A body does not lose water
by gaining fat. The turn falls at 258 lb for 5'9" and 271 lb for 6'2", real builds rather than absurd ones. Past it
the extra mass is treated as pure fat carrying no water, so the volume plateaus: the peak stops falling with weight
and never starts rising. Tape measurements never had the problem, since the circumference equations do not use
weight at all.

The band around `r` widens as the information thins: **±8–11% from tape measurements** (derived, see below), ±12% from a stated height, ±13% when
the height is assumed (US adult height SD is about 7.4 cm, worth roughly 5% of `r` through the per-cm term, added in
quadrature). The ±12% is inherited from the original per-sex band and is the one figure here still unsourced —
Seidl's published residual error is not in any copy of the paper obtained so far, so it was left alone rather than
guessed at.

**Tape measurements** do better still, and are the one input that earns a *narrower* band. Height and weight only
proxy body composition — Seidl hands a 12%-fat and a 32%-fat man of identical build the same `r`. Given neck and
waist (and hip for women), body fat comes from the DoD circumference equations and `r` follows mechanistically:

```
men    %fat = 86.010·log₁₀(waist − neck) − 70.041·log₁₀(height) + 36.76        (inches)
women  %fat = 163.205·log₁₀(waist + hip − neck) − 97.684·log₁₀(height) − 78.387

r = (0.724 / 0.80) × (1 − %fat/100)
```

Fat-free mass is 72.4% water and blood is 80% water ([Forrest's assumptions](https://www.researchgate.net/publication/12116664_Simplified_estimation_of_Widmark_r_values_by_the_method_of_Forrest)),
so the whole chain reduces to one constant times the lean fraction.

**The measured band is derived rather than chosen.** Hodgdon & Beckett report a standard error of estimate for their
own circumference equations of about 3.5 points of body fat for men and 3.6 for women, against underwater weighing.
Since `r = 0.905 × (1 − bodyfat)`, that error carries straight across:

```
band = 1.96 × 0.905 × SEE / r
```

Because the error is a fixed number of *fat points*, the band it implies **widens as body fat rises** — about ±8% on
a lean build, ±9% at 23% fat, ±11% at 38%, where it is barely better than the ±12% a stated height alone earns. The
flat ±7% that used to sit here had no source and flattered exactly the heavier builds this input exists to serve.
Clamped to 5–20% so an extreme body fat cannot produce an absurd range, and the on-page note says which way the
comparison actually went rather than assuming measurements always win.

The SEE figures come from secondary sources citing Hodgdon & Beckett, not the primary paper — better grounded than a
bare constant, but not airtight. Note also that the Army's circumference standard is **not** an independent check:
it reads the same abdomen and uses weight the app already has, so combining the two would cancel none of the tape's
measurement error.

### Food
Food is modelled as a cut in how much ethanol reaches the blood, **not** as a delay. The common intuition that a meal
pushes the peak later is not what the evidence shows: a
[scoping review](https://academic.oup.com/jpubhealth/article/45/3/612/6770314) found the timing results mixed, and one
beer study had the fed peak arrive *earlier* (32 min against 41). What is consistent is the size of the peak and the
total exposure, which fall through first-pass metabolism. So the absorption kernel is untouched and the dose is scaled.

A meal is logged **at a time**, in the same list as the drinks and sorted among them, and each drink is credited by
how long after the meal it was poured — nobody is asked the per-drink question, it is derived from the two times. At the meal itself the factor is:

| Size | Worst case | Central | Best case |
|---|---|---|---|
| A snack | 1.00 | 0.93 | 0.86 |
| A full meal | 0.97 | 0.82 | 0.67 |

and it fades linearly to 1.00 (no credit) over **3 hours**, so a 7 PM dinner gives an 8 PM beer ×0.88 and an 11:40 PM
nightcap nothing. Several meals do not stack: the strongest one still working wins, so a crisp at 10 cannot cancel
the residue of dinner at 7.

Controlled trials report 33% to over 50% off the peak for a ~700 kcal meal taken immediately before drinking. Nobody
logging "a full meal" here has promised that, so the central estimate sits well under the published figures and the
worst case assumes the food did almost nothing. The upper curve barely moves, because how much a meal helped is not
something anyone can report accurately — and this is a tool people might consult before driving.

**The 3-hour decay is the one number in the model with no clean source.** Gastric emptying half-times are published,
but "how much of the first-pass benefit survives *n* hours" is an inference from them, not a measured quantity. A
large meal is genuinely still emptying at three hours, so a linear fade to nothing by then is deliberately short —
wrong in the cautious direction.

Elimination follows **Michaelis–Menten** kinetics, `rate = Vmax × BAC / (Km + BAC)`, with `Km = 0.008%`. At the BAC
levels a session actually reaches this is almost indistinguishable from the familiar flat hourly rate. It differs
where it matters: below roughly 0.02% real clearance slows markedly, so a straight-line model reaches zero too early
for everybody.

`Vmax` spans **0.010 / 0.0155 / 0.022 %/h**. A [forensic review](https://jaapl.org/content/jaapl/45/4/429.full.pdf)
of 8 studies and 425 subjects puts the weighted average at 0.0155 ± 0.0029 %/h and 95% of the population inside
0.010–0.022. The app previously used 0.012 / 0.015 / 0.018, which is about ±1 SD: roughly three people in ten fell
outside a band presented as a worst-to-best case, and the ones past the slow edge were being told they were clear
before they were. Widening it costs precision — the slow edge moves over an hour later on a moderate night — and is
the honest direction anyway.

Because a Michaelis–Menten curve approaches zero asymptotically and never arrives, there is no knowable "time to
zero". The app reports **time below 0.01%** instead — under every legal limit and near the practical floor of
evidential instruments.

The three curves are a **95% interval**, combined rather than cornered. Distribution volume and elimination rate are
near enough independent, so the curve where both sit at their 2.5th percentile at once is about a 1-in-1600 case, not
the 1-in-40 a band is meant to describe. Each is varied on its own against the central curve and the log deviations
are added in quadrature — always inside the corner, since `sqrt(a² + b²) ≤ a + b`. For eight drinks that moves the
slow edge from 22h36 to 20h14; the centre does not move at all. Independence is an assumption: if lean mass raised
both `r` and the clearance rate together, the extremes would co-occur more often than this allows.

**Food is deliberately not one of the quadrature terms.** `r` and `Vmax` are population distributions, real measured
variation. The food spread is not — it is how little the model is willing to believe an unverifiable self-report.
Averaging that in would let someone lower their own worst case by saying they ate, so it stays at the edge and the
upper curve still assumes the meal barely helped.

One function resolves `r` and its band from whatever the user has supplied, and every curve, pod and explanatory line
reads that same result — including the comparison figures in the prose, so the text cannot drift away from what is
being simulated.

---

## 🛠️ Tech Stack
* **HTML5 / Single-File Architecture:** Fully contained client-side utility.
* **Tailwind CSS:** Modern, responsive utility-first styling.
* **Chart.js:** Interactive visualization canvas with touch/pointer support and custom plugin overlays.

---

## ✅ Testing
`regression/` holds a headless-Chromium regression suite (plain Node, no dependencies). Run it with:

```bash
regression/scripts/run-all.sh
```

The math checks hold the engine to closed forms computed independently in the tests — exact absorption conservation
with elimination disabled, and the analytic Michaelis–Menten integral
`t₂ − t₁ = [Km·ln(C₁/C₂) + (C₁ − C₂)] / Vmax` through the decay phase. See
[regression/REGRESSION.md](regression/REGRESSION.md) for the full checklist.

---

## 🚀 Releasing
The app is served by Cloudflare Pages (project `bacalculator`). `scripts/release.sh` copies the page to
`publish/wwwroot/index.html`, checks it and, after asking, uploads it with `npx wrangler`. Production takes only a
`release/v*` tag on `main`, and the script can cut and push that tag itself — so once the work is committed, a release
is one command:

```bash
scripts/release.sh --tag 0.2 --push
```

`--tag` accepts `0.2`, `v0.2` or `release/v0.2`. A tag already at HEAD is left alone, so re-running after a failed
deploy is safe; one pointing at another commit is refused rather than moved. Doing the git side by hand still works:

```bash
git tag release/v0.2 && git push origin main release/v0.2
scripts/release.sh
```

Deploying needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in your shell, never in the repo. `--build-only`
stops before the upload, `--branch preview` deploys a preview, and `--help` lists the rest.

**Before v1.0 nothing migrates stored state forward.** Presets, the drink list and the body profile live in
localStorage and are read as they were saved; a release that changes their shape simply reads the old data as far as
it validates and ignores the rest. Clearing site data is the supported way out. This stops at v1.0.

Run the [regression suite](regression/REGRESSION.md) before releasing.

---

## 🤖 Development Annotation
* **Model:** Gemini (Advanced Personal AI Collaborator)
* **Effort Level:** High-precision iterative engineering session (Level 0.25 execution framework optimized for meticulous UI/UX component refinement and state handling).
