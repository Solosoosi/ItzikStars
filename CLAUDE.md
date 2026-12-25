# ItzikStars

An arena brawler for a group of friends: website and Android app from one TypeScript codebase. The names, characters and art are our own. Never add names, art, sounds or logos from Brawl Stars or other games.

Explain changes in plain words: what is different in the game, not which function changed.

## Commands

- `npm run dev`: game with live reload on port 3000 (`PORT=3100` for another one)
- `npm run check`: types and all tests. Run it before every commit
- `npm run balance`: works out on paper, without any bots, how many fights every brawler wins against everybody else, also with each star power. `npm run balance -- <id>` shows one against each of the others. Run it after changing numbers (45 to 55 is fair). Never balance with bot matches: the players say it does not work. What players say about a brawler counts more than the table
- `npm run build`, then `npm start`: the real thing

The server runs `.ts` files directly in Node 24. So: `.ts` in every import, `import type` for types, no enums, no parameter properties.

## Where things are

- `shared/brawlers/*.ts`: one file per brawler, only data. `types.ts` explains every field
- `shared/gears.ts`: the blue add-ons, the same for everybody. `shared/kit.ts`: which star power, which gadget and which two add-ons somebody chose. `withKit()` gives the brawler with the numbers of the star power and the chosen gadget in `gadget`
- `gadget` and `secondGadget` in the file of a brawler: the green button (key F). It is ready at the start, comes back after `recharge` seconds as often as somebody wants, and does not fill the super. The worst gadgets take 12 seconds and the best ones 20: a test compares what they are worth. Every brawler has two, taken from the life of the friend, and players choose one (`gadgetsOf()` gives both). Each has a picture of its own for the button (`logo`, drawn in `client/src/ui/logos.ts`). `World.useGadget()` runs it like any other ability, as number 4 (`slot` in the events). `otherSupers` and `random` are for Hillel, who never knows what comes next: `abilityOf()` says which one it is, `badge` shows it on the button
- `tools/balance.ts`: the sums behind `npm run balance`. A new kind of attack or super needs a line there too
- `shared/skins.ts`: outfits. Two stand in the file of the brawler (`skins`), the golden one is made for everybody. `dress()` gives the brawler in an outfit, only for drawing. Wins are counted on the device, so a locked outfit is only a rule of the menu
- `shared/maps/index.ts`: maps drawn with letters, `five.ts` for 5 against 5, `trios.ts` the biggest ones. `types.ts` explains the letters. An empty map in the setup of a room means another one every time. `drawn.ts`: maps that players draw in the game. The map maker and the room use the same rules (`paint`, `readDrawing`), so nobody can send a map that breaks a match. A drawn map travels inside the setup and the match (`drawn`), and is never used in public rooms
- `shared/modes/*.ts`: rules for winning. `group` in `types.ts` makes many small teams, like Duos and Trios, `size` makes bigger teams (5 against 5). `safe.ts` (break the other safe) and `hill.ts` (hold the circle) are 3 against 3. `training.ts` is the training ground: only on your own device, with the wooden `brawlers/_dummy.ts`, moved by `sim/dummies.ts`. It is not in `MODES`
- `shared/sim/`: one step of the game world (30 per second) and abilities. Bots: `bots.ts` decides, `tactics.ts` knows about fighting, `paths.ts` finds the way. A house that helpers come out of (`house`) goes on until somebody breaks it when it has no `count`; `most` is how many live at the same time. A wall that somebody builds (`wall`) is made of structures that block their tile while they stand; every player's screen blocks the same tiles. `machines.ts`: jump pads, teleporters and trains (where a train is depends only on the clock). `walk.ts`: one step of walking, also on ice, used by the server and by the player's own screen. Each mode says in `objective` where they should go
- `shared/room/`: rooms and matches, used by the server and in the browser. A room of friends stays open between matches, and everybody has to be ready (`play`). Friends who play together against others go to a public room as one team (`arena`) while their own room waits. `host.ts` is a room on the device of the player who made it, with friends on direct lines. That is only used when `SERVER` in `shared/config.ts` is empty; now it names the free server at Render, which every push updates
- `client/src/net/`: `peers.ts` finds other devices (WebRTC, PeerJS meeting point), `hosting.ts` runs a room for them, `link.ts` talks to a server or a host
- `shared/config.ts`: numbers for the whole game, the addresses of the website and the server, and the app download
- `server/`: HTTP files, `/ws`, `/health`
- `client/src/game/`: the match on screen. `Game.act()` reads your thumbs and sends your steps, `draw()` makes the picture. In every frame `act` comes first, so a shot leaves in the same picture in which the thumb let go: keep it that way. `clock.ts`: how far in the past others are shown, as little as the connection allows. `self.ts` predicts your own movement, `track.ts` smooths everybody else, `flights.ts` draws bullets: your own leave at once (`expect`), before the room answers, and those of enemies near you are shown where they will be when the room hears about your step. So what you dodge on the screen is dodged in the room (`tests/dodge.test.ts`). `client/src/buzz.ts`: vibration. `client/src/browser.ts` keeps phone browsers from zooming, scrolling and going dark
- `client/src/view/`: 3D models made from simple shapes, no model files. Looks are in `view/looks/`. `portraits.ts` takes the small pictures of the brawlers, one at a time while nothing else happens, and keeps them on the device until something in `client/src/view` changes (`VITE_LOOKS`). Nothing may wait for all of them. `showcase.ts`: the stage in the menus. `Stage.warm()` prepares everything a match may draw before it starts, so nothing hangs in the middle
- `client/src/lang/`: Hebrew. `t('Play again')` says a text in the chosen language, `he.ts` has the Hebrew for it
- `client/src/ui/`: menus. `party.ts` is a room of up to three friends on one stage, `lobby.ts` the list for more or for playing against each other. `versus.ts`: who plays against whom, while the arena gets ready behind it (`arrive` in `app.ts`); only then the room hears `ready`. `matches.ts`: the screen where you choose mode and map. `draw.ts`: the map maker (`client/src/drawings.ts` keeps the drawings on the device). `practice.ts`: changing brawlers on the training ground. `client/src/stats.ts` counts your matches on the device, for the statistics page. `client/src/phone.ts`: the line to the Android app (`MainActivity.java` has the other end)

The place where the room runs decides everything: the server, or the `Host` of whoever made the room. Never let a guest decide damage, positions or wins.

## Adding a friend as a brawler

1. Copy `shared/brawlers/_template.ts` to `<nickname>.ts`, fill it in, add it to `shared/brawlers/index.ts`.
2. Make the attack and super about the friend: their hobby, their joke, what they always carry. Use the existing kinds and effects first. Only add a new kind when nothing fits.
3. A `gadget` and a `secondGadget` from their life: something they always do, say or eat. Each needs a new `logo` that shows what it does: the name in `types.ts`, the drawing in `client/src/ui/logos.ts`. Two star powers that fit the friend (`stars`). Saved choices point at the first or the second one, so never change their order. The same goes for the two gadgets, and for the two outfits (`skins`), which keep the hair and the face.
4. Keep it fair. `docs/add-a-friend.md` has numbers that feel right.
5. A look that is missing (a hat, an item, something that flies)? Add the name in `types.ts`, the shape in `client/src/view/looks/`, and the name in `client/src/dev/looks.ts`. The type check complains until all of them know it.
6. Run `npm run check` and `npm run balance`. Then look at the result: `/gallery.html?id=<id>` with `npm run dev`, and one match against bots.
7. The repository is public. Use nicknames, and no full names, photos, schools or addresses.

An `id` never changes later: players' saved choices use it.

## Rules that are easy to break

- What you see is what hits. A shot is drawn exactly as wide as its `size` (`measure` in `client/src/view/flying.ts` finds out how big a model is), a body is a circle around the feet (`HIT_RADIUS`), and the aim on the ground is as wide and as long as the shot. Clouds, explosions and punches need a bit more than a touch (`EDGE`). Never make a hit bigger than the picture: change `size`, and both change.
- Raise `PROTOCOL_VERSION` in `shared/config.ts` when the messages in `shared/protocol.ts` change in a way old pages cannot read.
- Names can be Hebrew. Show them with `nameOf()` from `client/src/ui/dom.ts`, and check long names.
- Everything has to work with thumbs on a small sideways phone (844 × 390) and upright (390 × 800).
- New things on the screen need a look at the cost: no new lights, no shadows from small things, share geometry through `Batch`.
- Texts are short and simple. Every text goes through `t()`, and the type check fails while its Hebrew is missing. Brawlers, modes and maps have their Hebrew in their own files (`hebrew`).
- In Hebrew the menus run from right to left. In CSS say `start` and `end`, not `left` and `right`. The match itself is the same in both languages.

## Publishing

Every push to the default branch updates the website (GitHub Pages, `build.yml`; a person has to turn Pages on once in the settings), a server at Render if there is one (`render.yaml`), and the Android app (`build.yml`, Releases page). `VITE_PAGES=1 npm run build` makes the website that needs no server. `try-app.yml` plays the app on a simulated Android phone and `try-iphone.yml` plays the website on a simulated iPhone when something about them changes. `try-safari.yml` plays it in WebKit, the engine of the iPhone, and needs no Mac (Macs at GitHub are often all taken). `try-friends.yml` lets two browsers play together over the real meeting point. The logs of the phones hold small pictures (lines with `PICTURE`, base64).
