import React, { useEffect, useRef } from 'react';
import { Icon } from './Icons.jsx';

export const PRESET_AVATARS = [
  { id: 'av-ada', label: 'Warm Lead (F)', initials: 'AD', gradient: 'linear-gradient(135deg, #f97316, #be185d)' },
  { id: 'av-tunde', label: 'Classic Lead (M)', initials: 'TU', gradient: 'linear-gradient(135deg, #0ea5e9, #312e81)' },
  { id: 'av-ngozi', label: 'Executive (F)', initials: 'NG', gradient: 'linear-gradient(135deg, #10b981, #0f766e)' },
  { id: 'av-kemi', label: 'Sharp Reader (M)', initials: 'KM', gradient: 'linear-gradient(135deg, #eab308, #b45309)' },
];

export default function PartnerAvatarTile({
  name = 'Scene Partner',
  speaking = false,
  audioEnergy = 0,
  avatar = PRESET_AVATARS[0],
  customPhoto = '',
  remoteStream = null,
  isLiveGuest = false,
  onInviteClick,
}) {
  const remoteVideoRef = useRef(null);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  const pulseScale = speaking ? 1 + Math.min(0.18, audioEnergy * 0.28) : 1;
  const glowAlpha = speaking ? Math.min(0.95, 0.35 + audioEnergy * 0.7) : 0;

  return (
    <div
      className="relative flex w-36 flex-col overflow-hidden rounded-2xl border bg-[#0d1016]/92 shadow-[0_18px_45px_rgba(0,0,0,0.75)] backdrop-blur-xl transition-all duration-150 sm:w-44"
      style={{
        borderColor: speaking || isLiveGuest ? 'rgba(52, 211, 153, 0.7)' : 'rgba(255,255,255,0.14)',
        boxShadow: speaking
          ? `0 0 ${22 + audioEnergy * 32}px rgba(52, 211, 153, ${glowAlpha * 0.65}), 0 18px 45px rgba(0,0,0,0.75)`
          : '0 18px 45px rgba(0,0,0,0.75)',
      }}
    >
      {/* Top tiny status tag */}
      <div className="flex items-center justify-between border-b border-white/[0.08] px-2.5 py-1">
        <span className="inline-flex items-center gap-1 font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-white/75">
          <span className={`h-1.5 w-1.5 rounded-full ${isLiveGuest ? 'bg-emerald-400 animate-pulse' : speaking ? 'bg-sky-400 animate-pulse' : 'bg-white/30'}`} />
          {isLiveGuest ? 'Live Reader' : 'AI Partner'}
        </span>
        {onInviteClick && !isLiveGuest && (
          <button
            type="button"
            onClick={onInviteClick}
            className="text-[8.5px] font-bold text-[#ff8a4c] hover:text-[#ff5c00]"
            title="Invite a live human reader via WebRTC"
          >
            + Live
          </button>
        )}
      </div>

      {/* Live Remote Human Video OR Audio-Reactive Studio Avatar */}
      <div className="relative grid h-28 w-full place-items-center bg-[#090b0f] sm:h-32">
        {remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="relative flex flex-col items-center justify-center">
            {/* Voice-reactive concentric glow ring */}
            <div
              className="absolute h-16 w-16 rounded-full transition-transform duration-75 sm:h-[72px] sm:w-[72px]"
              style={{
                transform: `scale(${pulseScale})`,
                border: speaking ? '2px solid rgba(56, 189, 248, 0.85)' : '1px solid rgba(255,255,255,0.1)',
                boxShadow: speaking ? `0 0 24px rgba(56, 189, 248, ${glowAlpha})` : 'none',
              }}
            />
            {customPhoto ? (
              <img
                src={customPhoto}
                alt={name}
                className="relative z-10 h-14 w-14 rounded-full object-cover ring-2 ring-white/20 sm:h-16 sm:w-16"
                style={{ transform: speaking ? `scale(${1 + audioEnergy * 0.06})` : 'scale(1)' }}
              />
            ) : (
              <div
                className="relative z-10 grid h-14 w-14 place-items-center rounded-full font-extrabold text-white shadow-lg ring-2 ring-white/20 sm:h-16 sm:w-16"
                style={{
                  background: avatar?.gradient || PRESET_AVATARS[0].gradient,
                  transform: speaking ? `scale(${1 + audioEnergy * 0.06})` : 'scale(1)',
                }}
              >
                <span className="text-base tracking-tight">{(name || avatar?.initials || 'SP').slice(0, 2).toUpperCase()}</span>
              </div>
            )}

            {/* Mini equalizer bars */}
            <div className="mt-2 flex h-3 items-end gap-0.5">
              {[0.55, 1, 0.75, 0.9, 0.45].map((mul, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full transition-all duration-75"
                  style={{
                    height: speaking ? `${Math.max(3, Math.round(mul * Math.max(0.25, audioEnergy) * 14))}px` : '3px',
                    backgroundColor: speaking ? '#38bdf8' : 'rgba(255,255,255,0.2)',
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Nameplate */}
      <div className="flex items-center justify-between gap-1 bg-black/55 px-2.5 py-1.5">
        <span className="truncate font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] text-white">
          {name}
        </span>
        <Icon name={isLiveGuest ? 'video' : 'headphones'} className="h-3 w-3 shrink-0 text-white/45" />
      </div>
    </div>
  );
}
