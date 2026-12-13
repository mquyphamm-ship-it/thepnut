/**
 * View state of the 3D model that a page may want to own (controlled props of PileCapScene3D):
 * the camera view (3D · Đứng · Cạnh · Bằng) and the visible layers.
 *
 *   const [layers, setLayers] = useState(DEFAULT_LAYERS_3D);
 *   useHotkeys({ x: () => setLayers((l) => toggleLayer(l, 'concrete')), r: () => setLayers(toggleRebar) });
 *   <PileCapScene3D result={result} layers={layers} onLayersChange={setLayers} />
 */

export type View3D = '3d' | 'front' | 'side' | 'top';
export const VIEWS_3D: readonly View3D[] = ['3d', 'front', 'side', 'top'];

/**
 * concrete = cap, column and pile stubs (X-ray) · strut = bottle-shaped struts · stm = strut-and-tie lines and nodes ·
 * bottom = bottom tie bars · burstL = bursting bars along L (X, amber) · burstB = bursting bars along B (Y, green) ·
 * zone = bursting zone box · labels = pile id, θ and C · cuts = section planes A–A and B–B.
 */
export type Layer3D = 'concrete' | 'strut' | 'stm' | 'bottom' | 'burstL' | 'burstB' | 'zone' | 'labels' | 'cuts';
export type Layers3D = Record<Layer3D, boolean>;

/** Toolbar order. */
export const LAYERS_3D: readonly Layer3D[] = ['concrete', 'strut', 'stm', 'bottom', 'burstL', 'burstB', 'zone', 'labels', 'cuts'];

export const DEFAULT_LAYERS_3D: Readonly<Layers3D> = {
  concrete: true,
  strut: true,
  stm: true,
  bottom: true,
  burstL: true,
  burstB: true,
  zone: true,
  labels: true,
  cuts: false,
};

/** The layers the "R" (rebar) shortcut switches together. */
export const REBAR_LAYERS: readonly Layer3D[] = ['bottom', 'burstL', 'burstB'];

/** Flips one layer. */
export function toggleLayer(layers: Layers3D, key: Layer3D): Layers3D {
  return { ...layers, [key]: !layers[key] };
}

/** Rebar shortcut: hides every rebar layer when any is visible, otherwise shows them all. */
export function toggleRebar(layers: Layers3D): Layers3D {
  const anyOn = REBAR_LAYERS.some((k) => layers[k]);
  const next = { ...layers };
  for (const k of REBAR_LAYERS) next[k] = !anyOn;
  return next;
}

/** Positions of the section planes, mm in cap coordinates: A–A cuts along L at y, B–B cuts along B at x. */
export interface SectionCuts {
  /** A–A plane position (y); null/undefined = mid-width of the cap. */
  y?: number | null;
  /** B–B plane position (x); null/undefined = centre of the left-most pile. */
  x?: number | null;
}
