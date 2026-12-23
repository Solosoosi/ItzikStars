// The colored paper behind the menus, with printed dots that get bigger towards
// the bottom, like in an old comic.

import { el } from './dom.ts';

const GAP = 15;

export function dottedPaper(paper: HTMLElement): void {
  const canvas = el('canvas');
  paper.append(canvas);
  const draw = () => {
    const [width, height] = [innerWidth, innerHeight];
    const sharp = Math.min(2, devicePixelRatio);
    canvas.width = width * sharp;
    canvas.height = height * sharp;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.scale(sharp, sharp);
    pen.fillStyle = '#1b1430';
    pen.beginPath();
    for (let row = 0; row * GAP * 0.5 < height + GAP; row++) {
      const y = row * GAP * 0.5;
      const share = Math.max(0, (y / height - 0.35) / 0.65);
      const radius = share * GAP * 0.46;
      if (radius < 0.4) continue;
      for (let x = row % 2 ? GAP / 2 : 0; x < width + GAP; x += GAP) {
        pen.moveTo(x + radius, y);
        pen.arc(x, y, radius, 0, 7);
      }
    }
    pen.fill();
  };
  draw();
  addEventListener('resize', draw);
}
