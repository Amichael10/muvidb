import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { useAuth } from '../../context/AuthContext';
import { useAdminNotifications } from '../../hooks/useAdminNotifications';

const sections = [
  { title: 'Profile claims', detail: 'Review talent and critic claims', href: '/admin/claims', icon: 'solar:user-id-linear', count: 'claimCount' },
  { title: 'Actor credit requests', detail: 'Review requested film credits', href: '/admin/actor-credits', icon: 'solar:clapperboard-edit-linear', count: 'actorCreditCount' },
  { title: 'Contributions', detail: 'Moderate community submissions', href: '/admin/contributions', icon: 'solar:users-group-rounded-linear', count: 'contributionCount' },
  { title: 'Cinema film queue', detail: 'Resolve detected cinema titles', href: '/admin/cinema-films', icon: 'solar:ticket-linear', count: 'cinemaCount' },
  { title: 'Social intake', detail: 'Process forwarded posts and media', href: '/admin/intake', icon: 'solar:import-linear' },
  { title: 'People enrichment', detail: 'Complete and review talent profiles', href: '/admin/people-enrichment', icon: 'solar:user-check-linear' },
];

function MiniAppLink({ item, count }) {
  return (
    <Link
      to={item.href}
      className="group flex min-h-[76px] items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] px-4 py-3 transition active:scale-[.985] hover:bg-white/[0.08]"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
        <Icon icon={item.icon} width="22" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">{item.title}</span>
        <span className="mt-1 block text-xs text-white/55">{item.detail}</span>
      </span>
      {Number(count) > 0 && (
        <span className="min-w-7 rounded-full bg-brand px-2 py-1 text-center text-xs font-bold text-white">{count}</span>
      )}
      <Icon icon="solar:alt-arrow-right-linear" width="17" className="text-white/35" />
    </Link>
  );
}

export default function AdminMiniApp() {
  const { user, role, logout } = useAuth();
  const notifications = useAdminNotifications(true);

  useEffect(() => {
    const initTelegram = () => {
      const app = window.Telegram?.WebApp;
      if (!app) return;
      app.ready?.();
      app.expand?.();
      app.setHeaderColor?.('#101116');
      app.setBackgroundColor?.('#101116');
    };
    if (window.Telegram?.WebApp) {
      initTelegram();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-web-app.js';
    script.async = true;
    script.onload = initTelegram;
    document.head.appendChild(script);
  }, []);

  return (
    <main className="min-h-screen bg-[#101116] px-4 pb-8 pt-5 text-white" style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))', paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}>
      <div className="mx-auto max-w-xl">
        <header className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.18em] text-brand">
              <Icon icon="solar:shield-user-linear" width="15" /> MuviDB Admin
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight">Good to see you</h1>
            <p className="mt-1 text-xs text-white/55">{user.email || 'Admin account'} · {role === 'admin' ? 'Full access' : 'Limited access'}</p>
          </div>
          <button onClick={logout} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-white/70">Sign out</button>
        </header>

        <section className="mt-5 rounded-2xl border border-brand/20 bg-brand/[0.08] p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-white/60">Needs attention</p>
              <p className="mt-1 text-2xl font-bold leading-none">{notifications.loading ? '—' : notifications.totalCount}</p>
              <p className="mt-1 text-[11px] text-white/50">Pending items across admin queues</p>
            </div>
            <button onClick={notifications.refresh} aria-label="Refresh admin queues" className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-white/80">
              <Icon icon="solar:refresh-linear" width="19" />
            </button>
          </div>
        </section>

        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">Moderation & tools</h2>
            <Link to="/admin" className="text-xs font-semibold text-brand">Full dashboard</Link>
          </div>
          <div className="grid gap-2.5">
            {sections.filter((item) => role === 'admin' || !['/admin/people-enrichment'].includes(item.href)).map((item) => (
              <MiniAppLink key={item.href} item={item} count={item.count ? notifications[item.count] : null} />
            ))}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="mb-3 text-sm font-bold">Live notifications</h2>
          {notifications.notifications.length ? (
            <div className="grid gap-2">
              {notifications.notifications.slice(0, 5).map((item) => (
                <Link key={item.id} to={item.href} className="rounded-xl border border-white/10 px-4 py-3">
                  <span className="block text-sm font-semibold">{item.title}</span>
                  <span className="mt-1 block text-xs text-white/50">{item.detail}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-xs text-white/45">
              {notifications.loading ? 'Loading live queues…' : 'No new queue activity right now'}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
