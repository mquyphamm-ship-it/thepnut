import { cx } from '../../ui';
import { useStrings } from '../../i18n';
import { S } from './strings';

/**
 * Tag shown while an Auto-fix option is previewed as a ghost: a static accent dot and the words. `floating` puts it as a
 * canvas overlay at the stage's top-left (the drawer covers the right side of the page); otherwise it sits inline.
 */
export function PreviewTag({ floating = false }: { floating?: boolean }) {
  const s = useStrings(S);
  return (
    <span className={cx('an-preview-tag', floating && 'ui-overlay')} data-floating={floating ? '' : undefined}>
      <span className="an-preview-dot" aria-hidden="true" />
      {s.previewTag}
    </span>
  );
}
