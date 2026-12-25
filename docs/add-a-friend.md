# Turn a friend into a brawler

One small file is one brawler. The game does the rest: the 3D character, the picture, the card, the bots who can play it.

> This page and all files here are public. Use a nickname instead of a full name, and ask your friend first.

## The easy way: ask Claude

Open this project in Claude, copy this, and fill it in:

```
Add my friend as a brawler.

Nickname:
What they look like:       (hair, glasses, beard, hat, favorite clothes)
What they always say:
What they hold:            (guitar, pan, phone, football...)
Attack:                    (what do they shoot, throw or hit with?)
Super:                     (their crazy special power)
Gadget:                    (something small from their life, for the green button)
Two star powers:           (small extras that fit them. You choose one of them in the game)
Strong and slow, or weak and fast?
```

You don't have to fill in everything. Claude makes something up for the rest, and you can change it later.

## Do it yourself

You can do all of this on github.com. You don't have to install anything.

1. Open [`shared/brawlers/_template.ts`](../shared/brawlers/_template.ts) and copy everything in it.
2. Go back to the [`shared/brawlers`](../shared/brawlers) folder. Press **Add file**, then **Create new file**. Call it something like `dani.ts` and paste.
3. Change these things first:

   ```ts
   export const dani: BrawlerDef = {   // was: template
     id: 'dani',                       // small letters, no spaces. Never change it later
     name: 'Dani',                     // what players see. Hebrew works too: 'דני'
     title: 'Late again',
   ```

   At the bottom of the file, `hebrew` has the same words for players who use the game in Hebrew. Leave out what you don't need.

4. Pick a look from the pictures below, and change the attack, the super, the two gadgets and the two star powers.
5. Press **Commit changes**.
6. Now put your friend on the list. Open [`shared/brawlers/index.ts`](../shared/brawlers/index.ts), press the pencil, and add two things:

   ```ts
   import { dani } from './dani.ts';

   export const BRAWLERS: BrawlerDef[] = [
     // ...everybody who is already there...
     dani,
   ];
   ```

7. Press **Commit changes** again.

GitHub now checks your brawler. Open the **Actions** tab to watch. A green check mark means that everything is fine: the website and the app get the new brawler by themselves in a few minutes. A red cross means that something is wrong. Click it, and it says what to fix, for example *"the name is too long"*. Until then everybody keeps playing the old version.

## Attacks, supers and gadgets

Every attack, every super and every gadget has a `kind`. You can use any kind for all of them.

| `kind` | What it does | Made for | Look at |
| --- | --- | --- | --- |
| `shoot` | Shoots one bullet or many | Bad jokes, footballs, sound waves | `yotkay.ts` (fan of smoke), `rotem.ts` (burst), `shaglil.ts` (sniper), `iftach.ts` (a shopping cart that breaks open), `ili.ts` (one giant hand), `nitzan.ts` (hold the button, and it keeps coming), `yam.ts` (a snowball that bursts), `nine.ts` (a dumbbell that comes back), `asif.ts` (six quick throws), `heiblum.ts` (misses a lot), `regevinho.ts` (shoots other friends, and they leap on!), `dolev.ts` (flames in all directions) |
| `throw` | Throws something over walls. It can leave a puddle | Pizza, homework, stinky socks | `avinoam.ts` (shakes it first), `yuval.ts`, `alon.ts` (three at once, and a balloon that has to be blown up first) |
| `punch` | Hits everybody close by | Boxers, drummers, somebody with a big bag | `omrezi.ts`, `avner.ts` (hits all over the place), `nitzan.ts` (screams everybody away) |
| `dash` | Runs or jumps into enemies | The one who is always late | `tima.ts` (catches and hugs), `omrezi.ts` (jumps and sits down), `odex.ts` (backflip, and a corkscrew), `ili.ts` (four jumps in a row) |
| `buff` | Heals, protects or speeds up, alone or the whole team | The friend who brings snacks | `amon.ts` (stronger and faster), `nine.ts` (only faster), `avner.ts` (gets furious), `rotem.ts` (turns off the others' supers), `yotkay.ts` (rides a scooter), `iftach.ts` (turns into a cargo ship), `yam.ts` (snowboard, twice as many snowballs), `shabota.ts` (runs with a ball), `asif.ts` (dances, and hits everybody close by), `halias.ts` (nobody sees him) |
| `summon` | Puts down a robot or a pet that fights along, or a place to heal | The dog, a drone, a little brother | `nir.ts` (two at once, out of the ground), `goni.ts` (a house, and helpers keep coming out of it), `yuval.ts` (a cool box that heals the team), `tomi.ts` (a wall) |

Add `effects` to make it special:

```ts
effects: {
  slow: { percent: 40, seconds: 2 },   // they walk slower
  stun: 0.6,                           // they can't do anything
  burn: { damage: 600, seconds: 3 },   // hurts for a while
  knockback: 2,                        // pushes them away. -2 pulls them in. Mostly for supers
  lifesteal: 0.5,                      // you get half of the damage as health
}
```

Every attack and super can have a `shout`, like `shout: 'This is for democracy!'`. It shows up in a speech bubble. `shoutsOften: 25` says it only 25 times out of 100.

A bullet with `farDamage` hurts more the farther it flies: `damage: 1380, farDamage: 1850`.

`size` is how wide a shot is, and it is drawn exactly that big: 0.2 is a thin arrow, 0.3 is normal, 0.45 is big, 0.7 is huge. It hits what it touches, so bigger is easier to hit with.

A shot can be a cloud: `cloud: { size: 1.1, stays: 0.6, every: 0.4 }` grows on the way, hangs in the air and hurts everyone inside again and again. `burn` with `poison: true` bubbles green instead of burning, and with `smoke: true` it is grey.

Too many brawlers who shoot the same way are boring. These make a shot special. Use one of them, not all:

```ts
splits: { count: 6, damage: 340, range: 2.4, speed: 10, look: { shape: 'snowball', color: '#f2f8ff' } }, // bursts into a circle where it ends. 2 go left and right
returns: true,                                               // flies back into the hand, and only then it reloads
leaps: { times: 1, within: 4 },                              // goes on to the next enemy after a hit
skips: { times: 3, splash: 0.6, grows: 0.3 },                // bounces along the floor, with a bigger splash each time. With `pierce` it goes on through enemies
sticks: { radius: 0.3, seconds: 4, most: 6, burns: { damage: 280, seconds: 2 }, color: '#ff7a1f' }, // stays in the ground after a miss, and burns whoever steps on it
meets: true,                                                 // several bullets spread out wide and come back together at one point
```

A jump with `drops: { count: 4, scatter: 0.9, damage: 480, radius: 1.25, look: { shape: 'boulder', color: '#7d4e2a' } }` leaves things behind that burst where it started: a way out. Give the jump itself `damage: 0`.

A `throw` with `shake: 1` is shaken for a second before it flies, and with `inflates: true` as well it is blown up like a balloon. `count: 3, scatter: 1.1` throws three at once that land around the spot.

A `buff` with `hides: { seconds: 6 }` makes somebody invisible. Attacking, getting hurt or standing very close to an enemy shows them for a moment.

A `summon` with `wall: true, count: 5` builds a wall right across the way you aim, and `hp` is what every block of it can take. Nobody walks through it, and only your own team can shoot over it.

A `summon` with `house: { hp: 3000, most: 7, every: 1.5, sign: 'Home' }` puts down a house, and every 1.5 seconds a helper comes out, until somebody breaks the house. `most` is how many there are at the same time. With `count: 3` it stops after three.

For somebody random, like `hillel.ts`: with `random: true` nobody knows if `attack` or `secondAttack` comes next, and with `otherSupers: [ … ]` the super is a different one every time. Give each of them a `badge: '🗿'`, and the button shows what comes.

A private joke between two friends: `grudge: { against: 'heiblum', percent: 200 }`, next to `super`, hurts only that one brawler three times as much.

And `ammo`, next to `reload`, says how many attacks they carry. 3 is normal. With 6, every attack is about half as strong and comes back twice as fast. With a lot of them, `stream: true` in the attack keeps it coming for as long as the button is held.

[`types.ts`](../shared/brawlers/types.ts) lists everything you can change, with a short note for each.

## Gadgets

`gadget` and `secondGadget` are for the green button. Players choose one of the two. It does not fill the super, and it recharges by itself: `recharge: 15` is 15 seconds. The better a gadget is, the longer it takes, from 12 seconds to 20. Take something small from the life of the friend: what they always do, say or eat. All kinds from above work, and these were made for gadgets:

```ts
{ kind: 'dash', teleport: true, range: 4.5, … }              // gone here, back there. Also through walls
{ kind: 'dash', jump: true, flip: true, damage: 0, … }       // a somersault over any wall
{ kind: 'buff', climbs: { seconds: 3 }, … }                  // walks on top of walls
{ kind: 'buff', rewinds: { seconds: 2.5 }, … }               // back to where they were, with the health from then
{ kind: 'buff', reloads: true, … }                           // all attacks are back at once
{ kind: 'buff', heal: 1900, drinks: { shape: 'sandwich', … } } // eats or drinks something
{ kind: 'buff', heal: 900, radius: 4, sends: 'music', … }    // music, hearts or melons for the whole team
{ kind: 'buff', pushups: true, pump: { damage: 20, rate: 0, seconds: 6, grows: true }, … } // stronger every time
{ kind: 'punch', style: 'confetti', … }                      // also: 'lightning', 'glow', 'grab', 'spin'
{ kind: 'punch', holds: { shape: 'cricket bat', … }, … }     // swings something, only this time
{ kind: 'summon', decoy: true, bursts: { damage: 1100, radius: 1.7 }, … } // a twin that goes off with a bang
{ kind: 'summon', wall: true, count: 3, ducks: 1, … }        // a little wall, and nobody can hurt them for a second
{ kind: 'summon', snowman: true, weapon: { … }, … }          // a snowman that throws snowballs
{ kind: 'dash', damage: 0, drops: { … }, … }                 // runs away and leaves something behind
{ kind: 'dash', slides: true, … }                            // a tackle along the ground
{ kind: 'buff', stands: { seconds: 3 }, … }                  // nobody can knock them out for a moment
{ kind: 'buff', ride: { as: 'tractor', … }, … }              // also: 'snowboard', 'cargo ship'
{ kind: 'buff', oneOf: [{ says: '🌭', heal: 1500 }, …], … }   // a surprise, and nobody knows which
{ kind: 'throw', count: 5, scatter: 1.1, row: true, … }      // several next to each other, like a wall of fire
{ kind: 'punch', style: 'stomp', angle: 360, … }             // the whole floor shakes
```

A gadget should help for a moment and not win the fight. These numbers feel right: about 1000 damage, 700 with a slow or a push, 1300 when it is hard to hit with, 1900 health for one, 900 to 1300 for the whole team.

Every gadget has a `logo`, the picture on its button, so that everybody knows what it does. Each one is used only once. For a new gadget, write a new name into `GadgetLogo` in [`types.ts`](../shared/brawlers/types.ts) and draw it in [`logos.ts`](../client/src/ui/logos.ts): a few simple shapes on a square of 48.

![Pictures for gadgets](looks/logos.jpg)

## Star powers

Every brawler has two, and players choose one. They are small extras that fit the friend. There are two ways to make one, and you can use both together:

- `change` replaces numbers of the attack or the super. Write only what is different: `change: { attack: { bullets: 3 } }`.
- `perk` does something all the time, or when something happens:

```ts
perk: {
  low: { below: 50, damage: 25 },                             // stronger below half health. Also: reload, speed, armor
  afterKnockout: { heal: 20 },                                // also: afterAttack, afterSuper. Gives heal, ammo, charge, speed, armor, damage
  dodge: 6,                                                   // every 6 seconds one hit misses
  snack: { below: 40, heal: 25, emoji: '🥪' },                 // eats something, once per life
  aura: { radius: 2.4, damage: 150, color: '#a3d64a' },       // hurts whoever comes close
  armor: 15,                                                  // 15% less damage, always
}
```

[`types.ts`](../shared/brawlers/types.ts) has the rest. A star power should help a little and never decide the match alone. The blue add-ons are the same for everybody and live in [`shared/gears.ts`](../shared/gears.ts).

## Outfits

Every brawler has two outfits (`skins`), and a golden one comes for free. Players unlock them by winning with that brawler: after 3, 8 and 20 wins.

```ts
skins: [
  { name: 'Pirate', hebrew: 'שודד הים', look: { hat: { style: 'pirate', color: '#23232d' }, shirt: { style: 'jacket', color: '#b3262e' } } },
  { name: 'Lifeguard', hebrew: 'המציל', look: { … }, color: '#ff5a4f' },   // color: the background of the card
],
```

Write only what is different. A part that you write (`shirt`, `hat`, `item`...) replaces the whole part. Leave the hair and the face alone, so everybody still sees who it is. Add new ones only at the end of `stars` or `skins`, and never swap them: the choices of the players point at the first or the second one.

## Numbers that feel right

| | Weak | Normal | Strong |
| --- | --- | --- | --- |
| Health `hp` | 4000 | 5000 | 8000 |
| Damage of one full attack | 1100 | 1500 | 2200 |
| `range` | 3 (fists), 5 | 6 | 9 (sniper) |
| Bullet `speed` | 8 | 11 | 16 |
| `reload` in seconds | 2.2 | 1.6 | 1 |
| `charge` of the super | 8500 | 7000 | 6000 |

A brawler is fair when it is not strong in everything. Lots of health? Make it slow, or let it only hit from close up. The check stops only brawlers that are far too strong. The best test is to play against your friends. The second best is `npm run balance`. No bots: it works out how much of every attack lands on somebody who runs to the side, lets everybody fight everybody on paper, and shows how many fights they win, also with each star power. Between 45 and 55 is fair. `npm run balance -- iftach` shows one brawler against each of the others.

## A face that looks like your friend

Look at a photo and ask: what would you draw first? Big ears, a long chin, thick eyebrows? Write it down in `head`. 0 is normal, 1 is a lot and -1 is very little. Leave out what is normal.

```ts
head: { long: 0.5, jaw: 0.3, chin: 0.4, nose: 0.6, ears: 0.8, eyes: 0.3, brows: 0.7, lips: 0.4 },
eyes: '#6f93ab',                                             // the color of the eyes
hair: { style: 'curly', color: '#4a2d1b', tips: '#a5683a' }, // `tips` are the ends of the hair
```

There is more: `wide`, `cheeks`, `noseWide`, `apart`, `browHigh`, `mouth`. The body has numbers as well, and there 1 is normal: `body: { legs: 1.1, arms: 1.2, hands: 1.1 }`. Tall or short, thin or big: `height: 1.15` is tall, `0.85` is short. `width: 1.3` is big, `0.85` is thin.

Photos stay on your phone. Don't put them in this project: everybody can see it.

## All looks

Copy the name under the picture. Colors are written like `'#ff8800'`: search for "color picker" to find yours.

### Hair
`hair: { style: 'curly', color: '#3b2417' }`

![Hair styles](looks/hair.jpg)

### Hats
`hat: { style: 'cap', color: '#e5484d', accent: '#ffffff' }`

![Hats](looks/hat.jpg)

### Glasses
`glasses: { style: 'round', color: '#222222' }`

![Glasses](looks/glasses.jpg)

### Beards
`beard: { style: 'stubble' }`

![Beards](looks/beard.jpg)

### Faces
`face: 'happy'`

![Faces](looks/face.jpg)

### Shirts
`shirt: { style: 'jersey', color: '#2f7bff', accent: '#ffffff', text: '10' }`

![Shirts](looks/shirt.jpg)

A drawing on the shirt, in the `accent` color: `print: 'hand'`. Too big: `baggy: 0.5`. A six-pack that shows through: `body: { sixPack: 1 }` in the look.

![Drawings on shirts](looks/print.jpg)

### Pants
`pants: { style: 'shorts', color: '#ffffff' }`

![Pants](looks/pants.jpg)

### Things to hold
`item: { style: 'guitar', color: '#c8502b' }`

![Things to hold](looks/item.jpg)

### Extras
`extras: ['backpack', 'freckles'], extrasColor: '#e5484d'`

![Extras](looks/extras.jpg)

### Things that fly
`look: { shape: 'pizza', color: '#ffb347' }` inside the attack

![Things that fly](looks/shots.jpg)

## See it before everybody else does

This needs the game on your computer, see the [first page](../README.md#play-on-your-computer).

- `http://localhost:3000/gallery.html?id=dani` shows your friend from all sides.
- `http://localhost:3000/looks.html` shows all the looks from above.
- `npm test` does the same check as GitHub.
