// The colored wall behind the menus: slanted stripes with little stars, bolts and crowns.

import { el, type IconName, pathOf } from './dom.ts';

const TILE = 96;
const SIGNS: IconName[] = ['star', 'bolt', 'crown', 'fist'];

export function paintPaper(paper: HTMLElement): void {
  const canvas = el('canvas');
  paper.append(canvas);
  const paths = SIGNS.map(pathOf);
  const draw = () => {
    const [width, height] = [innerWidth, innerHeight];
    const sharp = Math.min(2, devicePixelRatio);
    canvas.width = width * sharp;
    canvas.height = height * sharp;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.scale(sharp, sharp);
    pen.translate(width / 2, height / 2);
    pen.rotate(-0.26);
    pen.fillStyle = '#fff';
    const reach = Math.ceil(Math.hypot(width, height) / 2 / TILE) + 1;
    for (let row = -reach; row <= reach; row++) {
      if (row % 2 === 0) {
        pen.globalAlpha = 0.3;
        pen.fillRect(-reach * TILE, row * TILE - TILE / 2, reach * 2 * TILE, TILE);
      }
      pen.globalAlpha = 0.75;
      for (let column = -reach; column <= reach; column++) {
        const x = (column + (row % 2 ? 0.5 : 0)) * TILE;
        const sign = paths[(((column + row * 2) % paths.length) + paths.length) % paths.length];
        pen.save();
        pen.translate(x, row * TILE);
        pen.scale(1.5, 1.5);
        pen.translate(-12, -12);
        pen.fill(sign, 'evenodd');
        pen.restore();
      }
    }
  };
  draw();
  addEventListener('resize', draw);
}
