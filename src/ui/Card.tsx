import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { cx } from './cx';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  /** One line under the title. */
  subtitle?: ReactNode;
  /** Buttons / toggles on the right of the header. */
  actions?: ReactNode;
  children?: ReactNode;
  /** false = the body has no padding (tables, drawings that run edge to edge). */
  padded?: boolean;
  /** Element of the card: 'section' (default, labelled by its title), 'article', 'aside' or 'div'. */
  as?: 'section' | 'article' | 'aside' | 'div';
  bodyClassName?: string;
}

/**
 * The one card style: a sheet on the ground (light: no outline, soft shadow; dark: 1 px rule), radius 10, 16 px inset.
 * Optional header with a sentence-case title, a subtitle and actions, without a band under it. Cards are never nested:
 * group inside with hairlines (.ui-group) and space.
 */
export function Card({ title, subtitle, actions, children, padded = true, as: Tag = 'section', className, bodyClassName, ...rest }: CardProps) {
  const titleId = useId();
  const hasHeader = title != null || actions != null;
  return (
    <Tag className={cx('ui-card', className)} aria-labelledby={title != null && Tag !== 'div' ? titleId : undefined} {...rest}>
      {hasHeader && (
        <header className="ui-card-hd">
          <div className="min-w-0">
            {title != null && (
              <h2 id={titleId} className="ui-card-title">
                {title}
              </h2>
            )}
            {subtitle != null && <p className="ui-card-sub">{subtitle}</p>}
          </div>
          {actions != null && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {padded ? <div className={cx('ui-card-bd', bodyClassName)}>{children}</div> : bodyClassName ? <div className={bodyClassName}>{children}</div> : children}
    </Tag>
  );
}
