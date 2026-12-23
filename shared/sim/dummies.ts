// The computer players of the training ground. They stand where they belong, one of them
// walks up and down, and they only shoot when you ask for it.

import { ticks } from '../config.ts';
import { distance, headingTo } from '../math.ts';
import type { DummyKind } from '../modes/types.ts';
import { canWalk, type Command, type Fighter } from './fighter.ts';
import { reachOf } from './tactics.ts';
import type { World } from './world.ts';

/** How far the one who walks goes to each side, in tiles. */
const WALK = 4.5;
/** Seconds between two shots. */
const EVERY = 1.6;

export class DummyBot {
  private readonly world: World;
  private readonly fighter: Fighter;
  private readonly kind: DummyKind;
  private readonly home: { x: number; y: number };
  private seq = 0;
  private side = 1;
  private nextShot = 0;

  constructor(world: World, fighter: Fighter, kind: DummyKind) {
    this.world = world;
    this.fighter = fighter;
    this.kind = kind;
    this.home = { x: fighter.x, y: fighter.y };
    // Not all at once.
    this.nextShot = ticks(1 + (fighter.id % 5) * 0.35);
  }

  think(): Command {
    const { world, fighter: f, home } = this;
    const command: Command = { seq: ++this.seq, move: -1 };
    if (!f.alive || world.tick < world.frozenUntil) return command;
    if (canWalk(f, world.tick)) {
      if (this.kind === 'walk') {
        if ((f.x - home.x) * this.side > WALK) this.side = -this.side;
        command.move = headingTo(f.x, f.y, home.x + this.side * (WALK + 1), home.y);
      } else if (distance(f.x, f.y, home.x, home.y) > 0.2) command.move = headingTo(f.x, f.y, home.x, home.y);
    }
    if (world.rules.wishes?.fight && world.tick >= this.nextShot) {
      this.nextShot = world.tick + ticks(EVERY);
      const you = world.fighters.find((o) => o.team !== f.team && o.alive && world.isVisible(f.team, o));
      const away = you ? distance(f.x, f.y, you.x, you.y) : Infinity;
      if (you && away < reachOf(f)) command.fire = { slot: 0, angle: headingTo(f.x, f.y, you.x, you.y), distance: away };
    }
    return command;
  }
}
