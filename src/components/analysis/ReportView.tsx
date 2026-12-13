import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useUi } from '../../app/store';
import { fmt, fmtInt } from '../../core/format';
import { PRESETS } from '../../core/presets';
import { STANDARDS } from '../../core/standards';
import type { DesignResult, ReportRow, ReportSection } from '../../core/types';
import { useStrings } from '../../i18n';
import { Button, Collapsible, EngineText, NumText, renderSymbol, StatusPill } from '../../ui';
import { displayName } from '../input/model';
import { localizeRef } from './localizeRef';
import { reportSummary, unitSuffix } from './model';
import { NotesSection } from './NotesSection';
import { S, type AnalysisStrings } from './strings';

export interface ReportViewProps {
  sections: ReportSection[];
  result: DesignResult;
  /** While printing every section is open. */
  printing: boolean;
}

const sectionNo = (sec: ReportSection, i: number) => {
  const m = /^s(\d+)$/.exec(sec.id);
  return m ? m[1] : String(i + 1);
};

function valueText(r: ReportRow): string {
  if (r.value === undefined || r.value === null) return '';
  if (!Number.isFinite(r.value)) return '–';
  const digits = r.digits ?? (Number.isInteger(r.value) ? 0 : 2);
  const t = digits === 0 ? fmtInt(r.value) : fmt(r.value, digits);
  // a number never breaks from its unit; degrees sit on the number (53.96°)
  return r.unit ? `${t}${unitSuffix(r.unit)}` : t;
}

/** A row with a label only (no formula, substitution or value) reads as a note spanning the table. */
const isNoteRow = (r: ReportRow) => !r.formula && !r.substitution && (r.value === undefined || r.value === null) && !r.symbol;

function RowsTable({ rows, s }: { rows: ReportRow[]; s: AnalysisStrings }) {
  const { tx, lang } = useUi();
  // the engine's symbols and TCVN citations are single-language ('Bảng 7', 'f_{2cd,đầu cọc}'): English in EN mode
  const ref = (t: string | undefined) => localizeRef(t, lang) ?? '';
  if (rows.length === 0) return null;
  const hasFormula = rows.some((r) => r.formula);
  const hasSubst = rows.some((r) => r.substitution);
  const hasCheck = rows.some((r) => r.status || r.clause);
  const hasValues = rows.some((r) => !isNoteRow(r));
  const span = 3 + Number(hasFormula) + Number(hasSubst) + Number(hasCheck);
  return (
    <div className="an-tb an-rep-tb">
      <table className="ui-table">
        {hasValues && (
          <thead>
            <tr>
              <th scope="col" colSpan={2}>
                {s.colQty}
              </th>
              {hasFormula && <th scope="col">{s.colFormula}</th>}
              {hasSubst && <th scope="col">{s.colSubst}</th>}
              <th scope="col" className="n">
                {s.colResult}
              </th>
              {hasCheck && <th scope="col">{s.colCheck}</th>}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, i) =>
            isNoteRow(r) ? (
              <tr key={i} className="an-rep-note" data-status={r.status}>
                <td colSpan={span}>
                  <EngineText text={tx(r.label)} />
                  {r.status && (
                    <>
                      {' '}
                      <StatusPill status={r.status} size="sm">
                        {s.status[r.status]}
                      </StatusPill>
                    </>
                  )}
                  {r.clause && <span className="an-rep-clause"> · {ref(r.clause)}</span>}
                </td>
              </tr>
            ) : (
              <tr key={i} data-status={r.status}>
                <td className="an-rep-sym">{r.symbol ? renderSymbol(ref(r.symbol)) : null}</td>
                <td className="an-rep-lbl">
                  <EngineText text={tx(r.label)} />
                </td>
                {hasFormula && <td className="an-rep-m">{r.formula ? renderSymbol(ref(r.formula)) : ''}</td>}
                {hasSubst && <td className="an-rep-m">{r.substitution ? renderSymbol(ref(r.substitution)) : ''}</td>}
                <td className="n an-rep-v">{valueText(r)}</td>
                {hasCheck && (
                  <td className="an-rep-ck">
                    {r.status && (
                      <StatusPill status={r.status} size="sm">
                        {s.status[r.status]}
                      </StatusPill>
                    )}
                    {r.clause && <span className="an-rep-clause">{ref(r.clause)}</span>}
                  </td>
                )}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Right side of a collapsed section head: "12 dòng · Đạt", or the worst status as a pill. */
function SectionSummary({ sec, s }: { sec: ReportSection; s: AnalysisStrings }) {
  const { rows, worst } = reportSummary(sec);
  return (
    <span className="an-rs-sum no-print">
      <span className="an-rs-n">
        <NumText text={s.rowCount(rows)} />
      </span>
      {worst === 'ok' && (
        <>
          <span aria-hidden="true"> · </span>
          <span className="an-ok">{s.status.ok}</span>
        </>
      )}
      {(worst === 'warn' || worst === 'fail') && (
        <StatusPill status={worst} size="sm">
          {s.status[worst]}
        </StatusPill>
      )}
    </span>
  );
}

/**
 * The calculation note §1–§7 (buildReport) as tables, one collapsible section each, closed by default with a summary
 * in each head; the notes and assumptions close the note. Printing opens every section.
 */
export function ReportView({ sections, result, printing }: ReportViewProps) {
  const s = useStrings(S);
  const { tx, lang } = useUi();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const isOpen = (id: string) => printing || (open[id] ?? false);
  const allOpen = sections.length > 0 && sections.every((sec) => isOpen(sec.id));
  const toggleAll = () => setOpen(Object.fromEntries(sections.map((sec) => [sec.id, !allOpen])));
  const inp = result.input;
  const date = new Date().toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-GB');
  // a preset's name is marked "(đã sửa)" / "(modified)" once the design no longer matches it
  const name = useMemo(() => displayName(inp, PRESETS, lang), [inp, lang]);

  return (
    <article className="ui-card an-report" aria-labelledby="an-rep-title">
      <header className="an-rep-hd">
        <div className="min-w-0">
          <h2 id="an-rep-title" className="an-rep-title">
            {s.report}
          </h2>
          <p className="an-rep-sub">{s.reportSub}</p>
          <p className="an-rep-meta print-only">
            {name ? `${name} · ` : ''}
            {STANDARDS[inp.standard]?.short ?? inp.standard} · {s.conclusion}: {result.allOk ? s.statusOk : s.statusFail(result.failCount)} · {s.printedOn} {date}
          </p>
        </div>
        {sections.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="no-print"
            icon={allOpen ? <ChevronsDownUp size={14} strokeWidth={2} aria-hidden="true" /> : <ChevronsUpDown size={14} strokeWidth={2} aria-hidden="true" />}
            onClick={toggleAll}
          >
            {allOpen ? s.collapseAll : s.expandAll}
          </Button>
        )}
      </header>
      {sections.length === 0 ? (
        <p className="an-rep-empty">{s.reportEmpty}</p>
      ) : (
        <div className="an-rep-body">
          {sections.map((sec, i) => (
            <Collapsible
              key={sec.id}
              id={`an-rep-${sec.id}`}
              className="an-rs"
              open={isOpen(sec.id)}
              onOpenChange={(o) => setOpen((m) => ({ ...m, [sec.id]: o }))}
              title={
                <span className="an-rs-title">
                  <span className="an-rs-no">§{sectionNo(sec, i)}</span>
                  {tx(sec.title)}
                </span>
              }
              actions={<SectionSummary sec={sec} s={s} />}
            >
              {sec.intro && (
                <p className="an-note">
                  <EngineText text={tx(sec.intro)} />
                </p>
              )}
              <RowsTable rows={sec.rows} s={s} />
              {sec.subsections?.map((sub, j) => (
                <div key={j} className="an-rs-sub">
                  <h4 className="an-rs-h4">
                    <NumText text={tx(sub.title)} />
                  </h4>
                  <RowsTable rows={sub.rows} s={s} />
                </div>
              ))}
            </Collapsible>
          ))}
          <NotesSection result={result} />
        </div>
      )}
      {sections.length === 0 && <NotesSection result={result} />}
    </article>
  );
}
