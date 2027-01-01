import React, { useEffect, useState } from 'react';
import SelfTapeStudio from './SelfTapeStudio.jsx';
import PromoReelApp from '../App.jsx';
import { LiveReaderGuestView } from './LiveReaderRoom.jsx';

export default function StudioShell() {
  const params = new URLSearchParams(window.location.search);
  const initialMode = params.get('mode') === 'editor' ? 'editor' : 'selftape';
  const roomParam = params.get('room') || '';
  const isGuest = params.get('guest') === '1' && Boolean(roomParam);

  const [mode, setMode] = useState(initialMode);
  const [studioConfig, setStudioConfig] = useState({
    hasCohere: false,
    hasElevenLabs: false,
    supabaseUrl: '',
    supabaseAnonKey: '',
  });

  useEffect(() => {
    fetch('/api/selftape-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setStudioConfig(d);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#07080a] text-white">
      <header className={`${!isGuest && mode === 'selftape' ? 'hidden lg:flex' : 'flex'} sticky top-0 z-50 h-[52px] items-center justify-between border-b border-white/[0.08] bg-[#0a0b0e]/95 px-4 backdrop-blur-xl`}>
        <div className="flex items-center gap-3">
          <img
            src="/assets/images/muvidb-logo.svg"
            alt="MuviDB"
            className="h-6 w-6 rounded-md object-contain"
          />
          <div className="flex items-baseline gap-2">
            <span className="font-extrabold tracking-tight text-white" style={{ fontFamily: '"Instrument Sans", Manrope, sans-serif' }}>
              MuviDB <span className="text-[#ff5c00]">Studio</span>
            </span>
            <span className="hidden rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-white/55 sm:inline-block">
              {isGuest ? `Guest Reader · ${roomParam}` : 'Beta · Local-First'}
            </span>
          </div>
        </div>

        {!isGuest && (
          <nav className="flex shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={() => setMode('selftape')}
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold transition sm:px-3.5 ${
                mode === 'selftape'
                  ? 'bg-[#ff5c00] text-white shadow-[0_0_18px_rgba(255,92,0,0.4)]'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <span className="sm:hidden">Self-Tape</span>
              <span className="hidden sm:inline">Self-Tape Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('editor')}
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold transition sm:px-3.5 ${
                mode === 'editor'
                  ? 'bg-white text-black'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <span className="sm:hidden">Editor</span>
              <span className="hidden sm:inline">Promo Reel Editor</span>
            </button>
          </nav>
        )}

        <div className="hidden items-center gap-2 text-[11px] font-semibold text-white/50 md:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>{isGuest ? 'Connected via WebRTC' : '100% private · Local recording'}</span>
        </div>
      </header>

      {isGuest ? (
        <LiveReaderGuestView
          roomCode={roomParam}
          supabaseUrl={studioConfig.supabaseUrl}
          supabaseAnonKey={studioConfig.supabaseAnonKey}
        />
      ) : mode === 'selftape' ? (
        <SelfTapeStudio studioConfig={studioConfig} onOpenEditor={() => setMode('editor')} />
      ) : (
        <PromoReelApp />
      )}
    </div>
  );
}
