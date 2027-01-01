import type { Person } from 'shared/party';
import type { Phone } from 'shared/socket';

// The people playing, whatever the sport.
export interface Player extends Person {
  // Proves to the server which player a phone is, so no other phone may see it.
  id: string;
  // The name they asked for, which someone else may have too.
  asked: string;
  // Whether they play left-handed.
  left: boolean;
  // Whether they have gone for good. Their scores may still be on show.
  gone: boolean;
}

const most = 8;

// `saved` is what `all` was on the page before.
export function party(saved: readonly Player[] = []) {
  // In the order they joined.
  let all: Player[] = saved.map((player) => ({ ...player, connected: false }));

  function add(id: string): Player {
    const free = () => {
      for (let number = 1; number <= most; number++)
        if (!all.some((player) => player.number === number)) return number;
      return undefined;
    };
    // Someone who has gone makes room when nothing else is left.
    if (free() === undefined)
      all.splice(
        Math.max(
          0,
          all.findIndex(({ gone }) => gone),
        ),
        1,
      );
    const player = {
      id,
      number: free()!,
      name: '',
      asked: '',
      slot: -1,
      connected: false,
      left: false,
      gone: false,
    };
    all.push(player);
    return player;
  }
  // Tell apart two people of the same name.
  function name() {
    const taken = new Set<string>();
    for (const player of all) {
      const wanted = player.asked || `Player ${player.number}`;
      let name = wanted;
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${wanted} ${i}`;
      taken.add(name.toLowerCase());
      player.name = name;
    }
  }

  return {
    all: (): readonly Player[] => all,
    // Take in the server's list of phones.
    sync(phones: readonly Phone[]) {
      for (const player of all) player.connected = false;
      for (const { id, slot, name, connected } of phones) {
        const player = all.find((each) => each.id === id) ?? add(id);
        Object.assign(player, { slot, asked: name, connected, gone: false });
      }
      name();
    },
    // This one is not coming back. Stays listed until `forget`.
    leave(id: string) {
      const player = all.find((each) => each.id === id);
      if (player) Object.assign(player, { connected: false, gone: true });
    },
    // Drop those who have gone, except any still needed.
    forget(needed: (id: string) => boolean = () => false) {
      all = all.filter(({ id, gone }) => !gone || needed(id));
      name();
    },
    get: (id: string | undefined) => all.find((player) => player.id === id),
    at: (slot: number) => all.find((player) => player.connected && player.slot === slot),
    // The first to join leads, while their phone is here.
    leader: () => all.find(({ connected }) => connected),
  };
}
export type Party = ReturnType<typeof party>;
