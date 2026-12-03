import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { getOpportunityPoster } from '../../lib/opportunityImage';
import { useAuth } from '../../context/AuthContext';
import CastingAlertsFollowModal from '../marketplace/CastingAlertsFollowModal';

/**
 * Compact 1-row horizontal strip of live open Casting & Crew Calls for Home.jsx.
 * Auto-hides if there are no active open calls so the homepage never looks empty or crowded.
 */
export default function HomeCastingStrip() {
  const { user } = useAuth();
  const [calls, setCalls] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [showAlertsModal, setShowAlertsModal] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/marketplace?resource=opportunities&limit=4')
      .then((res) => (res.ok ? res.json() : { opportunities: [] }))
      .then((data) => {
        if (!active) return;
        setCalls(Array.isArray(data?.opportunities) ? data.opportunities.slice(0, 4) : []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!loaded || calls.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 border-t border-border/60">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-brand flex items-center gap-1.5">
            <Icon icon="solar:case-minimalistic-bold" width="13" />
            <span>Industry Pulse</span>
          </p>
          <h2 className="font-heading text-xl sm:text-2xl font-extrabold tracking-tight text-text-primary mt-0.5">
            Open Casting &amp; Crew Calls
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAlertsModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-3 py-1.5 text-xs font-bold text-[#25D366] hover:bg-[#25D366]/20 transition"
          >
            <Icon icon="logos:whatsapp-icon" width="14" />
            <span>Follow Alerts</span>
          </button>
          <Link
            to="/talents"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-secondary hover:border-brand/40 hover:text-text-primary transition"
          >
            <Icon icon="solar:star-circle-bold" width="14" className="text-brand" />
            <span>Browse Talents</span>
          </Link>
          <Link
            to="/casting-calls"
            className="inline-flex items-center gap-1 rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
          >
            <span>View all</span>
            <Icon icon="solar:arrow-right-linear" width="14" />
          </Link>
        </div>
      </div>

      <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-4 px-4 scrollbar-none sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-3.5 sm:mx-0 sm:px-0 sm:overflow-visible">
        {calls.map((item) => {
          const roleCount = Array.isArray(item.roles) ? item.roles.length : Number(item.role_count || 0);
          const poster = getOpportunityPoster(item);
          return (
            <Link
              key={item.id}
              to={`/marketplace/opportunities/${item.slug || item.id}`}
              className="w-[260px] shrink-0 snap-start sm:w-auto group flex flex-col justify-between rounded-2xl border border-border bg-surface overflow-hidden hover:border-brand/50 transition-all"
            >
              <div>
                {poster.src && (
                  <div className={`h-32 w-full overflow-hidden border-b border-border/60 ${poster.isLogo ? 'bg-surface-2 flex items-center justify-center p-4' : 'bg-surface-2'}`}>
                    <img
                      src={poster.src}
                      alt={item.title}
                      loading="lazy"
                      className={poster.isLogo ? 'max-h-full max-w-[65%] object-contain' : 'h-full w-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300'}
                    />
                  </div>
                )}
                <div className="p-3.5 sm:p-4 pb-0">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">
                      {item.category?.replace(/_/g, ' ') || 'Casting'}
                    </span>
                    {item.compensation_type === 'paid' && (
                      <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                        Paid
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-text-primary line-clamp-2 group-hover:text-brand transition-colors">
                    {item.title}
                  </h3>
                </div>
              </div>

              <div className="mx-3.5 sm:mx-4 mb-3.5 sm:mb-4 mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between text-[11px] text-text-muted">
                <span className="truncate">{item.city ? `${item.city}, ${item.country || 'Nigeria'}` : item.location || 'Nigeria'}</span>
                <span className="shrink-0 font-semibold text-text-secondary">
                  {roleCount > 0 ? `${roleCount} role${roleCount > 1 ? 's' : ''}` : item.pay_rate_text || 'Open'}
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      <CastingAlertsFollowModal
        isOpen={showAlertsModal}
        onClose={() => setShowAlertsModal(false)}
        user={user}
      />
    </section>
  );
}
