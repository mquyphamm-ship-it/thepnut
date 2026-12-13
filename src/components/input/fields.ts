/**
 * Label and symbol of every input field, for places that name a field outside its own row
 * (the "fields to fix" buttons of the validation panel). The symbols follow the notation of the current standard.
 * Pure: no React, no DOM.
 */
import { STANDARDS } from '../../core/standards';
import type { DesignInput } from '../../core/types';
import type { FieldKey } from './model';
import type { InputStrings } from './strings';

type Ctx = Pick<DesignInput, 'standard' | 'arrangement' | 'pileShape'>;

/** Engineering symbol of a field with the UI markup ('f_{ck}', 'a_{bottom}'); '' when the field has none. */
export function fieldSymbol(k: FieldKey, input: Ctx): string {
  const std = STANDARDS[input.standard] ?? STANDARDS.EC2;
  const single = input.arrangement === 'P2' || input.arrangement === 'P3';
  switch (k) {
    case 'concreteCap':
    case 'concretePile':
      return std.concreteSymbol;
    case 'steel':
      return std.steelSymbol;
    case 'gammaB1':
      return 'γ_{b1}';
    case 'gammaCbPrime':
      return "γ'_{cb}";
    case 'D':
      return 'D';
    case 'sx':
      return single ? 's' : 's_{x}';
    case 'sy':
      return 's_{y}';
    case 'ac':
      return 'a_{c}';
    case 'bc':
      return 'b_{c}';
    case 'edge':
      return 'e';
    case 'L':
      return 'L';
    case 'B':
      return 'B';
    case 'H':
      return 'H';
    case 'Nuls':
      return 'N_{ULS}';
    case 'Nsls':
      return 'N_{SLS}';
    case 'Mx':
      return 'M_{x}';
    case 'My':
      return 'M_{y}';
    case 'pileCapacity':
      return 'R_{d}';
    case 'aBottom':
      return 'a_{bottom}';
    case 'a':
      return 'a';
    case 'cover':
      return 'c';
    case 'phiBottom':
    case 'phiBurst':
      return 'Φ';
    case 'rowPitch':
      return 't';
    case 'sigmaS':
      return 'σ_{s}';
    case 'sMaxOverride':
      return 's_{max}';
    default:
      return '';
  }
}

/** Plain-language label of a field, the same text its row shows. */
export function fieldLabel(k: FieldKey, s: InputStrings, input: Ctx): string {
  switch (k) {
    case 'standard':
      return s.standard;
    case 'concreteCap':
      return s.concreteCap;
    case 'concretePile':
      return s.concretePile;
    case 'steel':
      return s.steel;
    case 'gammaB1':
      return s.gammaB1;
    case 'gammaCbPrime':
      return s.gammaCb;
    case 'arrangement':
      return s.arrangement;
    case 'pileShape':
      return s.pileShape;
    case 'pileType':
      return s.pileType;
    case 'D':
      return input.pileShape === 'CIRCULAR' ? s.Dcircle : s.Dsquare;
    case 'sx':
      return input.arrangement === 'P2' ? s.sxP2 : input.arrangement === 'P3' ? s.sxP3 : s.sx;
    case 'sy':
      return s.sy;
    case 'piles':
      return s.tableTitle;
    case 'ac':
      return s.ac;
    case 'bc':
      return s.bc;
    case 'edge':
      return s.edge;
    case 'L':
      return s.L;
    case 'B':
      return s.B;
    case 'H':
      return s.H;
    case 'Nuls':
      return s.Nuls;
    case 'Nsls':
      return s.Nsls;
    case 'Mx':
      return s.Mx;
    case 'My':
      return s.My;
    case 'pileCapacity':
      return s.pileCapacity;
    case 'aBottom':
      return s.aBottom;
    case 'a':
      return s.a;
    case 'cover':
      return s.cover;
    case 'phiBottom':
      return s.phiBottom;
    case 'clearBottom':
      return s.clearBottom;
    case 'rowPitch':
      return s.rowPitch;
    case 'phiBurst':
      return s.phiBurst;
    case 'clearBurst':
      return s.clearBurst;
    case 'sigmaS':
      return s.sigmaS;
    case 'sMaxOverride':
      return s.sMax;
    default:
      return k;
  }
}
