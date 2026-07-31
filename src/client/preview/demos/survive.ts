// Step — SURVIVE: zombies close in from every side; the player kites and shoots
// the nearest one.

import { px } from '../../ui';
import type { Diorama, TickFn, Zombie } from '../Diorama';

export function build(dio: Diorama): TickFn | null {
  dio.hero = dio.makeHero(dio.cx(), dio.cy());
  dio.weapon = dio.makeWeapon();
  dio.reticle = dio.makeReticle();
  dio.spawnZombie();
  dio.spawnZombie();

  let target: Zombie | null = null;

  return (dt) => {
    const hero = dio.hero;
    const reticle = dio.reticle;
    if (!hero || !reticle) return;

    // Keep just one or two zombies on the field at a time.
    dio.spawnAccum += dt;
    if (dio.spawnAccum >= 900 && dio.zombies.length < 2) {
      dio.spawnAccum = 0;
      dio.spawnZombie();
    }

    // Zombies slowly shamble toward the player (the player closes much faster).
    for (const z of dio.zombies) {
      const zdx = hero.x - z.spr.x;
      const zdy = hero.y - z.spr.y;
      const zd = Math.hypot(zdx, zdy) || 1;
      const zStep = (px(12) * dt) / 1000;
      z.spr.x += (zdx / zd) * zStep;
      z.spr.y += (zdy / zd) * zStep;
      z.spr.setFlipX(zdx < 0);
    }

    // Lock onto the CLOSEST zombie (kill the nearest threat first); when it
    // dies, refill so there's always one to chase, and keep firing.
    if (!target || target.hp <= 0 || !dio.zombies.includes(target)) {
      if (dio.zombies.length < 2) dio.spawnZombie();
      target = dio.nearestZombie(hero.x, hero.y);
    }

    if (target) {
      // Cursor glides onto the target zombie.
      reticle.x += (target.spr.x - reticle.x) * Math.min(1, (dt * 6) / 1000);
      reticle.y += (target.spr.y - reticle.y) * Math.min(1, (dt * 6) / 1000);

      // Player follows the cursor toward that zombie.
      const dx = reticle.x - hero.x;
      const dy = reticle.y - hero.y;
      const d = Math.hypot(dx, dy);
      if (d > 1) {
        const stepLen = Math.min(d, (px(115) * dt) / 1000);
        hero.x += (dx / d) * stepLen;
        hero.y += (dy / d) * stepLen;
        if (Math.abs(dx) > 0.5) hero.setFlipX(dx < 0);
      }

      // Gun aims at and fires on the target.
      const aim = Math.atan2(target.spr.y - hero.y, target.spr.x - hero.x);
      dio.aimWeapon(aim);
      dio.fireAccum += dt;
      if (dio.fireAccum >= 180) {
        dio.fireAccum = 0;
        dio.spawnBullet(
          hero.x + Math.cos(aim) * px(18),
          hero.y + Math.sin(aim) * px(18),
          aim
        );
      }
    }

    dio.advanceBullets(dt);
    dio.resolveBulletHits();
  };
}
