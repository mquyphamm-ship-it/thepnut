/**
 * The viewport toolbar (44 px over the 3D view), in the look of the analysis 3D toolbar: the rail toggle, the layer
 * toggles that double as their legend (transparent concrete X, strut-and-tie B, reinforcement R, site), "Hiện lại tất
 * cả" while something is hidden or isolated, then the views (keys 1–5) and "Cắt đài" (S).
 */
import { Eye, PanelLeftClose, PanelLeftOpen, Scissors } from 'lucide-react';
import { memo, type Dispatch, type ReactNode } from 'react';
import { useStrings } from '../../i18n';
import { Button, IconButton, Segmented, SwatchToggle } from '../../ui';
import type { BimStyle, BimView, Visibility } from '../types';
import { layerOn, VIEW_ORDER, type BimAction } from './state';
import { S } from './strings';

export interface ViewportToolbarProps {
  style: BimStyle;
  visibility: Visibility;
  view: BimView;
  modified: boolean;
  railOpen: boolean;
  cutOpen: boolean;
  dispatch: Dispatch<BimAction>;
}

/** The label of a layer toggle: visually hidden on a narrow toolbar, where the swatch and its tooltip stay. */
const L = ({ children }: { children: ReactNode }) => <span className="bim-swt-l">{children}</span>;

export const ViewportToolbar = memo(function ViewportToolbar({ style, visibility, view, modified, railOpen, cutOpen, dispatch }: ViewportToolbarProps) {
  const s = useStrings(S);
  return (
    <div className="bim-toolbar">
      <IconButton
        variant="ghost"
        size="sm"
        label={s.railToggle}
        pressed={railOpen}
        icon={railOpen ? <PanelLeftClose size={14} aria-hidden="true" /> : <PanelLeftOpen size={14} aria-hidden="true" />}
        onClick={() => dispatch({ type: 'panel', panel: 'rail' })}
        className="bim-rail-btn"
      />
      <span className="bim-tb-sep" aria-hidden="true" />
      <div className="bim-layers" role="group" aria-label={s.layers}>
        <SwatchToggle
          label={<L>{s.layerXray}</L>}
          color="var(--c3-concrete)"
          kind="box"
          pressed={style === 'xray'}
          kbd="X"
          title={s.keyTitle(s.layerXray, 'X')}
          onClick={() => dispatch({ type: 'toggleStyle', style: 'xray' })}
        />
        <SwatchToggle
          label={<L>{s.layerStm}</L>}
          color="var(--strut)"
          kind="dash"
          pressed={layerOn(visibility, 'stm')}
          kbd="B"
          title={s.keyTitle(s.layerStm, 'B')}
          onClick={() => dispatch({ type: 'layer', layer: 'stm' })}
        />
        <SwatchToggle
          label={<L>{s.layerRebar}</L>}
          color="var(--s-bot)"
          kind="line"
          pressed={layerOn(visibility, 'rebar')}
          kbd="R"
          title={s.keyTitle(s.layerRebar, 'R')}
          onClick={() => dispatch({ type: 'layer', layer: 'rebar' })}
        />
        <SwatchToggle
          label={<L>{s.layerSite}</L>}
          color="var(--ink-3)"
          kind="hatch"
          pressed={layerOn(visibility, 'site')}
          title={s.layerSite}
          onClick={() => dispatch({ type: 'layer', layer: 'site' })}
        />
      </div>
      {modified && (
        <Button variant="ghost" size="sm" icon={<Eye size={14} aria-hidden="true" />} title={s.showAllTitle} onClick={() => dispatch({ type: 'resetVisibility' })} className="bim-showall">
          {s.showAll}
        </Button>
      )}
      <span className="bim-tb-gap" aria-hidden="true" />
      <Segmented<BimView>
        value={view}
        size="sm"
        ariaLabel={s.viewsAria}
        options={VIEW_ORDER.map((v, i) => ({ value: v, label: s.views[v], title: s.keyTitle(s.viewNames[v], String(i + 1)) }))}
        onChange={(v) => dispatch({ type: 'view', name: v })}
        className="bim-views"
      />
      <Button
        variant="ghost"
        size="sm"
        icon={<Scissors size={14} aria-hidden="true" />}
        aria-pressed={cutOpen}
        aria-keyshortcuts="S"
        title={s.cutTitle}
        onClick={() => dispatch({ type: 'cutPanel' })}
        className="bim-cut-btn"
      >
        {s.cut}
      </Button>
    </div>
  );
});
