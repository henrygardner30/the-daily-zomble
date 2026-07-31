/* ============================================================================
 *  DAILY MAP BUILDER
 *  Generates the arena: the crossroads, themed prop clusters ("places"), road
 *  wrecks, signs, trees, ground scatter, fire hazards, gas cans and puddles.
 *
 *  Every placement here is driven by Math.random, which the caller PATCHES to a
 *  day-seeded PRNG for the duration of build() (see withSeededRandom) -- that's
 *  what makes everyone's map identical on a given day. Nothing outside build()
 *  may depend on that patch.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { WeatherId } from '../modifiers';
import { createFire, fireHarmRadius } from './fire';
import type { Hazard, Solid } from './FlowField';
import {
  BUILDINGS,
  CRATE_SIZE,
  DECO_COUNT,
  DECO_RADIUS,
  FIRE_COUNT,
  FIRE_PLACE_RADIUS,
  GAS_CAN_COUNT,
  GAS_CAN_SCALE,
  GAS_PUMP_HALF,
  GAS_PUMP_SCALE,
  OBSTACLE_COUNT,
  OBSTACLE_HALF,
  OBSTACLE_RADIUS,
  OBSTACLE_SCALE,
  OBSTACLE_TEXTURES,
  PUDDLE_COUNT,
  PUDDLE_PLACE_RADIUS,
  PUDDLE_SCALE,
  PUDDLE_TEXTURES,
  ROAD_HALF,
  ROAD_SCALE,
  ROAD_W,
  ROADBLOCK_HALF,
  ROADBLOCK_RADIUS,
  ROADBLOCK_SCALE,
  SIGN_HALF,
  SIGN_SCALE,
  SODA_SCALE,
  SODA_TEXTURES,
  SPAWN_CLEAR_RADIUS,
  TRACTOR_HALF,
  TRACTOR_SCALE,
  TREE_COUNT,
  TREES_HALF,
  TREES_SCALE,
  WORLD_SIZE,
  WRECK_HALF,
  WRECK_PLACE_RADIUS,
  WRECK_SIZE,
  WRECK_TEX_W,
  WRECK_TEXTURES,
} from './tuning';

// A circular keep-out footprint, so no two placed sprites overlap.
export type Footprint = { x: number; y: number; r: number };

export type MapContext = {
  scene: Phaser.Scene;
  // Blocking props are added to this group (colliders live on the scene).
  obstacles: Phaser.Physics.Arcade.StaticGroup;
  // Shootable gas cans get their own group so bullets can single them out.
  gasCans: Phaser.Physics.Arcade.StaticGroup;
  // Puddles are rain-only.
  weather: WeatherId;
};

export type BuiltMap = {
  // Blocking props (+ half-size) for the minimap and the nav grid.
  solids: Solid[];
  // Every footprint claimed during generation.
  placed: Footprint[];
  // Fire hazards (r = harm radius).
  fireSpots: Hazard[];
  // Rain puddles (slip zones).
  puddleSpots: Hazard[];
};

// Run `fn` with Math.random replaced by a deterministic day-seeded stream, then
// restore it. Phaser.Math.* and Utils.Array.Shuffle route through Math.random, so
// this seeds the ENTIRE layout. Kept as an explicit wrapper at the call site
// because patching a global is exactly the kind of thing that should be visible.
export function withSeededRandom<T>(rng: () => number, fn: () => T): T {
  const real = Math.random;
  Math.random = rng;
  try {
    return fn();
  } finally {
    Math.random = real;
  }
}

export class MapBuilder {
  private readonly scene: Phaser.Scene;
  private readonly obstacles: Phaser.Physics.Arcade.StaticGroup;
  private readonly gasCans: Phaser.Physics.Arcade.StaticGroup;
  private readonly weather: WeatherId;

  private solids: Solid[] = [];
  private placed: Footprint[] = [];
  private fireSpots: Hazard[] = [];
  private puddleSpots: Hazard[] = [];

  constructor(ctx: MapContext) {
    this.scene = ctx.scene;
    this.obstacles = ctx.obstacles;
    this.gasCans = ctx.gasCans;
    this.weather = ctx.weather;
  }

  // Generate the whole arena. Call inside withSeededRandom().
  build(): BuiltMap {
    // cosmetic crossroads laid over the dirt
    this.spawnRoads();
    // themed "places" (farm / junkyard / graveyard / roadside / grove)
    this.spawnClusters();
    // a few stragglers in the open between clusters
    this.spawnObstacles();
    // sparse field trees
    this.spawnTrees();
    // broken cars / barrels / roadblocks ON the road
    this.spawnRoadObstacles();
    // intact + broken traffic signs on the road shoulder
    this.spawnTrafficSigns();
    // a couple standalone shootable gas cans
    this.spawnGasCans();
    // slip hazards (rain only)
    this.spawnPuddles();
    // ground scatter, placed AFTER obstacles so nothing overlaps
    this.spawnDecorations();
    // a few stray soda cans across the map (walk-over)
    this.scatterMapSodas();
    // animated fire hazards
    this.spawnFires();

    return {
      solids: this.solids,
      placed: this.placed,
      fireSpots: this.fireSpots,
      puddleSpots: this.puddleSpots,
    };
  }

  // Scatter individual, NON-touching crates around the arena as cover. Each is a
  // discrete obstacle (so distinct sprites can drop in later without overlap).
  // Later this becomes the seeded, themed daily map layout (Step 4).
  private spawnObstacles(): void {
    const margin = CRATE_SIZE;
    const center = WORLD_SIZE / 2;

    let placed = 0;
    let attempts = 0;
    while (placed < OBSTACLE_COUNT && attempts < OBSTACLE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(margin, WORLD_SIZE - margin);
      const y = Phaser.Math.Between(margin, WORLD_SIZE - margin);

      // Don't box the player in at spawn.
      if (
        Phaser.Math.Distance.Between(x, y, center, center) < SPAWN_CLEAR_RADIUS
      )
        continue;

      // Reject if it would overlap anything already placed (no touching sprites).
      if (!this.canPlace(x, y, OBSTACLE_RADIUS)) continue;

      // Random apocalypse object (barrel / tree / hay bale), scaled up from its
      // 16px pixel art with a matching collision body.
      const tex =
        OBSTACLE_TEXTURES[
          Phaser.Math.Between(0, OBSTACLE_TEXTURES.length - 1)
        ] ?? 'barrel';
      const obj = this.obstacles.create(x, y, tex);
      obj.setDepth(1).setScale(OBSTACLE_SCALE);
      obj.refreshBody();
      this.solids.push({ x, y, half: OBSTACLE_HALF });
      this.placed.push({ x, y, r: OBSTACLE_RADIUS });
      placed += 1;
    }

    // Recompute static body positions/sizes after placement.
    this.obstacles.refresh();
  }

  // A cosmetic crossroads (no collision): a vertical + horizontal road from the
  // modular tileset, with a clean asphalt junction and a manhole at the centre.
  private spawnRoads(): void {
    const cx = WORLD_SIZE / 2;
    const cy = WORLD_SIZE / 2;

    // Vertical road tiles down the world; horizontal road tiles across it.
    this.scene.add
      .tileSprite(cx, cy, ROAD_W, WORLD_SIZE, 'road_v')
      .setTileScale(ROAD_SCALE)
      .setDepth(-9);
    this.scene.add
      .tileSprite(cx, cy, WORLD_SIZE, ROAD_W, 'road_h')
      .setTileScale(ROAD_SCALE)
      .setDepth(-9);
    // Plain asphalt patch hides the messy overlap, then a manhole anchors it.
    this.scene.add
      .tileSprite(cx, cy, ROAD_W, ROAD_W, 'road_fill')
      .setTileScale(ROAD_SCALE)
      .setDepth(-8);
    this.scene.add.image(cx, cy, 'manhole').setScale(ROAD_SCALE).setDepth(-7);
  }

  // True if (x,y) within r falls on either road band (so props stay off roads).
  private onRoad(x: number, y: number, r: number): boolean {
    const c = WORLD_SIZE / 2;
    return Math.abs(x - c) < ROAD_HALF + r || Math.abs(y - c) < ROAD_HALF + r;
  }

  // Solid obstacles ON the road so it isn't a clear runway: broken-down cars,
  // hazard barrels, and a few roadblock fences. They feed the nav grid (built
  // after) so zombies path around them.
  private spawnRoadObstacles(): void {
    const center = WORLD_SIZE / 2;
    type RoadProp = {
      tex: string;
      scale: number;
      half: number;
      radius: number;
      count: number;
    };
    const props: RoadProp[] = [
      {
        tex: 'wreck',
        scale: WRECK_SIZE / WRECK_TEX_W,
        half: WRECK_HALF,
        radius: WRECK_PLACE_RADIUS,
        count: 3,
      },
      {
        tex: 'barrel',
        scale: OBSTACLE_SCALE,
        half: OBSTACLE_HALF,
        radius: OBSTACLE_RADIUS,
        count: 3,
      },
      {
        tex: 'fence',
        scale: OBSTACLE_SCALE,
        half: OBSTACLE_HALF,
        radius: OBSTACLE_RADIUS,
        count: 2,
      },
      {
        tex: 'road_block',
        scale: ROADBLOCK_SCALE,
        half: ROADBLOCK_HALF,
        radius: ROADBLOCK_RADIUS,
        count: Phaser.Math.Between(1, 2),
      },
    ];
    for (const pr of props) {
      let made = 0;
      let attempts = 0;
      while (made < pr.count && attempts < pr.count * 60) {
        attempts += 1;
        const vertical = Math.random() < 0.5;
        const lane = Phaser.Math.Between(-ROAD_HALF + 22, ROAD_HALF - 22);
        const along = Phaser.Math.Between(180, WORLD_SIZE - 180);
        const x = vertical ? center + lane : along;
        const y = vertical ? along : center + lane;
        if (
          Phaser.Math.Distance.Between(x, y, center, center) <
          SPAWN_CLEAR_RADIUS + 40
        )
          continue;
        if (!this.clearOfPlaced(x, y, pr.radius)) continue;

        const tex =
          pr.tex === 'wreck'
            ? (WRECK_TEXTURES[
                Phaser.Math.Between(0, WRECK_TEXTURES.length - 1)
              ] ?? 'wreck')
            : pr.tex;
        const obj = this.obstacles.create(x, y, tex);
        obj.setDepth(1).setScale(pr.scale);
        if (pr.tex === 'wreck') obj.setFlipX(Math.random() < 0.5);
        obj.refreshBody();
        this.solids.push({ x, y, half: pr.half });
        this.placed.push({ x, y, r: pr.radius });
        made += 1;
      }
    }
  }

  // Traffic signs just OFF the road shoulder: intact ones near the edge, broken
  // ones knocked farther out into the dirt. Solid (thin pole), so zombies path
  // around them too.
  private spawnTrafficSigns(): void {
    const center = WORLD_SIZE / 2;
    // [texture, perpendicular distance from the centerline] -- broken sits farther off.
    const signs: [string, number][] = [
      ['traffic_sign', ROAD_HALF + 30],
      ['traffic_sign', ROAD_HALF + 34],
      ['broken_traffic_sign', ROAD_HALF + 90],
      ['broken_traffic_sign', ROAD_HALF + 96],
    ];
    for (const [tex, dist] of signs) {
      let placed = false;
      for (let attempts = 0; attempts < 60 && !placed; attempts++) {
        const vertical = Math.random() < 0.5;
        const side = Math.random() < 0.5 ? -1 : 1;
        const along = Phaser.Math.Between(180, WORLD_SIZE - 180);
        const x = vertical ? center + side * dist : along;
        const y = vertical ? along : center + side * dist;
        if (
          Phaser.Math.Distance.Between(x, y, center, center) <
          SPAWN_CLEAR_RADIUS + 40
        )
          continue;
        if (!this.clearOfPlaced(x, y, SIGN_HALF + 14)) continue;
        const obj = this.obstacles.create(x, y, tex);
        obj
          .setDepth(2)
          .setScale(SIGN_SCALE)
          .setFlipX(Math.random() < 0.5);
        obj.refreshBody();
        this.solids.push({ x, y, half: SIGN_HALF });
        this.placed.push({ x, y, r: SIGN_HALF + 14 });
        placed = true;
      }
    }
  }

  private spawnClusters(): void {
    const count = Phaser.Math.Between(3, 5);
    // Always include the two building landmarks; fill the rest from the set.
    const extras = ['junkyard', 'graveyard', 'grove'];
    Phaser.Utils.Array.Shuffle(extras);
    const themes = [
      'farm',
      'roadside',
      ...extras.slice(0, Math.max(0, count - 2)),
    ];
    Phaser.Utils.Array.Shuffle(themes);

    const centers: { x: number; y: number }[] = [];
    for (const theme of themes) {
      const c = this.pickClusterCenter(centers);
      if (!c) continue;
      centers.push(c);
      this.buildCluster(theme, c.x, c.y);
    }
  }

  // A spot for a cluster: off the road, off the spawn area, spaced from others.
  private pickClusterCenter(
    existing: { x: number; y: number }[]
  ): { x: number; y: number } | null {
    const center = WORLD_SIZE / 2;
    for (let i = 0; i < 160; i++) {
      const x = Phaser.Math.Between(260, WORLD_SIZE - 260);
      const y = Phaser.Math.Between(260, WORLD_SIZE - 260);
      if (
        Phaser.Math.Distance.Between(x, y, center, center) <
        SPAWN_CLEAR_RADIUS + 150
      )
        continue;
      if (this.onRoad(x, y, 130)) continue;
      if (
        existing.some((e) => Phaser.Math.Distance.Between(x, y, e.x, e.y) < 420)
      )
        continue;
      return { x, y };
    }
    return null;
  }

  private buildCluster(theme: string, cx: number, cy: number): void {
    if (theme === 'farm') this.clusterFarm(cx, cy);
    else if (theme === 'roadside') this.clusterRoadside(cx, cy);
    else if (theme === 'junkyard') this.clusterJunkyard(cx, cy);
    else if (theme === 'graveyard') this.clusterGraveyard(cx, cy);
    else if (theme === 'grove') this.clusterGrove(cx, cy);
  }

  // Solid prop, only if the spot is open + off the road. Returns success.
  private placeProp(
    tex: string,
    x: number,
    y: number,
    scale: number,
    half: number,
    radius: number,
    flipX = false
  ): boolean {
    if (x < 50 || x > WORLD_SIZE - 50 || y < 50 || y > WORLD_SIZE - 50)
      return false;
    if (this.onRoad(x, y, radius) || !this.clearOfPlaced(x, y, radius))
      return false;
    const o = this.obstacles.create(x, y, tex);
    o.setDepth(1).setScale(scale).setFlipX(flipX);
    o.refreshBody();
    if (tex === 'tree' || tex === 'group_of_trees')
      this.roundFoliageBody(o, half);
    this.solids.push({ x, y, half });
    this.placed.push({ x, y, r: radius });
    return true;
  }

  // Non-solid ground decoration (walk-over), e.g. graveyard tombstones.
  private placeDeco(
    tex: string,
    x: number,
    y: number,
    scale: number,
    radius: number
  ): void {
    if (this.onRoad(x, y, radius) || !this.clearOfPlaced(x, y, radius)) return;
    this.scene.add.image(x, y, tex).setDepth(-5).setScale(scale).setAlpha(0.92);
    this.placed.push({ x, y, r: radius });
  }

  // Deliberately-positioned solid set piece (no road/overlap rejection -- the
  // cluster layouts hand-place these so they don't clash). Collider matches the
  // scaled sprite, so the player can't walk across it.
  private placeSolid(
    tex: string,
    x: number,
    y: number,
    scale: number,
    half: number,
    flipX = false
  ): void {
    const o = this.obstacles.create(x, y, tex);
    o.setDepth(2).setScale(scale).setFlipX(flipX);
    o.refreshBody();
    if (tex === 'tree' || tex === 'group_of_trees')
      this.roundFoliageBody(o, half);
    this.solids.push({ x, y, half });
    this.placed.push({ x, y, r: half + 8 });
  }

  // Foliage (individual trees + the dense grove clump) has a wide canopy but should
  // only block at its base. The auto-fitted static body is the full SQUARE of the
  // scaled sprite, so its corners jut past the round canopy in open ground -- and for
  // the grove clump the square (~134px) is wider than the intended `half` footprint,
  // squeezing the gaps to the ring trees until the player can't fit and WEDGES. Swap
  // in a ROUND body sized to `half`, centered on the sprite: it matches what you see,
  // and a circle always lets the player slide past instead of catching on a corner.
  private roundFoliageBody(
    o: Phaser.Physics.Arcade.Sprite,
    half: number
  ): void {
    const body = o.body as Phaser.Physics.Arcade.StaticBody;
    const off = Math.max(0, o.displayWidth / 2 - half);
    body.setCircle(half, off, off);
  }

  // Litter a soda can or two (walk-over) on the gas-station forecourt.
  private scatterSodas(cx: number, cy: number): void {
    const offs: [number, number][] = [
      [-62, 124],
      [56, 118],
      [-18, 168],
      [40, 158],
    ];
    Phaser.Utils.Array.Shuffle(offs);
    // put at most 2 for now so it isnt too much
    const n = Phaser.Math.Between(1, 2);
    for (let i = 0; i < n; i++) {
      const [dx, dy] = offs[i] ?? [0, 130];
      const tex =
        SODA_TEXTURES[Phaser.Math.Between(0, SODA_TEXTURES.length - 1)] ??
        'soda1';
      this.scene.add
        .image(cx + dx, cy + dy, tex)
        .setDepth(-4)
        .setScale(SODA_SCALE);
    }
  }

  // A few stray soda cans scattered randomly across the map (walk-over litter).
  private scatterMapSodas(): void {
    const center = WORLD_SIZE / 2;
    const target = Phaser.Math.Between(2, 4);
    let made = 0;
    let attempts = 0;
    while (made < target && attempts < target * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(120, WORLD_SIZE - 120);
      const y = Phaser.Math.Between(120, WORLD_SIZE - 120);
      if (
        Phaser.Math.Distance.Between(x, y, center, center) < SPAWN_CLEAR_RADIUS
      )
        continue;
      if (this.onRoad(x, y, 20) || !this.clearOfPlaced(x, y, 26)) continue;
      const tex =
        SODA_TEXTURES[Phaser.Math.Between(0, SODA_TEXTURES.length - 1)] ??
        'soda1';
      this.scene.add.image(x, y, tex).setDepth(-4).setScale(SODA_SCALE);
      this.placed.push({ x, y, r: 18 });
      made += 1;
    }
  }

  // A building landmark (always placed; clusters are spaced so they don't clash).
  // The visual is an image; collision is an invisible box covering nearly the
  // whole footprint (roof included) so the player can't walk onto it.
  private placeBuilding(tex: string, x: number, y: number): void {
    const t = BUILDINGS.find((b) => b.tex === tex);
    if (!t) return;
    const dispH = (t.disp * t.h) / t.w;
    const bx = Phaser.Math.Clamp(x, t.disp / 2, WORLD_SIZE - t.disp / 2);
    const by = Phaser.Math.Clamp(y, dispH / 2, WORLD_SIZE - dispH / 2);
    this.scene.add
      .image(bx, by, tex)
      .setScale(t.disp / t.w)
      .setDepth(2);
    const colW = t.disp * 0.9;
    const colH = dispH * 0.96;
    const colY = by + dispH * 0.01;
    this.obstacles
      .create(bx, colY, 'flash')
      .setVisible(false)
      .setDisplaySize(colW, colH)
      .refreshBody();
    this.solids.push({ x: bx, y: colY, half: Math.min(colW, colH) / 2 });
    this.placed.push({ x: bx, y: by, r: (Math.max(t.disp, dispH) / 2) * 1.05 });
  }

  private placeGasCanAt(x: number, y: number): void {
    if (this.onRoad(x, y, 30) || !this.clearOfPlaced(x, y, 30)) return;
    const can = this.gasCans.create(x, y, 'gas_can');
    can.setScale(GAS_CAN_SCALE).setDepth(3).refreshBody();
    this.placed.push({ x, y, r: 30 });
  }

  private clusterFarm(cx: number, cy: number): void {
    this.placeBuilding('barn_red', cx, cy);
    // hay stacked beside the barn (a neat 2x2) -- all walk-around, nothing enclosed
    for (let i = 0; i < 4; i++) {
      this.placeProp(
        'haybale',
        cx + 120 + (i % 2) * 56,
        cy - 28 + Math.floor(i / 2) * 56,
        OBSTACLE_SCALE,
        OBSTACLE_HALF,
        OBSTACLE_RADIUS - 6
      );
    }
    this.placeProp(
      'scarecrow',
      cx - 120,
      cy + 90,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    // higher up than the barn so there's a walkable gap between the two hitboxes
    this.placeProp(
      'scarecrow',
      cx - 60,
      cy - 170,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    this.placeProp(
      'tree',
      cx + 130,
      cy + 130,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    // a tractor parked in front of the barn (solid -- can't drive/walk through it)
    this.placeSolid('tractor', cx, cy + 160, TRACTOR_SCALE, TRACTOR_HALF);
  }

  private clusterRoadside(cx: number, cy: number): void {
    this.placeBuilding('gas', cx, cy);
    // two fuel pumps side by side on the forecourt (in front of the station)
    this.placeSolid(
      'gas_pump',
      cx - 30,
      cy + 135,
      GAS_PUMP_SCALE,
      GAS_PUMP_HALF
    );
    this.placeSolid(
      'gas_pump',
      cx + 30,
      cy + 135,
      GAS_PUMP_SCALE,
      GAS_PUMP_HALF
    );
    // soda-can litter on the ground around the forecourt (walk-over)
    this.scatterSodas(cx, cy);
    this.placeSolid('barrel', cx - 150, cy + 20, OBSTACLE_SCALE, OBSTACLE_HALF);
    this.placeSolid('barrel', cx - 150, cy - 35, OBSTACLE_SCALE, OBSTACLE_HALF);
    this.placeGasCanAt(cx + 150, cy - 40);
  }

  private clusterJunkyard(cx: number, cy: number): void {
    const wscale = WRECK_SIZE / WRECK_TEX_W;
    const offs: [number, number][] = [
      [0, 0],
      [85, 45],
      [-65, 60],
      [35, -75],
    ];
    for (const [dx, dy] of offs) {
      const wtex =
        WRECK_TEXTURES[Phaser.Math.Between(0, WRECK_TEXTURES.length - 1)] ??
        'wreck';
      this.placeProp(
        wtex,
        cx + dx,
        cy + dy,
        wscale,
        WRECK_HALF,
        WRECK_PLACE_RADIUS,
        Math.random() < 0.5
      );
    }
    for (let i = 0; i < 3; i++) {
      this.placeProp(
        'barrel',
        cx - 120 + i * 60,
        cy + 120,
        OBSTACLE_SCALE,
        OBSTACLE_HALF,
        OBSTACLE_RADIUS
      );
    }
    this.placeGasCanAt(cx - 35, cy - 35);
    this.placeGasCanAt(cx + 95, cy + 95);
  }

  private clusterGraveyard(cx: number, cy: number): void {
    // tombstones in tidy rows (walk-over decorations) -- a cleared plot, no fence
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 4; col++) {
        this.placeDeco(
          'tombstone',
          cx - 90 + col * 58,
          cy - 55 + r * 55,
          3,
          24
        );
      }
    }
    this.placeProp(
      'tree',
      cx + 150,
      cy - 100,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    this.placeProp(
      'tree',
      cx - 150,
      cy + 110,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
  }

  private clusterGrove(cx: number, cy: number): void {
    // a dense group-of-trees clump at the heart of the grove (solid -- no walking
    // through it), ringed by individual trees pushed out so they don't overlap.
    this.placeSolid('group_of_trees', cx, cy, TREES_SCALE, TREES_HALF);
    const offs: [number, number][] = [
      [120, 40],
      [-110, 60],
      [55, -120],
      [-80, -95],
      [130, -40],
    ];
    for (const [dx, dy] of offs) {
      this.placeProp(
        'tree',
        cx + dx,
        cy + dy,
        OBSTACLE_SCALE,
        OBSTACLE_HALF,
        OBSTACLE_RADIUS - 8
      );
    }
  }

  private spawnTrees(): void {
    let made = 0;
    let attempts = 0;
    while (made < TREE_COUNT && attempts < TREE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(CRATE_SIZE, WORLD_SIZE - CRATE_SIZE);
      const y = Phaser.Math.Between(CRATE_SIZE, WORLD_SIZE - CRATE_SIZE);
      const c = WORLD_SIZE / 2;
      if (Phaser.Math.Distance.Between(x, y, c, c) < SPAWN_CLEAR_RADIUS)
        continue;
      if (!this.canPlace(x, y, OBSTACLE_RADIUS)) continue;

      const o = this.obstacles.create(x, y, 'tree');
      o.setDepth(1).setScale(OBSTACLE_SCALE).refreshBody();
      this.roundFoliageBody(o, OBSTACLE_HALF);
      this.solids.push({ x, y, half: OBSTACLE_HALF });
      this.placed.push({ x, y, r: OBSTACLE_RADIUS });
      made += 1;
    }
  }

  // Scatter animated fires (each = a flame emitter + rising smoke). Recorded as
  // damage hazards.
  private spawnFires(): void {
    const margin = 80;
    const center = WORLD_SIZE / 2;
    let made = 0;
    let attempts = 0;
    while (made < FIRE_COUNT && attempts < FIRE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(margin, WORLD_SIZE - margin);
      const y = Phaser.Math.Between(margin, WORLD_SIZE - margin);
      if (
        Phaser.Math.Distance.Between(x, y, center, center) < SPAWN_CLEAR_RADIUS
      )
        continue;
      if (!this.canPlace(x, y, FIRE_PLACE_RADIUS)) continue;

      const fire = createFire(this.scene, x, y);
      this.placed.push({ x, y, r: FIRE_PLACE_RADIUS });
      // Harm radius = the flame's own footprint + the player's hitbox, so any
      // touch (not just dead-center) burns.
      this.fireSpots.push({ x, y, r: fireHarmRadius(fire) });
      made += 1;
    }
  }

  // Scatter shootable gas cans (off-road, not overlapping other props).
  private spawnGasCans(): void {
    let made = 0;
    let attempts = 0;
    while (made < GAS_CAN_COUNT && attempts < GAS_CAN_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(60, WORLD_SIZE - 60);
      const y = Phaser.Math.Between(60, WORLD_SIZE - 60);
      if (
        Phaser.Math.Distance.Between(x, y, WORLD_SIZE / 2, WORLD_SIZE / 2) <
        SPAWN_CLEAR_RADIUS
      )
        continue;
      if (!this.canPlace(x, y, 30)) continue;
      const can = this.gasCans.create(x, y, 'gas_can');
      can.setScale(GAS_CAN_SCALE).setDepth(3).refreshBody();
      this.placed.push({ x, y, r: 30 });
      made += 1;
    }
  }

  // Rain puddles. They sit on the floor OR the road -- just not on props/buildings
  // (clearOfPlaced) -- so nothing weird like a puddle on a roof.
  private spawnPuddles(): void {
    if (this.weather !== 'rain') return;
    let made = 0;
    let attempts = 0;
    while (made < PUDDLE_COUNT && attempts < PUDDLE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(40, WORLD_SIZE - 40);
      const y = Phaser.Math.Between(40, WORLD_SIZE - 40);
      if (!this.clearOfPlaced(x, y, PUDDLE_PLACE_RADIUS)) continue;
      const tex =
        PUDDLE_TEXTURES[Phaser.Math.Between(0, PUDDLE_TEXTURES.length - 1)] ??
        'puddle1';
      const pud = this.scene.add
        .image(x, y, tex)
        .setScale(PUDDLE_SCALE)
        .setDepth(-6)
        .setAlpha(0.85);
      this.placed.push({ x, y, r: PUDDLE_PLACE_RADIUS });
      this.puddleSpots.push({ x, y, r: pud.displayWidth * 0.5 + 10 });
      made += 1;
    }
  }

  // True if a circle (x,y,r) doesn't overlap anything already placed.
  private canPlace(x: number, y: number, r: number): boolean {
    if (this.onRoad(x, y, r)) return false;
    return this.clearOfPlaced(x, y, r);
  }

  // Overlap-only check (ignores roads) -- used for things that go ON the road.
  private clearOfPlaced(x: number, y: number, r: number): boolean {
    for (const p of this.placed) {
      if (Phaser.Math.Distance.Between(x, y, p.x, p.y) < p.r + r) return false;
    }
    return true;
  }

  // Scatter run-over ground decorations (blood stains + tombstones) beneath
  // everything, none overlapping obstacles or each other.
  private spawnDecorations(): void {
    const scatter = (
      count: number,
      key: string,
      scale: number,
      rotate: boolean
    ) => {
      let made = 0;
      let attempts = 0;
      while (made < count && attempts < count * 40) {
        attempts += 1;
        const x = Phaser.Math.Between(40, WORLD_SIZE - 40);
        const y = Phaser.Math.Between(40, WORLD_SIZE - 40);
        if (!this.canPlace(x, y, DECO_RADIUS)) continue;

        const img = this.scene.add
          .image(x, y, key)
          .setDepth(-5)
          .setScale(scale)
          .setAlpha(0.9);
        if (rotate) img.setRotation(Math.random() * Math.PI * 2);
        this.placed.push({ x, y, r: DECO_RADIUS });
        made += 1;
      }
    };
    scatter(DECO_COUNT, 'blood', 3.5, true);
    scatter(6, 'tombstone', 3, false);
  }
}
