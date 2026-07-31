// Step — MOVE & FIRE: point the cursor; the player always follows it around the
// ring AND fires straight at it, so steering sweeps the shots all around.

import { px } from '../../ui';
import type { Diorama, TickFn } from '../Diorama';

export function build(dio: Diorama): TickFn | null {
  const r = dio.orbitR();
  dio.setupOrbit(r, r, 1000);
  dio.weapon = dio.makeWeapon();

  return (dt) => {
    dio.updateOrbit();
    const hero = dio.hero;
    const reticle = dio.reticle;
    if (!hero || !reticle) return;

    // Gun aims and fires straight at the cursor.
    const aim = Math.atan2(reticle.y - hero.y, reticle.x - hero.x);
    dio.aimWeapon(aim);
    dio.fireAccum += dt;
    if (dio.fireAccum >= 120) {
      dio.fireAccum = 0;
      dio.spawnBullet(
        hero.x + Math.cos(aim) * px(18),
        hero.y + Math.sin(aim) * px(18),
        aim
      );
    }
    dio.advanceBullets(dt);
  };
}
