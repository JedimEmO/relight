# Relight

An idle 4X in the browser, for people who like watching an economy they had a hand in.
We start with one freighter in a galaxy that is busy with its own war,
and work up to pilots, stations and a star system of our own.

Idle games usually grow by multiplying income and then multiplying prices to match.
Relight does not. Every price follows from how full a shelf is,
so a good trade gets worse the more we use it, and growth means finding somewhere new.
Every station also makes the company dearer to run, so a small one that is run well can keep up with a large one.

Play it at [jedimemo.github.io/relight](https://jedimemo.github.io/relight/).
The game is saved in the browser, so each browser has its own.

## Running it

```sh
npm install
npm run dev
```

Drag to pan, scroll to zoom, click things. Everything that can be selected lights up under the pointer.

| Key | Does |
| --- | --- |
| `1` to `6` | Opens a panel. More of them appear as the company grows. |
| `M`, `H` | The whole map, and the home port. |
| `C` | Hides the panels and lets the camera pick its own shots. Any key or click ends it. |
| `Space` | Pauses, and carries on at the speed we had. |
| `T` | Jumps ahead, by as much as we ask for. |
| `Esc` | Closes whatever is open. |

When we come back after more than two minutes, the game asks whether to live through the missed time or carry on from where we left.
Catching up covers a day at most, and can be stopped halfway.

The buttons under our credits pause the game, run it at up to 60 times the normal speed, or jump forward by up to a day.
`?speed=8` in the address starts at eight times the speed.

## What is in the galaxy

Thirty systems, drawn from a seed for each new game. Four powers hold the corners and fight over the middle.
Beyond them lie dark regions, behind gates that nobody has lit for a long time.

Eighteen goods are dug, refined, assembled and used up. People eat, factories burn fuel and wear out machinery,
and warships need hull plate, engines, arms and fuel, so a war shows up as empty shelves and better prices.
Some goods are optional: a habitat runs without luxuries, but pays far more tax with them. The Economy panel splits every good by who used it,
and opens the books beside it: prices, supply and demand, and stock over the last hour, six hours or the whole game,
for a good, for a system, or for the money of the company itself.

Every ship is built in a yard, from goods that somebody carried there.
We can order a freighter or a hauler from another yard, and it takes longer when a war has emptied the shelves.
A shipyard of our own also builds couriers, tankers and bulk haulers, fits them out, and sells ships to anyone who asks.

We trade by hand, hire pilots, fill contracts, build stations and claim systems of our own.
A station of ours starts as a platform with room for four modules, and grows from there.
We hire somebody to run it and post ships there; the manager finds work for them,
learns from everything the station makes and moves, and asks us to choose what to be good at next.
Each module can be improved twice. The second time, it picks a speciality and keeps it.

Running thirty stations should not take more clicks than running three.
We order any number of ships at once and say what they are for, so they start work the moment they leave the yard.
The Company panel opens a table of every ship and one of every station.
Rules set there hold for all stations: how many workers to keep, whether to hire managers, and whether people choose their own lessons.

A rival company does the same on the same markets, and can be bought out once we can afford it.
Pirates take cargo, never ships. We can pay them, join them or burn them out.

After about three and a half hours, or as soon as somebody lights an outer gate, the Swarm comes through.
It takes systems and darkens the stations in them, but never destroys them.
When it holds too much, the four powers stop fighting each other and turn on it together.

## Research

Research is a chart of 240 stars in eight constellations, and each origin starts at a different one.
We can learn any star next to one that is lit, or pick a far one and let the plan light the road there.
A long game lights about half of them.

Forty of the stars are a choice between two things, and the other one is gone for good.
Sixteen keystones near the rim change a rule at a price, and each closes the one opposite.
Some stars are only taught by a power that trusts us.

Insight comes from charting, from selling a good somewhere for the first time, from contracts and battles,
and from observatories and laboratories. Every star makes the next one a little dearer.

## War

The Fleet panel has a map of its own. We say what a wing should consist of, and the drydocks build it and replace what is lost.
Six classes of warship each have something they are made for, so a wing of one kind is easy to beat.
Pick a system on the map to see who is there, and how each wing would do against them.

Taking systems by force has a cost. After the third, the powers start writing to each other.
After the fifth, everyone who does not trust us joins a league, and leaves it only by signing a peace.
Systems signed over in a peace do not count.

## Finery

Late in the game there is more money than there is to do with it.
The Finery panel sells things that change nothing: company colours, paint, wakes, gate light,
and aurora, lanterns, orchards and yachts around our worlds. We can try anything on before we pay.

There is also a statue of our first ship. It takes gifts, or a share of every profit, and it never stops growing.

What we buy with credits belongs to that game. Lamps buy the same things for every game, and skies and music besides.
Reaching an ending for the first time earns lamps, and so does the first ending with each origin.
Once a game has reached an ending we can give its fortune to the foundation for more.
Each credit from the same game counts for less than the one before, so a new game is worth more than a long one.

Finished games are kept in a hall, with a plinth for every ending and every origin.
The foundation lives in the browser's storage under `relight.foundation`, and the finished games under `relight.past`.

## Ways to play

A new game asks who we were before this, and there are five answers.
Each starts somewhere else and is good at something else.
Every galaxy also has two conditions of its own, such as a long winter or a rival that got there first.

What we do after that decides which parts of the game matter:

| Part | What it is |
| --- | --- |
| Colonies | People move to systems we hold, if they are fed. A settlement picks something to be good at, a town wants a governor, and a city can raise one great work. |
| Wings | Four at first, each with a commander, a stance and an order: guard, answer alarms, escort, raid, blockade, or a whole campaign. |
| Rulers | Each power has one, with a temper and something they want right now. Deliver it and they owe us a favour. |
| Treaties | Supply deals, open ports, embargoes and defence pacts. |
| War | A power that is raided, blockaded and beaten wears down until it signs our peace. We ask for money or a system. |

There are six endings, and they pull in different directions.
The game continues after each of them, and remembers which ones we have seen.

| Ending | Takes |
| --- | --- |
| The Crown | Three rings around Hollow Star, and a city to work on them. |
| The Concord | Four powers that count us a friend, and fifteen minutes without a war. |
| Dominion | Twelve systems, two of them cities. |
| The Exchange | Half of everything the galaxy makes, and no rival. |
| The Toll | 120 cargoes taken, a chair among the pirates, and two powers that signed our peace. |
| Dawn | Every nest burned and no system left dark. |

The game also keeps going while the tab is closed, for up to 24 hours.
There is no separate offline formula; the same simulation runs faster until it has caught up,
and we watch the missed hours pass on the map.

## Finding your way around

| Path | Holds |
| --- | --- |
| `src/sim` | The whole game, with no drawing and no browser. `data.ts` has most of the numbers worth tuning. |
| `src/render` | The three.js view. It reads the world and never changes it. |
| `src/ui` | Panels in Preact, and the labels pinned to the map. |
| `src/audio` | Synthesised sound. |
| `tools` | The balance bot, a UI playtest, screenshots and the texture baker. |

The simulation takes one step per second of game time and is deterministic:
the same seed and the same commands give the same world.
The tests rely on that, and so does catching up after a break.

## Checking a change

```sh
npm test                        # rules and invariants
npm run balance -- 1 9 trader   # a bot plays seed 1 for 9 hours and prints its milestones
tools/balance-all.sh            # every strategy, on several seeds
```

The bot can also play as `builder`, `diplomat`, `warlord`, `slayer` or `privateer`, and each aims for its own ending. Run it after touching `data.ts` or `economy.ts`.
Small changes to prices or freighter counts can stall the war or flood the market,
and it shows within a second.

`tools/shots.ts`, `tools/playtest.ts` and `tools/soak.ts` start Chrome and drive a dev server on port 5199,
so run `npx vite --port 5199` first, or name another one in `SHOT_URL`.

## Textures

There are no downloaded assets. The type, icons, models and sound are made in code,
and the textures are baked with [ashlar](https://github.com/JedimEmO/ashlar) and committed to `public/textures`.

```sh
npm run textures           # everything
npm run textures -- ocean  # one of them
```

Baking expects an ashlar checkout at `../../bevy-crates/ashlar`. Playing the game does not.

## Licence

MIT. The text is in `LICENSE`.
