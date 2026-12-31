import * as THREE from 'three';
import type { FaceEmotionId } from '../../../shared/types';

export type FaceExpression = FaceEmotionId | 'blink';

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export class ChibiFaceRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private currentExpr: FaceExpression = 'normal';
  private irisHex: string;

  constructor(irisHex = '#6C4BFF') {
    this.irisHex = irisHex;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false; // glTF FacePlate UVs use top-left origin (V=0 forehead, V=1 chin)
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.draw('normal', true);
  }

  public setIrisColor(hex: string) {
    if (this.irisHex === hex) return;
    this.irisHex = hex;
    this.draw(this.currentExpr, true);
  }

  public draw(expr: FaceExpression, force = false) {
    if (!force && expr === this.currentExpr) return;
    this.currentExpr = expr;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 512);

    // Soft Airbrushed Rosy Cheek Blush (intense red-pink when angry!)
    const isAngry = expr === 'angry';
    const blushAlpha = expr === 'happy' || expr === 'heart' || isAngry ? 0.68 : 0.48;
    const blushRGB = isAngry ? '239, 68, 68' : '255, 102, 154';
    for (const bx of [112, 400]) {
      const rg = ctx.createRadialGradient(bx, 316, 4, bx, 316, 56);
      rg.addColorStop(0, `rgba(${blushRGB}, ${blushAlpha})`);
      rg.addColorStop(0.55, `rgba(${blushRGB}, ${blushAlpha * 0.42})`);
      rg.addColorStop(1, `rgba(${blushRGB}, 0)`);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(bx, 316, 56, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - 14, 322);
      ctx.lineTo(bx - 4, 310);
      ctx.moveTo(bx + 2, 324);
      ctx.lineTo(bx + 12, 312);
      ctx.stroke();
    }

    // Tiny Cute Nose Highlight
    ctx.fillStyle = 'rgba(232, 148, 138, 0.55)';
    ctx.beginPath();
    ctx.arc(256, 310, 5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(256, 306, 6, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive Eyebrows
    ctx.strokeStyle = '#3B213A';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const ex = side < 0 ? 156 : 356;
      ctx.beginPath();
      if (expr === 'angry') {
        // Steep inward V-brows!
        ctx.moveTo(ex + side * 48, 136);
        ctx.lineTo(ex - side * 44, 178);
      } else if (expr === 'crying') {
        // Sad upturned inner brows!
        ctx.moveTo(ex + side * 46, 174);
        ctx.quadraticCurveTo(ex, 152, ex - side * 44, 136);
      } else if (expr === 'shocked') {
        // High surprised arch!
        ctx.moveTo(ex - side * 40, 140);
        ctx.quadraticCurveTo(ex, 108, ex + side * 42, 140);
      } else {
        const browY = expr === 'happy' || expr === 'star' ? 142 : 154;
        ctx.moveTo(ex - side * 40, browY + 8);
        ctx.quadraticCurveTo(ex, browY - 14, ex + side * 42, browY + 6);
      }
      ctx.stroke();
    }

    // Eyes & Mouth by Expression
    if (expr === 'blink') {
      this.drawClosedEyes(ctx, 258, false);
      this.drawMouth(ctx, 'smile');
    } else if (expr === 'happy') {
      this.drawClosedEyes(ctx, 246, true);
      this.drawMouth(ctx, 'open_happy');
    } else if (expr === 'crying') {
      this.drawCryingEyes(ctx);
      this.drawMouth(ctx, 'crying');
    } else if (expr === 'shocked') {
      for (const side of [-1, 1]) {
        this.drawShockedEye(ctx, side < 0 ? 156 : 356, 246, side);
      }
      this.drawMouth(ctx, 'shocked');
    } else {
      for (const side of [-1, 1]) {
        const ex = side < 0 ? 156 : 356;
        this.drawGlossyAnimeEye(ctx, ex, 246, side, expr);
      }
      if (expr === 'angry') this.drawMouth(ctx, 'angry');
      else this.drawMouth(ctx, expr === 'star' || expr === 'heart' ? 'open_happy' : 'smile');
    }

    this.texture.needsUpdate = true;
  }

  private drawShockedEye(ctx: CanvasRenderingContext2D, x: number, y: number, side: number) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, 58, 66, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1C102B';
    ctx.stroke();
    // Tiny shocked pinpoint iris & pupil
    ctx.fillStyle = this.irisHex;
    ctx.beginPath();
    ctx.arc(x, y + 2, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#140B2E';
    ctx.beginPath();
    ctx.arc(x, y + 2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x - 6 * side, y - 6, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawCryingEyes(ctx: CanvasRenderingContext2D) {
    // Flowing translucent cyan tear rivers!
    for (const side of [-1, 1]) {
      const x = side < 0 ? 156 : 356;
      const grad = ctx.createLinearGradient(x, 265, x, 435);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.90)');
      grad.addColorStop(1, 'rgba(125, 211, 252, 0.25)');
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, x - 24, 268, 48, 155, 22);
      ctx.fill();

      // Sparkling tear bubbles
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x - 8, 315, 7, 0, Math.PI * 2);
      ctx.arc(x + 9, 365, 5, 0, Math.PI * 2);
      ctx.fill();

      // Squeezed > < crying eyes
      ctx.strokeStyle = '#1C102B';
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x - side * 42, 224);
      ctx.lineTo(x + side * 26, 252);
      ctx.lineTo(x - side * 42, 280);
      ctx.stroke();
    }
  }

  private drawGlossyAnimeEye(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    side: number,
    expr: FaceExpression
  ) {
    const rx = 56;
    const ry = 66;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFDF9';
    ctx.fill();
    ctx.clip();

    const ig = ctx.createLinearGradient(x, y - ry, x, y + ry);
    ig.addColorStop(0, '#1C1140');
    ig.addColorStop(0.42, this.irisHex);
    ig.addColorStop(0.84, '#67E8F9');
    ig.addColorStop(1, '#D8FFFF');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 46, 56, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(20, 10, 48, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x, y - 34, 62, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#140B2E';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 20, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(185, 255, 255, 0.82)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y + 18, 32, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
    ctx.restore();

    if (expr === 'star') {
      this.drawFourPointStar(ctx, x, y + 4, 24, '#FFF899');
    } else if (expr === 'heart') {
      this.drawHeart(ctx, x, y + 6, 20, '#FF4D8D');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(x - 18, y - 20, 15, 12, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x + 17, y + 16, 6.5, 0, Math.PI * 2);
    ctx.fill();

    this.drawFourPointStar(ctx, x + 20, y - 22, 8, '#FFFFFF');
    ctx.restore();

    ctx.strokeStyle = '#1C102B';
    ctx.lineCap = 'round';
    ctx.lineWidth = 14;
    ctx.beginPath();
    if (expr === 'angry') {
      // Sharp slanted fierce upper lash
      ctx.moveTo(x - side * 50, y - 4);
      ctx.lineTo(x + side * 56, y - 34);
    } else {
      ctx.moveTo(x - side * 52, y - 14);
      ctx.bezierCurveTo(x - side * 24, y - 74, x + side * 28, y - 74, x + side * 56, y - 18);
    }
    ctx.stroke();

    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(x + side * 52, y - 22);
    ctx.lineTo(x + side * 66, y - 34);
    ctx.moveTo(x + side * 55, y - 10);
    ctx.lineTo(x + side * 68, y - 16);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(30, 18, 45, 0.35)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(x, y + 4, 52, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();
  }

  private drawClosedEyes(ctx: CanvasRenderingContext2D, y: number, happyArch: boolean) {
    ctx.strokeStyle = '#1C102B';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const x = side < 0 ? 156 : 356;
      ctx.beginPath();
      ctx.moveTo(x - 48, y + (happyArch ? 12 : 2));
      ctx.quadraticCurveTo(x, y - (happyArch ? 36 : 18), x + 48, y + (happyArch ? 12 : 2));
      ctx.stroke();
    }
  }

  private drawMouth(ctx: CanvasRenderingContext2D, style: 'smile' | 'open_happy' | 'shocked' | 'crying' | 'angry') {
    if (style === 'open_happy') {
      ctx.fillStyle = '#C9385A';
      ctx.beginPath();
      ctx.moveTo(212, 356);
      ctx.quadraticCurveTo(256, 360, 300, 356);
      ctx.quadraticCurveTo(298, 412, 256, 414);
      ctx.quadraticCurveTo(214, 412, 212, 356);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FF8FAB';
      ctx.beginPath();
      ctx.ellipse(256, 400, 26, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(226, 357, 60, 10);

      ctx.strokeStyle = '#4A1F2C';
      ctx.lineWidth = 5;
      ctx.stroke();
    } else if (style === 'shocked') {
      ctx.fillStyle = '#B82E50';
      ctx.beginPath();
      ctx.ellipse(256, 376, 26, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4A1F2C';
      ctx.lineWidth = 6;
      ctx.stroke();
    } else if (style === 'crying') {
      ctx.fillStyle = '#C9385A';
      ctx.beginPath();
      ctx.ellipse(256, 384, 34, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4A1F2C';
      ctx.lineWidth = 6;
      ctx.stroke();
    } else if (style === 'angry') {
      ctx.strokeStyle = '#4A1F2C';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(220, 392);
      ctx.quadraticCurveTo(256, 356, 292, 392);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#4A1F2C';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(222, 364);
      ctx.quadraticCurveTo(256, 394, 290, 364);
      ctx.stroke();
    }
  }

  private drawFourPointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : r * 0.28;
      const a = (i * Math.PI) / 4;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  private drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy + size * 0.8);
    ctx.bezierCurveTo(cx - size * 1.4, cy - size * 0.1, cx - size * 0.7, cy - size * 1.1, cx, cy - size * 0.35);
    ctx.bezierCurveTo(cx + size * 0.7, cy - size * 1.1, cx + size * 1.4, cy - size * 0.1, cx, cy + size * 0.8);
    ctx.fill();
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
