import * as cmd from '../sim/commands';
import { berthsOf } from '../sim/crew';
import { FACTIONS } from '../sim/data';
import { hostileTo } from '../sim/economy';
import type { PilotOrder, PowerId, Task, World } from '../sim/types';
import { bound } from '../sim/yards';

/** Something a ship can be told to do, by itself or straight from the yard. */
export interface Work { key: string; label: string; about: string; to: cmd.Assignment; no?: string }

export function jobsFor(w: World): Work[] {
  const met = (Object.keys(w.powers) as PowerId[]).filter((p) => Object.values(w.sectors).some((s) => s.discovered && s.owner === p));
  return [
    { key: 'free', label: 'Any profit', about: 'Takes the best deal in range.', to: 'free' },
    { key: 'contracts', label: 'Contracts first', about: 'Fills any contract in range that can still be met. Otherwise takes the best deal.', to: 'contracts' },
    { key: 'build', label: 'Building sites first', about: 'Brings whatever your sites, gates and shipyards are waiting for. Otherwise works for your stations.', to: 'build' },
    { key: 'supply', label: 'My stations', about: 'Hauls to and from your own stations and building sites.', to: 'supply' },
    ...cmd.playerStations(w).filter((s) => s.manager).map((s): Work => {
      const [have, room] = [bound(w, s), berthsOf(w, s)];
      return { key: `post:${s.id}`, label: `Work for ${s.name}`, about: `${s.manager!.name} finds the jobs. ${have} of ${room} berths taken.`, to: s.id, ...(have >= room ? { no: 'No berth left there.' } : {}) };
    }),
    ...met.map((p): Work => ({ key: `sell:${p}`, label: `Supply the ${FACTIONS[p].short}`, about: 'Sells only to them. Keeps them fed, armed and grateful.', to: `sell:${p}` as PilotOrder, ...(hostileTo(w, p) ? { no: 'They will not trade with you.' } : {}) })),
  ];
}
export const taskOf = (j: Work): Task => (typeof j.to === 'number' ? { post: j.to } : { order: j.to as PilotOrder });
