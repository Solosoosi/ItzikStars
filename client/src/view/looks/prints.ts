// Small drawings on shirts, in one color. The picture is 256 × 224.

import type { PrintStyle } from '../../../../shared/brawlers/types.ts';

export function drawPrint(pen: CanvasRenderingContext2D, print: PrintStyle): void {
  pen.lineCap = pen.lineJoin = 'round';
  const line = (width: number, ...points: [number, number][]) => {
    pen.lineWidth = width;
    pen.beginPath();
    for (const [x, y] of points) pen.lineTo(x, y);
    pen.stroke();
  };
  const dot = (x: number, y: number, radius: number) => {
    pen.beginPath();
    pen.arc(x, y, radius, 0, Math.PI * 2);
    pen.fill();
  };
  switch (print) {
    case 'hand':
      // A painted hand print, low on one side.
      pen.save();
      pen.translate(20, 60);
      pen.scale(0.72, 0.72);
      pen.beginPath();
      pen.ellipse(128, 150, 38, 42, 0, 0, Math.PI * 2);
      pen.fill();
      line(21, [103, 118], [88, 56]);
      line(21, [121, 108], [115, 36]);
      line(21, [141, 108], [146, 38]);
      line(19, [158, 120], [176, 62]);
      line(21, [100, 160], [58, 126]);
      pen.restore();
      return;
    case 'tractor':
      // A small tractor in a circle, on one side of the chest.
      pen.save();
      pen.translate(148, 26);
      pen.scale(0.47, 0.47);
      pen.lineWidth = 8;
      pen.beginPath();
      pen.arc(100, 112, 92, 0, Math.PI * 2);
      pen.stroke();
      pen.fillRect(90, 90, 74, 34);
      line(11, [62, 118], [62, 58], [106, 58], [112, 96]);
      line(9, [140, 92], [140, 62]);
      for (const [x, y, radius] of [[72, 134, 30], [144, 146, 19]]) {
        pen.lineWidth = 13;
        pen.beginPath();
        pen.arc(x, y, radius, 0, Math.PI * 2);
        pen.stroke();
        dot(x, y, 8);
      }
      pen.restore();
      return;
    case 'scribble':
      // A few embroidered lines on one side of the chest.
      line(7, [42, 62], [54, 46], [60, 66], [72, 44], [78, 64], [92, 48], [100, 62]);
      line(6, [46, 82], [62, 74], [70, 86], [88, 74], [98, 84]);
      line(6, [56, 100], [66, 94], [76, 102], [88, 94]);
      return;
    case 'badge':
      // A small drawing on one side of the chest: a runner on a hill.
      dot(190, 74, 7);
      line(7, [186, 88], [180, 108], [168, 122]);
      line(6, [180, 108], [192, 124]);
      line(6, [172, 88], [186, 92], [200, 84]);
      line(6, [156, 130], [208, 126]);
      line(4, [160, 142], [206, 140]);
      return;
    case 'poster':
      // Big bars like the letters on a poster, with small lines between them.
      for (const [x, w] of [[58, 30], [94, 22], [122, 34], [162, 34]]) pen.fillRect(x, 26, w, 50);
      for (let y = 88; y < 146; y += 9) pen.fillRect(62, y, 118 + ((y * 7) % 23), 3.5);
      for (const [x, w] of [[54, 24], [84, 40], [130, 26], [162, 38]]) pen.fillRect(x, 154, w, 50);
      return;
    case 'target':
      // Three circles, one inside the other.
      for (const [radius, width] of [[62, 17], [33, 15]]) {
        pen.lineWidth = width;
        pen.beginPath();
        pen.arc(128, 118, radius, 0, Math.PI * 2);
        pen.stroke();
      }
      dot(128, 118, 12);
      return;
    case 'frame':
      // Only the edge of a picture, in one thin line.
      pen.fillStyle = 'rgba(20, 60, 70, 0.28)';
      pen.fillRect(50, 66, 156, 140);
      line(4.5, [50, 208], [50, 68], [128, 60], [206, 66], [206, 208]);
      return;
    case 'dancers':
      // Three dancing stick people between two stripes, like a cave painting.
      pen.fillRect(34, 22, 188, 20);
      pen.fillRect(34, 188, 188, 12);
      for (const [i, x] of [66, 128, 190].entries()) {
        const lean = (i - 1) * 7;
        dot(x + lean, 70, 13);
        line(15, [x + lean, 92], [x, 132]);
        line(8, [x - 26, 72], [x - 14, 98], [x + 14, 98], [x + 26, 72]);
        line(9, [x, 132], [x - 20, 150], [x - 12, 176]);
        line(9, [x, 132], [x + 20, 150], [x + 24, 176]);
      }
      return;
  }
}
