# ItzikStars

![ItzikStars](client/public/cover.jpg)

A fast arena game for you and your friends, in the browser and on Android. Two teams of three or five, or everybody against everybody. Make a room, send the link, play. Bots fill the empty places.

- **26 brawlers**, all of them friends, and [yours can be next](docs/add-a-friend.md)
- **11 game modes**: Safe Breakers, King of the Hill, Star Grab, Football and Team Fight (the last three also 5 against 5), and Last One Standing alone, in duos or in trios
- A **training ground** with wooden dummies, to try every brawler before a match
- **2 gadgets for everybody**: the green button. They recharge by themselves, and the best ones take a bit longer. A teleport, a tractor, a snowman, a balloon twin, a guitar solo... Choose one of the two on the page of a brawler
- **2 star powers for everybody** and **8 blue add-ons**, like a shield that grows back. Choose them on the page of a brawler
- **3 outfits for everybody**, from a teddy bear to a pirate. Win with a brawler to unlock them (3, 8 and 20 wins)
- **51 maps**, some with ice, jump pads, teleporters or a train, and a **map maker** in the game: draw your own map with your finger and play it with your friends
- Works on iPhones, Android phones, tablets and computers, all in the same room
- In English and **Hebrew**. The button at the top of the start page changes it

## Put it online

The website lives on GitHub Pages. It is free, never sleeps and needs no other account. Turn it on once:

1. Open [**Settings → Pages**](https://github.com/Solosoosi/ItzikStars/settings/pages) of this project.
2. Under **Source** choose **GitHub Actions**.
3. Open [**Actions → Build**](https://github.com/Solosoosi/ItzikStars/actions/workflows/build.yml) and press **Run workflow**. A few minutes later the game is at **<https://solosoosi.github.io/ItzikStars/>**.

From then on every change here updates the website by itself.

### The game server

Rooms run on a small server at [Render](https://render.com): **<https://itzikstars.onrender.com>**. It is free, and every change here updates it by itself.

- Rooms stay open when somebody leaves, and it works on mobile internet and in strict networks, too.
- **Play** brings you together with whoever else is online. Bots fill the empty places.
- In a room, friends play **together** against others, or **against each other**. A match starts when everybody is ready, and afterwards all of you are back in the same room.
- When nobody has played for 15 minutes, the server falls asleep. The next player waits about a minute.
- The free plan has a limit for every month. It is enough for about a thousand matches with six friends.

Your own copy of the game needs its own server: [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Solosoosi/ItzikStars), then write its address between the quotes of `SERVER` in [`shared/config.ts`](shared/config.ts). Render sometimes asks for a bank card to see that you are a real person. Ask a parent before you type one in.

### Without a server

Leave `SERVER` empty and the game still works:

- Whoever makes a room runs it on their own phone or computer, and the friends connect straight to it. So that person has to keep the game open. When they leave, the room closes.
- To find each other, the devices use the free public meeting point of [PeerJS](https://peerjs.com). The match itself does not go through it.
- Devices that play together can see each other's internet address, like in most games without a server.
- Some networks let nobody in, often mobile internet and the Wi-Fi of schools. Then the game says so.

## Get the Android app

**[Download ItzikStars.apk](https://github.com/Solosoosi/ItzikStars/releases/latest/download/ItzikStars.apk)** on your phone and open it. [What to press](docs/install-the-app.md)

You can play against bots and with friends right away. Once the website is online, new brawlers show up in the app by themselves, and nobody has to install it again.

GitHub builds the app after every change. It is signed with a key that everybody can see in this project. That is fine for sharing it with friends. For the Play Store you would need your own secret key.

## Play on an iPhone

Open the website in Safari, press the share button, then **Add to Home Screen**. After that the game opens from its own icon and fills the whole screen. A real iPhone app would need a paid Apple developer account, so the website is the way to go.

## Play on your computer

You need [Node.js](https://nodejs.org) 24 or newer. Download this project (green **Code** button, **Download ZIP**), unpack it, open a terminal in the folder and type:

```
npm install
npm run dev
```

Then open <http://localhost:3000>. Friends on the same Wi-Fi can join with the other address that it shows. When you change a file, the game changes right away.

## Make it your own

| I want to... | |
| --- | --- |
| add a friend | [docs/add-a-friend.md](docs/add-a-friend.md) |
| draw a map | [docs/draw-a-map.md](docs/draw-a-map.md) |
| change how long a match takes or how it is won | [shared/modes](shared/modes) |
| change a blue add-on | [shared/gears.ts](shared/gears.ts) |
| see who is too strong or too weak | `npm run balance` works out who wins against whom |
| change how fast everybody walks or heals | [shared/config.ts](shared/config.ts) |
| change a Hebrew text | [client/src/lang/he.ts](client/src/lang/he.ts) |

## For people who write code

One language (TypeScript) and one set of rules for everything. Wherever a room runs (on a server, or in the browser of the player who made it), that place decides what happens.

| Folder | |
| --- | --- |
| `shared` | The game: brawlers, maps, modes, bots, rooms, messages |
| `server` | Small Node server for those who want one: rooms over WebSockets, and the website itself |
| `client` | The website: 3D with three.js, menus, sounds, controls |
| `android` | The Android app. It carries the website and moves to the online one when that is newer |
| `tests` | `npm run check` runs all of them |
| `tools` | `balance.ts` works out who is too strong or too weak, `try-app.ts` plays the Android app on a simulated phone, `try-iphone.ts` plays the website on a simulated iPhone, `try-safari.mjs` plays it in the engine of the iPhone without a Mac, `try-friends.mjs` plays with two browsers over the real internet |

`npm run build` makes the website, `npm start` runs it. There is a `Dockerfile` as well.
