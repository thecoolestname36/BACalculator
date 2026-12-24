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
* **Customizable User Profiles:** Input custom body weight (lbs) and biological sex factors, plus an **optional height** that replaces the sex-average distribution volume with one regressed on your own build. All three are remembered across visits, so the optional height is entered once rather than every time; only values the model would accept are stored, and Reset leaves the profile alone.
* **Flexible Drink Logging:** Add, clone, and manage customized drinks with adjustable volume (oz), ABV (%), and active start/finish windows.
* **The List Is Remembered:** Drinks survive a refresh, stored as absolute instants so an evening reopened after midnight keeps its times rather than replaying them against today. Anything finishing further back than the 36-hour simulation horizon is dropped on load. A **Reset** button clears the list, arming on the first press and clearing on the second.
* **Interactive Preset Management:** Quick-select common drink presets or edit them via an integrated accordion drawer.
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

`r` is the fraction of body mass the alcohol spreads into — essentially body water over body mass. With no height
entered it falls back to a constant per sex (0.68 / 0.55). Given a height it is regressed on mass and height instead,
per [Seidl, Jensen & Alt (2000)](https://www.researchgate.net/publication/12132718_The_calculation_of_blood_ethanol_concentrations_in_males_and_females),
*Int J Legal Med* 114:71–77:

```
men    r = 0.31608 − 0.004821 × kg + 0.004632 × cm
women  r = 0.31223 − 0.006446 × kg + 0.004466 × cm
```

This matters most for the builds a single constant serves worst: fat holds little water, so a heavier person's true
`r` is lower than the constant and the fixed value understates their peak. The regression is fitted on ordinary
builds and keeps extrapolating past them — it returns a negative `r` for a 650 lb 4'6" body — so the result is
clamped to 0.40–0.90.

Elimination follows **Michaelis–Menten** kinetics, `rate = Vmax × BAC / (Km + BAC)`, with `Km = 0.008%`. At the BAC
levels a session actually reaches this is almost indistinguishable from the familiar flat hourly rate, which is why
`Vmax` carries the usual 0.012 / 0.015 / 0.018 %/h values. It differs where it matters: below roughly 0.02% real
clearance slows markedly, so a straight-line model reaches zero too early for everybody.

Because a Michaelis–Menten curve approaches zero asymptotically and never arrives, there is no knowable "time to
zero". The app reports **time below 0.01%** instead — under every legal limit and near the practical floor of
evidential instruments.

The three curves are a worst-case / best-case envelope rather than a confidence interval: the upper pairs the smallest
distribution volume with the slowest clearance, the lower pairs the largest with the fastest.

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

Run the [regression suite](regression/REGRESSION.md) before releasing.

---

## 🤖 Development Annotation
* **Model:** Gemini (Advanced Personal AI Collaborator)
* **Effort Level:** High-precision iterative engineering session (Level 0.25 execution framework optimized for meticulous UI/UX component refinement and state handling).
