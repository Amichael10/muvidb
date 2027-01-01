import React from 'react';

/**
 * Sticky horizontal segmented tab bar for mobile-only (< md) compartmentalization.
 * Desktop views remain unaffected.
 */
export default function MobileSegmentedTabs({
  tabs = [],
  activeTab,
  onChange,
  stickyTop = 'top-[72px]',
  className = '',
}) {
  if (!tabs.length) return null;

  return (
    <div
      role="tablist"
      aria-label="Page sections"
      className={`md:hidden sticky ${stickyTop} z-30 bg-bg/92 backdrop-blur-xl border-b border-border px-3 py-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none snap-x snap-mandatory ${className}`}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`snap-start shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all active:scale-95 min-h-[36px] cursor-pointer ${
              isActive
                ? 'bg-brand text-white shadow-sm shadow-brand/25'
                : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 && (
              <span
                className={`text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none ${
                  isActive ? 'bg-white/20 text-white' : 'bg-surface-2 text-text-muted'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
