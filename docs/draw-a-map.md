# Draw a map

A map is a drawing made of letters, in [`shared/maps/index.ts`](../shared/maps/index.ts). Copy one that you like, give it a new `id` and `name`, and change the letters.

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
| `1` `2` | here the blue and the red team start. At least 3 for each team |
| `P` | here somebody starts in Last One Standing. At least 8 |
| `S` | the star fountain, for Star Grab |
| `B` | the football, for Football |
| `G` | the goal of the red team, for Football |
| `O` | box with a power-up, for Last One Standing |

You only draw a part. The game makes the rest, so that both sides are fair:

- `mirror: 'turn'`: draw the upper half and the middle row. The lower half is the same, turned around. The last row must look the same from both ends.
- `mirror: 'quarter'`: draw the upper left quarter. The game copies it to all four corners.
- `mirror: 'none'`: draw everything yourself.

The modes are called `starGrab`, `football`, `knockout` (Team Fight), `showdown` (Last One Standing), `duos` and `trios` (the same in small teams, on the same maps).

GitHub checks every map, too: all rows are equally long, everybody can walk everywhere, and nobody starts inside a wall.

With the game on your computer, `http://localhost:3000/maps.html?id=star-square&whole` shows the whole map.
