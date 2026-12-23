# ItzikStars

![ItzikStars](client/public/cover.jpg)

A fast arena game for you and your friends, in the browser and on Android. Two teams of three, or everybody against everybody. Make a room, send the link, play. Bots fill the empty places.

- **7 brawlers to start with**, and [your friends can be next](docs/add-a-friend.md)
- **4 game modes**: Star Grab, Football, Team Fight and Last One Standing
- **6 maps**, and [you can draw more](docs/draw-a-map.md)
- Works on iPhones, Android phones, tablets and computers, all in the same room
- In English and **Hebrew**. The button at the top of the start page changes it

## Put it online

This gives you a real website that your friends can open. It is free.

1. Press this button: [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Solosoosi/ItzikStars)
2. Sign in with your GitHub account and confirm.
3. Wait about five minutes. Render then shows your address, something like `https://itzikstars.onrender.com`. Open it and play!
4. Tell the Android app where your website is: open [`shared/config.ts`](shared/config.ts), press the pencil, and write your address between the quotes of `WEBSITE`. Or just tell Claude: *"Our website is https://…"*

Good to know:

- When nobody has played for 15 minutes, the free website falls asleep. The next player waits about a minute until it is awake. After that it is fast.
- Every change here updates the website by itself. Matches that are running stop then, so don't change things while your friends play.
- Render sometimes asks for a bank card to see that you are a real person, even for free websites. Ask a parent before you type one in.

## Get the Android app

**[Download ItzikStars.apk](https://github.com/Solosoosi/ItzikStars/releases/latest/download/ItzikStars.apk)** on your phone and open it. [What to press](docs/install-the-app.md)

You can play against bots right away. To play with friends, the game has to be online first, see above. New brawlers show up in the app by themselves, nobody has to install it again.

GitHub builds the app after every change. It is signed with a key that everybody can see in this project. That is fine for sharing it with friends. For the Play Store you would need your own secret key.

## Play on an iPhone

Open your website in Safari, press the share button, then **Add to Home Screen**. After that the game opens from its own icon and fills the whole screen. A real iPhone app would need a paid Apple developer account, so the website is the way to go.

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
| change how fast everybody walks or heals | [shared/config.ts](shared/config.ts) |
| change a Hebrew text | [client/src/lang/he.ts](client/src/lang/he.ts) |

## For people who write code

One language (TypeScript) and one set of rules for everything. The server decides what happens, and the same rules run in the browser for matches against bots.

| Folder | |
| --- | --- |
| `shared` | The game: brawlers, maps, modes, bots, rooms, messages |
| `server` | Small Node server: rooms over WebSockets, and the website itself |
| `client` | The website: 3D with three.js, menus, sounds, controls |
| `android` | The Android app. It carries the website and moves to the online one when that is newer |
| `tests` | `npm run check` runs all of them |
| `tools` | `try-app.ts` plays the Android app on a simulated phone, `try-iphone.ts` plays the website on a simulated iPhone |

`npm run build` makes the website, `npm start` runs it. There is a `Dockerfile` as well.
