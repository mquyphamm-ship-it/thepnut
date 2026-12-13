/**
 * Default input = the 2-pile example of the reference tool "Tool_dai_2_coc_STM_Bursting.html" (20/11),
 * EC2, every default of spec §3 (θ ≈ 54°).
 */
import type { DesignInput } from './types';

export const REFERENCE_INPUT: DesignInput = {
  schema: 2,
  name: 'Ví dụ tool 2 cọc (θ ≈ 54°)',
  standard: 'EC2',

  concreteCap: 40,
  concretePile: 40,
  steel: 500,
  gammaB1: 1.0,
  boredPileReduction: false,
  gammaCbPrime: 0.7,

  pileShape: 'SQUARE',
  pileType: 'PRECAST',
  D: 400,
  arrangement: 'P2',
  sx: 1900,
  sy: 1900,
  piles: [
    { id: 'P1', x: -950, y: 0 },
    { id: 'P2', x: 950, y: 0 },
  ],

  ac: 500,
  bc: 500,
  L: 2600,
  B: 700,
  H: 1300,
  autoSize: true,
  edge: 150,

  Nuls: 4600,
  Nsls: 3450,
  Mx: 0,
  My: 0,
  includeSelfWeight: false,
  pileCapacity: null,

  aBottom: 76,
  a: 180,
  cover: 50,
  phiBottom: 25,
  clearBottom: 100,
  rowPitch: 100,

  phiBurst: 16,
  clearBurst: 100,
  sigmaS: 150,
  sMaxOverride: null,
};

/** Bar diameters offered for the bottom tie steel, mm. */
export const BAR_DIAMETERS = [10, 12, 14, 16, 18, 20, 22, 25, 28, 32];

/** Bar diameters offered for the bursting steel, mm (also the [ / ] hotkey sequence). */
export const PHI_BURST_OPTIONS = [12, 14, 16, 18, 20, 22, 25];
