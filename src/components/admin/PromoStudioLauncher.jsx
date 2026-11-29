import React, { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';

const PROMO_STUDIO_URL = 'http://127.0.0.1:4100';

/**
 * Header pill for starting or opening the local HyperFrames + Gemini Promo Studio.
 */
export default function PromoStudioLauncher() {
  const [status, setStatus] = useState('checking'); // 'checking' | 'running' | 'offline'

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch(`${PROMO_STUDIO_URL}/api/health`, { method: 'GET' });
        if (!cancelled) setStatus(res.ok ? 'running' : 'offline');
      } catch {
        if (!cancelled) setStatus('offline');
      }
    };
    check();
    const timer = window.setInterval(check, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  function startPromoStudio() {
    try {
      const launcher = document.createElement('a');
      launcher.href = 'muvidb-promo://start';
      launcher.style.display = 'none';
      document.body.appendChild(launcher);
      launcher.click();
      launcher.remove();
      toast.success('Starting MuviDB Promo Studio… it will open in a new tab.');
    } catch {
      toast.error('Run apps/promo-studio/install-launcher.ps1 once on this PC first.');
    }
  }

  if (status === 'running') {
    return (
      <a
        href={PROMO_STUDIO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 transition-all"
        title="Open local HyperFrames + Gemini Promo Video Studio in a new tab"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>Promo Studio</span>
        <Icon icon="solar:arrow-right-up-linear" width="13" />
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={startPromoStudio}
      className="inline-flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-xs font-bold text-orange-300 hover:bg-orange-500/20 transition-all"
      title="Start the local HyperFrames + Gemini Promo Video Studio"
    >
      <Icon icon="solar:videocamera-record-bold" width="13" />
      <span>{status === 'checking' ? 'Promo Studio…' : 'Start Promo Studio'}</span>
    </button>
  );
}
