import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getProDashboardPath } from '../../lib/professionalRoles';

const MobileNav = () => {
  const location = useLocation();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    setIsDrawerOpen(false);
  }, [location.pathname]);

  const getProfilePath = () => {
    if (!user) return '/login';
    return getProDashboardPath(user);
  };

  const navItems = [
    { name: 'Home', path: '/', icon: 'solar:home-2-linear', activeIcon: 'solar:home-2-bold' },
    { name: 'Films', path: '/browse', icon: 'solar:clapperboard-play-linear', activeIcon: 'solar:clapperboard-play-bold' },
    { name: 'Stage', path: '/plays', icon: 'solar:masks-linear', activeIcon: 'solar:masks-bold' },
    { name: 'Charts', path: '/box-office', icon: 'solar:chart-square-linear', activeIcon: 'solar:chart-square-bold' },
  ];

  const drawerItems = [
    { name: 'Search', path: '/search', icon: 'solar:magnifer-linear' },
    { name: 'Showtimes', path: '/showtimes', icon: 'solar:calendar-date-linear' },
    { name: 'Cinemas', path: '/cinemas', icon: 'solar:videocamera-linear' },
    { name: 'People', path: '/people', icon: 'solar:users-group-two-rounded-linear' },
    { name: 'Casting', path: '/casting-calls', icon: 'solar:case-minimalistic-linear' },
    { name: 'TV Series', path: '/browse?type=series', icon: 'solar:tv-linear' },
    { name: 'Critics', path: '/critics', icon: 'solar:pen-new-square-linear' },
    { name: 'Awards', path: '/awards', icon: 'solar:cup-star-linear' },
    { name: 'YouTube', path: '/watch/youtube', icon: 'simple-icons:youtube' },
    { name: 'Studios', path: '/companies', icon: 'solar:case-linear' },
  ];

  const isDrawerActive = drawerItems.some(
    (item) => location.pathname === item.path || location.pathname.startsWith(item.path + '/')
  );

  return (
    <>
      {isDrawerOpen && (
        <div
          className="fixed inset-0 bg-black/55 backdrop-blur-sm z-[98] lg:hidden"
          onClick={() => setIsDrawerOpen(false)}
        />
      )}

      {/* Slide-up Liquid Glass bottom sheet */}
      {isDrawerOpen && (
        <div className="fixed bottom-0 left-0 right-0 z-[99] lg:hidden liquid-glass-sheet border-b-0 rounded-t-[30px] px-5 pt-3 pb-28 max-h-[calc(100dvh-4rem)] overflow-y-auto">
          <div className="w-10 h-1 bg-text-muted/40 rounded-full mx-auto mb-5" />

          {/* Account row */}
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl liquid-glass mb-5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-brand/15 text-brand font-black text-sm flex items-center justify-center shrink-0 overflow-hidden">
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  user?.name?.charAt(0) || <Icon icon="solar:user-bold" width="18" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text-primary truncate">{user?.name || 'Guest Explorer'}</p>
                <p className="text-[11px] text-text-muted truncate">
                  {user ? (user.role === 'professional' ? 'Industry Pro' : 'Member') : 'African Cinema Database'}
                </p>
              </div>
            </div>
            <Link
              to={getProfilePath()}
              className="shrink-0 px-4 py-2 rounded-full bg-brand text-white text-xs font-bold shadow-lg shadow-brand/30 active:scale-95 transition-transform"
            >
              {user ? 'Profile' : 'Sign In'}
            </Link>
          </div>

          {/* Quick Appearance Row (so guests & signed-in users can flip Dark/Light in 1 tap) */}
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-4 py-3 rounded-2xl liquid-glass-tile mb-5 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <span className="flex items-center gap-3 text-xs font-bold text-text-primary">
              {theme === 'light' ? (
                <svg viewBox="0 0 24 24" className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
              )}
              <span>Appearance</span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-surface-2 text-[10px] font-black uppercase tracking-wider text-text-primary">
              {theme === 'light' ? 'Light Mode' : 'Dark Mode'}
            </span>
          </button>

          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-text-muted mb-3 px-1">
            Explore
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            {drawerItems.map((item) => {
              const active = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  className={`flex items-center gap-3 px-3.5 py-3 rounded-2xl transition-all active:scale-[0.97] ${
                    active
                      ? 'liquid-glass-active text-brand font-bold'
                      : 'liquid-glass-tile text-text-primary hover:brightness-110'
                  }`}
                >
                  <Icon icon={item.icon} width="18" className={active ? 'text-brand' : 'text-text-secondary'} />
                  <span className="text-xs font-semibold truncate">{item.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Floating Liquid Glass Pill Navigation Dock */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed left-3 right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[100] lg:hidden pointer-events-none"
      >
        <div className="pointer-events-auto mx-auto max-w-md flex items-center justify-between gap-1 px-2 py-1.5 rounded-full liquid-glass-pill">
          {navItems.map((item) => {
            const isActive =
              location.pathname === item.path ||
              (item.path !== '/' && location.pathname.startsWith(item.path)) ||
              (item.path === '/browse' && location.pathname.startsWith('/films/'));
            return (
              <Link
                key={item.name}
                to={item.path}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 rounded-full transition-all duration-200 active:scale-95 ${
                  isActive
                    ? item.path === '/plays'
                      ? 'liquid-glass-active text-purple-400'
                      : 'liquid-glass-active text-brand'
                    : 'text-text-primary/70 hover:text-text-primary'
                }`}
              >
                <Icon icon={isActive ? item.activeIcon : item.icon} width="20" height="20" />
                <span className="text-[10px] font-bold leading-none tracking-tight">{item.name}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setIsDrawerOpen((o) => !o)}
            aria-label="More navigation options"
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 rounded-full transition-all duration-200 active:scale-95 cursor-pointer ${
              isDrawerOpen || isDrawerActive
                ? 'liquid-glass-active text-brand'
                : 'text-text-primary/70 hover:text-text-primary'
            }`}
          >
            <Icon
              icon={isDrawerOpen ? 'solar:close-circle-bold' : 'solar:widget-4-linear'}
              width="20"
              height="20"
            />
            <span className="text-[10px] font-bold leading-none tracking-tight">More</span>
          </button>
        </div>
      </nav>
    </>
  );
};

export default MobileNav;
