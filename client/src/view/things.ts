// Models of the things in an arena that are not brawlers: stars, power-ups,
// power boxes, turrets and pets.

import { type BufferGeometry, CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type Vector3 } from 'three';
import { ball, bend, block, cone, cutOut, darker, lighter, pill, ring, Sculpture, tube, turned } from './sculpt.ts';

const starPoints = (radius: number, inner: number): [number, number][] =>
  Array.from({ length: 10 }, (_, i) => {
    const turn = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const reach = i % 2 ? inner : radius;
    return [Math.cos(turn) * reach, Math.sin(turn) * reach];
  });

const BOLT: [number, number][] = [[0.08, 0.3], [-0.17, -0.04], [-0.03, -0.04], [-0.1, -0.3], [0.17, 0.07], [0.02, 0.07]];

export const starModel = (): BufferGeometry =>
  new Sculpture()
    .add(0, cutOut(starPoints(0.36, 0.17), 0.1, 0.05), '#ffc02e')
    .add(0, cutOut(starPoints(0.2, 0.095), 0.17, 0.03), '#fff0a8')
    .build();

export const powerModel = (): BufferGeometry =>
  new Sculpture()
    .add(0, block(0.52, 0.52, 0.52, 0.12), '#7a42ea')
    .add(0, block(0.56, 0.12, 0.56, 0.05), '#5a2cc0', { at: [0, -0.2, 0] })
    .add(0, block(0.56, 0.12, 0.56, 0.05), '#a67bff', { at: [0, 0.2, 0] })
    .add(0, cutOut(BOLT, 0.05, 0.015), '#ffd84a', { at: [0, 0, 0.28], size: 0.85 })
    .add(0, cutOut(BOLT, 0.05, 0.015), '#ffd84a', { at: [0, 0, -0.28], turn: [0, 180, 0], size: 0.85 })
    .build();

/** What a wall is made of. */
export const BRICK = '#c9694a';

/** One block of a wall, as big as a tile, with a stripe of the team on top. `cracked`: bricks are missing. */
export function wallModel(color: string, cracked: boolean): BufferGeometry {
  const model = new Sculpture();
  const mortar = '#e6d6bd';
  const tints = [BRICK, lighter(BRICK, 0.12), darker(BRICK, 0.12)];
  model.add(0, block(0.94, cracked ? 0.62 : 0.94, 0.88, 0.03), mortar, { at: [0, cracked ? 0.31 : 0.47, 0] });
  for (let row = 0; row < 4; row++) {
    const y = 0.13 + row * 0.235;
    // Every other row starts with half a brick.
    const bricks: [x: number, wide: number][] = row % 2 ? [[-0.25, 0.47], [0.25, 0.47]] : [[-0.375, 0.22], [0, 0.47], [0.375, 0.22]];
    for (const [i, [x, wide]] of bricks.entries()) {
      if (cracked && (row === 3 || (row === 2 && i !== 0))) continue;
      model.add(0, block(wide, 0.2, 0.99, 0.045), tints[(row * 2 + i) % 3], { at: [x, y, 0], shine: 0.1 });
    }
  }
  if (cracked) {
    // Pieces that fell out lie on top.
    for (const [x, z, turn] of [[0.12, 0.2, 28], [0.3, -0.18, -40], [-0.02, -0.2, 75]]) model.add(0, block(0.2, 0.13, 0.24, 0.04), tints[2], { at: [x, 0.68, z], turn: [0, turn, 14], shine: 0.1 });
    return model.build();
  }
  // Flat stones on top, in the color of the team, held by two big nails.
  model.add(0, block(1.0, 0.13, 1.02, 0.045), color, { at: [0, 1.01, 0], shine: 0.35 });
  for (const x of [-0.3, 0.3]) model.add(0, tube(0.075, 0.075, 0.05, 14), '#dfe6f2', { at: [x, 1.09, 0.2], shine: 0.9 });
  return model.build();
}

/** A big old safe on short legs, with its door in front (+z). */
export function safeModel(color: string): BufferGeometry {
  const model = new Sculpture();
  const [steel, dark, gold] = ['#7c88a6', '#3b425a', '#ffc93c'];
  for (const [x, z] of [[-0.56, -0.4], [0.56, -0.4], [-0.56, 0.4], [0.56, 0.4]]) model.add(0, tube(0.13, 0.16, 0.16, 12), dark, { at: [x, 0.08, z] });
  model.add(0, block(1.5, 1.42, 1.18, 0.16), steel, { at: [0, 0.86, 0], shine: 0.6 });
  // A band in the color of the team, with bolts on the corners.
  for (const y of [0.27, 1.45]) model.add(0, block(1.56, 0.17, 1.24, 0.07), color, { at: [0, y, 0], shine: 0.4 });
  for (const side of [-1, 1]) for (const y of [0.27, 1.45]) model.add(0, ball(0.05, 10), gold, { at: [side * 0.66, y, 0.62], shine: 0.9 });
  // The door, its hinges, the wheel to open it and the dial with the numbers.
  model.add(0, block(1.16, 0.94, 0.1, 0.09), dark, { at: [0, 0.86, 0.57] });
  model.add(0, block(1.05, 0.83, 0.1, 0.08), lighter(steel, 0.22), { at: [0, 0.86, 0.61], shine: 0.7 });
  for (const y of [0.6, 1.12]) model.add(0, tube(0.055, 0.055, 0.2, 12), gold, { at: [-0.57, y, 0.66], shine: 0.8 });
  model.add(0, ring(0.2, 0.035), gold, { at: [0.08, 0.86, 0.74], shine: 0.9 });
  for (const turn of [0, 60, 120]) model.add(0, tube(0.026, 0.026, 0.5, 8), gold, { at: [0.08, 0.86, 0.74], turn: [0, 0, turn], shine: 0.9 });
  model.add(0, ball(0.075, 14), gold, { at: [0.08, 0.86, 0.75], shine: 1 });
  model.add(0, tube(0.1, 0.1, 0.05, 18), '#fff6df', { at: [0.4, 1.12, 0.67], turn: [90, 0, 0] });
  model.add(0, block(0.022, 0.08, 0.03, 0.008), '#e5484d', { at: [0.4, 1.15, 0.7] });
  // Somebody left a few coins on top.
  for (const [x, z, high] of [[-0.42, 0.1, 3], [-0.18, 0.2, 2], [0.36, 0.02, 4]]) {
    for (let i = 0; i < high; i++) model.add(0, tube(0.12, 0.12, 0.045, 16), i % 2 ? '#ffd95e' : '#f2ac1d', { at: [x + (i % 2) * 0.015, 1.57 + i * 0.05, z], shine: 0.9 });
  }
  // It leans back a little, so the door looks up to the camera.
  return model.build().rotateX(-0.36).translate(0, -0.1, 0.12);
}

/** A round plate on springs with an arrow. It throws people towards +z. */
export function padModel(): BufferGeometry {
  const model = new Sculpture();
  const [blue, yellow, dark] = ['#2f7df0', '#ffd23f', '#2b3350'];
  model.add(0, tube(0.54, 0.6, 0.09, 24), dark, { at: [0, 0.045, 0] });
  for (const turn of [45, 135, 225, 315]) {
    const r = (turn * Math.PI) / 180;
    model.add(0, tube(0.05, 0.05, 0.12, 8), '#aeb7cc', { at: [Math.sin(r) * 0.38, 0.13, Math.cos(r) * 0.38], shine: 0.7 });
  }
  model.add(0, tube(0.5, 0.52, 0.07, 24), yellow, { at: [0, 0.21, 0], shine: 0.4 });
  model.add(0, tube(0.42, 0.42, 0.05, 24), blue, { at: [0, 0.235, 0], shine: 0.4 });
  // The arrow: two chevrons, one behind the other.
  for (const z of [-0.13, 0.13]) for (const side of [-1, 1]) model.add(0, block(0.09, 0.05, 0.31, 0.02), '#ffffff', { at: [side * 0.095, 0.265, z], turn: [0, side * -45, 0] });
  return model.build();
}

/** The stone ring around a teleporter. */
export function portalModel(color: string): BufferGeometry {
  const model = new Sculpture();
  for (let i = 0; i < 10; i++) {
    const r = (i / 10) * Math.PI * 2;
    model.add(0, block(0.33, 0.15, 0.2, 0.05), i % 2 ? '#8a84a8' : '#6f688f', { at: [Math.sin(r) * 0.62, 0.06, Math.cos(r) * 0.62], turn: [0, (r * 180) / Math.PI, 0] });
    if (i % 2) model.add(0, ball(0.055, 10), color, { at: [Math.sin(r) * 0.62, 0.15, Math.cos(r) * 0.62], shine: 0.9 });
  }
  return model.build();
}

/** The parts of a train: how long they are, and where their middle is behind the front. */
export const TRAIN_PARTS: { kind: 'engine' | 'wagon'; behind: number }[] = [
  { kind: 'engine', behind: 1.7 },
  { kind: 'wagon', behind: 5.05 },
  { kind: 'wagon', behind: 8.15 },
];

const addWheels = (model: Sculpture, at: number[], size: number): void => {
  for (const z of at) {
    for (const side of [-1, 1]) {
      model.add(0, tube(size, size, 0.1, 16), '#2b2f40', { at: [side * 0.5, size, z], turn: [0, 0, 90] });
      model.add(0, tube(size * 0.45, size * 0.45, 0.12, 12), '#ffc93c', { at: [side * 0.5, size, z], turn: [0, 0, 90], shine: 0.7 });
    }
  }
};

/** A steam engine. It drives towards +z, and its middle is in the middle. */
export function engineModel(): BufferGeometry {
  const model = new Sculpture();
  const [red, dark, gold, black] = ['#e0413d', '#a32a33', '#ffc93c', '#2b2f40'];
  model.add(0, block(1.02, 0.2, 3.1, 0.06), black, { at: [0, 0.42, 0] });
  addWheels(model, [-1.05, -0.35], 0.33);
  addWheels(model, [0.45, 1.05], 0.24);
  // The boiler with its golden bands, and the face in front.
  model.add(0, tube(0.46, 0.46, 1.95, 22), red, { at: [0, 0.95, 0.52], turn: [90, 0, 0], shine: 0.5 });
  for (const z of [-0.2, 0.42, 1.04]) model.add(0, tube(0.475, 0.475, 0.09, 22), gold, { at: [0, 0.95, z], turn: [90, 0, 0], shine: 0.8 });
  model.add(0, tube(0.4, 0.44, 0.12, 22), black, { at: [0, 0.95, 1.53], turn: [90, 0, 0] });
  model.add(0, ball(0.15, 14), '#fff3b0', { at: [0, 1.12, 1.6], shine: 1 });
  // The shovel that clears the way.
  model.add(0, block(1.04, 0.34, 0.16, 0.05), gold, { at: [0, 0.25, 1.62], turn: [-32, 0, 0], shine: 0.6 });
  for (const x of [-0.36, -0.12, 0.12, 0.36]) model.add(0, block(0.09, 0.36, 0.18, 0.03), dark, { at: [x, 0.25, 1.63], turn: [-32, 0, 0] });
  // The chimney and the bell.
  model.add(0, tube(0.13, 0.12, 0.42, 14), black, { at: [0, 1.52, 1.15] });
  model.add(0, tube(0.21, 0.14, 0.16, 16), gold, { at: [0, 1.76, 1.15], shine: 0.6 });
  model.add(0, ball(0.17, 14), gold, { at: [0, 1.42, 0.42], shine: 0.9 });
  // Where the driver sits.
  model.add(0, block(1.06, 1.05, 1.0, 0.08), red, { at: [0, 1.05, -0.98], shine: 0.3 });
  for (const side of [-1, 1]) model.add(0, block(0.05, 0.38, 0.5, 0.03), '#bfe6ff', { at: [side * 0.52, 1.25, -0.98], shine: 0.8 });
  model.add(0, block(0.7, 0.34, 0.05, 0.03), '#bfe6ff', { at: [0, 1.32, -0.47], shine: 0.8 });
  model.add(0, block(1.24, 0.12, 1.24, 0.05), black, { at: [0, 1.62, -0.98] });
  return model.build();
}

/** A wagon full of presents nobody ordered. */
export function wagonModel(): BufferGeometry {
  const model = new Sculpture();
  const [blue, black, wood] = ['#2f7df0', '#2b2f40', '#c98f4e'];
  model.add(0, block(0.94, 0.16, 2.8, 0.05), black, { at: [0, 0.4, 0] });
  model.add(0, block(0.14, 0.1, 0.5, 0.03), black, { at: [0, 0.4, 1.5] });
  addWheels(model, [-0.95, 0.95], 0.26);
  model.add(0, block(1.08, 0.62, 2.7, 0.07), blue, { at: [0, 0.76, 0], shine: 0.3 });
  model.add(0, block(1.12, 0.1, 2.74, 0.04), '#ffc93c', { at: [0, 1.06, 0], shine: 0.6 });
  for (const [x, z, size, color] of [[-0.2, 0.82, 0.62, wood], [0.22, 0.12, 0.54, '#e0413d'], [-0.18, -0.55, 0.6, '#35b56a'], [0.2, -1.0, 0.46, wood]] as const) {
    model.add(0, block(size, size, size, 0.05), color, { at: [x, 1.08 + size / 2, z], turn: [0, x * 60, 0] });
    model.add(0, block(size + 0.02, size + 0.02, 0.1, 0.02), '#fff6df', { at: [x, 1.08 + size / 2, z], turn: [0, x * 60, 0] });
  }
  return model.build();
}

/** Two lamps on a post, next to the rails. They look towards +z. */
export function signalModel(): BufferGeometry {
  const model = new Sculpture();
  model.add(0, tube(0.05, 0.06, 1.2, 10), '#e8e6ee', { at: [0, 0.6, 0] });
  for (const y of [0.25, 0.65]) model.add(0, tube(0.057, 0.06, 0.16, 10), '#e0413d', { at: [0, y, 0] });
  for (const turn of [35, -35]) model.add(0, block(0.62, 0.1, 0.03, 0.01), '#ffffff', { at: [0, 1.36, 0.03], turn: [0, 0, turn] });
  model.add(0, block(0.56, 0.2, 0.08, 0.04), '#2b2f40', { at: [0, 1.06, 0.04] });
  for (const side of [-1, 1]) model.add(0, ball(0.08, 12), '#ff4b4b', { at: [side * 0.18, 1.06, 0.09], shine: 1 });
  return model.build();
}

/** The box with a power-up inside. */
export function boxModel(): BufferGeometry {
  const box = new Sculpture()
    .add(0, block(0.88, 0.8, 0.88, 0.09), '#6b3fd4', { at: [0, 0.42, 0] })
    .add(0, block(0.94, 0.15, 0.94, 0.06), '#ffc93c', { at: [0, 0.8, 0] })
    .add(0, block(0.94, 0.12, 0.94, 0.05), '#ffc93c', { at: [0, 0.08, 0] })
    .add(0, block(0.6, 0.06, 0.6, 0.03), '#8f66ee', { at: [0, 0.87, 0] });
  for (const angle of [0, 90, 180, 270]) {
    const r = (angle * Math.PI) / 180;
    box.add(0, cutOut(BOLT, 0.05, 0.015), '#ffd84a', { at: [Math.sin(r) * 0.45, 0.44, Math.cos(r) * 0.45], turn: [0, angle, 0], size: 0.8 });
  }
  return box.add(0, cutOut(BOLT, 0.04, 0.015), '#ffd84a', { at: [0, 0.91, 0], turn: [-90, 0, 0], size: 0.85 }).build();
}

/** A carriage with a wooden horse in front. The driver looks out of the roof. The wheels are extra, because they turn. */
export function carriageModel(): BufferGeometry {
  const model = new Sculpture();
  const [paint, gold, wood] = ['#2fa89a', '#ffc93c', '#9a5b2c'];
  model.add(0, block(0.94, 0.56, 1, 0.13), paint, { at: [0, 0.68, -0.12], shine: 0.5 });
  model.add(0, block(0.74, 0.2, 0.8, 0.09), darker(paint, 0.25), { at: [0, 0.36, -0.12] });
  model.add(0, block(1, 0.07, 1.06, 0.03), gold, { at: [0, 0.96, -0.12], shine: 0.8 });
  model.add(0, block(0.98, 0.05, 1.04, 0.02), gold, { at: [0, 0.44, -0.12], shine: 0.8 });
  model.add(0, block(0.8, 0.02, 0.86, 0.008), '#a3203c', { at: [0, 0.995, -0.12] });
  for (const side of [-1, 1]) {
    // A door with a window and a golden knob.
    model.add(0, block(0.03, 0.32, 0.42, 0.012), gold, { at: [side * 0.468, 0.75, -0.14], shine: 0.8 });
    model.add(0, block(0.03, 0.25, 0.35, 0.012), '#2b2148', { at: [side * 0.476, 0.75, -0.14], shine: 0.9 });
    model.add(0, block(0.03, 0.22, 0.09, 0.012), '#e5484d', { at: [side * 0.484, 0.755, 0], turn: [8, 0, 0] });
    model.add(0, block(0.03, 0.22, 0.09, 0.012), '#e5484d', { at: [side * 0.484, 0.755, -0.28], turn: [-8, 0, 0] });
    model.add(0, ball(0.03, 8), gold, { at: [side * 0.49, 0.53, 0.02], shine: 0.9 });
    // A lantern on every corner in front.
    model.add(0, tube(0.045, 0.06, 0.13, 8), '#fff3c4', { at: [side * 0.46, 0.8, 0.42], shine: 0.9 });
    model.add(0, cone(0.075, 0.08, 8), gold, { at: [side * 0.46, 0.9, 0.42], shine: 0.8 });
  }
  // The window at the back.
  model.add(0, block(0.42, 0.28, 0.03, 0.012), gold, { at: [0, 0.75, -0.625], shine: 0.8 });
  model.add(0, block(0.35, 0.21, 0.03, 0.012), '#2b2148', { at: [0, 0.75, -0.633], shine: 0.9 });
  // The horse: neck, head, ears, mane and a golden bridle.
  model.add(0, block(0.12, 0.09, 0.5, 0.03), darker(wood, 0.2), { at: [0, 0.4, 0.5] });
  model.add(0, pill(0.15, 0.36), wood, { at: [0, 0.68, 0.6], turn: [24, 0, 0], size: [0.85, 1, 1.15] });
  model.add(0, pill(0.125, 0.22), lighter(wood, 0.08), { at: [0, 0.93, 0.82], turn: [68, 0, 0], size: [0.95, 1, 1] });
  model.add(0, ball(0.115, 12), '#f0d3a8', { at: [0, 0.86, 0.98], size: [1, 0.9, 0.9] });
  for (const side of [-1, 1]) {
    model.add(0, cone(0.05, 0.15, 8), wood, { at: [side * 0.075, 1.13, 0.68], turn: [-8, 0, side * -10] });
    model.add(0, ball(0.035, 8), '#1b1430', { at: [side * 0.115, 0.98, 0.79], shine: 1 });
    model.add(0, ball(0.017, 6), '#1b1430', { at: [side * 0.05, 0.89, 1.075] });
    model.add(0, block(0.02, 0.03, 0.34, 0.008), gold, { at: [side * 0.128, 0.87, 0.74], turn: [20, 0, 0], shine: 0.8 });
  }
  model.add(0, tube(0.128, 0.128, 0.035, 16), gold, { at: [0, 0.895, 0.9], turn: [68, 0, 0], shine: 0.8 });
  for (const [y, z, size] of [[1.12, 0.74, 0.07], [1.08, 0.6, 0.095], [0.95, 0.5, 0.1], [0.8, 0.44, 0.1], [0.66, 0.4, 0.09]]) model.add(0, ball(size, 10), '#f4e9d2', { at: [0, y, z], size: [0.7, 1, 1] });
  return model.build();
}

/** Where the wheels of the carriage are: to the side, forward, and how big. */
export const WHEELS = [[-0.46, -0.48, 0.32], [0.46, -0.48, 0.32], [-0.44, 0.32, 0.24], [0.44, 0.32, 0.24]] as const;

/** One wheel, 1 high in the middle. It turns around the side axis. */
export function wheelModel(): BufferGeometry {
  const model = new Sculpture();
  model.add(0, tube(1, 1, 0.26, 24), '#5b3418', { turn: [0, 0, 90] });
  model.add(0, tube(0.8, 0.8, 0.28, 24), '#2b1a30', { turn: [0, 0, 90] });
  for (const turn of [0, 45, 90, 135]) model.add(0, block(0.31, 1.62, 0.17, 0.04), '#ffc93c', { turn: [turn, 0, 0] });
  model.add(0, tube(0.26, 0.26, 0.42, 14), '#e5484d', { turn: [0, 0, 90], shine: 0.7 });
  return model.build();
}

/** A scooter for grown-up kids. It looks along +z, like everything else. */
/** Lies along +z, with both ends bent up. The feet stand across it. */
export function snowboardModel(): BufferGeometry {
  const model = new Sculpture();
  const curl = (p: Vector3) => p.setY(p.y + Math.max(0, Math.abs(p.z) - 0.5) ** 2 * 1.1);
  const deck = (wide: number, long: number, thick: number) => bend(pill(wide / 2, long - wide, 20), (p) => curl(p.set(p.x, (-p.z / (wide / 2)) * thick, p.y)));
  model.add(0, deck(0.36, 1.62, 0.03), '#2456c9', { at: [0, 0.075, 0], shine: 0.7 });
  model.add(0, deck(0.29, 1.52, 0.03), '#7fd8ff', { at: [0, 0.09, 0], shine: 0.7, line: 0 });
  // Mountains on both ends, and the bindings for the boots.
  for (const side of [-1, 1]) {
    for (const [x, z, size] of [[-0.05, 0.55, 0.1], [0.06, 0.5, 0.075]]) model.add(0, bend(cone(size, size * 2, 4), (p) => p.set(p.x, -p.z * 0.1, p.y)), '#ffffff', { at: [x * side, 0.128 + Math.max(0, z - 0.5) ** 2, z * side], turn: [0, side > 0 ? 0 : 180, 0], line: 0 });
    model.add(0, block(0.3, 0.045, 0.16, 0.02), '#23232b', { at: [0, 0.13, side * 0.24], turn: [0, side * 14, 0] });
    for (const x of [-0.13, 0.13]) model.add(0, block(0.035, 0.12, 0.13, 0.015), '#ff7a2b', { at: [x, 0.18, side * 0.24], turn: [0, side * 14, 0] });
  }
  return model.build();
}

export function scooterModel(): BufferGeometry {
  const model = new Sculpture();
  const metal = '#c9d2e0';
  model.add(0, block(0.24, 0.05, 0.72, 0.024), '#23232b', { at: [0, 0.14, -0.06], shine: 0.4 });
  model.add(0, block(0.17, 0.02, 0.56, 0.008), '#ff9f1c', { at: [0, 0.17, -0.08] });
  for (const z of [-0.42, 0.42]) {
    model.add(0, tube(0.1, 0.1, 0.07, 18), '#1b1430', { at: [0, 0.1, z], turn: [0, 0, 90] });
    model.add(0, tube(0.05, 0.05, 0.085, 12), '#ff5f9e', { at: [0, 0.1, z], turn: [0, 0, 90] });
  }
  model.add(0, block(0.1, 0.03, 0.2, 0.012), metal, { at: [0, 0.22, -0.42], turn: [14, 0, 0], shine: 0.7 });
  model.add(0, tube(0.028, 0.034, 0.78, 10), metal, { at: [0, 0.5, 0.36], turn: [-10, 0, 0], shine: 0.8 });
  model.add(0, tube(0.024, 0.024, 0.5, 10), metal, { at: [0, 0.88, 0.3], turn: [0, 0, 90], shine: 0.8 });
  for (const side of [-1, 1]) model.add(0, tube(0.036, 0.036, 0.14, 10), '#e5384b', { at: [side * 0.21, 0.88, 0.3], turn: [0, 0, 90] });
  model.add(0, ball(0.05, 10), '#fff3c4', { at: [0, 0.78, 0.38], shine: 0.9 });
  return model.build();
}

/** A small building with a door in front (+z) and room for a sign above it. */
export function houseModel(color: string): BufferGeometry {
  const model = new Sculpture();
  const [wall, dark] = ['#f1ede6', '#2a2733'];
  model.add(0, block(1.62, 0.12, 1.12, 0.04), '#8f93a3', { at: [0, 0.06, 0] });
  model.add(0, block(1.46, 1.2, 0.94, 0.05), wall, { at: [0, 0.7, -0.02] });
  model.add(0, block(1.58, 0.13, 1.06, 0.04), dark, { at: [0, 1.34, -0.02] });
  // The door is open, and it is dark inside.
  model.add(0, block(0.52, 0.84, 0.05, 0.02), dark, { at: [0, 0.54, 0.455] });
  model.add(0, block(0.4, 0.74, 0.05, 0.01), '#0f0d16', { at: [0, 0.5, 0.475] });
  model.add(0, block(0.22, 0.72, 0.04, 0.012), color, { at: [-0.3, 0.5, 0.56], turn: [0, 62, 0] });
  model.add(0, ball(0.025, 8), '#ffcf3f', { at: [-0.32, 0.5, 0.67] });
  for (const side of [-1, 1]) {
    model.add(0, block(0.34, 0.4, 0.05, 0.02), dark, { at: [side * 0.51, 0.66, 0.455] });
    model.add(0, block(0.27, 0.33, 0.05, 0.01), '#ffe28a', { at: [side * 0.51, 0.66, 0.47] });
    model.add(0, block(0.03, 0.33, 0.05, 0.005), dark, { at: [side * 0.51, 0.66, 0.485] });
  }
  // A striped roof over the front, one stripe after the other.
  for (let i = 0; i < 9; i++) {
    model.add(0, block(0.165, 0.035, 0.34, 0.012), i % 2 ? '#ffffff' : dark, { at: [(i - 4) * 0.165, 1.06, 0.6], turn: [24, 0, 0] });
  }
  // The board for the sign, on two posts.
  for (const side of [-1, 1]) model.add(0, tube(0.03, 0.03, 0.24, 8), dark, { at: [side * 0.5, 1.48, 0.3] });
  model.add(0, block(1.5, 0.48, 0.09, 0.04), dark, { at: [0, 1.76, 0.34], turn: [-24, 0, 0] });
  model.add(0, block(0.24, 0.2, 0.24, 0.03), '#8f93a3', { at: [0.48, 1.48, -0.24] });
  return model.build();
}

/** Where the middle of the sign is, and how far it leans back. */
export const SIGN = { height: 1.783, front: 0.393, tilt: (-24 * Math.PI) / 180 };

/** The words on the board of a house. */
export function houseSign(words: string, color: string): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 150;
  const pen = canvas.getContext('2d');
  if (pen) {
    pen.fillStyle = color;
    pen.beginPath();
    pen.roundRect(4, 4, 504, 142, 26);
    pen.fill();
    pen.fillStyle = '#17151d';
    pen.font = '900 112px "Rubik", "Lilita One", sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(words, 256, 82, 470);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const sign = new Mesh(new PlaneGeometry(1.4, 0.41), new MeshBasicMaterial({ map, transparent: true }));
  return sign;
}

/** A cool box under a parasol, with a bottle on top and a speaker next to it. The front is +z. */
export function chillModel(color: string): BufferGeometry {
  const model = new Sculpture();
  const [white, wood, dark] = ['#fbf7ee', '#c98f4e', '#2f3546'];
  // A beach towel to stand on.
  model.add(0, block(1.3, 0.03, 0.9, 0.012), '#ff8f6b', { at: [0, 0.02, 0.08] });
  for (const x of [-0.42, 0, 0.42]) model.add(0, block(0.13, 0.034, 0.9, 0.012), white, { at: [x, 0.021, 0.08] });
  // The box, its lid and the handle.
  model.add(0, block(0.72, 0.4, 0.44, 0.06), color, { at: [0.08, 0.24, 0.12], shine: 0.4 });
  model.add(0, block(0.77, 0.12, 0.49, 0.05), white, { at: [0.08, 0.48, 0.12], shine: 0.4 });
  model.add(0, block(0.3, 0.2, 0.03, 0.02), white, { at: [0.08, 0.26, 0.345] });
  // A heart on the front: this is where you get better.
  for (const side of [-1, 1]) model.add(0, ball(0.045, 10), '#ff4d6d', { at: [0.08 + side * 0.033, 0.285, 0.362], size: [1, 1, 0.5] });
  model.add(0, block(0.075, 0.075, 0.04, 0.012), '#ff4d6d', { at: [0.08, 0.25, 0.362], turn: [0, 0, 45] });
  // Two bottles for guests.
  for (const [x, z] of [[-0.1, 0.16], [0.24, 0.08]]) {
    model.add(0, tube(0.055, 0.06, 0.2, 12), '#7a3f1d', { at: [x, 0.64, z], shine: 0.8 });
    model.add(0, tube(0.024, 0.05, 0.1, 10), '#7a3f1d', { at: [x, 0.78, z], shine: 0.8 });
    model.add(0, tube(0.03, 0.03, 0.03, 10), '#ffc93c', { at: [x, 0.84, z] });
    model.add(0, tube(0.0605, 0.0605, 0.08, 12), white, { at: [x, 0.64, z] });
  }
  // The speaker.
  model.add(0, block(0.24, 0.34, 0.2, 0.04), dark, { at: [-0.47, 0.2, 0.22] });
  for (const [y, size] of [[0.14, 0.075], [0.28, 0.045]]) model.add(0, tube(size, size, 0.03, 16), '#8d96ad', { at: [-0.47, y, 0.325], turn: [90, 0, 0] });
  // The parasol behind it leans back, so it hides nobody.
  model.add(0, tube(0.028, 0.034, 1.35, 10), wood, { at: [0.02, 0.68, -0.26], turn: [-12, 0, 0] });
  for (let i = 0; i < 10; i++) {
    const roof = turned([[0.22, 0.001], [0.1, 0.4], [-0.02, 0.6], [0, 0.62], [0.13, 0.42], [0.225, 0.2], [0.26, 0.001]], { from: (i * Math.PI) / 5, length: Math.PI / 5 });
    model.add(0, roof, i % 2 ? white : color, { at: [0.02, 1.2, -0.38], turn: [-20, 0, 0] });
  }
  model.add(0, ball(0.045, 10), '#ffc93c', { at: [0.02, 1.46, -0.47] });
  return model.build();
}

/** A turret that stays, or a little robot dog that walks. Looks along +z. */
export function helperModel(color: string, walks: boolean): BufferGeometry {
  const model = new Sculpture();
  const metal = '#4b5468';
  if (walks) {
    model.add(0, pill(0.2, 0.26, 12), color, { at: [0, 0.36, -0.02], turn: [90, 0, 0] });
    model.add(0, ball(0.2, 14), lighter(color, 0.2), { at: [0, 0.52, 0.28] });
    model.add(0, ball(0.09, 10), '#ffffff', { at: [0, 0.46, 0.44], size: [1.1, 0.8, 1] });
    for (const side of [-1, 1]) {
      model.add(0, ball(0.05, 8), '#1b1430', { at: [side * 0.09, 0.57, 0.44] });
      model.add(0, block(0.08, 0.19, 0.05, 0.02), darker(color, 0.25), { at: [side * 0.13, 0.74, 0.24], turn: [0, 0, side * -14] });
      for (const z of [-0.18, 0.18]) model.add(0, pill(0.055, 0.12, 8), metal, { at: [side * 0.13, 0.13, z] });
    }
    model.add(0, tube(0.02, 0.03, 0.26, 8), metal, { at: [0, 0.55, -0.3], turn: [-35, 0, 0] });
    model.add(0, ball(0.055, 8), '#ffd84a', { at: [0, 0.67, -0.38] });
    return model.build();
  }
  for (const turn of [60, 180, 300]) {
    const r = (turn * Math.PI) / 180;
    model.add(0, pill(0.05, 0.3, 8), metal, { at: [Math.sin(r) * 0.2, 0.15, Math.cos(r) * 0.2], turn: [Math.cos(r) * -42, 0, Math.sin(r) * 42] });
  }
  model.add(0, tube(0.16, 0.2, 0.16, 14), darker(color, 0.25), { at: [0, 0.36, 0] });
  model.add(0, ball(0.27, 16), color, { at: [0, 0.56, 0], size: [1, 0.88, 1] });
  model.add(0, ball(0.13, 12), '#ffffff', { at: [0, 0.62, 0.18], size: [1, 0.9, 0.7] });
  model.add(0, ball(0.065, 10), '#1b1430', { at: [0, 0.62, 0.265], size: [1, 1, 0.6] });
  for (const side of [-1, 1]) model.add(0, tube(0.045, 0.055, 0.34, 10), metal, { at: [side * 0.2, 0.47, 0.22], turn: [90, 0, 0] });
  model.add(0, tube(0.015, 0.015, 0.2, 6), metal, { at: [0, 0.88, -0.05] });
  model.add(0, ball(0.05, 8), '#ff5d5d', { at: [0, 0.99, -0.05] });
  return model.build();
}
