# Regression checklist

The end-to-end regression run: the real page in headless Chromium, served by a local static server, its clock frozen
with the app's own `?time=` debug override. It covers what reading the code cannot: the simulator's math against
closed-form predictions, the drink list's time handling, preset persistence, the chart's painting and interaction, and
hostile or broken input.

## The stack

`scripts/start-stack.sh` starts a static file server for the repo (`python3 -m http.server`, port `APP_PORT`, 8321) and
headless Chromium with its DevTools port (`CDP_PORT`, 9444). Everything it writes goes to `run/` (git-ignored: logs,
pids, the Chromium profile). `scripts/stop-stack.sh` stops both. `scripts/run-all.sh` runs every script in
`browser/` in order and summarises `run/results.log`; `--keep` leaves the stack up, `--no-start` uses one you started.
The scripts drive Chromium over the DevTools protocol (`browser/lib.mjs`, plain Node ≥ 22, no dependencies) and print
`PASS`/`FAIL` with a check ID. Chart.js and Tailwind come from their CDNs, so `05-chart` needs the internet once;
everything else runs offline.

Run it before a release and after any change to the simulation, the drink list, the presets or the chart.

## The model the math checks hold the app to

Ethanol grams = oz × 29.5735 × (abv/100) × 0.789. A drink's intake is uniform over its window (or instant). Each
minute's intake absorbs over 45 minutes with fraction 1−(1−a/45)². Absorbed grams raise BAC by
grams/(weight_g × r) × 100. Elimination is Michaelis–Menten, rate = Vmax × BAC / (Km + BAC) with Km = 0.008%,
integrated over ten sub-minute steps interleaved with absorption. Peak and clear time are tracked per minute inside
the engine, never read off the chart samples (which are every 5 minutes).

The band is not the corner: `r` and `Vmax` are varied one at a time against the central curve and their log
deviations added in quadrature, so the bounds are a 95% interval rather than every parameter at its extreme together.
`02-math.mjs` recomputes that from single-parameter engine runs. Food stays at the edge rather than joining the
quadrature — CO.22 is what holds that line, since averaging an unverifiable self-report in would let a declared meal
pull the worst case down.

`02-math.mjs` never compares the engine to itself. Two independent closed forms do the work:

- With **Vmax = 0** the curve is pure absorption, so every point is exactly `total × frac(age)` and the final value is
  exactly `grams/(weight × r) × 100`. Held to 1e-9.
- In the **pure-decay phase** Michaelis–Menten integrates exactly to `t₂ − t₁ = [Km·ln(C₁/C₂) + (C₁ − C₂)] / Vmax`.
  This checks the rate law and the sub-minute integration together; the engine currently agrees to about 0.01 minutes
  over a three-hour span.

"Clear" means below 0.01%, not true zero — a Michaelis–Menten curve never reaches zero. The clear minute is the
**final** crossing below that threshold, so a curve still climbing toward it (or dipping between drinks) does not
count.

## 01-basics (`browser/01-basics.mjs`)

| ID | Check |
|---|---|
| BS.1–BS.2 | A fresh page: no drink rows, placeholder pods (—, —, 0.0 Std Drinks) |
| BS.3 | The disclaimer is shown |
| BS.4 | The injected `data:` manifest is on the page |
| BS.5 | No service worker is registered (the blob-URL one never worked and was removed) |
| BS.6 | The legend starts at 0.000% |
| BS.7 | No page errors |

## 02-math (`browser/02-math.mjs`)

| ID | Check |
|---|---|
| MA.0 | The page's Km and clear threshold are the ones this script assumes |
| MA.0b | The elimination band is the published 95% population span, 0.010–0.022 %/h |
| MA.1 | A 1.5 oz 40% shot is 14.00 g of ethanol |
| MA.2–MA.3 | Conservation with elimination off: the final BAC is exactly total/(weight×r)×100 — instant and over 90 minutes |
| MA.4 | With elimination off every sample equals the absorption closed form, within 1e-9 |
| MA.5 | The decay phase matches the analytic Michaelis–Menten integral over 3 hours |
| MA.6 | The instantaneous rate equals Vmax × C/(Km + C) at the measured concentration |
| MA.7 | Saturation is real: the last 0.01% takes markedly longer than a straight line would |
| MA.8–MA.9 | The curve is at or below 0.01% from the reported clear minute on, and that minute matches the analytic integral |
| MA.9b | A drink finishing before BAC reaches the threshold does not report clear at its finish (the final crossing, not the first) |
| MA.9c | A dose that never reaches the threshold is clear once the drink is finished |
| MA.10–MA.11 | Peak and clear minute do not depend on where the 5-minute sample grid falls; the tracked peak is at least the highest sample |
| MA.12 | BAC never negative, never rising after absorption ends |
| MA.13 | Spreading the same alcohol over 2 hours peaks lower and clears no earlier |
| MA.14 | The standard-drinks pod: 12 oz at 5% is 1.0 |
| MA.15 | The peak pod equals the engine's exact peak |
| MA.16, MA.16b | The bounds equal the quadrature band recomputed here, and sit inside the corner they replaced |
| MA.17 | The bounds bracket the central estimate |
| MA.18–MA.19 | The clear pod, as a duration and as a clock time, equals the engine's clear minute exactly |
| MA.20 | The pod says what it measures ("Below 0.01%") |
| MA.21 | Peak falls with weight, rises with the female r presets |
| MA.22 | Two identical drinks double the standard drinks |
| MA.23 | No page errors |

## 03-drinks (`browser/03-drinks.mjs`)

| ID | Check |
|---|---|
| DR.1, DR.1b | Add now starts at the frozen clock; a drink takes its preset's own length, so a shot is 5 minutes not 30 |
| DR.2 | Add next starts when the last drink ends |
| DR.3, DR.3b | Add next starts at the latest finish and takes the preset's length, not that drink's |
| DR.4 | A clone keeps the drink's name, volume, ABV, start and duration, and lands beside its source |
| DR.5–DR.6 | Deleting removes the right rows |
| DR.7 | Moving a start moves the finish with it |
| DR.8–DR.9 | A finish past midnight runs into the next day and still computes |
| DR.10 | Removing every drink empties the pods |
| DR.11 | No page errors |

## 04-presets (`browser/04-presets.mjs`)

| ID | Check |
|---|---|
| PS.1 | The five default presets, food among them |
| PS.2 | Add now adds the selected preset |
| PS.3–PS.5 | A live edit renames the button, is saved, and survives a reload |
| PS.6 | localStorage `"null"` falls back to the defaults |
| PS.7 | Invalid saved entries are dropped, valid ones kept |
| PS.7b | A saved set is used as-is, with no food preset added to it |
| PS.8–PS.10 | A drink preset can be redefined as food with a size; the editor swaps the fields and the button shows the size |
| PS.16–PS.24 | The user details and the preset editor each start open, fold with the button beside their heading (Done / Edit), and stay as left across a reload |
| PS.25–PS.28 | Preset buttons stay equal and level: drinks stack volume and ABV all together or not at all, at one height for every width |
| PS.11–PS.12 | Add now logs food when a food preset is selected, and a drink when a drink one is |
| PS.13–PS.14 | The selected preset is remembered across a reload, and falls back to the first if it is gone |
| PS.15 | No page errors |

PS.7b records a deliberate choice: before v1.0 nothing migrates stored state forward. A preset set saved before food
existed keeps only its own drinks and shows no food preset — clearing site data, or switching a preset's type to Food, is the
way back. Revisit this at v1.0, when stored data starts having to survive releases.

## 05-chart (`browser/05-chart.mjs`, needs the internet: Chart.js is a CDN script)

| ID | Check |
|---|---|
| CH.1 | Three curves, one value per label |
| CH.2, CH.2c | The drink lays gold over the background while it is being drunk, and has faded out once absorbed |
| CH.2b | A meal is marked in blue at its own minute, not gold like a drink |
| CH.3 | A drink between the 5-minute samples is still painted at its minute (positions come from minutes, not label lookup) |
| CH.4 | Past 24 hours every drink box is finite and in order (clock labels repeat; no label-collision jumps) |
| CH.5 | The first tap on the canvas selects a point and the legend shows that point's exact value (no focusing tap first) |
| CH.6 | A vertical drag scrolls the page and leaves the readout untouched |
| CH.7 | A drag the browser claims for scrolling (pointercancel) reads nothing |
| CH.8 | A horizontal drag scrubs the curve and the legend follows |
| CH.9 | A mouse press reads the point immediately, without waiting for release |
| CH.10 | No page errors |

A drink is drawn as the alcohol going IN — solid while the glass is in your hand, fading out as the last of it
clears the gut — because the curve already shows it coming back out. The shading therefore stops where the curve
turns over. A meal fades over the three hours its credit lasts. All of it is translucent, so entries close together
darken where they overlap and the compounding is visible.

One hue, one meaning. A drink's window is blue on the chart because a drink is blue in the list, and food is amber in
both: alcohol is gold and food is blue, on the preset, the row and the chart alike. The
chart surface is itself slate, so CH.2 cannot ask "is it blue": it asks whether the window *adds* blue over the
background. The band is kept faint because it is context, not a series, and the central curve is blue too.

CH.6–CH.8 exist because the canvas is `touch-action: pan-y`: the browser owns vertical drags and leaves horizontal
ones to the page. A finger that starts on the chart and slides down to scroll must not drag the readout sideways with
it. A `document.activeElement` gate used to enforce that; it was removed as a bug (it also swallowed the first tap)
and the regression shipped in v0.1. Touch now reads nothing on contact and waits to see what the gesture becomes.

## 06-hardening (`browser/06-hardening.mjs`)

| ID | Check |
|---|---|
| HD.1 | Markup in a drink name stays text through a clone |
| HD.2–HD.3 | Markup in a preset label stays text, also after a reload from localStorage |
| HD.4 | A drink without a volume: the row says so and every pod and the legend empty |
| HD.5–HD.6 | An out-of-range weight empties the pods (no epoch timestamp in the legend); a good one brings the result back |
| HD.7 | No page errors |

## 07-persistence (`browser/07-persistence.mjs`)

| ID | Check |
|---|---|
| PE.1 | The drink list is written to storage with absolute times |
| PE.2–PE.3 | Both drinks come back unchanged after a reload, and produce the same peak |
| PE.4 | The stored start is the absolute instant of the frozen 8 PM, not a time of day |
| PE.5 | A drink finishing further back than the simulation horizon (36h) is dropped; a recent one is kept |
| PE.6 | Rubbish in storage — not an array, or a broken entry — leaves the list empty without error |
| PE.7–PE.8 | Clear list is hidden while there is nothing to clear, and appears once there are drinks |
| PE.9–PE.10 | The first press only arms it; the second clears the drinks, the storage and the pods, and hides it |
| PE.11 | The list is still empty after a reload |
| PE.12–PE.13 | It disarms itself if the second press never comes |
| PE.14–PE.15 | An untouched page stores no body details; editing weight, sex or height writes all three |
| PE.16–PE.17 | They come back after a reload, and the restored height is the one the model uses |
| PE.18 | Clear list empties the drinks and leaves the body details alone |
| PE.23–PE.25 | Reset details shows only when a detail differs from its starting value, needs two presses, then restores the defaults, forgets the stored profile and leaves the drinks |
| PE.26 | Reset details is offered only while the user details are open, also after a reload |
| PE.19 | A cleared height stays cleared; a weight the model refuses is not stored |
| PE.20 | Rubbish, an out-of-range weight or an impossible height in body storage falls back to the defaults |
| PE.21 | No page errors |

The body details live under their own key (`bac_simulator_body`) because they are a standing profile rather than part
of an evening: Clear list is about the drink list. Only values the model would accept are written, so a half-typed height
or a weight outside 50–700 lb is left out rather than handed back on the next visit.

## 08-body (`browser/08-body.mjs`)

The optional height input. Given one, the Widmark factor `r` is regressed on mass and height per Seidl, Jensen & Alt
(2000) rather than taken as a constant per sex. The script writes the coefficients out independently of the page's copy.

| ID | Check |
|---|---|
| BD.1–BD.2 | With no height, the regression runs at the average height for the sex |
| BD.3–BD.4 | With a height, both sexes use the regressed `r` instead |
| BD.5–BD.6 | Taller at the same weight peaks lower; heavier at the same height peaks lower |
| BD.7 | An extreme build is clamped to a possible `r` — the raw regression returns −0.47 for a 650 lb 4'6" body |
| BD.8–BD.9 | A cleared or impossible height falls back to the sex average rather than guessing |
| BD.10 | The band still brackets the central estimate |
| BD.11–BD.12 | The panel reports the fraction in use and what it is compared with, and says so when assuming |
| BD.12b | Stating exactly the average height changes nothing — the two tiers meet without a seam |
| BD.14–BD.17 | The height and measurements explanations sit behind info marks: shut until tapped, fully on screen, one at a time, dismissed by a tap elsewhere |
| BD.19–BD.20 | A heavier person never peaks higher than a lighter one, and the distribution volume plateaus rather than shrinking |
| BD.18 | No page errors |

BD.19 is the one that caught a real reversal. Seidl's `r` is linear in mass, so `mass × r` is a downward parabola;
past its turning point — 258 lb at 5'9" — the model said a heavier person gets drunker on the same drinks and takes
longer to clear. The sweep runs from slight to very heavy and asserts the peak never rises.

BD.12b is the check that keeps the tiers honest. There is one route to `r`, Seidl's regression, and the tiers differ
only in where the height comes from — measured, or the population average. So entering the average height outright
must produce an identical curve. Under the old per-sex constants it did not: a 150 lb woman's peak moved about 11%
the moment she typed a height, on no new information about her. Away from the average the estimate does move, and
should — a 6'2" man really does hold about 10% more water than an average-height one of his weight.

Meals and drinks share one `#timelineContainer`, kept in time order, so a row is addressed by
`[data-drink-index="n"]` (what `row(n)` returns) rather than by `:nth-child`, which would count the meals too.

## 09-composition (`browser/09-composition.mjs`)

Tape measurements and food. Body fat comes from the DoD circumference equations and `r` from the lean fraction
(`(0.724/0.80) × (1 − %fat)`). A meal is logged at a time and each drink is credited by the gap since it, fading
linearly to nothing over 180 minutes. The script writes both models out independently of the page's copy.

| ID | Check |
|---|---|
| CO.1–CO.2 | The page's body fat matches the DoD equation, and the panel reports it |
| CO.3 | `r` comes from the lean fraction, not from the height regression |
| CO.4a–CO.4b | The measured band is derived from the equation's own standard error, and widens as body fat rises |
| CO.4 | Measurements narrow the band that a height alone leaves |
| CO.17f | At 360px the food mark does not squeeze any field in the drink row past its own content width |
| CO.5 | Same height and weight, different composition, different peak — the reason the feature exists |
| CO.6–CO.8 | Women use the equation with the hip term; the hip field shows only for them |
| CO.9–CO.12 | A missing hip, a waist at or under the neck, or no height falls back rather than guessing |
| CO.13 | A body fat past what the equation was fitted on is refused |
| CO.14 | The page's decay window and factors are the ones this script assumes |
| CO.15 | Food is a preset: selecting it makes Add now log food, at the clock |
| CO.15b–CO.15d | The meal sorts into the one list by time, moves when retimed, and the drink rows renumber |
| CO.16 | A drink is credited by the gap since the meal, not in full |
| CO.17–CO.17b | The drink carries a food note, shut until tapped, then naming the meal and gap, fully on screen |
| CO.17c–CO.17e | Opening it does not change the row height, a tap elsewhere shuts it, and a credited row is the same height as an uncredited one |
| CO.18–CO.19 | The credit fades with the gap and is gone by the window; a worn-off meal marks nothing and says so |
| CO.20 | A meal eaten after a drink does not credit it |
| CO.21 | A later snack does not cancel the residue of an earlier meal |
| CO.22 | Even a meal eaten at the first sip barely moves the upper curve |
| CO.23 | Food scales the dose rather than delaying the peak |
| CO.24 | The standard-drinks pod counts what was poured, whatever was eaten |
| CO.25–CO.26 | The meal is stored as an absolute instant and comes back with its time and size |
| CO.27 | Clear list removes the meals with the drinks |
| CO.28–CO.29 | A meal past the horizon is dropped; rubbish in meal storage leaves the list empty |
| CO.30 | No page errors |

CO.23 allows the peak to move by a few minutes rather than none at all. Elimination is Michaelis–Menten, so a smaller
dose sits lower on the rate curve and turns over slightly sooner; what the check pins is that the shift is nothing
like the half-hour-plus a gastric-emptying delay would produce, because the absorption kernel is untouched.

CO.4a is the one with a source behind it. The measured band is not a chosen constant: Hodgdon & Beckett's own
standard error for these equations — 3.5 points of body fat for men, 3.6 for women — carries across to `r` as
`1.96 × 0.905 × SEE / r`. Because the error is a fixed number of fat points it costs more of `r` on a heavier build,
so CO.4b pins that the band widens with body fat instead of staying flat.

CO.17f exists because this row has shipped two overflows: a popover anchored to a button ran off the left of a
phone, and the food mark squeezed the finish time off the right. It measures each field against the width its own
content needs at 360px rather than checking that something looks fine.

CO.17c and CO.17e are the point of the food note being a tap target rather than a line of text: a row has to be the
same height whether or not food reached it, or the list jumps about as meals move. Both measure it (96px either way).

Because the app now remembers both the drink list and the presets, `open()` starts each tab from empty localStorage by
default, so one script's leftovers cannot reappear in the next. Pass `fresh: false` where the point of the check is
that something survived a reload — PS.5, HD.3, PE.2 and PE.11 all rely on that, and PE.11 in particular would be
vacuous if the storage were cleared for it.
