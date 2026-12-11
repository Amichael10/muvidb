import { useEffect, useRef, useState } from 'react';
import { Link, useLoaderData } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { useAuth } from '../../context/AuthContext';
import { authHeaders } from '../../lib/apiAuth';
import PageHeader from '../../components/ui/PageHeader';

const DEPARTMENTS = ['all', 'Acting', 'Directing', 'Writing', 'Producing', 'Camera', 'Sound', 'Editing', 'Art', 'Costume'];

export default function TalentsDirectory() {
  const { isAuthenticated } = useAuth();
  const loaderData = useLoaderData();
  const seeded = !!loaderData?.seeded;
  const [talents, setTalents] = useState(loaderData?.talents ?? []);
  const [loading, setLoading] = useState(!seeded);
  const skipInitialFetch = useRef(seeded);
  const [q, setQ] = useState('');
  const [department, setDepartment] = useState('all');
  const [location, setLocation] = useState('');

  async function loadTalents() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: 'talents' });
      if (q.trim()) params.set('q', q.trim());
      if (department !== 'all') params.set('department', department);
      if (location.trim()) params.set('location', location.trim());
      const headers = isAuthenticated ? await authHeaders() : {};
      const res = await fetch(`/api/marketplace?${params.toString()}`, { headers });
      const data = await res.json();
      setTalents(data.talents || []);
    } catch {
      setTalents([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (skipInitialFetch.current && !isAuthenticated) {
      skipInitialFetch.current = false;
      return;
    }
    skipInitialFetch.current = false;
    loadTalents();
  }, [department, isAuthenticated]);

  return (
    <div className="min-h-screen bg-bg text-text-primary overflow-x-clip">
      <PageHeader
        icon="solar:verified-check-bold"
        eyebrow="Industry Talent Roster"
        title="Verified Talents & Bookable Crew"
        description={
          <>
            Only claimed profiles that are 100% complete (headshot, bio, department, location, social link, and verified credits) appear in Industry Talents. Looking for the full encyclopedia of all credited cast &amp; crew?{' '}
            <Link to="/people" className="text-brand font-semibold hover:underline">
              Browse All People →
            </Link>
          </>
        }
        actions={
          <Link
            to="/pro-dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 transition shrink-0"
          >
            <Icon icon="solar:user-check-bold" width="16" />
            <span>Claim &amp; Complete Profile</span>
          </Link>
        }
      />

      <div className="mx-auto max-w-7xl border-x border-border px-4 sm:px-6 lg:px-8 py-8 space-y-6">

        {/* Industry Auth Notice for Guests */}
        {!isAuthenticated && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand/25 bg-brand/[0.05] px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Icon icon="solar:lock-keyhole-linear" width="18" className="text-brand shrink-0" />
              <span className="text-text-secondary">
                Viewing public summaries. <strong className="text-text-primary">Sign in</strong> to unlock full casting specs (playing age, languages, skills, availability, and agency details).
              </span>
            </div>
            <Link
              to="/login"
              className="shrink-0 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-bold text-black hover:brightness-110 transition text-center"
            >
              Sign in for Full Specs
            </Link>
          </div>
        )}

        {/* Filters */}
        <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-4">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadTalents()}
            placeholder="Search name, skill, or bio..."
            className="sm:col-span-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary placeholder:text-text-muted"
          />
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
          >
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d === 'all' ? 'All Departments' : d}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadTalents()}
              placeholder="City or Country"
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary placeholder:text-text-muted"
            />
            <button
              type="button"
              onClick={loadTalents}
              className="rounded-xl bg-surface-2 border border-border px-3 py-2 text-xs font-bold text-text-primary hover:border-brand/40"
            >
              Go
            </button>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-56 rounded-2xl border border-border bg-surface animate-pulse" />
            ))}
          </div>
        ) : talents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-brand">
              <Icon icon="solar:users-group-rounded-linear" width="24" />
            </div>
            <h3 className="text-sm font-bold text-text-primary">No 100% complete verified talents match yet</h3>
            <p className="mx-auto max-w-md text-xs text-text-muted">
              Verified professionals appear here once they claim their MuviDB profile and complete 100% of their headshot, bio, department, location, social link, and credits.
            </p>
            <Link
              to="/pro-dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black"
            >
              Complete Your Pro Profile
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {talents.map((t) => (
              <Link
                key={t.id}
                to={`/people/${t.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 hover:border-brand/50 transition-all"
              >
                <div>
                  <div className="flex items-start gap-3.5">
                    <img
                      src={t.photo_url || '/images/person-placeholder.png'}
                      alt={t.name}
                      className="h-16 w-16 rounded-xl border border-border object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h2 className="truncate font-heading text-base font-bold text-text-primary group-hover:text-brand transition">
                          {t.name}
                        </h2>
                        <Icon icon="solar:verified-check-bold" width="15" className="text-brand shrink-0" />
                      </div>
                      <p className="text-xs font-semibold text-brand truncate">{t.known_for_department}</p>
                      <p className="text-[11px] text-text-muted truncate">
                        {[t.casting_profile?.location || t.birthplace, t.nationality].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-text-muted line-clamp-2">{t.bio}</p>

                  {isAuthenticated && t.casting_profile && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {t.casting_profile.availability_status && (
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-500">
                          {t.casting_profile.availability_status}
                        </span>
                      )}
                      {t.casting_profile.playing_age_min && (
                        <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[10px] font-semibold text-text-secondary">
                          Age {t.casting_profile.playing_age_min}–{t.casting_profile.playing_age_max}
                        </span>
                      )}
                      {(t.casting_profile.languages || []).slice(0, 2).map((lang) => (
                        <span key={lang} className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] text-text-muted">
                          {lang}
                        </span>
                      ))}
                      {Array.isArray(t.casting_profile.education_training) && t.casting_profile.education_training[0]?.institution_or_mentor && (
                        <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[10px] font-semibold text-brand truncate max-w-[190px]">
                          {t.casting_profile.education_training[0].institution_or_mentor}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-hairline pt-3 text-[11px] text-text-muted">
                  <span>{t.film_count} verified credits</span>
                  <span className="font-semibold text-brand">
                    {isAuthenticated ? 'Full Casting Profile →' : 'View Profile →'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
