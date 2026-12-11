import { useEffect, useState } from 'react';
import { Link, useLoaderData } from 'react-router-dom';
import { Icon } from '@iconify/react';
import PageHeader from '../../components/ui/PageHeader';
import { getOpportunityPoster } from '../../lib/opportunityImage';

export default function MarketplaceHome() {
  const loaderData = useLoaderData();
  const seeded = !!loaderData?.seeded;
  const [opportunities, setOpportunities] = useState(loaderData?.opportunities ?? []);
  const [equipment, setEquipment] = useState(loaderData?.equipment ?? []);
  const [loading, setLoading] = useState(!seeded);

  useEffect(() => {
    if (seeded) return;
    let cancelled = false;
    async function load() {
      try {
        const [oppRes, eqRes] = await Promise.all([
          fetch('/api/marketplace?resource=opportunities&limit=6').then((r) => r.json()),
          fetch('/api/marketplace?resource=equipment&limit=6').then((r) => r.json()),
        ]);
        if (!cancelled) {
          setOpportunities(oppRes.opportunities || []);
          setEquipment(eqRes.equipment || []);
        }
      } catch {
        // non-blocking
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [seeded]);

  return (
    <div className="min-h-screen bg-bg text-text-primary pb-20 overflow-x-clip">
      <PageHeader
        icon="solar:clapperboard-edit-bold"
        eyebrow="From Script to Screen · MuviDB Marketplace"
        title="Marketplace"
        description="Discover casting calls and crew jobs (actors, screenwriters, sound recordists, cinematographers, editors), apply with your MuviDB profile, or rent verified cameras, lighting, sound gear, and studios."
      >
        {/* 3 Primary Entry Points */}
        <div className="grid gap-4 sm:grid-cols-3">
            <Link
              to="/marketplace/opportunities"
              className="group rounded-2xl border border-border bg-surface p-5 hover:border-brand/50 transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/15 text-brand mb-3">
                <Icon icon="solar:case-minimalistic-bold" width="20" />
              </div>
              <h2 className="font-heading text-lg font-extrabold text-text-primary group-hover:text-brand transition-colors">
                Find Work (Cast &amp; Crew)
              </h2>
              <p className="mt-1 text-xs text-text-muted">
                Browse casting calls, screenwriting, sound, camera, and production jobs across Africa.
              </p>
            </Link>

            <Link
              to="/marketplace/opportunities/new"
              className="group rounded-2xl border border-border bg-surface p-5 hover:border-brand/50 transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 mb-3">
                <Icon icon="solar:users-group-rounded-bold" width="20" />
              </div>
              <h2 className="font-heading text-lg font-extrabold text-text-primary group-hover:text-brand transition-colors">
                Post Casting / Crew Call
              </h2>
              <p className="mt-1 text-xs text-text-muted">
                Publish multi-role actor &amp; crew listings and shortlist applicants in your workspace.
              </p>
            </Link>

            <Link
              to="/marketplace/equipment"
              className="group rounded-2xl border border-border bg-surface p-5 hover:border-brand/50 transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 mb-3">
                <Icon icon="solar:camera-bold" width="20" />
              </div>
              <h2 className="font-heading text-lg font-extrabold text-text-primary group-hover:text-brand transition-colors">
                Rent or List Equipment
              </h2>
              <p className="mt-1 text-xs text-text-muted">
                Book cinema cameras, lenses, audio kits, lighting, and studios — or list your own gear.
              </p>
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/talents"
              className="inline-flex items-center gap-2 rounded-xl border border-brand/40 bg-brand/10 px-4 py-2 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
            >
              <Icon icon="solar:star-circle-bold" width="15" />
              <span>Browse Industry Talents</span>
            </Link>
            <Link
              to="/workspace/marketplace"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-4 py-2 text-xs font-bold text-text-primary hover:bg-surface-2 transition"
            >
              <Icon icon="solar:widget-2-bold" width="15" />
              <span>Open My Marketplace Workspace</span>
            </Link>
          </div>
      </PageHeader>

      {/* Latest Opportunities */}
      <section className="mx-auto max-w-7xl border-x border-border px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-heading text-xl font-black text-text-primary">Latest Casting &amp; Crew Calls</h2>
            <p className="text-xs text-text-muted">Acting roles, writers, sound recordists, editors &amp; more</p>
          </div>
          <Link to="/marketplace/opportunities" className="text-xs font-bold text-brand hover:underline">
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-44 rounded-2xl border border-border bg-surface animate-pulse" />
            ))}
          </div>
        ) : opportunities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-brand">
              <Icon icon="solar:case-minimalistic-linear" width="24" />
            </div>
            <h3 className="text-sm font-bold text-text-primary">No casting or crew calls yet</h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-text-muted">
              Be the first to post a casting call or crew opportunity for Nollywood actors and filmmakers.
            </p>
            <Link
              to="/marketplace/opportunities/new"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110 transition"
            >
              <Icon icon="solar:add-circle-bold" width="15" />
              <span>Post the first opportunity</span>
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {opportunities.map((opp) => {
              const poster = getOpportunityPoster(opp);
              return (
              <Link
                key={opp.id}
                to={`/marketplace/opportunities/${opp.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-surface overflow-hidden hover:border-brand/50 transition-all"
              >
                <div>
                  {poster.src && (
                    <div className={`relative h-44 w-full overflow-hidden border-b border-border/60 ${poster.isLogo ? 'bg-surface-2 flex items-center justify-center p-6' : 'bg-surface-2'}`}>
                      <img
                        src={poster.src}
                        alt={opp.title}
                        loading="lazy"
                        className={poster.isLogo ? 'max-h-full max-w-[70%] object-contain' : 'h-full w-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300'}
                      />
                    </div>
                  )}
                  <div className="p-5 pb-0">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
                      <span className="text-brand">{opp.category.replace(/_/g, ' ')}</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-text-muted">
                        {opp.application_method === 'walk_in'
                          ? 'Walk-in Audition'
                          : opp.source_type === 'external'
                          ? 'External'
                          : 'Apply on MuviDB'}
                      </span>
                    </div>
                    <h3 className="mt-2 font-heading text-base font-bold text-text-primary line-clamp-2 group-hover:text-brand transition-colors">
                      {opp.title}
                    </h3>
                    {opp.company_name && (
                      <p className="mt-0.5 text-xs font-semibold text-text-secondary">{opp.company_name}</p>
                    )}
                    <p className="mt-1.5 text-xs text-text-muted line-clamp-2">{opp.description}</p>
                  </div>
                </div>
                <div className="mx-5 mb-5 mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-text-muted">
                  <span>{[opp.city, opp.country].filter(Boolean).join(', ')}</span>
                  <span className="font-semibold text-brand">{opp.roles?.length ? `${opp.roles.length} role(s)` : opp.discipline}</span>
                </div>
              </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Latest Equipment */}
      <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-heading text-xl font-black text-text-primary">Production Equipment &amp; Studios</h2>
            <p className="text-xs text-text-muted">Cameras, audio, lighting, drones &amp; stages ready to book</p>
          </div>
          <Link to="/marketplace/equipment" className="text-xs font-bold text-brand hover:underline">
            Browse gear →
          </Link>
        </div>

        {equipment.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-brand">
              <Icon icon="solar:camera-linear" width="24" />
            </div>
            <h3 className="text-sm font-bold text-text-primary">No production gear listed yet</h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-text-muted">
              List cinema cameras, lenses, lighting, audio kits, or studios for verified filmmakers to book.
            </p>
            <Link
              to="/marketplace/equipment/new"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110 transition"
            >
              <Icon icon="solar:add-circle-bold" width="15" />
              <span>List your equipment</span>
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {equipment.map((item) => {
              const dailyRate = Number(item.daily_rate_minor || 0) / 100;
              return (
                <Link
                  key={item.id}
                  to={`/marketplace/equipment/${item.slug}`}
                  className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 hover:border-brand/50 transition-all"
                >
                  <div>
                    <div className="relative mb-3 h-40 w-full overflow-hidden rounded-xl border border-hairline bg-surface-2">
                      {item.photos?.[0] ? (
                        <img
                          src={item.photos[0]}
                          alt={item.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-text-muted">
                          <Icon icon="solar:camera-linear" width="32" />
                        </div>
                      )}
                      <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                        {dailyRate > 0 ? `${item.currency} ${dailyRate.toLocaleString()}/day` : 'Quote on request'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-sky-400">
                      <span>{item.category.replace(/_/g, ' ')}</span>
                      <span className="text-text-muted">{item.city}</span>
                    </div>
                    <h3 className="mt-1.5 font-heading text-base font-bold text-text-primary line-clamp-1 group-hover:text-brand transition-colors">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-text-muted line-clamp-2">{item.description}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs font-bold text-text-primary">
                    <span className="text-[11px] font-medium text-text-muted">{item.vendor_name || 'Verified Studio'}</span>
                    <span className="text-xs font-semibold text-brand">View specs →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
