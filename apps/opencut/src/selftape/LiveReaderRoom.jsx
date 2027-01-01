import React, { useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Icon } from './Icons.jsx';

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

let sharedClient = null;
let sharedKey = '';
function getSharedSupabase(url, key) {
  const sig = `${url}|${key}`;
  if (!sharedClient || sharedKey !== sig) {
    sharedClient = createClient(url, key, { auth: { persistSession: false } });
    sharedKey = sig;
  }
  return sharedClient;
}

export function createRoomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

/** Host hook: creates a Supabase Realtime signaling room & connects a live human reader via WebRTC */
export function useLiveReaderHost({ supabaseUrl, supabaseAnonKey, roomCode, localStream, scriptPayload, activeLineIdx, enabled }) {
  const [guestConnected, setGuestConnected] = useState(false);
  const [guestStatus, setGuestStatus] = useState('Idle');
  const [remoteStream, setRemoteStream] = useState(null);
  const channelRef = useRef(null);
  const subscribedRef = useRef(false);
  const pcRef = useRef(null);

  useEffect(() => {
    if (!enabled || !roomCode || !supabaseUrl || !supabaseAnonKey) {
      setGuestConnected(false);
      setGuestStatus('Idle');
      setRemoteStream(null);
      subscribedRef.current = false;
      return;
    }

    const client = getSharedSupabase(supabaseUrl, supabaseAnonKey);
    const channel = client.channel(`selftape-room-${roomCode}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;
    subscribedRef.current = false;
    setGuestStatus('Waiting for reader...');

    const setupPc = () => {
      if (pcRef.current) pcRef.current.close();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      if (localStream) {
        localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
      }
      pc.ontrack = (ev) => {
        if (ev.streams && ev.streams[0]) {
          setRemoteStream(ev.streams[0]);
          setGuestConnected(true);
          setGuestStatus('Reader live');
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          channel.send({ type: 'broadcast', event: 'ice-host', payload: ev.candidate });
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setGuestConnected(false);
          setRemoteStream(null);
          setGuestStatus('Reader disconnected');
        }
      };
      return pc;
    };

    channel
      .on('broadcast', { event: 'guest-ready' }, async () => {
        setGuestStatus('Connecting...');
        // Send synced script to guest immediately
        channel.send({
          type: 'broadcast',
          event: 'script-sync',
          payload: { ...scriptPayload, activeLineIdx },
        });
        const pc = setupPc();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        channel.send({ type: 'broadcast', event: 'sdp-offer', payload: offer });
      })
      .on('broadcast', { event: 'sdp-answer' }, async ({ payload }) => {
        if (pcRef.current && payload) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload));
        }
      })
      .on('broadcast', { event: 'ice-guest' }, async ({ payload }) => {
        if (pcRef.current && payload) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(payload)).catch(() => {});
        }
      })
      .subscribe((status) => {
        subscribedRef.current = status === 'SUBSCRIBED';
      });

    return () => {
      subscribedRef.current = false;
      if (pcRef.current) pcRef.current.close();
      channel.unsubscribe();
      channelRef.current = null;
      pcRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, roomCode, supabaseUrl, supabaseAnonKey]);

  // Push live active line updates to guest reader
  useEffect(() => {
    if (!enabled || !channelRef.current || !subscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'line-sync',
      payload: { activeLineIdx },
    });
  }, [enabled, activeLineIdx]);

  return { guestConnected, guestStatus, remoteStream };
}

/** Guest Reader view when a remote human friend opens ?room=<CODE>&guest=1 */
export function LiveReaderGuestView({ roomCode, supabaseUrl, supabaseAnonKey }) {
  const [status, setStatus] = useState('Connecting to studio...');
  const [hostStream, setHostStream] = useState(null);
  const [script, setScript] = useState({ title: 'Live Self-Tape Session', blocks: [], selectedRole: '' });
  const [activeIdx, setActiveIdx] = useState(0);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const hostVideoRef = useRef(null);
  const selfVideoRef = useRef(null);
  const localStreamRef = useRef(null);

  useEffect(() => {
    if (hostVideoRef.current && hostStream) {
      hostVideoRef.current.srcObject = hostStream;
      hostVideoRef.current.play().catch(() => {});
    }
  }, [hostStream]);

  useEffect(() => {
    if (!supabaseUrl || !supabaseAnonKey) {
      setStatus('Missing studio realtime config.');
      return;
    }
    let cancelled = false;
    const client = getSharedSupabase(supabaseUrl, supabaseAnonKey);
    const channel = client.channel(`selftape-room-${roomCode}`, {
      config: { broadcast: { self: false } },
    });
    const pc = new RTCPeerConnection(RTC_CONFIG);

    pc.ontrack = (ev) => {
      if (ev.streams?.[0]) {
        setHostStream(ev.streams[0]);
        setStatus('Live with actor');
      }
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        channel.send({ type: 'broadcast', event: 'ice-guest', payload: ev.candidate });
      }
    };

    channel
      .on('broadcast', { event: 'script-sync' }, ({ payload }) => {
        if (!payload) return;
        setScript(payload);
        if (typeof payload.activeLineIdx === 'number') setActiveIdx(payload.activeLineIdx);
      })
      .on('broadcast', { event: 'line-sync' }, ({ payload }) => {
        if (typeof payload?.activeLineIdx === 'number') setActiveIdx(payload.activeLineIdx);
      })
      .on('broadcast', { event: 'sdp-offer' }, async ({ payload }) => {
        if (!payload) return;
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        channel.send({ type: 'broadcast', event: 'sdp-answer', payload: answer });
      })
      .on('broadcast', { event: 'ice-host' }, async ({ payload }) => {
        if (payload) await pc.addIceCandidate(new RTCIceCandidate(payload)).catch(() => {});
      });

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (selfVideoRef.current) {
          selfVideoRef.current.srcObject = stream;
          selfVideoRef.current.play().catch(() => {});
        }
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
        await channel.subscribe();
        channel.send({ type: 'broadcast', event: 'guest-ready', payload: {} });
        setStatus('Joined room — waiting for actor...');
      } catch (err) {
        setStatus(err?.message || 'Allow camera & mic to join as live reader.');
      }
    })();

    return () => {
      cancelled = true;
      pc.close();
      channel.unsubscribe();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [roomCode, supabaseUrl, supabaseAnonKey]);

  const toggleMic = () => {
    const t = localStreamRef.current?.getAudioTracks()[0];
    if (t) { t.enabled = !micOn; setMicOn(!micOn); }
  };
  const toggleCam = () => {
    const t = localStreamRef.current?.getVideoTracks()[0];
    if (t) { t.enabled = !camOn; setCamOn(!camOn); }
  };

  const dialogue = (script.blocks || []).filter((b) => b.type === 'dialogue');

  return (
    <div className="flex h-[calc(100vh-52px)] w-full flex-col bg-[#07080a] text-white md:flex-row">
      {/* Actor video feed + Guest self PiP */}
      <div className="relative flex flex-1 flex-col items-center justify-center bg-black p-4">
        <div className="relative aspect-video w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-[#0e1015]">
          <video ref={hostVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
          {!hostStream && (
            <div className="absolute inset-0 grid place-items-center text-sm font-semibold text-white/60">
              {status}
            </div>
          )}
          <div className="absolute bottom-3 right-3 h-28 w-40 overflow-hidden rounded-xl border border-white/20 bg-black shadow-2xl">
            <video ref={selfVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" style={{ transform: 'scaleX(-1)' }} />
          </div>
          <div className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 font-mono text-[10px] font-bold text-white backdrop-blur">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            <span>ROOM {roomCode} · {status}</span>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#111318] px-4 py-2">
          <button type="button" onClick={toggleMic} className={`rounded-xl border px-3 py-2 text-xs font-bold ${micOn ? 'border-white/10 bg-white/10 text-white' : 'border-red-500/40 bg-red-500/15 text-red-200'}`}>
            <Icon name={micOn ? 'mic' : 'micOff'} className="h-4 w-4" />
          </button>
          <button type="button" onClick={toggleCam} className={`rounded-xl border px-3 py-2 text-xs font-bold ${camOn ? 'border-white/10 bg-white/10 text-white' : 'border-red-500/40 bg-red-500/15 text-red-200'}`}>
            <Icon name={camOn ? 'video' : 'videoOff'} className="h-4 w-4" />
          </button>
          <span className="px-2 text-xs text-white/55">You are the remote human reader. Read your highlighted lines!</span>
        </div>
      </div>

      {/* Synced Sides */}
      <aside className="flex w-full shrink-0 flex-col border-l border-white/10 bg-[#0e1015] md:w-[360px]">
        <div className="border-b border-white/10 px-4 py-3">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#ff8a4c]">Synced Sides</div>
          <div className="text-sm font-extrabold text-white">{script.title || 'Live Session'}</div>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {dialogue.length === 0 ? (
            <p className="text-xs text-white/45">Waiting for actor to share script lines...</p>
          ) : (
            dialogue.map((b, idx) => {
              const isActorLine = b.character === script.selectedRole;
              const isCurrent = idx === activeIdx;
              return (
                <div
                  key={b.id || idx}
                  className={`rounded-xl border p-2.5 text-xs ${
                    isCurrent
                      ? 'border-sky-400/60 bg-sky-500/15'
                      : isActorLine
                      ? 'border-white/[0.05] bg-white/[0.02] opacity-60'
                      : 'border-white/10 bg-white/[0.04]'
                  }`}
                >
                  <div className="mb-1 font-mono text-[10px] font-bold" style={{ color: isActorLine ? '#ff8a4c' : '#7dd3fc' }}>
                    {b.character} {isActorLine ? '· ACTOR' : '· YOUR LINE'}
                  </div>
                  <p className="text-white/90">{b.text}</p>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
