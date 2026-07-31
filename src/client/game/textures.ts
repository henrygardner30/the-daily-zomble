/* ============================================================================
 *  GENERATED GAMEPLAY TEXTURES
 *  Small shapes composed at runtime rather than shipped as pngs: the bullet,
 *  raindrop, muzzle flash, gore particle, the fog vignette, and the powerup
 *  icons/halos. (The loaded pixel-art sprites are handled in assets.ts.)
 * ========================================================================== */

import * as Phaser from 'phaser';

export function makeGameTextures(scene: Phaser.Scene): void {
  const g = scene.add.graphics();

  // Bullet: small yellow dot. (Player/zombie/crate/etc. are loaded sprites.)
  g.fillStyle(0xfde047, 1);
  g.fillCircle(5, 5, 5);
  g.generateTexture('bullet', 10, 10);
  g.clear();

  // Raindrop: thin pale streak.
  g.fillStyle(0x9bd2ff, 1);
  g.fillRect(0, 0, 2, 10);
  g.generateTexture('raindrop', 2, 10);
  g.clear();

  // Muzzle flash: white blob (drawn additively for a bright pop).
  g.fillStyle(0xffffff, 1);
  g.fillCircle(10, 10, 10);
  g.generateTexture('flash', 20, 20);
  g.clear();

  // Gore particle for the kill burst: small dark-red dot.
  g.fillStyle(0x8a1414, 1);
  g.fillCircle(3, 3, 3);
  g.generateTexture('gore', 6, 6);
  g.destroy();

  makePickupTextures(scene);

  // Fog vision overlay: a radial gradient, clear in the middle, dark at edges.
  const canvas = scene.textures.createCanvas('vignette', 256, 256);
  if (canvas) {
    const ctx = canvas.context;
    const grd = ctx.createRadialGradient(128, 128, 12, 128, 128, 132);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(0.16, 'rgba(0,0,0,0)');
    grd.addColorStop(0.42, 'rgba(0,0,0,0.85)');
    grd.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 256, 256);
    canvas.refresh();
  }
}

// Canvas (not Graphics) so the icons get real outlines and a soft radial halo.
function makePickupTextures(scene: Phaser.Scene): void {
  const heart = scene.textures.createCanvas('pu_heart', 28, 28);
  if (heart) {
    const c = heart.context;
    c.beginPath();
    c.moveTo(14, 25);
    c.bezierCurveTo(-1, 14.5, 4.5, 3, 14, 9.5);
    c.bezierCurveTo(23.5, 3, 29, 14.5, 14, 25);
    c.closePath();
    c.fillStyle = '#ef4444';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#2a0708';
    c.stroke();
    // specular dot, so it doesn't read as a flat blob
    c.beginPath();
    c.arc(9.5, 10, 2.1, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.fill();
    heart.refresh();
  }

  const shield = scene.textures.createCanvas('pu_shield', 28, 28);
  if (shield) {
    const c = shield.context;
    c.beginPath();
    c.moveTo(14, 2.5);
    c.lineTo(25, 7);
    c.lineTo(25, 14.5);
    c.quadraticCurveTo(25, 22.5, 14, 26);
    c.quadraticCurveTo(3, 22.5, 3, 14.5);
    c.lineTo(3, 7);
    c.closePath();
    c.fillStyle = '#38bdf8';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#06283d';
    c.stroke();
    // lit left half, so the crest has some depth
    c.beginPath();
    c.moveTo(14, 5);
    c.lineTo(14, 23);
    c.quadraticCurveTo(5.5, 20.5, 5.5, 14.5);
    c.lineTo(5.5, 8.5);
    c.closePath();
    c.fillStyle = 'rgba(255,255,255,0.28)';
    c.fill();
    shield.refresh();
  }

  // Ground glow behind a pickup (tinted per kind at spawn).
  const halo = scene.textures.createCanvas('pu_halo', 64, 64);
  if (halo) {
    const c = halo.context;
    const grd = c.createRadialGradient(32, 32, 2, 32, 32, 31);
    grd.addColorStop(0, 'rgba(255,255,255,0.85)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.22)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grd;
    c.fillRect(0, 0, 64, 64);
    halo.refresh();
  }

  // The equipped shield: a ring around the player with a faint inner fill.
  const bubble = scene.textures.createCanvas('pu_bubble', 64, 64);
  if (bubble) {
    const c = bubble.context;
    const grd = c.createRadialGradient(32, 32, 12, 32, 32, 29);
    grd.addColorStop(0, 'rgba(56,189,248,0)');
    grd.addColorStop(0.72, 'rgba(56,189,248,0.16)');
    grd.addColorStop(1, 'rgba(125,211,252,0.42)');
    c.fillStyle = grd;
    c.beginPath();
    c.arc(32, 32, 29, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = 'rgba(186,230,253,0.95)';
    c.beginPath();
    c.arc(32, 32, 28, 0, Math.PI * 2);
    c.stroke();
    bubble.refresh();
  }
}
