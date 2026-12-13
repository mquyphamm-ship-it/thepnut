import { useId } from 'react';
import { useUi } from '../../app/store';
import type { DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { EngineText, Notice, type NoticeTone } from '../../ui';
import { ASSUMPTIONS, S } from './strings';

const LEVEL_TONE: Record<'info' | 'warn' | 'error', NoticeTone> = { info: 'neutral', warn: 'warn', error: 'bad' };

/**
 * The last section of the calculation note: program warnings, bursting layout notes and the assumptions of spec §16
 * (numbered 1…n). Not collapsible: it closes the note on screen and on paper.
 */
export function NotesSection({ result }: { result: DesignResult }) {
  const s = useStrings(S);
  const { tx, lang } = useUi();
  const titleId = useId();
  const layoutNotes = [...result.burst.X.notes.map((n) => ({ dir: 'X', n })), ...result.burst.Y.notes.map((n) => ({ dir: 'Y', n }))];
  return (
    <section className="an-notes print-avoid-break" aria-labelledby={titleId}>
      <h3 id={titleId} className="an-notes-title">
        {s.notes}
      </h3>
      <div className="an-notes-cols">
        <div>
          <h4 className="label">{s.warnings}</h4>
          {result.warnings.length === 0 ? (
            <p className="an-note">{s.noWarnings}</p>
          ) : (
            <ul className="an-warn-list">
              {result.warnings.map((w, i) => (
                <li key={`${w.code}-${i}`}>
                  <Notice tone={LEVEL_TONE[w.level] ?? 'neutral'}>
                    <EngineText text={tx(w.text)} />
                  </Notice>
                </li>
              ))}
            </ul>
          )}
          {layoutNotes.length > 0 && (
            <>
              <h4 className="label">{s.layoutNotes}</h4>
              <ul className="an-dot-list">
                {layoutNotes.map(({ dir, n }, i) => (
                  <li key={i}>
                    <b>{dir}:</b> <EngineText text={tx(n)} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div>
          <h4 className="label">{s.assumptions}</h4>
          <ol className="an-num-list">
            {ASSUMPTIONS[lang].map((a, i) => (
              <li key={i}>
                <EngineText text={a} />
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
