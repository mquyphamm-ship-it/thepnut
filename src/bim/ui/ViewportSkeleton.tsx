/**
 * What the 3D view shows while its code loads: a static outline of the cap, the column stub and two piles, with one
 * caption. Nothing moves (no breathing text, no shimmer).
 */
import { useStrings } from '../../i18n';
import { S } from './strings';

export function ViewportSkeleton({ mark }: { mark: string }) {
  const s = useStrings(S);
  return (
    <div className="bim-skel" role="status">
      <svg className="bim-skel-art" viewBox="0 0 240 172" width={240} height={172} aria-hidden="true">
        <rect x="100" y="2" width="40" height="34" rx="1" />
        <rect x="20" y="36" width="200" height="62" rx="2" />
        <rect x="44" y="98" width="28" height="72" rx="1" />
        <rect x="168" y="98" width="28" height="72" rx="1" />
      </svg>
      <p className="bim-skel-cap">{s.loading3d(mark)}</p>
    </div>
  );
}
