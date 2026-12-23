# Draw a map

## In the game

Open **Choose a match** and tap **Draw a map**, or the pencil next to a map that you want to change. Pick something, paint with one finger, and use two fingers to move and zoom. The game copies your part to the other side, so it is fair. Starting places and safes have to stay on the map, but you can pull them somewhere else.

**Try** starts a match against bots and brings you back. **Done** makes it the map of your room, and your friends can keep a copy. Drawn maps live on your device. They are for you, your friends and bots, not for matches against strangers.

## For everybody

Is a map so good that it should come with the game? Then it goes into the code. There, a map is a drawing made of letters, in [`shared/maps/index.ts`](../shared/maps/index.ts) (the big ones for 5 against 5 are in `five.ts`, the biggest ones for trios in `trios.ts`). Copy one that you like, give it a new `id` and `name`, and change the letters.

```ts
{
  id: 'star-square',
  name: 'Star Square',
  hebrew: 'כיכר הכוכבים',             // the name in Hebrew. You can leave it out
  theme: 'desert',                    // or 'park', 'night', 'snow', 'beach', 'mall'
  modes: ['starGrab', 'knockout'],    // where it can be played
  mirror: 'turn',
  rows: [
    '.....................',
    '......2.2.2.2.2......',
    '.....................',
    '...##....===....##...',
    ...
  ],
}
```

| Letter | What it is |
| --- | --- |
| `.` | floor |
| `#` | stone wall. Some supers break it |
| `=` | wooden crate, a wall that looks different |
| `X` | wall that never breaks |
| `*` | bush to hide in |
| `~` | water. Nobody can walk on it, but shots fly over it |
| `1` `2` | here the blue and the red team start. At least 3 for each team, 5 on maps for 5 against 5 |
| `P` | here somebody starts in Last One Standing. At least 8, and 12 for trios |
| `S` | the star fountain, for Star Grab |
| `B` | the football, for Football |
| `G` | the goal of the red team, for Football |
| `K` | the safe of the red team, for Safe Breakers |
| `O` | box with a power-up, for Last One Standing |
| `_` | ice. It takes a moment to get going, and you slide on when you let go |
| `^` `v` `<` `>` | jump pad. It throws you 5 and a half tiles that way, over walls |
| `T` `U` `W` | teleporter. It brings you to the farthest one with the same letter, so draw them in pairs (or let the mirror make the other one) |
| `-` | rails for a train. A whole row of them, from one side to the other |
| `|` | rails that go down. A whole column of them |

You only draw a part. The game makes the rest, so that both sides are fair:

- `mirror: 'turn'`: draw the upper half and the middle row. The lower half is the same, turned around. The last row must look the same from both ends.
- `mirror: 'quarter'`: draw the upper left quarter. The game copies it to all four corners.
- `mirror: 'none'`: draw everything yourself.

Jump pads turn around with the rest. A train comes every 17 seconds, with red lights and a whistle before it. In the upper half it drives right, in the lower half left, and in the middle it takes turns, so it is fair.

The modes are called `safe` (Safe Breakers), `hill` (King of the Hill: keep the middle free, the circle is 6 tiles wide), `starGrab`, `football` and `knockout` (Team Fight), the last three with a 5 at the end for 5 against 5 (`starGrab5`), and `showdown` (Last One Standing), `duos` and `trios` (the same in small teams). Good sizes: 21 letters wide for teams of three, 27 for teams of five, 40 for `showdown` and `duos`, 54 for `trios`.

GitHub checks every map, too: all rows are equally long, everybody can walk everywhere, and nobody starts inside a wall.

With the game on your computer, `http://localhost:3000/maps.html?id=star-square&whole` shows the whole map.
