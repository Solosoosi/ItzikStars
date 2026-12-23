// Draws many copies of the same model at once: bullets, stars, power-ups...
// Every frame: begin(), then put() for each copy, then end().

import { type BufferGeometry, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { outlineMaterial, toon } from './materials.ts';

export interface Pose {
  x: number;
  /** Height above the ground. */
  z: number;
  y: number;
  size: number;
  /** Heading in radians. */
  heading?: number;
  /** Turns around the flying direction, like a spinning ball. */
  roll?: number;
  tilt?: number;
}

export class Batch {
  readonly root = new Group();
  private readonly mesh: InstancedMesh;
  private readonly outline: InstancedMesh;
  private readonly capacity: number;
  private readonly matrix = new Matrix4();
  private readonly spot = new Vector3();
  private readonly turn = new Quaternion();
  private readonly angles = new Euler(0, 0, 0, 'YXZ');
  private readonly scale = new Vector3();
  private count = 0;

  constructor(geometry: BufferGeometry, options: { capacity?: number; outline?: number; shadow?: boolean } = {}) {
    this.capacity = options.capacity ?? 48;
    this.mesh = new InstancedMesh(geometry, toon(), this.capacity);
    this.outline = new InstancedMesh(geometry, outlineMaterial(options.outline ?? 0.12), this.capacity);
    this.mesh.castShadow = options.shadow ?? false;
    for (const mesh of [this.mesh, this.outline]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.end();
  }

  begin(): void {
    this.count = 0;
  }

  put({ x, y, z, size, heading = 0, roll = 0, tilt = 0 }: Pose): void {
    if (this.count >= this.capacity) return;
    // Models look along +z, headings start at +x.
    this.angles.set(roll, Math.PI / 2 - heading, tilt);
    this.matrix.compose(this.spot.set(x, z, y), this.turn.setFromEuler(this.angles), this.scale.setScalar(size));
    this.mesh.setMatrixAt(this.count, this.matrix);
    this.outline.setMatrixAt(this.count, this.matrix);
    this.count++;
  }

  end(): void {
    for (const mesh of [this.mesh, this.outline]) {
      mesh.count = this.count;
      mesh.visible = this.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const mesh of [this.mesh, this.outline]) {
      mesh.dispose();
      (mesh.material as { dispose(): void }).dispose();
    }
    this.mesh.geometry.dispose();
  }
}
