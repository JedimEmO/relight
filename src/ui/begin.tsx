import { enterHall } from './finery';
import { ENDINGS, past } from './endings';
import { ORIGINS, ORIGIN_IDS, QUIRKS, begin } from '../sim/origins';
import type { OriginId } from '../sim/types';
import type { Ctx } from './bits';
import { Lettering } from './lettering';

/** Drawn like the lettering: single strokes on a 40 unit grid. */
const EMBLEM: Record<OriginId, string> = {
  captain: 'M6 24H28L35 19L28 15H6ZM10 15V10H16V15M19 15V10H25V15M2 18H6M2 21H6',
  privateer: 'M8 34L30 6L34 4L33 9L12 37M32 34L10 6L6 4L7 9L28 37M6 29L14 36M34 29L26 36',
  heir: 'M6 31L4 12L13 21L20 7L27 21L36 12L34 31ZM6 36H34M20 7V4',
  keeper: 'M20 5A15 15 0 1 1 19.9 5M20 11A9 9 0 1 1 19.9 11M20 1V5M20 35V39M1 20H5M35 20H39',
  steward: 'M5 20L20 6L35 20M9 17V35H31V17M17 35V26H23V35M26 11V5H30V15',
};

/** The first thing a new game asks. The galaxy is already there behind it, waiting. */
export function Begin(ctx: Ctx) {
  const { game, stage, sound } = ctx;
  const w = game.world;
  const found = new Set(past().map((p) => p.ending));
  const choose = (id: OriginId) => {
    sound.wake();
    sound.learn();
    begin(w, id);
    stage.fleet.sync(w);
    game.save();
    const home = id === 'steward' ? Object.values(w.sectors).find((s) => s.owner === 'player')!.id : 'lantern';
    const { x, y } = w.galaxy.sectors[home]!.at;
    stage.rig.speed = 1.1;
    stage.rig.look(x, y + 16, 440);
    setTimeout(() => (stage.rig.speed = 3.2), 4000);
    game.changed();
  };
  return (
    <section class="begin" aria-label="New game">
      <Lettering text="Relight" size={46} weight={0.85} />
      <h1>Who were you, before this?</h1>
      <div class="origins">
        {ORIGIN_IDS.map((id) => {
          const o = ORIGINS[id];
          return (
            <button key={id} onClick={() => choose(id)}>
              <svg viewBox="0 0 40 40" aria-hidden="true"><path d={EMBLEM[id]} /></svg>
              <b>{o.name}</b>
              <p>{o.about}</p>
              <ul><li>{o.start}.</li><li>{o.rule}.</li></ul>
              <em>{o.leads}</em>
            </button>
          );
        })}
      </div>
      <div class="omens">
        <p>In this galaxy: {w.quirks.map((q) => <span key={q}><b>{QUIRKS[q].name}.</b> {QUIRKS[q].about} </span>)}</p>
        <p class="dim">{found.size ? `You have reached ${found.size} of ${Object.keys(ENDINGS).length} endings. ` : ''}<button class="link" onClick={() => location.reload()}>Find another galaxy</button>{found.size > 0 && <> <button class="link" onClick={() => enterHall(ctx)}>Visit the hall</button></>}</p>
      </div>
    </section>
  );
}
