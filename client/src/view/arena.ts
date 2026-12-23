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
import { outlineMaterial, sceneryMaterial, toon } from './materials.ts';
import { ball, block, cone, darker, lighter, mix, Sculpture, tube } from './sculpt.ts';
import { TEAM_COLORS, type Theme, THEMES } from './themes.ts';

/** Pixels per tile in the painted ground. */
const PIXELS = 48;
/** Painted ground outside the walls, in tiles. */
const MARGIN = 14;
/** Tiles around you where a bush turns see-through. */
const SEE_THROUGH = 2.1;

interface Batch {
  mesh: InstancedMesh;
  /** Which copy belongs to which tile. */
  tiles: number[];
}

export class Arena {
  readonly root = new Group();
  readonly grid: Grid;
  private readonly map: GameMap;
  private readonly myTeam: number;
  private readonly theme: Theme;
  private readonly batches: Batch[] = [];
  private readonly bushFade: InstancedBufferAttribute | null = null;
  private readonly bushTiles: number[] = [];
  private readonly bushMaterial = sceneryMaterial({ sway: true, fades: true });
  private readonly water: ShaderMaterial | null = null;
  private readonly storm: ShaderMaterial;
  private readonly stormMesh: Mesh;
  private readonly trash: { dispose(): void }[] = [this.bushMaterial];

  /** `myTeam` decides which goal is blue (yours) and which is red. */
  constructor(map: GameMap, broken: number[], myTeam = 0) {
    this.map = map;
    this.myTeam = myTeam;
    this.theme = THEMES[map.theme];
    this.grid = new Grid(map.width, map.height, map.tiles);
    for (const tile of broken) this.grid.set(tile, Tile.Floor);

    this.addGround();
    const random = createRandom(map.width * 31 + map.id.length);
    this.addBlocks(Tile.Wall, stone(this.theme.wall), random);
    this.addBlocks(Tile.Crate, woodenCrate(this.theme.crate), random);
    this.addBlocks(Tile.Solid, pillar(this.theme.solid), random);
    this.addBorder(random);
    this.addGoals();

    this.bushTiles = this.tilesOf(Tile.Bush);
    if (this.bushTiles.length) {
      const geometry = bush(this.theme.bush);
      this.bushFade = new InstancedBufferAttribute(new Float32Array(this.bushTiles.length).fill(1), 1);
      this.bushFade.setUsage(DynamicDrawUsage);
      geometry.setAttribute('aFade', this.bushFade);
      const mesh = new InstancedMesh(geometry, this.bushMaterial, this.bushTiles.length);
      this.bushTiles.forEach((tile, i) => {
        const size = 0.95 + random() * 0.16;
        mesh.setMatrixAt(i, this.placeAt(tile, Math.floor(random() * 4) * (Math.PI / 2) + random() * 0.5, size, 0.88 + random() * 0.28));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.trash.push(geometry);
      this.batches.push({ mesh, tiles: this.bushTiles });
    }

    if (map.tiles.includes(Tile.Water)) this.water = this.addWater();
    [this.storm, this.stormMesh] = this.addStorm();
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
    const scale = Math.min(PIXELS, Math.floor(2048 / Math.max(width, height)));
    canvas.width = width * scale;
    canvas.height = height * scale;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.scale(scale, scale);
    this.paint(pen);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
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
    // Pebbles and tufts, so the floor does not look like a chess board.
    for (let i = 0; i < width * height * 0.9; i++) {
      const x = random() * width;
      const y = random() * height;
      const size = 0.03 + random() * 0.06;
      pen.globalAlpha = 0.35 + random() * 0.4;
      pen.fillStyle = theme.speckle[Math.floor(random() ** 1.6 * theme.speckle.length)];
      pen.beginPath();
      pen.ellipse(x, y, size * 1.6, size, random() * 3, 0, Math.PI * 2);
      pen.fill();
    }
    pen.globalAlpha = 1;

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
      if (tile === Tile.Floor || tile === Tile.Water) continue;
      const inset = tile === Tile.Bush ? 0.12 : 0.03;
      pen.fillRect((i % width) + inset, Math.floor(i / width) + inset + 0.04, 1 - inset * 2, 1 - inset * 2);
    }
    pen.restore();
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
    if (!modes.includes('starGrab')) return;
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

  private addBlocks(kind: number, geometry: BufferGeometry, random: () => number): void {
    const tiles = this.tilesOf(kind);
    if (!tiles.length) {
      geometry.dispose();
      return;
    }
    const material = toon();
    const line = outlineMaterial(0.022);
    const mesh = new InstancedMesh(geometry, material, tiles.length);
    const outline = new InstancedMesh(geometry, line, tiles.length);
    tiles.forEach((tile, i) => {
      const place = this.placeAt(tile, Math.floor(random() * 4) * (Math.PI / 2), 1, 0.94 + random() * 0.12);
      mesh.setMatrixAt(i, place);
      outline.setMatrixAt(i, place);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = outline.frustumCulled = false;
    this.root.add(mesh, outline);
    this.batches.push({ mesh, tiles }, { mesh: outline, tiles });
    this.trash.push(geometry, material, line);
  }

  /** Rocks and trees around the arena, so it does not end in nothing. */
  private addBorder(random: () => number): void {
    const { width, height } = this.map;
    const { theme } = this;
    const rock = new Sculpture()
      .add(0, block(1.12, 1.15, 1.12, 0.2), theme.solid.side, { at: [0, 0.5, 0] })
      .add(0, block(0.9, 0.2, 0.9, 0.1), theme.solid.top, { at: [0, 1.06, 0] })
      .build();
    const spots: [number, number][] = [];
    for (let x = -1; x <= width; x++) spots.push([x, -1], [x, height]);
    for (let y = 0; y < height; y++) spots.push([-1, y], [width, y]);
    const material = toon();
    const rocks = new InstancedMesh(rock, material, spots.length);
    spots.forEach(([x, y], i) => {
      rocks.setMatrixAt(
        i,
        new Matrix4().compose(
          new Vector3(x + 0.5, 0, y + 0.5),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (random() - 0.5) * 0.25),
          new Vector3(1, 0.85 + random() * 0.4, 1),
        ),
      );
    });

    const tree = new Sculpture()
      .add(0, tube(0.13, 0.2, 0.9, 8), '#7a4a30', { at: [0, 0.4, 0] })
      .add(0, ball(0.85, 10), theme.bush[0], { at: [0, 1.35, 0], size: [1, 0.9, 1] })
      .add(0, ball(0.62, 10), theme.bush[1], { at: [0.18, 1.95, 0.1], size: [1, 0.85, 1] })
      .add(0, ball(0.36, 8), theme.bush[2], { at: [0.05, 2.4, 0.12] })
      .build();
    const places: [number, number][] = [];
    while (places.length < (width + height) * 1.3) {
      const x = -MARGIN + random() * (width + MARGIN * 2);
      const y = -MARGIN + random() * (height + MARGIN * 2);
      if (x > -2.6 && x < width + 2.6 && y > -2.6 && y < height + 2.6) continue;
      places.push([x, y]);
    }
    const trees = new InstancedMesh(tree, material, places.length);
    places.forEach(([x, y], i) => {
      const size = 0.8 + random() * 0.8;
      trees.setMatrixAt(
        i,
        new Matrix4().compose(
          new Vector3(x, 0, y),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random() * 6),
          new Vector3(size, size * (0.85 + random() * 0.3), size),
        ),
      );
    });
    for (const mesh of [rocks, trees]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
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
        .add(0, tube(0.09, 0.09, tall, 10), '#ffffff', { at: [left, tall / 2, front] })
        .add(0, tube(0.09, 0.09, tall, 10), '#ffffff', { at: [right, tall / 2, front] })
        .add(0, tube(0.09, 0.09, wide, 10), color, { at: [middle, tall, front], turn: [0, 0, 90] })
        .add(0, ball(0.13, 10), color, { at: [left, tall, front] })
        .add(0, ball(0.13, 10), color, { at: [right, tall, front] })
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
    return kind;
  }

  /** `eyes` are the spots where bushes should be see-through. */
  update(dt: number, eyes: { x: number; y: number }[]): void {
    this.bushMaterial.time.value += dt;
    if (this.water) this.water.uniforms.uTime.value += dt;
    this.storm.uniforms.uTime.value += dt;
    if (!this.bushFade) return;
    const { width } = this.map;
    const fades = this.bushFade.array as Float32Array;
    let changed = false;
    this.bushTiles.forEach((tile, i) => {
      const x = (tile % width) + 0.5;
      const y = Math.floor(tile / width) + 0.5;
      const open = eyes.some((e) => Math.hypot(e.x - x, e.y - y) < SEE_THROUGH);
      const next = fades[i] + ((open ? 0.42 : 1) - fades[i]) * Math.min(1, dt * 10);
      if (Math.abs(next - fades[i]) > 0.002) {
        fades[i] = next;
        changed = true;
      }
    });
    if (changed) this.bushFade.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const { mesh } of this.batches) mesh.dispose();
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

function stone({ side, top }: Theme['wall']): BufferGeometry {
  return new Sculpture()
    .add(0, block(0.98, 0.94, 0.98, 0.12), side, { at: [0, 0.45, 0] })
    .add(0, block(0.84, 0.16, 0.84, 0.07), top, { at: [0, 0.9, 0] })
    .add(0, block(0.3, 0.05, 0.18, 0.02), lighter(top, 0.13), { at: [-0.16, 0.965, 0.18] })
    .build();
}

function woodenCrate({ side, top }: Theme['crate']): BufferGeometry {
  const box = new Sculpture().add(0, block(0.9, 0.86, 0.9, 0.04), side, { at: [0, 0.43, 0] });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    box.add(0, block(0.16, 0.92, 0.16, 0.03), top, { at: [x * 0.4, 0.45, z * 0.4] });
  }
  for (const offset of [-0.4, 0.4]) {
    box.add(0, block(0.92, 0.13, 0.15, 0.03), top, { at: [0, 0.86, offset] });
    box.add(0, block(0.15, 0.13, 0.92, 0.03), top, { at: [offset, 0.86, 0] });
  }
  return box.add(0, block(1.0, 0.08, 0.15, 0.02), lighter(top, 0.12), { at: [0, 0.875, 0], turn: [0, 45, 0] }).build();
}

function pillar({ side, top }: Theme['solid']): BufferGeometry {
  return new Sculpture()
    .add(0, block(1, 1.14, 1, 0.08), side, { at: [0, 0.55, 0] })
    .add(0, block(0.8, 0.12, 0.8, 0.05), top, { at: [0, 1.12, 0] })
    .add(0, ball(0.09, 8), lighter(top, 0.3), { at: [0, 1.18, 0], size: [1, 0.5, 1] })
    .build();
}

/** A clump of leaves that fills one tile. */
function bush([dark, middle, light]: Theme['bush']): BufferGeometry {
  const clump = new Sculpture();
  clump.add(0, ball(0.5, 10), dark, { at: [0, 0.3, 0], size: [1.14, 0.82, 1.14] });
  const leaves: [number, number, number, number][] = [
    [-0.27, 0.5, -0.24, 0.3],
    [0.28, 0.46, -0.2, 0.28],
    [0.0, 0.52, 0.28, 0.3],
    [-0.32, 0.34, 0.26, 0.25],
    [0.35, 0.36, 0.24, 0.24],
  ];
  leaves.forEach(([x, y, z, size], i) => clump.add(0, ball(size, 8), i % 2 ? middle : mix(middle, dark, 0.35), { at: [x, y, z], size: [1, 0.95, 1] }));
  const tips: [number, number, number, number][] = [
    [-0.2, 0.78, -0.16, 20],
    [0.2, 0.74, -0.08, -22],
    [0.02, 0.8, 0.2, 5],
    [-0.36, 0.55, 0.12, 38],
    [0.38, 0.55, 0.1, -38],
  ];
  for (const [x, y, z, turn] of tips) {
    clump.add(0, cone(0.125, 0.34, 5), light, { at: [x, y, z], turn: [z * 60, x * 200, turn] });
  }
  return clump.build();
}
