# MMA Manager

A work-in-progress MMA promotion management game.

## Current prototype

- Choose to manage UFC, PFL, ONE, or RIZIN.
- Scout fictional prospects from regional and grassroots circuits, including Eternal MMA, Streetbeefs, Cage Warriors, LFA, OKTAGON, KSW, and BRAVE CF.
- Negotiate fighter contracts, book events, simulate results, and manage finances.
- AI promotions recruit and regional organisations run simulated bouts.

**Play the management alpha:** Open `management/index.html` in your browser.

## Gym network and training

The management alpha includes a **Gyms** navigation item and a **Training** tab on signed fighter profiles. Gym quality has 19 half-star ratings grouped into martial arts (55%), coaching and preparation (30%), and facilities and support (15%), with equal weights within each group. Reputation remains separate. Existing gym affiliations and loyalty persist when an older career loads.

Fighters independently choose up to two nearby secondary gyms within 150 km of their primary gym. Temporary camps require travel and time away; each simulated date can record at most one training session. The weekly development calculation uses actual attended sessions, rather than the best attributes from every affiliated gym.

Primary transfers require sustained career pressure, meaningful reasons and normally at least 12 months at a gym; exceptional closures can override the cooldown. Settling-in periods are 4–12 weeks. Private satisfaction and reasons stay in career state; public coverage confirms moves rather than exposing private details. Gym ratings and fictional academies are illustrative, with unverified locations left unknown.

Run regression tests with `node management/tests/gym-system.test.cjs` from the repository root. These exercise the actual management scripts and save migration with a lightweight DOM stub, not a real browser.

## Post-fight reviews

After each management bout, the Events screen displays individual and overall entertainment star ratings, using actual simulated action events. Ratings weight finishing threats (30%), pace (20%), drama (15%), offence (15%), competitiveness (10%), momentum (5%) and technical quality (5%). Popularity changes consider opponent, event reach, expectations, championships and hidden decision fatigue. Public fighter-authored social engagement can separately grow popularity. Fight of the Night selects the highest overall entertainment score. Past bouts without telemetry retain their existing results without invented ratings.

Fighter profiles include entertainment history, average and peak rating; completed reviews are saved. Run `node management/tests/fight-review.test.cjs` to exercise telemetry, the instant and commentary result paths, and save persistence. This uses a DOM stub rather than a visual browser and the separate 3D simulator is not yet connected.

## 3D Simulator

[Play v3.14.2](https://thisgxy378.github.io/MMA-Manager/simulation/fight-simulator-v3.14.2.html) · [Fighter Creator v2.6](https://thisgxy378.github.io/MMA-Manager/simulation/FighterCreator-v2.6.html) · [Previous v3.14.1](simulation/fight-simulator-v3.14.1.html)

Under **Fighters**, select a linked model and use **Edit models** to open the Creator in the same browser profile. Creator edits save automatically in local browser storage. Use **Save as new** before editing to keep a separate copy. Linked corners update between strikes without resetting live statistics. **Refresh models** reloads linked selections. Batch updates wait until the run finishes. Original models and JSON imports in the simulator are independent snapshots. Use JSON export for backup or transfer across devices.

Both pages use the same fighter-models-v1.js runtime. Serve the three files together over HTTP or HTTPS. Start AI vs AI for autonomous stand-up sparring. Choose each corner’s style, stance, preferred range and attributes separately. Changing the selected fighter resets sparring.

Open **Stats** for live sparring or drill results. Under **Automated sparring**, select 5–500 runs and a time limit, then choose **Run batch**. This resets live sparring. Stop early to retain completed runs. Export both corners as CSV before starting another batch. Rates use resolved strikes. Asterisks mark estimated outcomes. [UFC distance benchmarks](https://fightshow.pro/analysis/strike-map?position=distance) include a comparison adjusted for target selection. [Previous v3.13](simulation/fight-simulator-v3.13.html).

For defensive reactions choose **Tests**, select a jab and parry, use **Fit range** and compare 80 ms with 160 ms reaction delays. Developer analysis shows timing, recovery and parries. [Compare with v3.12](simulation/fight-simulator-v3.12.html).

For boxing, choose **Tests → Jab → cross → lead hook** in the sequence list. Use **Fit range**, set 0.5× speed and select **Run test**. Developer analysis shows the punch phase and extension. [Compare with v3.11](simulation/fight-simulator-v3.11.html).

Choose **Tests → Watch guards only** to see the lead hand measure distance and the rear hand protect the jaw. Adjust the gap from 0.91 to 2.40 m or switch styles under Fighters. [Compare with v3.10](simulation/fight-simulator-v3.10.html).

To review kick motion, choose **Tests**, select a low, body, head or front kick, then use **Fit range**, **Repeat drill** and 0.25× speed. [Compare with v3.9](simulation/fight-simulator-v3.9.html).

Enable **Developer analysis** and select **Top down** for foot contacts, estimated balance and technique ranges. Pause and use **+1 frame** or the period key to advance 1/60 second. Use the scrollable sidebar or choose **Tests** to run a fixed-distance drill. Choose either attacker, one of 14 strikes or 10 combinations, a defensive reaction and an optional scripted return. **Fit range** estimates a starting distance. Select slow motion, repeat or pause on contact to review the exchange. Range bands and weight distribution are model estimates.

Choose Volume boxer, Explosive kickboxer or Precision counter-striker in either corner. Fighters reassess guard, range and balance after each attempt. Developer analysis shows the latest sequence, longest combination and counter attempts. 

[Striking intelligence v3.8](simulation/fight-simulator-v3.8.html) remains available for comparison.

[Distance and fight IQ v3.7](simulation/fight-simulator-v3.7.html) remains available for comparison.

Fighters can break off entries, counter an approach, hold pressure or angle away after a combination. Confidence and risk tolerance affect these decisions. **Developer analysis** shows time spent in six distance bands during standing sparring, excluding drills and knockdowns. Reset to clear the sample.

[Movement lab v3.6](simulation/fight-simulator-v3.6.html) remains available. [Movement prototype v3.1](simulation/fight-simulator-v3.1.html) remains available for comparison.

The simulator runs separately from management careers. [v2.7 with Guard V2 fighters](simulation/fight-simulator-v2.7.html) remains available for comparison. [v2.6 with the original procedural fighters](simulation/fight-simulator-v2.6.html) remains available and needs internet access for Three.js.

## Game saves vs GitHub

The management prototype automatically stores career state in browser `localStorage` and offers **Export career** / **Import career** buttons to back up or transfer saves as JSON files. GitHub tracks **source-code changes**, not automatic career-game saves. Browser data may not transfer between devices or between local files and GitHub Pages. Export your save before changing deployment URLs or clearing browser storage. Cloud syncing is a future development goal.

## Development roadmap

1. Stronger contract system (negotiations, renewals, exclusivity, competing offers).
2. Roster, scouting, development and multiple AI promotion ecosystems.
3. Full fight cards, rankings, championship belts and scheduling.
4. More detailed finances and historical tracking.
5. Integrate the 3D autonomous fight simulator.
6. Stable versioned save/export format and, later, optional account-based cloud saves.

## Disclaimer

Independent fan-game prototype, unaffiliated with UFC, PFL, ONE, RIZIN, or the regional organisations named above. Fighters and financial data in the prototype are fictional/illustrative.
