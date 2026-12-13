import { fmtInt, NBSP } from '../../core/format';
import type { DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { Card, NumText, renderSymbol, StatusPill } from '../../ui';
import { gapStatus, VIB_LIMITS, vibratorGauge, type VibratorStatus } from './model';
import { S } from './strings';

const SCALE_MAX = 250; // mm shown on the linear gauges
const VIB_HEAD = 60; // poker head diameter, mm
const BOX = 124; // sketch coordinates (drawn at 96 px)

const pillStatus = (st: VibratorStatus) => (st === 'none' ? 'ok' : st);

/** One linear gauge 0–250 mm with the red / amber / green zones of spec §9 and a marker at the gap. */
function Gauge({ label, sym, gap, green }: { label: string; sym?: string; gap: number | null; green: number }) {
  const st = gapStatus(gap, green);
  const pos = (v: number) => `${(Math.max(0, Math.min(SCALE_MAX, v)) / SCALE_MAX) * 100}%`;
  const name = sym ? `${label} ${sym.replace(/[_{}]/g, '')}` : label;
  return (
    <div className="an-gauge" data-status={st}>
      <div className="an-gauge-hd">
        <span className="an-gauge-l">
          {label}
          {sym && (
            <>
              {' '}
              <span className="sym an-gauge-sym">{renderSymbol(sym)}</span>
            </>
          )}
        </span>
        <span className="num an-gauge-v">
          {gap === null ? (
            '–'
          ) : (
            <>
              {fmtInt(gap)}
              <span className="u">
                {NBSP}
                mm
              </span>
            </>
          )}
        </span>
      </div>
      <div
        className="an-gauge-track"
        role="meter"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={SCALE_MAX}
        aria-valuenow={gap === null ? undefined : Math.round(gap)}
        aria-valuetext={gap === null ? '–' : `${Math.round(gap)} mm`}
      >
        <span className="an-gauge-z" data-z="fail" style={{ left: 0, width: pos(VIB_LIMITS.red) }} />
        <span className="an-gauge-z" data-z="warn" style={{ left: pos(VIB_LIMITS.red), width: `calc(${pos(green)} - ${pos(VIB_LIMITS.red)})` }} />
        <span className="an-gauge-z" data-z="ok" style={{ left: pos(green), right: 0 }} />
        {gap !== null && <span className="an-gauge-mk" style={{ left: pos(gap) }} />}
      </div>
      {/* the two limits sit close (100 / 120 on 0–250 mm): the red one ends at its tick, the green one starts at it */}
      <div className="an-gauge-ticks num" aria-hidden="true">
        <span data-at="end" style={{ left: pos(VIB_LIMITS.red) }}>
          {VIB_LIMITS.red}
        </span>
        <span data-at="start" style={{ left: pos(green) }}>
          {green}
        </span>
      </div>
    </div>
  );
}

/** 'Đầu đầm Ø60' with the size in mono ('Ø60' is one mark, like a bar mark '6Φ16'). */
const Caption = ({ text }: { text: string }) => (
  <>
    {text.split(/(Ø\d+)/).map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} className="num ui-run">
          {part}
        </span>
      ) : (
        part
      ),
    )}
  </>
);

/** The bursting cage opening drawn to scale with a Ø60 poker head in it (no frame: it sits on the sheet). */
function CellSketch({ clearH, clearV, phi, status, caption }: { clearH: number | null; clearV: number | null; phi: number; status: VibratorStatus; caption: string }) {
  const w = clearH ?? 200;
  const h = clearV ?? 200;
  const size = Math.max(w, h, VIB_HEAD) + 2 * phi;
  const k = 112 / size;
  const W = (w + phi) * k;
  const Hh = (h + phi) * k;
  const ox = (BOX - W) / 2;
  const oy = (BOX - Hh) / 2;
  const r = (phi / 2) * k;
  const bars: [number, number][] = [
    [ox, oy],
    [ox + W, oy],
    [ox, oy + Hh],
    [ox + W, oy + Hh],
  ];
  const tone = status === 'fail' ? 'var(--bad)' : status === 'warn' ? 'var(--warn)' : 'var(--ok)';
  return (
    <figure className="an-cell" aria-hidden="true">
      <svg viewBox={`0 0 ${BOX} ${BOX}`} width="96" height="96">
        <rect x={ox + r} y={oy + r} width={Math.max(0, W - 2 * r)} height={Math.max(0, Hh - 2 * r)} fill="none" style={{ stroke: 'var(--rule)' }} strokeDasharray="3 3" />
        {bars.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={Math.max(1.5, r)} style={{ fill: 'var(--s-L)', stroke: 'var(--s-L-edge)' }} strokeWidth={0.8} />
        ))}
        <circle cx={BOX / 2} cy={BOX / 2} r={(VIB_HEAD / 2) * k} fill="none" style={{ stroke: tone }} strokeWidth={1.6} />
        <circle cx={BOX / 2} cy={BOX / 2} r={1.6} style={{ fill: tone }} />
      </svg>
      <figcaption>
        <Caption text={caption} />
      </figcaption>
    </figure>
  );
}

/** Constructability gauge (đầm dùi): clear gaps of the bursting cage, display only. A compact card under the checks. */
export function VibratorGauge({ result }: { result: DesignResult }) {
  const s = useStrings(S);
  const v = vibratorGauge(result.burst.X, result.burst.Y);
  return (
    <Card
      title={s.vib}
      className="an-vib no-print"
      actions={
        <StatusPill status={pillStatus(v.status)} size="sm">
          {s.vibStatus[v.status]}
        </StatusPill>
      }
    >
      {v.status === 'none' ? (
        <p className="an-vib-msg">{s.vibNone}</p>
      ) : (
        <>
          <div className="an-vib-body">
            <CellSketch clearH={v.clearH} clearV={v.clearV} phi={v.phi} status={v.status} caption={s.vibHead} />
            <div className="an-vib-gauges">
              <Gauge label={s.vibV} sym={s.vibVSym} gap={v.clearV} green={VIB_LIMITS.vGreen} />
              <Gauge label={s.vibH} gap={v.clearH} green={VIB_LIMITS.hGreen} />
            </div>
          </div>
          <p className="an-vib-msg" data-status={v.status}>
            {s.vibMsg[v.status]}
          </p>
        </>
      )}
      <p className="an-vib-rule">
        <NumText text={s.vibRule} />
      </p>
    </Card>
  );
}
