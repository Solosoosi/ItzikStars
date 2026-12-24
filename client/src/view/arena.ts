// Draws the map: ground, walls, bushes and water. Things that repeat are drawn as
// one batch, so even the big map stays cheap for a phone.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { GameMap } from '../../../shared/maps/types.ts';
import { createRandom } from '../../../shared/math.ts';
import { Grid, Tile } from '../../../shared/sim/grid.ts';
import { leafMaterial, outlineMaterial, type Part, toon } from './materials.ts';
import { ball, block, darker, FAR, lighter, mix, Sculpture, smooth, sweep, tube, withDetail } from './sculpt.ts';
import { TEAM_COLORS, type Theme, THEMES } from './themes.ts';

/** Pixels per tile in the painted ground. */
const PIXELS = 80;
/** Painted ground outside the walls, in tiles. */
const MARGIN = 14;
/** Tiles around you where a bush turns see-through. */
const SEE_THROUGH = 2.1;
/** The map is cut into strips this many tiles tall. Strips that are off the screen cost nothing. */
const STRIP = 7;
/** Maps wider than this are never on the screen from left to right. Then a strip has pieces this long. */
const WIDE = 30;
const PIECE = 14;

interface Batch {
  mesh: InstancedMesh;
  /** Which copy belongs to which tile. */
  tiles: number[];
}

/** The bushes of one strip. */
interface Bushes {
  tiles: number[];
  fade: InstancedBufferAttribute;
  /** Only shown while one of these bushes is see-through. */
  clear: InstancedMesh[];
}

export class Arena {
  readonly root = new Group();
  readonly grid: Grid;
  private readonly map: GameMap;
  private readonly myTeam: number;
  private readonly theme: Theme;
  private readonly batches: Batch[] = [];
  /** Rocks and trees outside, which never change. */
  private readonly border: InstancedMesh[] = [];
  private readonly bushes: Bushes[] = [];
  private readonly wind = { value: 0 };
  private readonly water: ShaderMaterial | null = null;
  private readonly storm: ShaderMaterial;
  private readonly stormMesh: Mesh;
  /** Clean floor over the painted shade of what is gone. */
  private readonly patches: InstancedMesh;
  private readonly trash: { dispose(): void }[] = [];

  /** `myTeam` decides which goal is blue (yours) and which is red. */
  constructor(map: GameMap, broken: number[], myTeam = 0) {
    this.map = map;
    this.myTeam = myTeam;
    this.theme = THEMES[map.theme];
    this.grid = new Grid(map.width, map.height, map.tiles);
    for (const tile of broken) this.grid.set(tile, Tile.Floor);

    this.addGround();
    const random = createRandom(map.width * 31 + map.id.length);
    withDetail(FAR, () => {
      this.addBlocks(Tile.Wall, stone(this.theme.wall), random);
      this.addBlocks(Tile.Crate, woodenCrate(this.theme.crate), random);
      this.addBlocks(Tile.Solid, pillar(this.theme.solid), random);
      this.addBorder(random);
      this.addRails();
      this.addGoals();
      this.addBushes(random);
    });

    if (map.tiles.includes(Tile.Water)) this.water = this.addWater();
    [this.storm, this.stormMesh] = this.addStorm();
    this.patches = this.addPatches();
  }

  private tilesOf(kind: number): number[] {
    return [...this.grid.tiles].flatMap((tile, i) => (tile === kind ? [i] : []));
  }

  private placeAt(tile: number, turn: number, size: number, tall = size): Matrix4 {
    const x = (tile % this.map.width) + 0.5;
    const z = Math.floor(tile / this.map.width) + 0.5;
    return new Matrix4().compose(
      new Vector3(x, 0, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn),
      new Vector3(size, tall, size),
    );
  }

  // ------------------------------------------------------------------ ground

  private addGround(): void {
    const { width, height } = this.map;
    const fullWidth = width + MARGIN * 2;
    const fullHeight = height + MARGIN * 2;
    const canvas = document.createElement('canvas');
    // Big maps get a slightly rougher picture, so old phones can hold it.
    const scale = Math.min(PIXELS, Math.floor(2560 / Math.max(width, height)));
    canvas.width = width * scale;
    canvas.height = height * scale;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.scale(scale, scale);
    this.paint(pen);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    const material = new MeshLambertMaterial({ map: texture });
    const ground = new Mesh(new PlaneGeometry(width, height), material);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(width / 2, 0, height / 2);
    ground.receiveShadow = true;

    const outsideMaterial = new MeshLambertMaterial({ color: this.theme.outside });
    const outside = new Mesh(new PlaneGeometry(fullWidth, fullHeight), outsideMaterial);
    outside.rotation.x = -Math.PI / 2;
    outside.position.set(width / 2, -0.03, height / 2);
    outside.receiveShadow = true;
    this.root.add(ground, outside);
    this.trash.push(texture, material, ground.geometry, outsideMaterial, outside.geometry);
  }

  private addPatches(): InstancedMesh {
    const breakable = this.grid.tiles.filter((tile) => tile !== Tile.Floor && tile !== Tile.Water && tile !== Tile.Solid && tile !== Tile.Ice).length;
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new InstancedMesh(geometry, material, Math.max(1, breakable));
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.trash.push(geometry, material, mesh);
    return mesh;
  }

  private paint(pen: CanvasRenderingContext2D): void {
    const { width, height } = this.map;
    const { theme, grid } = this;
    const random = createRandom(7);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        pen.fillStyle = theme.ground[(x + y) % 2];
        pen.fillRect(x, y, 1.02, 1.02);
      }
    }
    // Big soft patches of light and shade, then pebbles and tufts, so the floor does not look like
    // a chess board.
    for (let i = 0; i < (width * height) / 9; i++) {
      const [x, y, size] = [random() * width, random() * height, 1 + random() * 2.2];
      const patch = pen.createRadialGradient(x, y, 0, x, y, size);
      const tint = i % 2 ? '255,255,255' : '70,30,60';
      patch.addColorStop(0, `rgba(${tint},0.055)`);
      patch.addColorStop(1, `rgba(${tint},0)`);
      pen.fillStyle = patch;
      pen.fillRect(x - size, y - size, size * 2, size * 2);
    }
    for (let i = 0; i < width * height * 0.32; i++) {
      const [x, y] = [random() * width, random() * height];
      const tint = theme.speckle[Math.floor(random() ** 1.6 * theme.speckle.length)];
      if (i % 3) {
        const size = 0.035 + random() * 0.05;
        const turn = random() * 3;
        pen.fillStyle = 'rgba(60,30,50,0.16)';
        pen.beginPath();
        pen.ellipse(x + 0.012, y + 0.022, size * 1.5, size, turn, 0, Math.PI * 2);
        pen.fill();
        pen.fillStyle = tint;
        pen.beginPath();
        pen.ellipse(x, y, size * 1.5, size, turn, 0, Math.PI * 2);
        pen.fill();
      } else {
        // Three blades of grass.
        pen.strokeStyle = tint;
        pen.lineWidth = 0.034;
        pen.lineCap = 'round';
        pen.beginPath();
        for (const lean of [-0.07, 0, 0.07]) {
          pen.moveTo(x + lean * 0.4, y);
          pen.quadraticCurveTo(x + lean * 0.5, y - 0.07, x + lean * 1.3, y - 0.12 + Math.abs(lean) * 0.5);
        }
        pen.stroke();
      }
    }

    this.paintIce(pen);
    this.paintRails(pen);
    this.paintGoals(pen);
    this.paintCenter(pen);

    // Water first gets a sandy edge, then its color, then a shadow from the shore above.
    const water = this.tilesOf(Tile.Water).map((i) => [i % width, Math.floor(i / width)]);
    const rounded = (grow: number) => {
      pen.beginPath();
      for (const [x, y] of water) {
        const same = (dx: number, dy: number) => grid.tile(x + dx, y + dy) === Tile.Water;
        const left = same(-1, 0) ? 0.02 : -grow;
        const right = same(1, 0) ? 0.02 : -grow;
        const up = same(0, -1) ? 0.02 : -grow;
        const down = same(0, 1) ? 0.02 : -grow;
        const r = 0.28;
        const corner = (a: boolean, b: boolean) => (a || b ? 0 : r);
        pen.roundRect(x - (left > 0 ? 0.02 : -grow), y - (up > 0 ? 0.02 : -grow), 1 - (left > 0 ? -0.02 : grow) - (right > 0 ? -0.02 : grow), 1 - (up > 0 ? -0.02 : grow) - (down > 0 ? -0.02 : grow), [
          corner(same(-1, 0), same(0, -1)),
          corner(same(1, 0), same(0, -1)),
          corner(same(1, 0), same(0, 1)),
          corner(same(-1, 0), same(0, 1)),
        ]);
      }
      pen.fill();
    };
    pen.fillStyle = `#${darker(theme.ground[1], 0.22).getHexString()}`;
    rounded(0.02);
    pen.fillStyle = `#${mix(theme.water.light, '#ffffff', 0.45).getHexString()}`;
    rounded(0.09);
    pen.fillStyle = theme.water.deep;
    rounded(0.15);

    // Soft dark corners where walls and bushes meet the floor.
    pen.save();
    pen.shadowColor = 'rgba(40, 20, 50, 0.55)';
    pen.shadowBlur = 14;
    pen.fillStyle = 'rgba(40, 20, 50, 0.4)';
    for (let i = 0; i < grid.tiles.length; i++) {
      const tile = grid.tiles[i];
      if (tile === Tile.Floor || tile === Tile.Water || tile === Tile.Ice) continue;
      if (tile !== Tile.Bush) pen.fillRect((i % width) + 0.03, Math.floor(i / width) + 0.07, 0.94, 0.94);
    }
    pen.restore();
    // You can see the floor through a bush, so there it is only a soft round spot.
    for (const tile of this.tilesOf(Tile.Bush)) {
      const [x, y] = [(tile % width) + 0.5, Math.floor(tile / width) + 0.52];
      const shade = pen.createRadialGradient(x, y, 0, x, y, 0.62);
      shade.addColorStop(0, 'rgba(40, 20, 50, 0.34)');
      shade.addColorStop(0.55, 'rgba(40, 20, 50, 0.24)');
      shade.addColorStop(1, 'rgba(40, 20, 50, 0)');
      pen.fillStyle = shade;
      pen.fillRect(x - 0.62, y - 0.62, 1.24, 1.24);
    }
  }

  /** Slippery, so it shines, and skates have left a few scratches. */
  private paintIce(pen: CanvasRenderingContext2D): void {
    const { width } = this.map;
    const tiles = this.tilesOf(Tile.Ice);
    if (!tiles.length) return;
    const random = createRandom(11);
    /** Rounded where the ice ends. */
    const shape = (grow: number) => {
      pen.beginPath();
      for (const tile of tiles) {
        const [x, y] = [tile % width, Math.floor(tile / width)];
        const same = (dx: number, dy: number) => this.grid.tile(x + dx, y + dy) === Tile.Ice;
        const [left, right, up, down] = [same(-1, 0), same(1, 0), same(0, -1), same(0, 1)].map((on) => (on ? 0.02 : -grow));
        const corner = (a: number, b: number) => (a > 0 || b > 0 ? 0 : 0.34);
        pen.roundRect(x - left, y - up, 1 + left + right, 1 + up + down, [corner(left, up), corner(right, up), corner(right, down), corner(left, down)]);
      }
    };
    pen.save();
    pen.fillStyle = '#ffffff';
    shape(0.02);
    pen.fill();
    shape(0.09);
    pen.fillStyle = '#a9dcf5';
    pen.fill();
    pen.clip();
    for (const tile of tiles) {
      const [x, y] = [tile % width, Math.floor(tile / width)];
      if ((x + y) % 2) {
        pen.fillStyle = 'rgba(255,255,255,0.12)';
        pen.fillRect(x, y, 1, 1);
      }
      if (random() < 0.5) {
        // Bright stripes, all in the same direction.
        const [sx, sy, long] = [x + random(), y + random(), 0.35 + random() * 0.6];
        pen.strokeStyle = `rgba(255,255,255,${0.35 + random() * 0.4})`;
        pen.lineWidth = 0.04 + random() * 0.09;
        pen.lineCap = 'round';
        pen.beginPath();
        pen.moveTo(sx, sy);
        pen.lineTo(sx + long, sy - long);
        pen.stroke();
      }
      if (random() < 0.16) {
        pen.strokeStyle = 'rgba(70,140,190,0.4)';
        pen.lineWidth = 0.025;
        pen.beginPath();
        pen.arc(x + random(), y + random(), 0.5 + random() * 0.8, random() * 6, random() * 6 + 1);
        pen.stroke();
      }
    }
    pen.restore();
  }

  private paintRails(pen: CanvasRenderingContext2D): void {
    for (const { across, at } of this.map.rails) {
      const long = across ? this.map.width : this.map.height;
      const bar = (along: number, side: number, length: number, wide: number, color: string) => {
        pen.fillStyle = color;
        if (across) pen.fillRect(along, at + side, length, wide);
        else pen.fillRect(at + side, along, wide, length);
      };
      // Gravel, with yellow lines: stay behind them.
      bar(0, -0.6, long, 1.2, 'rgba(70, 50, 70, 0.34)');
      for (let i = 0; i < long; i += 0.5) for (const side of [-0.72, 0.66]) bar(i + 0.06, side, 0.38, 0.07, '#ffd23f');
      for (let i = 0; i < long; i += 0.5) {
        bar(i + 0.13, -0.5, 0.26, 1.04, 'rgba(40, 20, 40, 0.3)');
        bar(i + 0.12, -0.52, 0.24, 1.04, '#8a5a3a');
      }
      for (const side of [-0.38, 0.28]) {
        bar(0, side + 0.03, long, 0.1, 'rgba(40, 20, 40, 0.4)');
        bar(0, side, long, 0.1, '#c9cedb');
        bar(0, side, long, 0.035, '#ffffff');
      }
    }
  }

  /** Is this place outside of the map where rails go on? `free`: how much room on both sides. */
  private onRails(x: number, y: number, free: number): boolean {
    return this.map.rails.some(({ across, at }) => Math.abs((across ? y : x) - at) < free);
  }

  /** The rails go on outside of the walls, to where nobody can see. */
  private addRails(): void {
    const { width, height, rails } = this.map;
    if (!rails.length) return;
    const model = new Sculpture();
    for (let i = 0; i < MARGIN * 2; i++) model.add(0, block(0.24, 0.05, 1.04, 0.01), '#8a5a3a', { at: [i * 0.5 + 0.25, 0.0, 0] });
    for (const side of [-0.33, 0.33]) model.add(0, block(MARGIN, 0.06, 0.1, 0.01), '#c9cedb', { at: [MARGIN / 2, 0.035, side], shine: 0.5 });
    const geometry = model.build();
    const material = toon();
    for (const { across, at } of rails) {
      const ends: [number, number, number][] = across ? [[width, at, 0], [0, at, Math.PI]] : [[at, 0, Math.PI / 2], [at, height, -Math.PI / 2]];
      for (const [x, y, turn] of ends) {
        const mesh = new Mesh(geometry, material);
        mesh.position.set(x, 0, y);
        mesh.rotation.y = turn;
        this.root.add(mesh);
      }
    }
    this.trash.push(geometry, material);
  }

  private paintGoals(pen: CanvasRenderingContext2D): void {
    this.map.goals.forEach((tiles, team) => {
      if (!tiles.length) return;
      const xs = tiles.map((t) => t.x);
      const left = Math.min(...xs) - 0.5;
      const right = Math.max(...xs) + 0.5;
      const top = Math.min(...tiles.map((t) => t.y)) - 0.5;
      pen.fillStyle = team === this.myTeam ? TEAM_COLORS.mine : TEAM_COLORS.theirs;
      pen.globalAlpha = 0.55;
      pen.fillRect(left, top, right - left, 1);
      pen.globalAlpha = 0.35;
      pen.fillStyle = '#ffffff';
      for (let x = left; x < right; x += 0.5) {
        for (let y = top; y < top + 1; y += 0.5) if ((x * 2 + y * 2) % 2 === 0) pen.fillRect(x, y, 0.5, 0.5);
      }
      pen.globalAlpha = 1;
      // The penalty area.
      pen.strokeStyle = 'rgba(255,255,255,0.75)';
      pen.lineWidth = 0.11;
      const line = team === 0 ? top : top + 1;
      const reach = team === 0 ? -3.4 : 3.4;
      pen.strokeRect(left - 1.5, Math.min(line, line + reach), right - left + 3, Math.abs(reach));
    });
  }

  private paintCenter(pen: CanvasRenderingContext2D): void {
    const { center, goals, width, modes } = this.map;
    pen.lineWidth = 0.11;
    if (goals[0].length) {
      pen.strokeStyle = 'rgba(255,255,255,0.75)';
      pen.beginPath();
      pen.arc(center.x, center.y, 2.6, 0, Math.PI * 2);
      pen.moveTo(0, center.y);
      pen.lineTo(width, center.y);
      pen.stroke();
      return;
    }
    if (!modes.some((mode) => mode === 'starGrab' || mode === 'starGrab5')) return;
    // The star fountain.
    const petals = (radius: number, inner: number, color: string) => {
      pen.fillStyle = color;
      pen.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const reach = i % 2 ? inner : radius;
        pen.lineTo(center.x + Math.cos(angle) * reach, center.y + Math.sin(angle) * reach);
      }
      pen.closePath();
      pen.fill();
    };
    pen.fillStyle = 'rgba(60, 30, 80, 0.28)';
    pen.beginPath();
    pen.arc(center.x, center.y, 0.98, 0, Math.PI * 2);
    pen.fill();
    petals(0.9, 0.42, '#ffffff');
    petals(0.72, 0.34, '#ffc93c');
  }

  // ------------------------------------------------------------------- walls

  /** One mesh for every strip of the map, so the phone can skip what is not on the screen. On wide maps strips have pieces. */
  private addCopies(geometry: BufferGeometry, material: Material, places: Matrix4[]): { mesh: InstancedMesh; picked: number[] }[] {
    const strips = new Map<number, number[]>();
    places.forEach((place, i) => {
      const piece = this.map.width > WIDE ? Math.floor(place.elements[12] / PIECE) : 0;
      const strip = Math.floor(place.elements[14] / STRIP) * 100 + piece;
      strips.set(strip, [...(strips.get(strip) ?? []), i]);
    });
    return [...strips.values()].map((picked) => {
      const mesh = new InstancedMesh(geometry, material, picked.length);
      picked.forEach((i, n) => mesh.setMatrixAt(n, places[i]));
      mesh.computeBoundingSphere();
      this.root.add(mesh);
      return { mesh, picked };
    });
  }

  private addBlocks(kind: number, geometry: BufferGeometry, random: () => number): void {
    const tiles = this.tilesOf(kind);
    if (!tiles.length) {
      geometry.dispose();
      return;
    }
    const material = toon();
    const line = outlineMaterial(0.016);
    const places = tiles.map((tile) => this.placeAt(tile, Math.floor(random() * 4) * (Math.PI / 2), 1, 0.94 + random() * 0.12));
    for (const look of [material, line]) {
      for (const { mesh, picked } of this.addCopies(geometry, look, places)) {
        mesh.castShadow = mesh.receiveShadow = look === material;
        this.batches.push({ mesh, tiles: picked.map((i) => tiles[i]) });
      }
    }
    this.trash.push(geometry, material, line);
  }

  private addBushes(random: () => number): void {
    const tiles = this.tilesOf(Tile.Bush);
    if (!tiles.length) return;
    const places = tiles.map((tile) => {
      const size = 0.97 + random() * 0.14;
      return this.placeAt(tile, Math.floor(random() * 4) * (Math.PI / 2) + random() * 0.5, size, 0.9 + random() * 0.24);
    });
    const leaves = bush(this.theme.bush);
    // Solid bushes first. The see-through ones come last: first only their depth, so no insides
    // show, then the leaves.
    (['solid', 'depth', 'clear'] satisfies Part[]).forEach((part, order) => {
      const material = leafMaterial(part, this.wind);
      this.trash.push(material);
      this.addCopies(leaves, material, places).forEach(({ mesh, picked }, strip) => {
        if (part === 'solid') {
          const fade = new InstancedBufferAttribute(new Float32Array(picked.length).fill(1), 1);
          fade.setUsage(DynamicDrawUsage);
          this.bushes.push({ tiles: picked.map((i) => tiles[i]), fade, clear: [] });
        }
        const bushes = this.bushes[strip];
        // The same leaves for all, but every strip has its own list of see-through bushes.
        const own = new BufferGeometry().setIndex(leaves.getIndex());
        for (const [name, values] of Object.entries(leaves.attributes)) own.setAttribute(name, values);
        own.setAttribute('aFade', bushes.fade);
        mesh.geometry = own;
        mesh.castShadow = part === 'solid';
        mesh.receiveShadow = part !== 'depth';
        if (order) {
          mesh.renderOrder = order;
          mesh.visible = false;
          bushes.clear.push(mesh);
        }
        this.trash.push(own);
        this.batches.push({ mesh, tiles: bushes.tiles });
      });
    });
    this.trash.push(leaves);
  }

  /** Rocks and trees around the arena, so it does not end in nothing. */
  private addBorder(random: () => number): void {
    const { width, height } = this.map;
    const { theme } = this;
    const rock = new Sculpture()
      .add(0, block(1.1, 1.0, 1.1, 0.22), theme.solid.side, { at: [0, 0.34, 0], shade: 0.32 })
      .add(0, block(0.92, 0.16, 0.92, 0.08), theme.solid.top, { at: [0, 0.82, 0] })
      .build();
    const spots: [number, number][] = [];
    for (let x = -1; x <= width; x++) spots.push([x, -1], [x, height]);
    for (let y = 0; y < height; y++) spots.push([-1, y], [width, y]);
    const { rails } = this.map;
    const gap = ([x, y]: [number, number]) => rails.some(({ across, at }) => (across ? (x < 0 || x === width) && Math.abs(y + 0.5 - at) < 0.6 : (y < 0 || y === height) && Math.abs(x + 0.5 - at) < 0.6));
    const material = toon();
    const rocks = spots.filter((spot) => !gap(spot)).map(([x, y]) =>
      new Matrix4().compose(
        new Vector3(x + 0.5, 0, y + 0.5),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (random() - 0.5) * 0.25),
        new Vector3(1, 0.9 + random() * 0.3, 1),
      ),
    );

    const tree = new Sculpture()
      .add(0, tube(0.13, 0.2, 0.9), '#7a4a30', { at: [0, 0.4, 0] })
      .add(0, ball(0.85), theme.bush[0], { at: [0, 1.35, 0], size: [1, 0.9, 1], shade: 0.4 })
      .add(0, ball(0.66), theme.bush[1], { at: [0.16, 1.8, 0.1], size: [1, 0.85, 1], shade: 0.3 })
      .add(0, ball(0.42), theme.bush[2], { at: [0.05, 2.2, 0.12], shade: 0.2 })
      .build();
    const places: [number, number][] = [];
    while (places.length < (width + height) * 1.3) {
      const x = -MARGIN + random() * (width + MARGIN * 2);
      const y = -MARGIN + random() * (height + MARGIN * 2);
      if (x > -2.6 && x < width + 2.6 && y > -2.6 && y < height + 2.6) continue;
      if (this.onRails(x, y, 1.8)) continue;
      places.push([x, y]);
    }
    const trees = places.map(([x, y]) => {
      const size = 0.8 + random() * 0.8;
      return new Matrix4().compose(
        new Vector3(x, 0, y),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random() * 6),
        new Vector3(size, size * (0.85 + random() * 0.3), size),
      );
    });
    for (const { mesh } of [...this.addCopies(rock, material, rocks), ...this.addCopies(tree, material, trees)]) {
      mesh.castShadow = mesh.receiveShadow = true;
      this.border.push(mesh);
    }
    this.trash.push(rock, tree, material);
  }

  private addGoals(): void {
    const net = netTexture();
    const netMaterial = new MeshLambertMaterial({ map: net, transparent: true, side: DoubleSide, depthWrite: false });
    const postMaterial = toon();
    const line = outlineMaterial(0.022);
    this.trash.push(net, netMaterial, postMaterial, line);
    this.map.goals.forEach((tiles, team) => {
      if (!tiles.length) return;
      const xs = tiles.map((t) => t.x);
      const left = Math.min(...xs) - 0.5;
      const right = Math.max(...xs) + 0.5;
      const wide = right - left;
      const middle = (left + right) / 2;
      // The mouth faces the middle of the pitch.
      const inward = tiles[0].y < this.map.height / 2 ? 1 : -1;
      const front = tiles[0].y + inward * 0.5;
      const color = team === this.myTeam ? TEAM_COLORS.mine : TEAM_COLORS.theirs;
      const tall = 1.25;
      const frame = new Sculpture()
        .add(0, tube(0.09, 0.09, tall), '#ffffff', { at: [left, tall / 2, front] })
        .add(0, tube(0.09, 0.09, tall), '#ffffff', { at: [right, tall / 2, front] })
        .add(0, tube(0.09, 0.09, wide), color, { at: [middle, tall, front], turn: [0, 0, 90] })
        .add(0, ball(0.13), color, { at: [left, tall, front] })
        .add(0, ball(0.13), color, { at: [right, tall, front] })
        .build();
      const posts = new Mesh(frame, postMaterial);
      posts.castShadow = true;
      const back = new PlaneGeometry(wide, 1.55);
      const net = new Mesh(back, netMaterial);
      // Two meshes per tile, however wide the goal is.
      const uv = back.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide * 2, uv.getY(i) * 3);
      net.position.set(middle, tall / 2, front - inward * 0.5);
      net.rotation.x = inward * 0.65;
      this.root.add(posts, new Mesh(frame, line), net);
      this.trash.push(frame, back);
    });
  }

  // ------------------------------------------------------------------- water

  private addWater(): ShaderMaterial {
    const { width } = this.map;
    const corners: number[] = [];
    for (const i of this.tilesOf(Tile.Water)) {
      const x = i % width;
      const z = Math.floor(i / width);
      const e = (dx: number, dz: number) => (this.grid.tile(x + dx, z + dz) === Tile.Water ? 0 : 0.17);
      const [l, r, u, d] = [x + e(-1, 0), x + 1 - e(1, 0), z + e(0, -1), z + 1 - e(0, 1)];
      corners.push(l, 0.012, u, l, 0.012, d, r, 0.012, d, l, 0.012, u, r, 0.012, d, r, 0.012, u);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new Color(this.theme.water.light) } },
      vertexShader: /* glsl */ `
        varying vec2 vPlace;
        void main() {
          vPlace = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vPlace;
        void main() {
          vec2 p = vPlace * 2.6;
          float a = sin(p.x + uTime * 0.9 + sin(p.y * 1.3 + uTime * 0.6)) + sin(p.y * 1.2 - uTime * 0.7 + sin(p.x * 0.9 - uTime * 0.4));
          float line = smoothstep(0.16, 0.05, abs(a - 0.35));
          gl_FragColor = vec4(uColor, line * 0.42);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new Mesh(geometry, material);
    this.root.add(mesh);
    this.trash.push(geometry, material);
    return material;
  }

  // ------------------------------------------------------------------- storm

  /** The gas that closes in during the last-one-standing mode. */
  private addStorm(): [ShaderMaterial, Mesh] {
    const { width, height } = this.map;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uSafe: { value: [0, 0, width, height] } },
      vertexShader: /* glsl */ `
        varying vec2 vPlace;
        void main() {
          vec4 place = modelMatrix * vec4(position, 1.0);
          vPlace = place.xz;
          gl_Position = projectionMatrix * viewMatrix * place;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uSafe[4];
        varying vec2 vPlace;
        void main() {
          float into = max(max(uSafe[0] - vPlace.x, vPlace.x - uSafe[2]), max(uSafe[1] - vPlace.y, vPlace.y - uSafe[3]));
          float puff = sin(vPlace.x * 1.7 + uTime) * sin(vPlace.y * 1.9 - uTime * 0.8) * 0.22;
          into += puff;
          if (into < 0.0) discard;
          float edge = smoothstep(0.28, 0.0, into);
          float swirl = 0.5 + 0.5 * sin(vPlace.x * 2.3 + sin(vPlace.y * 1.6 + uTime * 0.7) * 1.6 - uTime);
          vec3 color = mix(vec3(0.09, 0.015, 0.3), vec3(0.22, 0.05, 0.62), swirl);
          color = mix(color, vec3(0.85, 0.45, 1.0), edge);
          gl_FragColor = vec4(color, 0.6 + edge * 0.3);
          #include <colorspace_fragment>
        }`,
    });
    const geometry = new PlaneGeometry(width, height);
    const mesh = new Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(width / 2, 0.75, height / 2);
    mesh.renderOrder = 5;
    mesh.visible = false;
    this.root.add(mesh);
    this.trash.push(geometry, material);
    return [material, mesh];
  }

  setSafeZone(safe: [number, number, number, number] | undefined): void {
    this.stormMesh.visible = safe !== undefined;
    if (safe) this.storm.uniforms.uSafe.value = safe;
  }

  // ------------------------------------------------------------ while playing

  /** Removes a wall, crate or bush. Returns what it was. */
  breakTile(index: number): number {
    const kind = this.grid.tiles[index];
    this.grid.set(index, Tile.Floor);
    for (const { mesh, tiles } of this.batches) {
      const i = tiles.indexOf(index);
      if (i < 0) continue;
      mesh.setMatrixAt(i, new Matrix4().makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (kind !== Tile.Floor && this.patches.count < this.patches.instanceMatrix.count) {
      const [x, y] = [index % this.map.width, Math.floor(index / this.map.width)];
      const n = this.patches.count++;
      this.patches.setMatrixAt(n, new Matrix4().makeTranslation(x + 0.5, 0.004, y + 0.5));
      this.patches.setColorAt(n, new Color(this.theme.ground[(x + y) % 2]));
      this.patches.instanceMatrix.needsUpdate = true;
      if (this.patches.instanceColor) this.patches.instanceColor.needsUpdate = true;
    }
    return kind;
  }

  /** A block of a wall blocks its tile for as long as it stands. Returns what was there before. */
  block(x: number, y: number): number {
    const index = Math.floor(y) * this.map.width + Math.floor(x);
    const before = this.grid.tiles[index];
    this.grid.set(index, Tile.Box);
    return before;
  }

  /** The block is gone, and what was there is back. */
  unblock(x: number, y: number, tile: number): void {
    this.grid.set(Math.floor(y) * this.map.width + Math.floor(x), tile);
  }

  /** `eyes` are the spots where bushes should be see-through. */
  update(dt: number, eyes: { x: number; y: number }[]): void {
    this.wind.value += dt;
    if (this.water) this.water.uniforms.uTime.value += dt;
    this.storm.uniforms.uTime.value += dt;
    const { width } = this.map;
    for (const { tiles, fade, clear } of this.bushes) {
      const fades = fade.array as Float32Array;
      let changed = false;
      let open = false;
      tiles.forEach((tile, i) => {
        const x = (tile % width) + 0.5;
        const y = Math.floor(tile / width) + 0.5;
        const near = eyes.some((e) => Math.hypot(e.x - x, e.y - y) < SEE_THROUGH);
        const next = fades[i] + ((near ? 0.4 : 1) - fades[i]) * Math.min(1, dt * 10);
        if (Math.abs(next - fades[i]) > 0.002) {
          fades[i] = next;
          changed = true;
        }
        open ||= fades[i] < 0.99;
      });
      if (changed) fade.needsUpdate = true;
      for (const mesh of clear) mesh.visible = open;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const mesh of [...this.batches.map((batch) => batch.mesh), ...this.border]) mesh.dispose();
    for (const thing of this.trash) thing.dispose();
  }
}

// -------------------------------------------------------------------- models

/** The pattern of a goal net. */
function netTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d');
  if (pen) {
    pen.strokeStyle = 'rgba(255,255,255,0.9)';
    pen.lineWidth = 7;
    pen.strokeRect(0, 0, 64, 64);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** A block of cut stone: two layers with a groove, a light top and a few chips. */
function stone({ side, top }: Theme['wall']): BufferGeometry {
  return new Sculpture()
    .add(0, block(1, 0.44, 1, 0.07), darker(side, 0.1), { at: [0, 0.2, 0], shade: 0.4 })
    .add(0, block(0.97, 0.46, 0.97, 0.09), side, { at: [0, 0.6, 0], shade: 0.16 })
    .add(0, block(1, 0.2, 1, 0.085), top, { at: [0, 0.86, 0], shade: 0.12, shine: 0.3 })
    .add(0, block(0.7, 0.05, 0.7, 0.025), lighter(top, 0.1), { at: [0, 0.95, 0], shine: 0.3 })
    .add(0, block(0.24, 0.04, 0.12, 0.02), lighter(top, 0.28), { at: [-0.14, 0.97, 0.16], turn: [0, 8, 0] })
    .add(0, block(0.09, 0.04, 0.09, 0.02), lighter(top, 0.28), { at: [0.06, 0.97, 0.19], turn: [0, 20, 0] })
    .add(0, block(0.22, 0.09, 0.03, 0.014), darker(side, 0.14), { at: [0.18, 0.55, 0.485] })
    .add(0, block(0.03, 0.09, 0.2, 0.014), darker(side, 0.14), { at: [0.485, 0.62, -0.12] })
    .add(0, block(0.2, 0.09, 0.03, 0.014), darker(side, 0.14), { at: [-0.12, 0.6, -0.485] })
    .build();
}

/** Planks, a frame and metal corners. */
function woodenCrate({ side, top }: Theme['crate']): BufferGeometry {
  const box = new Sculpture();
  for (const [i, x] of [-0.29, 0, 0.29].entries()) {
    box.add(0, block(0.27, 0.8, 0.84, 0.025), i % 2 ? side : darker(side, 0.07), { at: [x, 0.42, 0], shade: 0.3 });
    box.add(0, block(0.84, 0.78, 0.27, 0.025), i % 2 ? darker(side, 0.07) : side, { at: [0, 0.42, x], shade: 0.3 });
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    box.add(0, block(0.16, 0.9, 0.16, 0.035), top, { at: [x * 0.4, 0.45, z * 0.4], shade: 0.3 });
    box.add(0, block(0.13, 0.05, 0.13, 0.02), '#ffd98a', { at: [x * 0.4, 0.93, z * 0.4], shine: 0.9 });
  }
  for (const offset of [-0.4, 0.4]) {
    box.add(0, block(0.94, 0.14, 0.15, 0.035), top, { at: [0, 0.86, offset], shine: 0.25 });
    box.add(0, block(0.15, 0.14, 0.94, 0.035), top, { at: [offset, 0.86, 0], shine: 0.25 });
    box.add(0, block(0.7, 0.12, 0.06, 0.03), darker(top, 0.06), { at: [0, 0.4, offset * 1.06], turn: [0, 0, 38] });
    box.add(0, block(0.06, 0.12, 0.7, 0.03), darker(top, 0.06), { at: [offset * 1.06, 0.4, 0], turn: [38, 0, 0] });
  }
  return box.add(0, block(0.94, 0.07, 0.14, 0.03), lighter(top, 0.12), { at: [0, 0.88, 0], turn: [0, 45, 0], shine: 0.25 }).build();
}

function pillar({ side, top }: Theme['solid']): BufferGeometry {
  return new Sculpture()
    .add(0, block(1, 1.0, 1, 0.09), side, { at: [0, 0.48, 0], shade: 0.35 })
    .add(0, block(0.98, 0.2, 0.98, 0.08), top, { at: [0, 0.98, 0], shine: 0.35 })
    .add(0, block(0.62, 0.07, 0.62, 0.03), darker(top, 0.14), { at: [0, 1.07, 0], shine: 0.35 })
    .add(0, ball(0.13), lighter(top, 0.35), { at: [0, 1.09, 0], size: [1, 0.55, 1], shine: 0.9 })
    .build();
}

/** A clump of big pointed leaves that fills one tile. */
function bush([dark, middle, light]: Theme['bush']): BufferGeometry {
  const clump = new Sculpture();
  // Simpler than the rest: there are more bushes than anything else, and leaves hide the details.
  withDetail(0.4, () => {
    clump.add(0, ball(0.5, 18), darker(dark, 0.12), { at: [0, 0.24, 0], size: [1.1, 0.92, 1.1], shade: 0.4, shine: 0 });
    // From the outside in: low dark leaves, higher light ones.
    for (const [count, out, tall, tint, shift] of [
      [9, 0.62, 0.52, dark, 0],
      [7, 0.44, 0.8, middle, 0.4],
      [5, 0.24, 0.98, light, 0.1],
    ] as const) {
      for (let i = 0; i < count; i++) {
        const angle = ((i + shift) / count) * Math.PI * 2;
        const lean = 1 + ((i * 5) % 3) * 0.07;
        const [x, z] = [Math.cos(angle), Math.sin(angle)];
        const leaf = smooth(
          sweep(
            [
              [x * out * 0.35, tall * 0.35, z * out * 0.35],
              [x * out * 0.72, tall * 0.78, z * out * 0.72],
              [x * out * lean, tall * 0.98, z * out * lean],
              [x * out * lean * 1.24, tall * 0.86, z * out * lean * 1.24],
            ],
            [0.1, 0.17, 0.13, 0.01],
            0.42,
          ),
        );
        clump.add(0, leaf, i % 2 ? tint : mix(tint, light, 0.16), { shine: 0.12, shade: 0.34 });
      }
    }
  });
  return clump.build();
}
