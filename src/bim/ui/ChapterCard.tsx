/**
 * The chapter card (top-left over the 3D view): which of the six steps is on screen, its day span, one sentence and
 * the engine figures of the step, with a link to the analysis drawing that shows it. In the load path the sentence
 * follows the load (loadStory) over a static progress meter. The ready state (the opening view: the cap is built,
 * before the load) offers "Phát từ ngày 0" and "Xem truyền lực" instead.
 * Also the strut legend shown under it during the load path.
 */
import { ArrowRight, Play, X } from 'lucide-react';
import type { Dispatch } from 'react';
import { useUi } from '../../app/store';
import { pct } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, EngineText, IconButton, KeyFigure, Legend, NumText } from '../../ui';
import type { BimModel } from '../types';
import { chapterById, chapterIndexAt, chapterInfo, chapterSentence, chapterSpans, loadFraction, loadStory, readyBody, type AnalysisTab } from './chapters';
import { FigureText } from './FigureText';
import type { BimAction } from './state';
import { S } from './strings';

export interface ChapterCardProps {
  model: BimModel;
  t: number;
  playing: boolean;
  /** The opening view, not playing: the ready state. */
  ready: boolean;
  dispatch: Dispatch<BimAction>;
  onOpenTab: (tab: AnalysisTab) => void;
}

export function ChapterCard({ model, t, playing, ready, dispatch, onOpenTab }: ChapterCardProps) {
  const s = useStrings(S);
  const { tx } = useUi();
  const r = model.result;
  const mark = model.byId.cap?.mark ?? 'Đ1';

  if (ready) {
    return (
      <section className="bim-card ui-overlay" data-ready="" aria-labelledby="bim-card-title">
        <div className="bim-card-hd">
          <h2 className="bim-card-title" id="bim-card-title">
            {s.readyTitle(mark)}
          </h2>
          <IconButton variant="ghost" size="sm" label={s.closeCard} icon={<X size={14} aria-hidden="true" />} onClick={() => dispatch({ type: 'dismissIntro' })} className="bim-card-x" />
        </div>
        <p className="bim-card-text">
          <EngineText text={tx(readyBody(r))} />
        </p>
        <div className="bim-card-actions">
          <Button variant="primary" size="sm" icon={<Play size={14} aria-hidden="true" />} aria-keyshortcuts="Space" title={s.playFromStartTitle} onClick={() => dispatch({ type: 'togglePlay' })}>
            {s.playFromStart}
          </Button>
          <Button size="sm" title={s.watchLoadTitle} onClick={() => dispatch({ type: 'watchLoad' })}>
            {s.watchLoad}
          </Button>
        </div>
      </section>
    );
  }

  const spans = chapterSpans(model);
  const i = chapterIndexAt(spans, t);
  if (i < 0) return null;
  const span = spans[i];
  const ch = chapterById(span.id);
  const info = chapterInfo(r, span.id);
  const isLoad = span.id === 'load';
  const p = isLoad ? loadFraction(model, t) : 0;
  const sentence = span.id === 'load' ? loadStory(r, p) : chapterSentence(r, span.id);
  // Paused right at the start of the load (a step, the card closed on the opening view) nothing has moved yet: no meter.
  const meter = isLoad && (p > 1e-9 || playing);

  return (
    <section className="bim-card ui-overlay" data-chapter={span.id} aria-labelledby="bim-card-title">
      <p className="bim-card-step">
        <NumText text={`${s.stepOf(i + 1, spans.length)} · ${s.dayRange(span.start, span.end)}`} />
      </p>
      <h2 className="bim-card-title" id="bim-card-title">
        {tx(ch.label)}
      </h2>
      <p className="bim-card-text" aria-live="polite">
        <EngineText text={tx(sentence)} />
      </p>
      {info.figures.length > 0 && (
        <div className="bim-kf">
          {info.figures.map((f, k) => (
            <KeyFigure key={k} size="s" label={tx(f.label)} swatch={f.swatch}>
              <FigureText text={tx(f.value)} />
            </KeyFigure>
          ))}
        </div>
      )}
      {info.note && (
        <p className="bim-card-note">
          <NumText text={tx(info.note)} />
        </p>
      )}
      {meter && (
        <div className="bim-meter" role="progressbar" aria-label={s.loadMeter} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-valuetext={s.loadAria(pct(p, 0))}>
          <i style={{ width: `${(p * 100).toFixed(2)}%` }} />
        </div>
      )}
      <Button variant="ghost" size="sm" iconRight={<ArrowRight size={14} aria-hidden="true" />} title={s.seeOnTitle} onClick={() => onOpenTab(ch.analysisTab)} className="bim-card-link">
        {s.seeOn[ch.analysisTab]}
      </Button>
    </section>
  );
}

/** "Thanh chống" legend of the load path: the strut colours by utilisation, under the chapter card (bottom-left). */
export function StrutLegend() {
  const s = useStrings(S);
  return (
    <div className="bim-legend ui-overlay">
      <Legend
        title={s.legendStrut}
        ariaLabel={s.legendAria}
        items={[
          { color: 'var(--strut)', kind: 'box', label: <NumText text="< 85 %" /> },
          { color: 'var(--warn)', kind: 'box', label: <NumText text="85–100 %" /> },
          { color: 'var(--bad)', kind: 'box', label: <NumText text="> 100 %" /> },
        ]}
      />
    </div>
  );
}
