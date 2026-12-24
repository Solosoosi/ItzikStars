import { DT, ticks } from '../config.ts';
import { clamp, distance, headingTo, toRad } from '../math.ts';
import type { Fighter } from '../sim/fighter.ts';
import { blocksWalking } from '../sim/grid.ts';
import type { Ball, ModeDef, ModeResult } from './types.ts';

const GOALS_TO_WIN = 2;
const TIME = 150;
const OVERTIME = 60;
/** Tiles per second right after a kick. */
const KICK = 13;
const SUPER_KICK = 19;
/** The ball loses this share of its speed every second. */
const FRICTION = 1.6;
const GRAB = 0.85;
const CELEBRATE = 2.5;

const match = (words: Pick<ModeDef, 'id' | 'name' | 'size'>, hebrewName: string): ModeDef => ({
  ...words,
  goal: `Carry or kick the ball into the other goal. First to ${GOALS_TO_WIN} goals wins`,
  hebrew: { name: hebrewName, goal: `מכניסים את הכדור לשער השני. מנצחים עם ${GOALS_TO_WIN} שערים` },
  teams: true,
  // With ten players on the field, a goal only falls when some of them are away for a while.
  respawn: words.size ? 6 : 3,

  create(world) {
    const { center, goals } = world.map;
    const score: [number, number] = [0, 0];
    let result: ModeResult | null = null;
    const ball: Ball & { dx: number; dy: number } = { x: center.x, y: center.y, holder: -1, dx: 0, dy: 0 };
    /** The last one to touch it, who cannot grab it back right away. */
    let last: { fighter: Fighter; until: number } | null = null;
    let kickoffAt = -1;
    let overtime = false;
    /** Steps of real play. The clock stops while a goal is celebrated. */
    let played = 0;

    const holder = (): Fighter | null => (ball.holder < 0 ? null : world.fighters[ball.holder]);
    const release = (f: Fighter, lock: number) => {
      f.hasBall = false;
      ball.holder = -1;
      last = { fighter: f, until: world.tick + ticks(lock) };
    };
    const goalMiddle = (team: number) => {
      const tiles = goals[team];
      return {
        x: tiles.reduce((sum, t) => sum + t.x, 0) / tiles.length,
        y: tiles.reduce((sum, t) => sum + t.y, 0) / tiles.length,
      };
    };

    const kickoff = () => {
      world.clearWalls();
      for (const f of world.fighters) {
        f.hasBall = false;
        f.motion = null;
        world.spawn(f, true);
        world.events.push({ t: 'spawn', id: f.id });
      }
      Object.assign(ball, { x: center.x, y: center.y, dx: 0, dy: 0, holder: -1 });
      last = null;
    };

    const roll = () => {
      const speed = Math.hypot(ball.dx, ball.dy);
      if (speed < 0.4) {
        ball.dx = ball.dy = 0;
        return;
      }
      const hops = Math.ceil((speed * DT) / 0.2);
      for (let i = 0; i < hops; i++) {
        const nextX = ball.x + (ball.dx * DT) / hops;
        const nextY = ball.y + (ball.dy * DT) / hops;
        if (blocksWalking(world.grid.tileAt(nextX, ball.y))) ball.dx *= -0.75;
        else ball.x = nextX;
        if (blocksWalking(world.grid.tileAt(ball.x, nextY))) ball.dy *= -0.75;
        else ball.y = nextY;
      }
      const keep = Math.exp(-FRICTION * DT);
      ball.dx *= keep;
      ball.dy *= keep;
    };

    const checkGoal = () => {
      for (const defending of [0, 1] as const) {
        const inside = goals[defending].some((t) => Math.abs(t.x - ball.x) <= 0.5 && Math.abs(t.y - ball.y) <= 0.5);
        if (!inside) continue;
        const scorer = holder() ?? last?.fighter ?? null;
        const team = 1 - defending;
        score[team]++;
        world.events.push({ t: 'goal', team, by: scorer?.id ?? -1 });
        const carrier = holder();
        if (carrier) release(carrier, 1);
        ball.dx = ball.dy = 0;
        if (score[team] >= GOALS_TO_WIN || overtime) result = { winner: team };
        else kickoffAt = world.tick + ticks(CELEBRATE);
        return;
      }
    };

    return {
      ball,
      get result() {
        return result;
      },

      step() {
        if (world.tick < world.frozenUntil) return;
        if (kickoffAt >= 0) {
          if (world.tick < kickoffAt) return;
          kickoffAt = -1;
          kickoff();
          // A short breath before play goes on.
          world.frozenUntil = world.tick + ticks(1);
          return;
        }
        played++;

        const carrier = holder();
        if (carrier) {
          const heading = toRad(carrier.facing);
          ball.x = clamp(carrier.x + Math.cos(heading) * 0.35, 0.1, world.map.width - 0.1);
          ball.y = clamp(carrier.y + Math.sin(heading) * 0.35, 0.1, world.map.height - 0.1);
        } else {
          roll();
          let closest = GRAB;
          let taker: Fighter | null = null;
          for (const f of world.fighters) {
            if (!f.alive || f.motion || f.stunUntil > world.tick) continue;
            if (last && last.fighter === f && world.tick < last.until) continue;
            const d = distance(f.x, f.y, ball.x, ball.y);
            if (d < closest) {
              closest = d;
              taker = f;
            }
          }
          if (taker) {
            taker.hasBall = true;
            taker.queued = null;
            ball.holder = taker.id;
            ball.dx = ball.dy = 0;
          }
        }
        checkGoal();

        if (!result && kickoffAt < 0 && played >= ticks(TIME)) {
          if (score[0] !== score[1]) result = { winner: score[0] > score[1] ? 0 : 1 };
          else if (played >= ticks(TIME + OVERTIME)) result = { winner: -1 };
          else if (!overtime) {
            // Golden goal: clear the walls out of the way so somebody scores.
            overtime = true;
            world.breakAround(center.x, center.y, words.size ? center.y : 9);
          }
        }
      },

      onKnockout(f) {
        // In extra time everybody stays away twice as long, so somebody finds a way through.
        if (overtime) f.respawnAt += ticks(words.size ? 6 : 3);
      },

      state: () => ({
        time: Math.max(0, Math.ceil((overtime ? TIME + OVERTIME : TIME) - played / ticks(1))),
        score: [score[0], score[1]],
        target: GOALS_TO_WIN,
      }),

      kick(f, fire) {
        const speed = fire.slot === 1 ? SUPER_KICK : KICK;
        const heading = toRad(fire.angle);
        release(f, 0.4);
        ball.x = f.x;
        ball.y = f.y;
        ball.dx = Math.cos(heading) * speed;
        ball.dy = Math.sin(heading) * speed;
        world.events.push({ t: 'kick', id: f.id });
      },

      dropBall(f) {
        if (!f.hasBall) return;
        release(f, 0.6);
        ball.dx = ball.dy = 0;
      },

      objective(f) {
        const target = goalMiddle(1 - f.team);
        if (f.hasBall) return { ...target, rank: 'critical' };
        const own = goalMiddle(f.team);
        const carrier = holder();
        const mates = world.fighters.filter((o) => o.team === f.team && o.alive);
        /** My place in the team, sorted by how close everybody is to a spot. */
        const order = (x: number, y: number) =>
          mates.filter((o) => o !== f && distance(o.x, o.y, x, y) < distance(f.x, f.y, x, y)).length;
        /** The last one of a full team watches the goal, on the line between it and the ball. */
        const keeper = mates.length > 2 && order(own.x, own.y) === 0;
        const guard = (share: number) => ({ x: own.x + (ball.x - own.x) * share, y: own.y + (ball.y - own.y) * share });
        if (!carrier) {
          if (order(ball.x, ball.y) < (keeper ? 1 : 2)) return { x: ball.x, y: ball.y, rank: 'important' };
          return { ...guard(0.5), rank: 'idle' };
        }
        if (carrier.team === f.team) {
          if (keeper) return { ...guard(0.6), rank: 'idle' };
          // Run ahead of a teammate, a little to the side, where a pass can reach them.
          const heading = toRad(headingTo(carrier.x, carrier.y, target.x, target.y) + (f.id % 2 ? 40 : -40));
          return { x: carrier.x + Math.cos(heading) * 4, y: carrier.y + Math.sin(heading) * 4, rank: 'idle' };
        }
        // They have it: one stays between the ball and the goal, the others go after it.
        if (order(own.x, own.y) === 0) return { ...guard(0.35), rank: distance(ball.x, ball.y, own.x, own.y) < 9 ? 'important' : 'idle' };
        return { x: carrier.x, y: carrier.y, rank: 'idle' };
      },
    };
  },
});

export const football = match({ id: 'football', name: 'Football' }, 'כדורגל');
export const football5 = match({ id: 'football5', name: 'Football 5v5', size: 5 }, 'כדורגל 5 על 5');
