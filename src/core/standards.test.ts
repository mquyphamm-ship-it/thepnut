import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from './defaults';
import {
  aciBetaS,
  asBetaS,
  concreteLabel,
  convertConcrete,
  convertSteel,
  detailingRules,
  ec2Fctm,
  resolveMaterials,
  STANDARDS,
  steelLabel,
  TCVN_CONCRETE,
  tcvnConcreteRow,
  tcvnSteelRow,
} from './standards';
import type { DesignInput } from './types';

const rad = (d: number) => (d * Math.PI) / 180;
const with_ = (patch: Partial<DesignInput>): DesignInput => ({ ...REFERENCE_INPUT, ...patch });

describe('TCVN 5574:2018 tables', () => {
  it('B40 → R_b = 22.0, R_bt,n = 2.10, R_b,n = 29.0', () => {
    const row = tcvnConcreteRow(40);
    expect(row).toMatchObject({ B: 40, Rb: 22.0, Rbtn: 2.1, Rbn: 29.0, Rbt: 1.4 });
    const m = resolveMaterials(with_({ standard: 'TCVN', concreteCap: 40, concretePile: 40, steel: 400, gammaB1: 1 }));
    expect(m.fcdCap).toBeCloseTo(22.0, 10);
    expect(m.fckCap).toBeCloseTo(29.0, 10);
    expect(m.fct).toBeCloseTo(2.1, 10);
    expect(m.nuCap).toBeCloseTo(1 - 29 / 250, 12);
    expect(m.limits.ccc).toBeCloseTo((1 - 29 / 250) * 22, 10);
    expect(m.limits.strut).toBeCloseTo(0.6 * (1 - 29 / 250) * 22, 10);
    expect(m.capLabel).toBe('B40');
    expect(m.rows.find((r) => r.key === 'Rb')?.value).toBe(22);
    expect(m.rows.find((r) => r.key === 'Rbtn')?.value).toBe(2.1);
    expect(m.rows.find((r) => r.key === 'Rbn')?.symbol).toBe('R_{b,n}');
  });

  it('CB400-V → R_s = 350, R_sw = 280; CB500-V → R_s = 435, R_sw = 300; CB300-V → 260 / 210', () => {
    expect(tcvnSteelRow(400)).toMatchObject({ name: 'CB400-V', Rs: 350, Rsw: 280 });
    expect(tcvnSteelRow(500)).toMatchObject({ name: 'CB500-V', Rs: 435, Rsw: 300 });
    expect(tcvnSteelRow(300)).toMatchObject({ name: 'CB300-V', Rs: 260, Rsw: 210 });
    const m4 = resolveMaterials(with_({ standard: 'TCVN', concreteCap: 30, concretePile: 30, steel: 400 }));
    expect(m4.fydTie).toBe(350);
    expect(m4.fydBurst).toBe(280);
    expect(m4.steelLabel).toBe('CB400-V');
    const m5 = resolveMaterials(with_({ standard: 'TCVN', concreteCap: 30, concretePile: 30, steel: 500 }));
    expect(m5.fydTie).toBe(435);
    expect(m5.fydBurst).toBe(300);
  });

  it('table B15…B60 is monotonic and complete', () => {
    expect(TCVN_CONCRETE.map((r) => r.B)).toEqual([15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
    for (let i = 1; i < TCVN_CONCRETE.length; i++) {
      for (const k of ['Rbn', 'Rbtn', 'Rb', 'Rbt', 'Eb'] as const) {
        expect(TCVN_CONCRETE[i][k]).toBeGreaterThan(TCVN_CONCRETE[i - 1][k]);
      }
    }
  });

  it('γ_b1 scales R_b and R_bt,n; bored-pile reduction only reduces the pile-head limit', () => {
    const base = with_({ standard: 'TCVN', concreteCap: 35, concretePile: 35, steel: 400, gammaB1: 0.9 });
    const m = resolveMaterials(base);
    expect(m.fcdCap).toBeCloseTo(0.9 * 19.5, 10);
    expect(m.fct).toBeCloseTo(0.9 * 1.95, 10);
    const bored = resolveMaterials({ ...base, pileType: 'BORED', boredPileReduction: true, gammaCbPrime: 0.7 });
    expect(bored.limits.ccc).toBeCloseTo(m.limits.ccc, 12);
    expect(bored.limits.pileHead).toBeCloseTo(m.limits.ccc * 0.85 * 0.7, 10);
    // switched on but not a bored pile: no reduction
    const precast = resolveMaterials({ ...base, pileType: 'PRECAST', boredPileReduction: true, gammaCbPrime: 0.7 });
    expect(precast.limits.pileHead).toBeCloseTo(m.limits.pileHead, 12);
  });
});

describe('EC2 (method of the 2-pile tool)', () => {
  it('f_1cd, ν\', f_2cd, strut limit, f_ct, f_yd for C40/50 and B500', () => {
    const m = resolveMaterials(REFERENCE_INPUT);
    expect(m.fcdCap).toBeCloseTo((0.85 * 40) / 1.5, 12);
    expect(m.nuCap).toBeCloseTo(0.84, 12);
    expect(m.limits.ccc).toBeCloseTo(0.84 * ((0.85 * 40) / 1.5), 12);
    expect(m.limits.cct).toBe(m.limits.ccc);
    expect(m.limits.strut).toBeCloseTo(0.6 * 0.84 * ((0.85 * 40) / 1.5), 12);
    expect(m.fct).toBeCloseTo(0.36 * Math.sqrt(40), 12);
    expect(m.fydTie).toBeCloseTo(500 / 1.15, 12);
    expect(m.fydBurst).toBeCloseTo((0.8 * 500) / 1.15, 12);
    expect(m.capLabel).toBe('C40/50');
    expect(m.steelLabel).toBe('B500 · fyk = 500 MPa');
    expect(m.rows.map((r) => r.symbol)).toEqual(expect.arrayContaining(['f_{ck}', 'f_{1cd}', "ν'", 'f_{2cd}', 'f_{yd}']));
  });

  it('pile-head limit is the weaker of cap and pile concrete', () => {
    const m = resolveMaterials(with_({ concreteCap: 40, concretePile: 30 }));
    const f2cd30 = (1 - 30 / 250) * ((0.85 * 30) / 1.5);
    expect(m.limits.pileHead).toBeCloseTo(f2cd30, 12);
  });

  it('f_ctm of Table 3.1', () => {
    expect(ec2Fctm(40)).toBeCloseTo(3.509, 3);
    expect(ec2Fctm(60)).toBeCloseTo(4.35, 2);
  });
});

describe('AS 3600-2009', () => {
  it('β_s = 1/(1 + 0.66·cot²θ) within [0.3; 1]', () => {
    expect(asBetaS(rad(90))).toBeCloseTo(1, 12);
    expect(asBetaS(rad(45))).toBeCloseTo(1 / 1.66, 12);
    expect(asBetaS(rad(30))).toBeCloseTo(1 / (1 + 0.66 * 3), 12);
    expect(asBetaS(rad(20))).toBe(0.3); // 0.167 → lower bound
    expect(asBetaS(0)).toBe(0.3);
    let prev = 0;
    for (let d = 10; d <= 90; d += 5) {
      const b = asBetaS(rad(d));
      expect(b).toBeGreaterThanOrEqual(0.3);
      expect(b).toBeLessThanOrEqual(1);
      expect(b).toBeGreaterThanOrEqual(prev);
      prev = b;
    }
  });

  it('node and tie values', () => {
    const m = resolveMaterials(with_({ standard: 'AS3600', concreteCap: 40, concretePile: 50, steel: 500 }));
    expect(m.limits.ccc).toBeCloseTo(0.6 * 1.0 * 0.9 * 40, 12);
    expect(m.limits.cct).toBeCloseTo(0.6 * 0.8 * 0.9 * 40, 12);
    expect(m.limits.pileHead).toBeCloseTo(0.6 * 0.8 * 0.9 * 40, 12);
    expect(m.limits.strut).toBeCloseTo(0.6 * 0.9 * 40, 12);
    expect(m.fct).toBeCloseTo(0.36 * Math.sqrt(40), 12);
    expect(m.fydTie).toBeCloseTo(400, 12);
    expect(m.fydBurst).toBeCloseTo(400, 12);
    expect(m.steelLabel).toBe('D500N');
    expect(m.rows.map((r) => r.symbol)).toEqual(expect.arrayContaining(["f'_{c}", "f'_{ct}", 'f_{sy}', 'φ_{st}']));
  });
});

describe('ACI 318-19', () => {
  it('node limits φ·0.85·β_n·f\'c and β_s', () => {
    const m = resolveMaterials(with_({ standard: 'ACI318', concreteCap: 35, concretePile: 28, steel: 420 }));
    expect(m.limits.ccc).toBeCloseTo(0.75 * 0.85 * 1.0 * 35, 12);
    expect(m.limits.cct).toBeCloseTo(0.75 * 0.85 * 0.8 * 35, 12);
    expect(m.limits.pileHead).toBeCloseTo(0.75 * 0.85 * 0.8 * 28, 12);
    expect(m.limits.strut).toBeCloseTo(0.75 * 0.85 * 35, 12);
    expect(m.fydTie).toBeCloseTo(0.75 * 420, 12);
    expect(m.fydBurst).toBeCloseTo(0.75 * 420, 12);
    expect(m.steelLabel).toBe('Grade 60 (fy = 420 MPa)');
    expect(aciBetaS(true)).toBe(0.75);
    expect(aciBetaS(false)).toBe(0.4);
    expect(m.rows.map((r) => r.symbol)).toEqual(expect.arrayContaining(["f'_{c}", 'f_{y}', 'φ']));
  });
});

describe('labels, catalogue and conversions', () => {
  it('labels per standard', () => {
    expect(concreteLabel('EC2', 30)).toBe('C30/37');
    expect(concreteLabel('EC2', 33)).toBe('fck = 33 MPa');
    expect(concreteLabel('TCVN', 35)).toBe('B35');
    expect(concreteLabel('AS3600', 40)).toBe("f'c = 40 MPa");
    expect(concreteLabel('ACI318', 28)).toBe("f'c = 28 MPa");
    expect(steelLabel('TCVN', 500)).toBe('CB500-V');
    expect(steelLabel('ACI318', 280)).toBe('Grade 40 (fy = 280 MPa)');
  });

  it('catalogue: symbols, units and quick choices of spec §4', () => {
    expect(STANDARDS.EC2.concreteSymbol).toBe('f_{ck}');
    expect(STANDARDS.TCVN.concreteSymbol).toBe('B');
    expect(STANDARDS.AS3600.concreteSymbol).toBe("f'_{c}");
    expect(STANDARDS.ACI318.concreteSymbol).toBe("f'_{c}");
    expect(STANDARDS.TCVN.concreteUnit).toBe('');
    expect(STANDARDS.EC2.concreteUnit).toBe('MPa');
    expect(STANDARDS.TCVN.allowCustomConcrete).toBe(false);
    expect(STANDARDS.EC2.allowCustomConcrete).toBe(true);
    expect(STANDARDS.EC2.concreteOptions.map((o) => o.value)).toEqual([25, 30, 35, 40, 45, 50]);
    expect(STANDARDS.AS3600.concreteOptions.map((o) => o.value)).toEqual([25, 32, 40, 50, 65]);
    expect(STANDARDS.ACI318.concreteOptions.map((o) => o.value)).toEqual([28, 35, 42, 50]);
    expect(STANDARDS.TCVN.concreteOptions.map((o) => o.value)).toEqual(expect.arrayContaining([25, 30, 35, 40, 45, 50]));
    expect(STANDARDS.TCVN.steelOptions.map((o) => o.value)).toEqual([300, 400, 500]);
    expect(STANDARDS.ACI318.steelOptions.map((o) => o.value)).toEqual([280, 420, 520]);
    expect(STANDARDS.EC2.steelOptions.map((o) => o.value)).toEqual([400, 500]);
    for (const s of Object.values(STANDARDS)) {
      expect(s.name.vi.length).toBeGreaterThan(0);
      expect(s.name.en.length).toBeGreaterThan(0);
    }
  });

  it('convertConcrete: B ≈ f_ck,cube ⇒ f_ck ≈ 0.8·B; f\'c ≈ f_ck', () => {
    expect(convertConcrete(40, 'EC2', 'EC2')).toBe(40);
    expect(convertConcrete(40, 'EC2', 'TCVN')).toBe(50);
    expect(convertConcrete(40, 'TCVN', 'EC2')).toBe(30); // 32 → nearest EC2 class
    expect(convertConcrete(40, 'TCVN', 'AS3600')).toBe(32);
    expect(convertConcrete(40, 'TCVN', 'ACI318')).toBe(32);
    expect(convertConcrete(30, 'EC2', 'AS3600')).toBe(32);
    expect(convertConcrete(42, 'ACI318', 'TCVN')).toBe(50);
    for (const v of [15, 20, 25, 30, 35, 40, 45, 50, 55, 60]) {
      expect(tcvnConcreteRow(convertConcrete(convertConcrete(v, 'TCVN', 'ACI318'), 'ACI318', 'TCVN'))).toBeDefined();
    }
  });

  it('convertSteel picks the nearest choice of the target standard', () => {
    expect(convertSteel(500, 'EC2', 'TCVN')).toBe(500);
    expect(convertSteel(420, 'ACI318', 'TCVN')).toBe(400);
    expect(convertSteel(500, 'EC2', 'ACI318')).toBe(520);
    expect(convertSteel(420, 'ACI318', 'EC2')).toBe(400);
    expect(convertSteel(300, 'TCVN', 'TCVN')).toBe(300);
  });
});

describe('detailing rules (spec §8.4)', () => {
  it('TCVN: 0.05 % and nominal bars only when H ≥ 700; s_max,h = 400', () => {
    const thick = detailingRules('TCVN', 1300);
    expect(thick.burstRhoMin(rad(50))).toBe(0.0005);
    expect(thick.burstNominal).toBe(true);
    expect(thick.burstSMaxH).toBe(400);
    expect(thick.burstSMaxV).toBeCloseTo(1300 / 3, 12);
    expect(thick.clearMinH(16)).toBe(40);
    expect(thick.clearMinV(16)).toBe(50);
    expect(thick.coverMin(16)).toBe(40);
    expect(thick.bottomAmin(700, 1224, 1300, 40, 400)).toBeCloseTo(0.001 * 700 * 1224, 9);
    const thin = detailingRules('TCVN', 600);
    expect(thin.burstRhoMin(rad(50))).toBe(0);
    expect(thin.burstNominal).toBe(false);
    expect(thin.clearMinH(16)).toBe(25);
  });

  it('EC2, AS 3600, ACI 318 values', () => {
    const ec2 = detailingRules('EC2', 1300);
    expect(ec2.burstRhoMin(rad(50))).toBe(0);
    expect(ec2.burstSMaxH).toBe(300);
    expect(ec2.clearMinH(16)).toBe(25);
    expect(ec2.clearMinH(32)).toBe(32);
    expect(ec2.bottomSMax).toBe(400);
    expect(ec2.bottomAmin(700, 1224, 1300, 40, 500)).toBeCloseTo(((0.26 * ec2Fctm(40)) / 500) * 700 * 1224, 9);
    expect(ec2.bottomAmin(700, 1224, 1300, 12, 500)).toBeCloseTo(0.0013 * 700 * 1224, 9);

    const as = detailingRules('AS3600', 1300);
    expect(as.burstSMaxH).toBe(300);
    expect(as.bottomSMax).toBe(300);
    expect(as.bottomAmin(700, 1224, 1300, 40, 500)).toBeCloseTo(0.2 * (1300 / 1224) ** 2 * ((0.6 * Math.sqrt(40)) / 500) * 700 * 1224, 9);

    const aci = detailingRules('ACI318', 1300);
    expect(aci.burstAlwaysRequired).toBe(true);
    expect(aci.burstNominal).toBe(true);
    expect(aci.burstRhoMin(rad(45))).toBeCloseTo(0.005, 12);
    expect(aci.burstRhoMin(rad(90))).toBeCloseTo(0.0025, 12);
    expect(aci.burstSMaxH).toBe(300);
    expect(aci.bottomSMax).toBe(450);
    expect(detailingRules('ACI318', 200).bottomSMax).toBe(400);
    expect(aci.bottomAmin(700, 1224, 1300, 40, 420)).toBeCloseTo(0.0018 * 700 * 1300, 9);
    expect(aci.coverWarn).toBe(75);
  });
});

describe('robustness', () => {
  it('invalid values give finite numbers (validation reports them)', () => {
    for (const standard of ['EC2', 'TCVN', 'AS3600', 'ACI318'] as const) {
      const m = resolveMaterials(with_({ standard, concreteCap: Number.NaN, concretePile: -5, steel: 0 }));
      for (const v of [m.fcdCap, m.fcdPile, m.fct, m.fydTie, m.fydBurst, m.limits.ccc, m.limits.cct, m.limits.pileHead, m.limits.strut]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});
