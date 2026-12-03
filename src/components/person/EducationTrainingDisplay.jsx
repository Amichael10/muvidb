import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { EDUCATION_TRAINING_TYPES } from '../../lib/castingProfile';

const TYPE_META = Object.fromEntries(EDUCATION_TRAINING_TYPES.map((t) => [t.value, t]));

/**
 * Shared read-only Education, Film Academy & Apprenticeship display
 * used on PersonDetailV2 and FilmmakerPortfolio.
 */
export default function EducationTrainingDisplay({ items = [], darkCard = false }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <span className="text-[10px] font-mono uppercase tracking-wider text-text-muted block">
        Education, Film Academy &amp; Mentorship
      </span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map((item, idx) => {
          const meta = TYPE_META[item.type] || TYPE_META.academy;
          const cardClass = darkCard
            ? 'rounded-xl bg-white/[0.03] border border-white/10 p-3.5 flex items-start gap-3'
            : 'rounded-2xl border border-border bg-surface p-3.5 flex items-start gap-3';

          return (
            <div key={item.id || `${item.institution_or_mentor}-${idx}`} className={cardClass}>
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                <Icon icon={meta.icon} width="16" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.company_slug ? (
                    <Link
                      to={`/companies/${item.company_slug}`}
                      className="text-xs sm:text-sm font-bold text-text-primary hover:text-brand transition truncate"
                    >
                      {item.institution_or_mentor}
                    </Link>
                  ) : (
                    <span className="text-xs sm:text-sm font-bold text-text-primary truncate">
                      {item.institution_or_mentor}
                    </span>
                  )}
                  <span className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-text-muted">
                    {meta.badge}
                  </span>
                </div>
                {(item.program_or_focus || item.year) && (
                  <p className="text-xs text-text-secondary mt-0.5">
                    {[item.program_or_focus, item.year].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
