import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Runs the Phaser game in a plain browser (no Reddit/Devvit). The server API and
// the Devvit client SDK are mocked so the full flow (daily -> tutorial -> play ->
// death screen + #1 pick) works locally.
const projectRoot = dirname(fileURLToPath(import.meta.url));

// Fake server responses for /api/*.
function mockApi(): Plugin {
  const json = (res: { setHeader: (k: string, v: string) => void; end: (s: string) => void }, body: unknown) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  };

  const SLOTS = ['weapon', 'weather', 'fireDir', 'health'];
  const baseConfig: Record<string, string> = { weapon: 'pistol', weather: 'clear', fireDir: 'up', health: '5' };
  // Valid values per slot -- used to apply ?weapon=...&weather=... overrides for
  // local testing of different settings.
  const VALID: Record<string, string[]> = {
    weapon: ['pistol', 'railgun', 'shotgun', 'machinegun'],
    weather: ['clear', 'rain', 'fog'],
    fireDir: ['up', 'down', 'left', 'right'],
    health: ['1', '2', '3', '4', '5'],
  };
  // In-memory winner picks (persist for the dev server's lifetime). Lets the full
  // loop be tested locally: take #1 -> pick a value -> reload, and the "next day"
  // daily challenge uses your pick. (The real server applies picks the NEXT day;
  // here we apply them immediately on reload so you can see it work.)
  const picks: Record<string, { value: string; by: string }> = {};

  return {
    name: 'mock-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith('/api/')) return next();

        if (url.startsWith('/api/daily')) {
          const config: Record<string, string> = { ...baseConfig };
          const pickedBy: Record<string, string> = {};
          // URL overrides for testing, e.g. /game.html?weapon=shotgun&weather=fog.
          // When ANY override is present we use a CLEAN base config (ignore stored
          // picks) so unspecified fields keep their defaults (e.g. fireDir=up).
          const query = new URLSearchParams(url.split('?')[1] ?? '');
          const hasOverride = SLOTS.some((s) => query.get(s));
          if (!hasOverride) {
            for (const slot of SLOTS) {
              const p = picks[slot];
              if (p) {
                config[slot] = p.value;
                pickedBy[slot] = p.by;
              }
            }
          }
          for (const slot of SLOTS) {
            const v = query.get(slot);
            if (v && VALID[slot]?.includes(v)) config[slot] = v;
          }
          const hasPicks = Object.keys(pickedBy).length > 0;
          // ?played=1 simulates "already did today's ranked run" so you can test the
          // returning-player path (Title -> YOU DIED screen) locally.
          const played = query.get('played') === '1';
          return json(res, {
            dayNumber: hasPicks ? 2 : 1, // pretend it's the next day once picks exist
            dateKey: hasPicks ? '2026-06-27' : '2026-06-26',
            config,
            pickedBy,
            username: 'localdev',
            alreadyPlayed: played,
            yourScore: played ? 372 : undefined,
            yourRank: played ? 2 : undefined,
            yourKills: played ? 41 : undefined,
            yourTimeSec: played ? 128 : undefined,
            total: 3,
            top: [
              { name: 'alice', score: 540 },
              { name: 'bob', score: 410 },
              { name: 'cara', score: 360 },
            ],
          });
        }

        if (url.startsWith('/api/score')) {
          // Pretend you took #1 and reserve the first slot you haven't picked yet.
          const assignedSlot = SLOTS.find((s) => !picks[s]);
          return json(res, {
            rank: 1,
            total: 4,
            score: 600,
            alreadyPlayed: false,
            isTop: true,
            canPick: assignedSlot !== undefined,
            assignedSlot,
          });
        }

        if (url.startsWith('/api/run/start')) return json(res, { ok: true });
        // Local mock: pretend the brag comment posted (can't hit Reddit locally).
        if (url.startsWith('/api/share')) return json(res, { ok: true, alreadyShared: false });
        if (url.startsWith('/api/pick')) {
          let data = '';
          req.on('data', (chunk) => {
            data += chunk;
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(data || '{}') as { slot?: string; value?: string };
              if (parsed.slot && parsed.value && SLOTS.includes(parsed.slot)) {
                picks[parsed.slot] = { value: parsed.value, by: 'localdev' };
              }
            } catch {
              // ignore malformed body
            }
            json(res, { ok: true });
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  root: resolve(projectRoot, 'src/client'),
  publicDir: resolve(projectRoot, 'public'),
  resolve: {
    alias: {
      '@devvit/web/client': resolve(projectRoot, 'tools/local/devvit-client.mock.ts'),
    },
  },
  server: {
    port: 5180,
    open: '/game.html',
    fs: { allow: [projectRoot] }, // allow importing src/shared, tools/local
  },
  plugins: [mockApi()],
});
