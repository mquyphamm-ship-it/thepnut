import { cx } from './cx';
import { renderSymbol } from './symbol';

/** A math symbol in the mono face: <Sym>f_{ck}</Sym> → f<sub>ck</sub>. */
export function Sym({ children, className }: { children: string; className?: string }) {
  return <span className={cx('sym', className)}>{renderSymbol(children)}</span>;
}
