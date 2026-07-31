/* ============================================================================
 *  FLOW-FIELD PATHFINDING
 *  A coarse grid over the arena with a BFS distance-to-player field, so zombies
 *  route AROUND obstacles instead of bunching against them. Fire counts as a
 *  moving obstacle, so they path around that too.
 *
 *  Deliberately free of Phaser and of any scene state: it's plain arrays and
 *  integer math over a grid, which makes it the one piece of gameplay logic that
 *  can be exercised directly.
 * ========================================================================== */

// A blocking prop: centre + half-extent of its square footprint.
export type Solid = { x: number; y: number; half: number };
// A circular hazard (fire) that zombies avoid.
export type Hazard = { x: number; y: number; r: number };

export type Point = { x: number; y: number };

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

export class FlowField {
  readonly cols: number;
  readonly rows: number;

  // Static prop layout (rasterized once at build time).
  private blocked: boolean[];
  // Cells covered by an active fire; rebuilt on every field recompute.
  private fireBlocked: boolean[];
  // BFS distance-to-player per cell (Infinity = unreachable).
  private dist: number[];

  // The player's grid cell last time we built the field, plus the earliest time
  // we'll rebuild again (anti-thrash throttle).
  private fieldCol = -1;
  private fieldRow = -1;
  private recomputeAt = 0;

  // Held BY REFERENCE so hazards added mid-run (an exploding gas can pushes onto
  // this array) are picked up by the next recompute without re-registering.
  private hazards: readonly Hazard[] = [];

  constructor(
    worldSize: number,
    private readonly cell: number,
    private readonly minRecomputeMs: number
  ) {
    this.cols = Math.ceil(worldSize / cell);
    this.rows = Math.ceil(worldSize / cell);
    const n = this.cols * this.rows;
    this.blocked = new Array<boolean>(n).fill(false);
    this.fireBlocked = new Array<boolean>(n).fill(false);
    this.dist = new Array<number>(n).fill(Infinity);
  }

  idx(col: number, row: number): number {
    return row * this.cols + col;
  }

  toCol(x: number): number {
    return clamp(Math.floor(x / this.cell), 0, this.cols - 1);
  }

  toRow(y: number): number {
    return clamp(Math.floor(y / this.cell), 0, this.rows - 1);
  }

  cellCenter(col: number, row: number): Point {
    return {
      x: col * this.cell + this.cell / 2,
      y: row * this.cell + this.cell / 2,
    };
  }

  // Rasterize the static prop layout into the blocked/free grid (done once, after
  // the map is generated). `hazards` is kept by reference -- see the field above.
  build(solids: readonly Solid[], hazards: readonly Hazard[]): void {
    this.blocked.fill(false);
    this.dist.fill(Infinity);
    this.hazards = hazards;
    for (const p of solids) {
      this.fill(
        this.blocked,
        p.x - p.half,
        p.y - p.half,
        p.x + p.half,
        p.y + p.half
      );
    }
  }

  // Force the next update() to recompute even if the player hasn't changed cell.
  // Used when a hazard appears (a gas can explodes) and the field is now stale.
  invalidate(): void {
    this.fieldCol = -1;
  }

  // Recompute the distance field, but only when the player moves to a new grid
  // cell (cheap BFS, but no need to redo it every frame).
  update(playerX: number, playerY: number, now: number): void {
    const pc = this.toCol(playerX);
    const pr = this.toRow(playerY);
    if (pc === this.fieldCol && pr === this.fieldRow) return;
    // Don't thrash the field when the player jitters across a boundary.
    if (this.fieldCol !== -1 && now < this.recomputeAt) return;
    this.recomputeAt = now + this.minRecomputeMs;
    this.fieldCol = pc;
    this.fieldRow = pr;
    this.compute(pc, pr);
  }

  // Given a position, return the world point to move toward: the neighbouring
  // cell with the lowest distance-to-player (i.e. one step downhill).
  target(x: number, y: number, playerX: number, playerY: number): Point {
    const zc = this.toCol(x);
    const zr = this.toRow(y);
    const home = { x: playerX, y: playerY };

    // Close to the player, or no valid field here -> just home in directly.
    if (Math.hypot(x - playerX, y - playerY) < this.cell * 1.6) return home;
    const here = this.dist[this.idx(zc, zr)] ?? Infinity;
    if (here === Infinity) return home;

    let bestDist = here;
    let bestCol = zc;
    let bestRow = zr;
    const neighbors: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    for (const [dc, dr] of neighbors) {
      const nc = zc + dc;
      const nr = zr + dr;
      if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
      const nidx = this.idx(nc, nr);
      // avoid fire too
      if (this.blocked[nidx] || this.fireBlocked[nidx]) continue;
      // For diagonals, don't cut through a blocked/fire corner.
      if (
        dc !== 0 &&
        dr !== 0 &&
        (this.isSolid(zc + dc, zr) || this.isSolid(zc, zr + dr))
      ) {
        continue;
      }
      const nd = this.dist[nidx] ?? Infinity;
      if (nd < bestDist) {
        bestDist = nd;
        bestCol = nc;
        bestRow = nr;
      }
    }

    if (bestCol === zc && bestRow === zr) return home;
    return this.cellCenter(bestCol, bestRow);
  }

  /* ------------------------------ internals ------------------------------ */

  // Blocked by a prop OR by fire.
  private isSolid(col: number, row: number): boolean {
    const i = this.idx(col, row);
    return Boolean(this.blocked[i]) || Boolean(this.fireBlocked[i]);
  }

  // Mark every cell overlapping an axis-aligned box.
  private fill(
    grid: boolean[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const minCol = this.toCol(minX);
    const maxCol = this.toCol(maxX);
    const minRow = this.toRow(minY);
    const maxRow = this.toRow(maxY);
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        grid[this.idx(col, row)] = true;
      }
    }
  }

  // Mark the cells covered by every active fire so the field routes around them.
  private rebuildFireBlocked(): void {
    this.fireBlocked.fill(false);
    for (const f of this.hazards) {
      this.fill(this.fireBlocked, f.x - f.r, f.y - f.r, f.x + f.r, f.y + f.r);
    }
  }

  // BFS outward from the player's cell across free cells (4-connectivity).
  private compute(startCol: number, startRow: number): void {
    // fire is a moving obstacle for pathfinding
    this.rebuildFireBlocked();
    this.dist.fill(Infinity);

    // If the player stands on a blocked cell (edge case), seed from the nearest
    // free neighbour so the field is still usable.
    let sc = startCol;
    let sr = startRow;
    if (this.blocked[this.idx(sc, sr)]) {
      const free = this.nearestFreeCell(sc, sr);
      sc = free.col;
      sr = free.row;
    }

    const queue = [this.idx(sc, sr)];
    this.dist[this.idx(sc, sr)] = 0;
    let head = 0;
    const steps: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (head < queue.length) {
      const cell = queue[head++] ?? 0;
      const col = cell % this.cols;
      const row = Math.floor(cell / this.cols);
      const d = (this.dist[cell] ?? 0) + 1;
      for (const [dc, dr] of steps) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
        const ni = this.idx(nc, nr);
        if (
          this.blocked[ni] ||
          this.fireBlocked[ni] ||
          this.dist[ni] !== Infinity
        ) {
          continue;
        }
        this.dist[ni] = d;
        queue.push(ni);
      }
    }
  }

  private nearestFreeCell(
    col: number,
    row: number
  ): { col: number; row: number } {
    for (let r = 1; r < Math.max(this.cols, this.rows); r++) {
      for (let dc = -r; dc <= r; dc++) {
        for (let dr = -r; dr <= r; dr++) {
          const nc = col + dc;
          const nr = row + dr;
          if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
          if (!this.blocked[this.idx(nc, nr)]) return { col: nc, row: nr };
        }
      }
    }
    return { col, row };
  }
}
