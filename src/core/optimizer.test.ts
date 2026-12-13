import { describe, it } from 'vitest';
import { optimize, heightSweep, DEFAULT_VN_COST_RATES, costOf } from './optimizer';
import { calculate } from './engine';
import { PRESETS } from './presets';

describe('probe', () => {
  it('prints', () => {
    for (const p of PRESETS) {
      optimize(p.input, DEFAULT_VN_COST_RATES); // warm
      const t0 = performance.now();
      const cands = optimize(p.input, DEFAULT_VN_COST_RATES);
      const dt = performance.now() - t0;
      const base = costOf(calculate(p.input), DEFAULT_VN_COST_RATES);
      console.log(p.id, 'dt', dt.toFixed(1), 'ms base', (base.total / 1e6).toFixed(1));
      for (const c of cands) {
        console.log('  ', c.strategy, c.feasible, (c.cost.total / 1e6).toFixed(1), c.deltaPct.toFixed(1) + '%', c.changes.map((x) => x.vi).join('; '), c.reason?.vi ?? '');
      }
      const sw = heightSweep(p.input, DEFAULT_VN_COST_RATES);
      console.log('   sweep', sw.map((s) => `${s.H}:${s.ok ? 'ok' : 'x'}:${(s.total / 1e6).toFixed(0)}`).join(' '));
    }
  });
});
