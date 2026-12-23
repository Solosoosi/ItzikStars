// Models of the things in an arena that are not brawlers: stars, power-ups,
// power boxes, turrets and pets.

import { type BufferGeometry, CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { ball, block, cutOut, darker, lighter, pill, Sculpture, tube } from './sculpt.ts';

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

/** A scooter for grown-up kids. It looks along +z, like everything else. */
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
