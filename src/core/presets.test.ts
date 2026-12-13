import { describe, it } from 'vitest';
import { calculate } from './engine';
import { PRESETS } from './presets';

describe('probe', () => {
  it('prints', () => {
    for (const p of PRESETS) {
      const t0 = performance.now();
      const r = calculate(p.input);
      const dt = performance.now() - t0;
      const fails = r.checks.filter((c) => c.status === 'fail').map((c) => `${c.id}=${c.ratio.toFixed(3)}`);
      console.log(p.id, 'ok', r.ok, 'allOk', r.allOk, 'fails', fails.join(' '), 'errors', r.errors.map((e) => e.vi).join('|'));
      console.log('  piles', r.piles.map((q) => `${q.id}(${q.x},${q.y}) R=${q.R.toFixed(0)} th=${(q.theta * 180 / Math.PI).toFixed(1)}`).join(' '));
      console.log('  bottom X', r.bottom.X.n, 'rowsMin', r.bottom.X.rowsMin, 'Y', r.bottom.Y.n, 'cct', r.cctChosen, 'burstX', r.burst.X.layers, 'x', r.burst.X.perLayer, r.burst.X.governs, 'Y', r.burst.Y.layers, 'x', r.burst.Y.perLayer, r.burst.Y.governs);
      console.log('  qty', JSON.stringify(r.quantities), 'warn', r.warnings.map((w) => w.code).join(','), 'dt', dt.toFixed(3));
    }
    const N = 2000;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) calculate({ ...PRESETS[5].input, H: 2800 + (i % 20) * 50 });
    console.log('per calc ms', ((performance.now() - t0) / N).toFixed(4));
  });
});
