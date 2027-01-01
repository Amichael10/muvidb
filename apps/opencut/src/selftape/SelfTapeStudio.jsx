import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icons.jsx';
import {
  deleteTake,
  listTakes,
  loadStudioState,
  saveStudioState,
  saveTake,
  updateTakeMeta,
} from './storage.js';
import {
  blocksToScriptText,
  parseCastingBrief,
  parseFdxXml,
  parseScript,
  SAMPLE_BRIEF,
  SAMPLE_SCRIPT,
  transformForMemoryMode,
} from './scriptParser.js';
import { extractTextFromPdf } from './pdfReader.js';
import { getCachedTts, setCachedTts } from './ttsCache.js';
import PartnerAvatarTile, { PRESET_AVATARS } from './PartnerAvatarTile.jsx';
import ScriptBlockEditor from './ScriptBlockEditor.jsx';
import StoryboardBookTab from './StoryboardBookTab.jsx';
import {
  detectEmotion,
  getEmotionMeta,
  nextEmotionId,
} from './emotionDetector.js';
import { createRoomCode, useLiveReaderHost } from './LiveReaderRoom.jsx';
import {
  createMagicAudioGraph,
  MAGIC_AUDIO_MODES,
  segmentsToSrt,
  TRANSCRIBE_LANGUAGES,
} from './magicAudio.js';
import {
  ASPECT_PRESETS,
  buildSlateFilename,
  drawCoverFrame,
  formatBytes,
  formatDuration,
  getTargetDimensions,
  kelvinToRgb,
  LIGHT_TEMP_PRESETS,
  pickRecorderMime,
  RESOLUTION_PRESETS,
  RING_LIGHT_PRESETS,
} from './mediaUtils.js';

const MEMORY_MODES = [
  { id: 'full', label: 'Full' },
  { id: 'hints', label: 'Hints' },
  { id: 'firstletters', label: '1st Letters' },
  { id: 'offbook', label: 'Off-Book' },
];

export default function SelfTapeStudio({ studioConfig = {}, onOpenEditor }) {
  const saved = useMemo(() => loadStudioState() || {}, []);
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);

  // Core media state
  const [streamReady, setStreamReady] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [mirror, setMirror] = useState(saved.mirror ?? true);
  const [aspectId, setAspectId] = useState(saved.aspectId || '9:16');
  const [resId, setResId] = useState(saved.resId || '1080p');
  const [dualCapture, setDualCapture] = useState(saved.dualCapture ?? false);
  const [actualTrackInfo, setActualTrackInfo] = useState({ width: 0, height: 0, fps: 0 });
  const [devices, setDevices] = useState({ cameras: [], mics: [] });
  const [selectedCam, setSelectedCam] = useState(saved.selectedCam || '');
  const [selectedMic, setSelectedMic] = useState(saved.selectedMic || '');
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);

  // Magic Audio (noise cancellation & studio broadcast DSP)
  const [magicAudioMode, setMagicAudioMode] = useState(saved.magicAudioMode || 'studio');
  const [humCut50Hz, setHumCut50Hz] = useState(saved.humCut50Hz ?? true);
  const [showAudioPopover, setShowAudioPopover] = useState(false);
  const magicAudioRef = useRef(null);

  // Transcription (100+ languages via Groq Whisper v3 Turbo / ElevenLabs Scribe)
  const [transcribeLang, setTranscribeLang] = useState(saved.transcribeLang || '');
  const [transcribingId, setTranscribingId] = useState('');
  const previewVideoRef = useRef(null);

  // Framing & Riverside lighting ring state
  const [showGuides, setShowGuides] = useState(saved.showGuides ?? true);
  const [lightMode, setLightMode] = useState(saved.lightMode || 'ring');
  const [lightIntensity, setLightIntensity] = useState(saved.lightIntensity ?? 85);
  const [lightKelvin, setLightKelvin] = useState(saved.lightKelvin ?? 4300);
  const [softEnhance, setSoftEnhance] = useState(saved.softEnhance ?? true);
  const [bakeEnhance, setBakeEnhance] = useState(saved.bakeEnhance ?? false);
  const [showLightPopover, setShowLightPopover] = useState(false);
  const [showMobileMore, setShowMobileMore] = useState(false);

  // Recording state
  const [countdown, setCountdown] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [showSlateCard, setShowSlateCard] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [handsFreeIdle, setHandsFreeIdle] = useState(false);

  // Actor identity & slate
  const [actorName, setActorName] = useState(saved.actorName || '');
  const [projectTitle, setProjectTitle] = useState(urlParams.get('title') || saved.projectTitle || 'After the Rain');
  const [actorRoleInput, setActorRoleInput] = useState(urlParams.get('role') || saved.actorRoleInput || '');

  // Teleprompter state
  const [prompterVisible, setPrompterVisible] = useState(saved.prompterVisible ?? true);
  const [prompterPlaying, setPrompterPlaying] = useState(false);
  const [prompterSpeed, setPrompterSpeed] = useState(saved.prompterSpeed ?? 28);
  const [prompterSize, setPrompterSize] = useState(saved.prompterSize ?? 22);
  const [prompterOpacity, setPrompterOpacity] = useState(saved.prompterOpacity ?? 78);
  const [prompterMirror, setPrompterMirror] = useState(saved.prompterMirror ?? false);

  // Script & Rehearsal (Dream to Take features) — default drawer open on desktop, sheet on mobile!
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [activeTab, setActiveTab] = useState('rehearse'); // script | rehearse | brief | takes
  const [scriptText, setScriptText] = useState(saved.scriptText ?? '');
  const [customBlocks, setCustomBlocks] = useState(saved.customBlocks || null);
  const [sidesMode, setSidesMode] = useState('edit'); // edit | raw
  const [parsingScript, setParsingScript] = useState(false);
  const [selectedRole, setSelectedRole] = useState(saved.selectedRole || '');
  const [memoryMode, setMemoryMode] = useState(saved.memoryMode || 'full');
  const [peeking, setPeeking] = useState(false);
  const [activeBlockIdx, setActiveBlockIdx] = useState(0);
  const [readerEnabled, setReaderEnabled] = useState(true);
  const [readerRate, setReaderRate] = useState(saved.readerRate ?? 1.0);
  const [cueMode, setCueMode] = useState(false);
  const [cueStatus, setCueStatus] = useState('Idle');
  const [speakingCue, setSpeakingCue] = useState(false);

  // ElevenLabs voices + AI Avatar partner
  const [ttsEngine, setTtsEngine] = useState(saved.ttsEngine || 'elevenlabs'); // elevenlabs | browser
  const [elVoices, setElVoices] = useState([]);
  const [characterVoices, setCharacterVoices] = useState(saved.characterVoices || {});
  const [aiReadCharacters, setAiReadCharacters] = useState(saved.aiReadCharacters || {});
  const [lineEmotions, setLineEmotions] = useState(saved.lineEmotions || {});
  const [bookScenes, setBookScenes] = useState(saved.bookScenes || null);
  const [bookStyle, setBookStyle] = useState(saved.bookStyle || 'anime');
  const [partnerAvatarId, setPartnerAvatarId] = useState(saved.partnerAvatarId || PRESET_AVATARS[0].id);
  const [partnerCustomPhoto, setPartnerCustomPhoto] = useState(saved.partnerCustomPhoto || '');
  const [partnerEnergy, setPartnerEnergy] = useState(0);
  const [showPartnerTile, setShowPartnerTile] = useState(true);
  const ttsAudioRef = useRef(null);
  const ttsAnalyserRef = useRef(null);
  const ttsEnergyRafRef = useRef(null);

  // Live Human Remote Reader (WebRTC + Supabase Realtime)
  const [showLiveModal, setShowLiveModal] = useState(false);
  const [liveRoomEnabled, setLiveRoomEnabled] = useState(false);
  const [liveRoomCode, setLiveRoomCode] = useState('');

  // Casting Brief
  const initialBrief = useMemo(() => {
    const t = urlParams.get('title');
    const r = urlParams.get('role');
    const d = urlParams.get('deadline');
    if (t || r || d) {
      return `CASTING CALL — "${t || 'Untitled Project'}"\nRole: ${r || 'TBD'}\nDeadline: ${d || 'See listing'}\nFrame: Vertical 9:16 or Landscape 16:9\nSlate: Name, height, location, role`;
    }
    return saved.briefText || SAMPLE_BRIEF;
  }, [saved.briefText, urlParams]);
  const [briefText, setBriefText] = useState(initialBrief);
  const [checklist, setChecklist] = useState(() => saved.checklist || parseCastingBrief(initialBrief).checklist);

  // Takes & Modals
  const [takes, setTakes] = useState([]);
  const [previewTake, setPreviewTake] = useState(null);
  const [publishTake, setPublishTake] = useState(null);
  const [publishCategory, setPublishCategory] = useState('audition');
  const [publishPrivate, setPublishPrivate] = useState(true);
  const [toast, setToast] = useState('');

  // Refs
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const prompterScrollRef = useRef(null);
  const recorderRef = useRef(null);
  const dualRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const dualChunksRef = useRef([]);
  const rafDrawRef = useRef(null);
  const recTimerRef = useRef(null);
  const recStartRef = useRef(0);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const vuRafRef = useRef(null);
  const cueStateRef = useRef({ heardSpeech: false, lastSpeechAt: 0, advancing: false });
  const recognitionRef = useRef(null);
  const wakeLockRef = useRef(null);
  const takeUrlsRef = useRef(new Map());

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? '' : cur));
    }, 3200);
  }, []);

  // Parse script (prefer Cohere / user-edited customBlocks when present!) & auto-select actor role
  const parsedScript = useMemo(() => {
    if (customBlocks && Array.isArray(customBlocks)) {
      const counts = new Map();
      for (const b of customBlocks) {
        if (b.type === 'dialogue' && b.character) {
          counts.set(b.character, (counts.get(b.character) || 0) + 1);
        }
      }
      const characters = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));
      return { blocks: customBlocks, characters };
    }
    return parseScript(scriptText);
  }, [scriptText, customBlocks]);
  const dialogueBlocks = useMemo(
    () => parsedScript.blocks.filter((b) => b.type === 'dialogue'),
    [parsedScript.blocks]
  );

  // Auto-detect Monologue vs. Multi-Character Scene
  const isMonologue = parsedScript.characters.length <= 1;
  const shouldAiReadChar = useCallback(
    (charName) => Boolean(charName) && charName !== selectedRole && aiReadCharacters[charName] !== false,
    [selectedRole, aiReadCharacters]
  );

  // Auto-detect acting emotion for every dialogue line (user can override any line!)
  const detectedLineEmotions = useMemo(() => {
    const map = {};
    let lastAction = '';
    for (const b of parsedScript.blocks) {
      if (b.type === 'action') {
        lastAction = b.text || '';
      } else if (b.type === 'dialogue') {
        map[b.id] = lineEmotions[b.id] || detectEmotion(b, lastAction);
      }
    }
    return map;
  }, [parsedScript.blocks, lineEmotions]);

  // Live remote human reader hook
  const { guestConnected, guestStatus, remoteStream } = useLiveReaderHost({
    supabaseUrl: studioConfig.supabaseUrl,
    supabaseAnonKey: studioConfig.supabaseAnonKey,
    roomCode: liveRoomCode,
    localStream: streamRef.current,
    scriptPayload: {
      title: projectTitle || 'Self-Tape Session',
      blocks: parsedScript.blocks,
      selectedRole,
    },
    activeLineIdx: activeBlockIdx,
    enabled: liveRoomEnabled,
  });

  // Load ElevenLabs voices once when configured
  useEffect(() => {
    if (!studioConfig.hasElevenLabs) return;
    fetch('/api/selftape-voices')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.voices?.length) setElVoices(d.voices);
      })
      .catch(() => {});
  }, [studioConfig.hasElevenLabs]);

  useEffect(() => {
    if (!parsedScript.characters.length) return;
    if (!selectedRole || !parsedScript.characters.some((c) => c.name === selectedRole)) {
      const fromBrief = actorRoleInput?.trim().toUpperCase();
      const match = fromBrief && parsedScript.characters.find((c) => c.name.includes(fromBrief) || fromBrief.includes(c.name));
      setSelectedRole(match ? match.name : parsedScript.characters[0].name);
    }
  }, [parsedScript.characters, selectedRole, actorRoleInput]);

  // Persist user settings in localStorage
  useEffect(() => {
    saveStudioState({
      mirror,
      aspectId,
      resId,
      dualCapture,
      selectedCam,
      selectedMic,
      showGuides,
      lightMode,
      lightIntensity,
      lightKelvin,
      softEnhance,
      bakeEnhance,
      magicAudioMode,
      humCut50Hz,
      transcribeLang,
      actorName,
      projectTitle,
      actorRoleInput,
      prompterVisible,
      prompterSpeed,
      prompterSize,
      prompterOpacity,
      prompterMirror,
      scriptText,
      customBlocks,
      selectedRole,
      memoryMode,
      readerRate,
      ttsEngine,
      characterVoices,
      aiReadCharacters,
      lineEmotions,
      bookStyle,
      partnerAvatarId,
      partnerCustomPhoto,
      briefText,
      checklist,
    });
  }, [
    mirror, aspectId, resId, dualCapture, selectedCam, selectedMic, showGuides,
    lightMode, lightIntensity, lightKelvin, softEnhance, bakeEnhance, magicAudioMode, humCut50Hz, transcribeLang,
    actorName, projectTitle, actorRoleInput, prompterVisible, prompterSpeed,
    prompterSize, prompterOpacity, prompterMirror, scriptText, customBlocks, selectedRole,
    memoryMode, readerRate, ttsEngine, characterVoices, aiReadCharacters, lineEmotions, bookStyle, partnerAvatarId, partnerCustomPhoto, briefText, checklist,
  ]);

  // Load saved takes from IndexedDB
  const refreshTakes = useCallback(async () => {
    try {
      const rows = await listTakes();
      setTakes(rows);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshTakes();
    return () => {
      for (const u of takeUrlsRef.current.values()) URL.revokeObjectURL(u);
      takeUrlsRef.current.clear();
    };
  }, [refreshTakes]);

  const getTakeUrl = useCallback((take) => {
    if (!take?.blob) return '';
    const key = `${take.id}`;
    if (!takeUrlsRef.current.has(key)) {
      takeUrlsRef.current.set(key, URL.createObjectURL(take.blob));
    }
    return takeUrlsRef.current.get(key);
  }, []);

  const getDualTakeUrl = useCallback((take) => {
    if (!take?.dualBlob) return '';
    const key = `${take.id}-dual`;
    if (!takeUrlsRef.current.has(key)) {
      takeUrlsRef.current.set(key, URL.createObjectURL(take.dualBlob));
    }
    return takeUrlsRef.current.get(key);
  }, []);

  // Enumerate cameras & mics
  const loadDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices({
        cameras: list.filter((d) => d.kind === 'videoinput'),
        mics: list.filter((d) => d.kind === 'audioinput'),
      });
    } catch {
      // ignore
    }
  }, []);

  // Start / restart camera + mic stream at selected resolution
  const startStream = useCallback(async () => {
    setMediaError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Camera API unavailable in this browser. Open on localhost or HTTPS.');
      return;
    }

    // Stop previous tracks cleanly
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    const resPreset = RESOLUTION_PRESETS.find((r) => r.id === resId) || RESOLUTION_PRESETS[2];
    const videoConstraints = {
      width: { ideal: resPreset.width },
      height: { ideal: resPreset.height },
      frameRate: { ideal: 30, max: 60 },
      ...(selectedCam ? { deviceId: { exact: selectedCam } } : { facingMode: 'user' }),
    };
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(selectedMic ? { deviceId: { exact: selectedMic } } : {}),
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: audioConstraints,
      });
      streamRef.current = stream;

      const vTrack = stream.getVideoTracks()[0];
      const aTrack = stream.getAudioTracks()[0];
      if (vTrack) {
        vTrack.enabled = camEnabled;
        const s = vTrack.getSettings();
        setActualTrackInfo({
          width: s.width || 0,
          height: s.height || 0,
          fps: Math.round(s.frameRate || 30),
        });
      }
      if (aTrack) aTrack.enabled = micEnabled;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Wire Magic Audio DSP chain + live VU meter + Cue Mode analyser
      try {
        if (magicAudioRef.current) magicAudioRef.current.destroy();
        const graph = createMagicAudioGraph(stream, { mode: magicAudioMode, humCut50Hz });
        magicAudioRef.current = graph;
        analyserRef.current = graph.analyser;
      } catch {
        // ignore audio meter init issues
      }

      setStreamReady(true);
      await loadDevices();
    } catch (err) {
      setStreamReady(false);
      setMediaError(
        err?.name === 'NotAllowedError'
          ? 'Camera/Microphone permission denied. Allow access in your browser address bar and click Retry.'
          : err?.message || 'Could not start camera.'
      );
    }
  }, [resId, selectedCam, selectedMic, camEnabled, micEnabled, loadDevices]);

  // Initial stream boot
  useEffect(() => {
    startStream();
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      if (magicAudioRef.current) magicAudioRef.current.destroy();
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
      if (rafDrawRef.current) cancelAnimationFrame(rafDrawRef.current);
      if (vuRafRef.current) cancelAnimationFrame(vuRafRef.current);
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      if (wakeLockRef.current) wakeLockRef.current.release().catch(() => {});
      window.speechSynthesis?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resId, selectedCam, selectedMic]);

  // Sync live track enabled toggles without restarting camera
  useEffect(() => {
    const v = streamRef.current?.getVideoTracks()[0];
    if (v) v.enabled = camEnabled;
  }, [camEnabled]);
  useEffect(() => {
    const a = streamRef.current?.getAudioTracks()[0];
    if (a) a.enabled = micEnabled;
  }, [micEnabled]);

  // Live-update Magic Audio DSP settings without interrupting stream
  useEffect(() => {
    magicAudioRef.current?.update?.(magicAudioMode, humCut50Hz);
  }, [magicAudioMode, humCut50Hz]);

  // Live Audio VU Meter loop
  useEffect(() => {
    const buf = new Uint8Array(256);
    const tick = () => {
      if (analyserRef.current && micEnabled) {
        analyserRef.current.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        setAudioLevel(Math.min(1, rms * 4.2));
      } else {
        setAudioLevel(0);
      }
      vuRafRef.current = requestAnimationFrame(tick);
    };
    vuRafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(vuRafRef.current);
  }, [micEnabled]);

  // Teleprompter auto-scroll
  useEffect(() => {
    if (!prompterPlaying || !prompterScrollRef.current) return;
    let last = performance.now();
    let raf;
    const step = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      if (prompterScrollRef.current) {
        prompterScrollRef.current.scrollTop += prompterSpeed * dt;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [prompterPlaying, prompterSpeed]);

  // Stop any playing partner audio cleanly
  const stopPartnerSpeech = useCallback(() => {
    window.speechSynthesis?.cancel();
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
    }
    if (ttsEnergyRafRef.current) {
      cancelAnimationFrame(ttsEnergyRafRef.current);
      ttsEnergyRafRef.current = null;
    }
    setPartnerEnergy(0);
    setSpeakingCue(false);
  }, []);

  // Solo Scene Reader: ElevenLabs (cached in IndexedDB!) with automatic browser speechSynthesis fallback
  const speakPartnerLine = useCallback(
    async (block) => {
      if (!block) return;
      stopPartnerSpeech();
      const finishLine = () => {
        setSpeakingCue(false);
        setPartnerEnergy(0);
        if (ttsEnergyRafRef.current) cancelAnimationFrame(ttsEnergyRafRef.current);
        setCueStatus('Your line — speak when ready');
        setActiveBlockIdx((cur) => Math.min(dialogueBlocks.length - 1, cur + 1));
      };

      const emoId = detectedLineEmotions[block.id] || 'neutral';
      const emo = getEmotionMeta(emoId);
      const effectiveSpeed = Math.max(0.7, Math.min(1.2, readerRate * emo.el.speedMult));

      const assignedVoiceId =
        characterVoices[block.character] ||
        (elVoices.length
          ? elVoices[
              Array.from(block.character || '').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
                elVoices.length
            ].id
          : '');

      // Try ElevenLabs first when enabled & configured (with emotion-tuned voice settings!)
      if (ttsEngine === 'elevenlabs' && studioConfig.hasElevenLabs && assignedVoiceId) {
        try {
          setSpeakingCue(true);
          setCueStatus(`Reading ${block.character} · ${emo.label} (ElevenLabs)...`);
          const cacheKey = `${assignedVoiceId}|${emoId}|${effectiveSpeed.toFixed(2)}|${block.text}`;
          let audioBlob = await getCachedTts(cacheKey);
          if (!audioBlob) {
            const res = await fetch('/api/selftape-tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: block.text,
                voiceId: assignedVoiceId,
                speed: effectiveSpeed,
                stability: emo.el.stability,
                style: emo.el.style,
              }),
            });
            if (!res.ok) throw new Error('ElevenLabs unavailable');
            audioBlob = await res.blob();
            await setCachedTts(cacheKey, audioBlob);
          }

          const url = URL.createObjectURL(audioBlob);
          const audio = new Audio(url);
          audio.crossOrigin = 'anonymous';
          ttsAudioRef.current = audio;

          // Wire audio-reactive energy into PartnerAvatarTile
          try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            const actx = new Ctx();
            const src = actx.createMediaElementSource(audio);
            const analyser = actx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            analyser.connect(actx.destination);
            ttsAnalyserRef.current = analyser;
            const buf = new Uint8Array(128);
            const pump = () => {
              analyser.getByteFrequencyData(buf);
              let sum = 0;
              for (let i = 0; i < buf.length; i++) sum += buf[i];
              setPartnerEnergy(Math.min(1, sum / (buf.length * 95)));
              if (!audio.paused && !audio.ended) {
                ttsEnergyRafRef.current = requestAnimationFrame(pump);
              }
            };
            audio.onplay = () => {
              actx.resume().catch(() => {});
              setCueStatus(`Reading ${block.character} (ElevenLabs)...`);
              ttsEnergyRafRef.current = requestAnimationFrame(pump);
            };
            audio.onended = () => {
              URL.revokeObjectURL(url);
              actx.close().catch(() => {});
              finishLine();
            };
            audio.onerror = () => {
              URL.revokeObjectURL(url);
              actx.close().catch(() => {});
              finishLine();
            };
          } catch {
            audio.onended = () => { URL.revokeObjectURL(url); finishLine(); };
            audio.onerror = () => { URL.revokeObjectURL(url); finishLine(); };
          }
          await audio.play();
          return;
        } catch {
          // Graceful fallback to free browser speechSynthesis below
          setPartnerEnergy(0);
        }
      }

      // Free browser fallback (with subtle synthetic pulse for avatar tile)
      if (!window.speechSynthesis) {
        finishLine();
        return;
      }
      const utter = new SpeechSynthesisUtterance(block.text);
      utter.rate = Math.max(0.7, Math.min(1.4, readerRate * emo.browser.rateMult));
      const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
      if (voices.length) {
        const hash = Array.from(block.character || '').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        utter.voice = voices[hash % voices.length];
        utter.pitch = Math.max(0.75, Math.min(1.35, emo.browser.pitch + ((hash % 3) * 0.04)));
      }
      setSpeakingCue(true);
      setCueStatus(`Reading ${block.character} · ${emo.label}...`);
      const pulseTimer = setInterval(() => {
        setPartnerEnergy(0.28 + Math.random() * 0.45);
      }, 110);
      utter.onend = () => { clearInterval(pulseTimer); finishLine(); };
      utter.onerror = () => { clearInterval(pulseTimer); finishLine(); };
      window.speechSynthesis.speak(utter);
    },
    [stopPartnerSpeech, characterVoices, elVoices, ttsEngine, studioConfig.hasElevenLabs, readerRate, dialogueBlocks.length, detectedLineEmotions]
  );

  // Advance rehearsal line (with auto-partner read when readerEnabled)
  const advanceCue = useCallback(() => {
    if (!dialogueBlocks.length) return;
    const nextIdx = activeBlockIdx + 1;
    if (nextIdx >= dialogueBlocks.length) {
      setCueStatus('End of scene!');
      setCueMode(false);
      return;
    }
    const nextBlock = dialogueBlocks[nextIdx];
    setActiveBlockIdx(nextIdx);
    const isPartner = shouldAiReadChar(nextBlock.character);
    if (isPartner && readerEnabled) {
      speakPartnerLine(nextBlock);
    } else {
      setCueStatus(nextBlock.character === selectedRole ? 'Your line' : `Skipped ${nextBlock.character}`);
    }
  }, [activeBlockIdx, dialogueBlocks, selectedRole, readerEnabled, speakPartnerLine, shouldAiReadChar]);

  // Cue Mode: Voice-Activity / Silence auto-trigger (Dream to Take signature loop!)
  useEffect(() => {
    if (!cueMode || !dialogueBlocks.length) {
      setCueStatus('Idle');
      return;
    }
    const current = dialogueBlocks[activeBlockIdx];
    if (!current) return;
    const isPartner = shouldAiReadChar(current.character);
    if (isPartner && readerEnabled && !speakingCue) {
      speakPartnerLine(current);
      return;
    }
    setCueStatus('Listening for your line...');
    cueStateRef.current = { heardSpeech: false, lastSpeechAt: 0, advancing: false };

    const interval = setInterval(() => {
      if (speakingCue || cueStateRef.current.advancing) return;
      const lvl = audioLevel;
      const now = Date.now();
      if (lvl > 0.16) {
        cueStateRef.current.heardSpeech = true;
        cueStateRef.current.lastSpeechAt = now;
        setCueStatus('Hearing your line...');
      } else if (cueStateRef.current.heardSpeech && now - cueStateRef.current.lastSpeechAt > 950) {
        cueStateRef.current.advancing = true;
        advanceCue();
      }
    }, 120);
    return () => clearInterval(interval);
  }, [cueMode, activeBlockIdx, dialogueBlocks, selectedRole, readerEnabled, speakingCue, audioLevel, speakPartnerLine, advanceCue]);

  // Stop recording & save take to IndexedDB
  const stopRecording = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (rafDrawRef.current) {
      cancelAnimationFrame(rafDrawRef.current);
      rafDrawRef.current = null;
    }
    setPrompterPlaying(false);
    setIsRecording(false);
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    if (dualRecorderRef.current && dualRecorderRef.current.state !== 'inactive') {
      dualRecorderRef.current.stop();
    }
  }, []);

  // Begin canvas + MediaRecorder capture (supports 4K target & simultaneous Dual 9:16 + 16:9!)
  const beginCapture = useCallback(async () => {
    const video = videoRef.current;
    const rawStream = streamRef.current;
    if (!video || !rawStream) {
      showToast('Camera is not ready yet.');
      return;
    }

    try {
      wakeLockRef.current = await navigator.wakeLock?.request?.('screen');
    } catch {
      // ignore unsupported wakeLock
    }

    const resPreset = RESOLUTION_PRESETS.find((r) => r.id === resId) || RESOLUTION_PRESETS[2];
    const target = getTargetDimensions(resId, aspectId);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');

    const altAspect = aspectId === '16:9' ? '9:16' : '16:9';
    let dualCanvas = null;
    let dualCtx = null;
    if (dualCapture) {
      const altTarget = getTargetDimensions(resId === '4k' ? '1080p' : resId, altAspect);
      dualCanvas = document.createElement('canvas');
      dualCanvas.width = altTarget.width;
      dualCanvas.height = altTarget.height;
      dualCtx = dualCanvas.getContext('2d');
    }

    const cssFilter = bakeEnhance && softEnhance ? 'brightness(1.06) contrast(1.04) saturate(1.05)' : 'none';

    const drawLoop = () => {
      drawCoverFrame(ctx, video, canvas.width, canvas.height, { mirror, filter: cssFilter });
      if (dualCtx && dualCanvas) {
        drawCoverFrame(dualCtx, video, dualCanvas.width, dualCanvas.height, { mirror, filter: cssFilter });
      }
      rafDrawRef.current = requestAnimationFrame(drawLoop);
    };
    drawLoop();

    const { mimeType, ext } = pickRecorderMime();
    const enhancedTracks =
      magicAudioMode !== 'off' && magicAudioRef.current?.processedStream?.getAudioTracks?.()?.length
        ? magicAudioRef.current.processedStream.getAudioTracks()
        : rawStream.getAudioTracks();
    const audioTracks = enhancedTracks;
    const primaryStream = canvas.captureStream(30);
    audioTracks.forEach((t) => primaryStream.addTrack(t.clone()));

    const opts = mimeType
      ? { mimeType, videoBitsPerSecond: resPreset.bitrate }
      : { videoBitsPerSecond: resPreset.bitrate };

    chunksRef.current = [];
    dualChunksRef.current = [];
    recStartRef.current = Date.now();
    setRecSeconds(0);

    const recorder = new MediaRecorder(primaryStream, opts);
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };

    let dualDonePromise = Promise.resolve(null);
    if (dualCanvas) {
      const dualStream = dualCanvas.captureStream(30);
      audioTracks.forEach((t) => dualStream.addTrack(t.clone()));
      const dRec = new MediaRecorder(dualStream, opts);
      dRec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) dualChunksRef.current.push(e.data);
      };
      dualDonePromise = new Promise((resolve) => {
        dRec.onstop = () => {
          resolve(new Blob(dualChunksRef.current, { type: mimeType || 'video/webm' }));
          dualStream.getTracks().forEach((t) => t.stop());
        };
      });
      dualRecorderRef.current = dRec;
      dRec.start(1000);
    }

    recorder.onstop = async () => {
      const primaryBlob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
      const dualBlob = await dualDonePromise;
      primaryStream.getTracks().forEach((t) => t.stop());
      const duration = Math.max(1, (Date.now() - recStartRef.current) / 1000);
      const takeNum = takes.length + 1;
      const roleLabel = selectedRole || actorRoleInput || 'Scene';
      const take = {
        id: `take-${Date.now()}`,
        name: buildSlateFilename({
          actorName: actorName || 'Actor',
          role: roleLabel,
          takeNumber: takeNum,
          aspectId,
          ext,
        }),
        project: projectTitle,
        role: roleLabel,
        aspectId,
        dualAspectId: dualBlob ? altAspect : null,
        resLabel: resPreset.label,
        width: target.width,
        height: target.height,
        ext,
        duration,
        size: primaryBlob.size + (dualBlob?.size || 0),
        createdAt: Date.now(),
        starred: false,
        blob: primaryBlob,
        dualBlob: dualBlob || null,
      };
      await saveTake(take);
      await refreshTakes();
      setActiveTab('takes');
      setDrawerOpen(true);
      showToast(`Saved ${take.name}`);
    };

    recorderRef.current = recorder;
    recorder.start(1000);
    setIsRecording(true);
    setPrompterPlaying(true);
    recTimerRef.current = setInterval(() => {
      setRecSeconds(Math.floor((Date.now() - recStartRef.current) / 1000));
    }, 250);
  }, [
    resId, aspectId, dualCapture, bakeEnhance, softEnhance, mirror, magicAudioMode,
    takes.length, selectedRole, actorRoleInput, actorName, projectTitle,
    refreshTakes, showToast,
  ]);

  // Countdown → Record
  const triggerRecord = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }
    if (!streamReady) {
      showToast('Allow camera access first.');
      return;
    }
    setCountdown(3);
    const id = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          beginCapture();
          return 0;
        }
        return prev - 1;
      });
    }, 850);
  }, [isRecording, streamReady, stopRecording, beginCapture, showToast]);

  // Hands-free "Action" voice command (ONLY active while IDLE so it never cuts an emotional monologue!)
  useEffect(() => {
    if (!handsFreeIdle || isRecording || countdown > 0) {
      recognitionRef.current?.stop?.();
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setHandsFreeIdle(false);
      showToast('Hands-free voice commands are supported in Chrome/Edge.');
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .slice(-2)
        .map((r) => r[0].transcript)
        .join(' ')
        .toLowerCase();
      if (/\baction\b|\bstart tape\b/.test(text)) {
        rec.stop();
        triggerRecord();
      }
    };
    rec.onend = () => {
      if (handsFreeIdle && !isRecording && countdown === 0) {
        try { rec.start(); } catch { /* ignore */ }
      }
    };
    try {
      rec.start();
      recognitionRef.current = rec;
    } catch {
      // ignore
    }
    return () => {
      rec.onend = null;
      try { rec.stop(); } catch { /* ignore */ }
    };
  }, [handsFreeIdle, isRecording, countdown, triggerRecord, showToast]);

  // Keyboard shortcuts (Space = prompter play/pause, R = record, Esc = close modal)
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPrompterPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        triggerRecord();
      } else if (e.key === 'Escape') {
        setPreviewTake(null);
        setPublishTake(null);
        setShowLightPopover(false);
        setShowAudioPopover(false);
        setShowDeviceMenu(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [triggerRecord]);

  // Cohere AI structured script extraction (handles messy pasted scripts & PDF text!)
  const handleParseWithCohere = useCallback(async (rawTextOverride) => {
    const sourceText = (rawTextOverride ?? scriptText).trim();
    if (!sourceText) {
      showToast('Paste or upload a script first.');
      return;
    }
    if (!studioConfig.hasCohere) {
      setCustomBlocks(null);
      setSidesMode('edit');
      showToast('Parsed with local screenplay parser');
      return;
    }
    setParsingScript(true);
    try {
      const res = await fetch('/api/selftape-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sourceText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Cohere parse failed');
      if (data.title && !projectTitle) setProjectTitle(data.title);
      if (Array.isArray(data.blocks) && data.blocks.length) {
        setCustomBlocks(data.blocks);
        setScriptText(blocksToScriptText(data.blocks));
        setActiveBlockIdx(0);
        setSidesMode('edit');
        if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0;
        showToast(`Cohere extracted ${data.characters.length} characters · ${data.blocks.length} blocks`);
      } else {
        showToast('No dialogue found — try editing lines manually.');
      }
    } catch (err) {
      showToast(err?.message || 'Cohere failed — using local parser');
      setCustomBlocks(null);
    } finally {
      setParsingScript(false);
    }
  }, [scriptText, studioConfig.hasCohere, projectTitle, showToast]);

  // File upload handler for sides (.pdf via pdfjs-dist + Cohere AI, plus .txt, .fountain, .fdx)
  const handleScriptUpload = async (file) => {
    if (!file) return;
    if (/\.pdf$/i.test(file.name)) {
      setParsingScript(true);
      try {
        showToast(`Reading PDF: ${file.name}...`);
        const { text, totalPages, extractedPages } = await extractTextFromPdf(file);
        if (!text) {
          showToast('No selectable text found (may be a scanned image PDF).');
          setParsingScript(false);
          return;
        }
        setScriptText(text);
        showToast(`Extracted ${extractedPages}/${totalPages} PDF pages — structuring with Cohere...`);
        await handleParseWithCohere(text);
      } catch (err) {
        setParsingScript(false);
        showToast(`PDF read error: ${err?.message || 'try pasting text'}`);
      }
      return;
    }

    const raw = await file.text();
    const isFdx = /\.fdx$/i.test(file.name);
    const parsed = isFdx ? parseFdxXml(raw) : raw;
    setCustomBlocks(null);
    setScriptText(parsed);
    setActiveBlockIdx(0);
    if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0;
    showToast(`Imported ${file.name}`);
  };

  const handleDecodeBrief = () => {
    const decoded = parseCastingBrief(briefText);
    setChecklist(decoded.checklist);
    if (decoded.summary.role) setActorRoleInput(decoded.summary.role);
    if (/16:9|landscape|horizontal/i.test(decoded.summary.frame || '')) setAspectId('16:9');
    else if (/9:16|vertical/i.test(decoded.summary.frame || '')) setAspectId('9:16');
    showToast(`Brief decoded · ${decoded.checklist.length} checklist items`);
  };

  const handleDownload = (blob, filename) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleToggleStar = async (take) => {
    await updateTakeMeta(take.id, { starred: !take.starred });
    await refreshTakes();
  };

  const handleDeleteTake = async (take) => {
    const u1 = takeUrlsRef.current.get(take.id);
    if (u1) { URL.revokeObjectURL(u1); takeUrlsRef.current.delete(take.id); }
    const u2 = takeUrlsRef.current.get(`${take.id}-dual`);
    if (u2) { URL.revokeObjectURL(u2); takeUrlsRef.current.delete(`${take.id}-dual`); }
    await deleteTake(take.id);
    if (previewTake?.id === take.id) setPreviewTake(null);
    await refreshTakes();
    showToast('Take deleted');
  };

  // 100+ language transcription (Groq Whisper v3 Turbo -> ElevenLabs Scribe fallback)
  const handleTranscribeTake = async (take) => {
    if (!take?.blob) return;
    setTranscribingId(take.id);
    try {
      const url = `/api/selftape-transcribe${transcribeLang ? `?language=${encodeURIComponent(transcribeLang)}` : ''}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': take.blob.type || 'video/webm' },
        body: take.blob,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Transcription failed');
      const transcript = {
        text: data.text || '',
        language: data.language || transcribeLang || 'auto',
        engine: data.engine || 'whisper',
        segments: data.segments || [],
        createdAt: Date.now(),
      };
      const updated = await updateTakeMeta(take.id, { transcript });
      await refreshTakes();
      if (previewTake?.id === take.id && updated) setPreviewTake(updated);
      showToast(`Transcribed (${transcript.language}) · ${transcript.segments.length} segments`);
    } catch (err) {
      showToast(err?.message || 'Transcription failed');
    } finally {
      setTranscribingId('');
    }
  };

  // Compute Snapchat-style Front Flash / Softbox Illumination (clean bright white screen flood + real face brighten!)
  const lightRgb = useMemo(() => {
    const base = kelvinToRgb(lightKelvin);
    // Blend 68% toward pure white so screen bounce looks like crisp Snapchat/studio light — never muddy beige!
    return {
      r: Math.round(base.r * 0.32 + 255 * 0.68),
      g: Math.round(base.g * 0.32 + 255 * 0.68),
      b: Math.round(base.b * 0.32 + 255 * 0.68),
    };
  }, [lightKelvin]);
  const lightStrength = lightMode === 'off' ? 0 : Math.max(0.25, lightIntensity / 100);
  const ringBorderWidth = lightMode === 'ring' ? 14 + Math.round(lightStrength * 26) : 0;
  const lightSurroundBg =
    lightMode === 'ring'
      ? `radial-gradient(circle at 50% 44%, rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},${(0.86 + lightStrength * 0.14).toFixed(2)}) 0%, rgba(255,255,255,${(0.92 + lightStrength * 0.08).toFixed(2)}) 58%, rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},1) 100%)`
      : lightMode === 'softbox'
        ? `rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},${(0.88 + lightStrength * 0.12).toFixed(2)})`
        : 'none';

  const viewportAspectStyle = useMemo(() => {
    if (aspectId === '16:9') return { aspectRatio: '16 / 9', maxHeight: '100%', maxWidth: '100%' };
    if (aspectId === '4:5') return { aspectRatio: '4 / 5', maxHeight: '100%', maxWidth: '100%' };
    return { aspectRatio: '9 / 16', maxHeight: '100%', maxWidth: '100%' };
  }, [aspectId]);

  // Dynamic in-camera brightening (actually illuminates your face like Snapchat's front flash!)
  const faceBright = lightMode === 'off' ? (softEnhance ? 1.06 : 1.0) : 1.0 + lightStrength * 0.34 + (softEnhance ? 0.05 : 0);
  const faceContrast = lightMode === 'off' ? (softEnhance ? 1.04 : 1.0) : 1.04 + lightStrength * 0.05;
  const cameraCssFilter = `brightness(${faceBright.toFixed(2)}) contrast(${faceContrast.toFixed(2)}) saturate(${softEnhance ? '1.07' : '1.02'})`;
  const actualBadge = actualTrackInfo.width
    ? `${actualTrackInfo.width}×${actualTrackInfo.height} · ${actualTrackInfo.fps}fps`
    : resId.toUpperCase();

  return (
    <div className="st-root relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#07080a] text-white lg:h-[calc(100vh-52px)] lg:flex-row">
      {/* SNAPCHAT-STYLE FULL-SCREEN BEAUTY FILL LIGHT (bright white bounce illuminates your real face!) */}
      {(lightMode === 'ring' || lightMode === 'softbox') && (
        <div
          className="pointer-events-none absolute inset-0 z-0 hidden transition-all duration-300 lg:block"
          style={{ background: lightSurroundBg }}
        />
      )}
      {lightMode === 'rim' && (
        <div
          className="pointer-events-none absolute inset-0 z-0 transition-all duration-300"
          style={{
            boxShadow: `inset 0 0 ${110 + lightIntensity * 1.6}px ${36 + Math.round(lightIntensity * 0.7)}px rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},0.98)`,
          }}
        />
      )}

      {/* CENTER STAGE (Full-bleed TikTok/Snapchat camera on Mobile · Guided Studio on Desktop!) */}
      <main className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col items-center justify-between p-0 lg:px-5 lg:py-3">
        {/* Intuitive Guided Top Bar (Desktop lg+ only — mobile uses floating minimal overlay!) */}
        <div className="mb-2 hidden w-full max-w-5xl items-center justify-between gap-2 rounded-2xl border border-white/15 px-2 py-1.5 backdrop-blur-xl lg:flex" style={{ backgroundColor: 'rgba(10, 12, 16, 0.88)' }}>
          {/* Friendly 3-Step Flow */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {[
              { id: 'script', step: '1', label: 'Script' },
              { id: 'rehearse', step: '2', label: 'Rehearse' },
              { id: 'book', step: '3', label: 'Book' },
              { id: 'takes', step: '4', label: `Takes (${takes.length})` },
            ].map((s) => {
              const active = drawerOpen && activeTab === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(s.id);
                    setDrawerOpen(true);
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-[#ff5c00] text-white shadow-[0_0_16px_rgba(255,92,0,0.45)]'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className={`grid h-4 w-4 place-items-center rounded-full text-[9px] font-black ${active ? 'bg-black/25 text-white' : 'bg-white/15 text-white/80'}`}>
                    {s.step}
                  </span>
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden items-center gap-1.5 xl:flex">
            {/* Compact Aspect Ratio */}
            <div className="flex items-center rounded-full border border-white/10 bg-black/40 p-0.5">
              {ASPECT_PRESETS.map((ap) => (
                <button
                  key={ap.id}
                  type="button"
                  data-tip={`Frame shape: ${ap.label}`}
                  onClick={() => setAspectId(ap.id)}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                    aspectId === ap.id ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                  }`}
                >
                  {ap.label}
                </button>
              ))}
            </div>

            {/* Compact Quality */}
            <div className="flex items-center rounded-full border border-white/10 bg-black/40 p-0.5">
              {RESOLUTION_PRESETS.map((rp) => (
                <button
                  key={rp.id}
                  type="button"
                  disabled={isRecording}
                  data-tip={rp.sub}
                  onClick={() => setResId(rp.id)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-50 ${
                    resId === rp.id ? 'bg-[#ff5c00] text-white' : 'text-white/55 hover:text-white'
                  }`}
                >
                  {rp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-tip="Invite a friend to read live with you"
              onClick={() => {
                if (!liveRoomCode) setLiveRoomCode(createRoomCode());
                setShowLiveModal(true);
              }}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                guestConnected
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/10 bg-white/[0.06] text-white/80 hover:border-[#ff5c00]/50 hover:text-white'
              }`}
            >
              <Icon name="video" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{guestConnected ? 'Live' : 'Invite'}</span>
            </button>

            <button
              type="button"
              data-tip={handsFreeIdle ? 'Listening — say "Action"!' : 'Say "Action" to start recording hands-free'}
              onClick={() => setHandsFreeIdle((v) => !v)}
              className={`hidden items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition md:inline-flex ${
                handsFreeIdle
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/10 bg-white/[0.06] text-white/70 hover:text-white'
              }`}
            >
              <Icon name="sparkles" className="h-3.5 w-3.5" />
              <span>{handsFreeIdle ? 'Listening' : 'Voice Start'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/[0.15]"
            >
              <Icon name="script" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{drawerOpen ? 'Hide' : 'Panel'}</span>
            </button>
          </div>
        </div>

        {/* HERO CAMERA VIEWPORT (Edge-to-edge full screen on mobile · Framed monitor on desktop!) */}
        <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
          <div
            className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0b0d11] transition-all duration-300 lg:w-auto lg:rounded-[26px] lg:shadow-[0_30px_100px_rgba(0,0,0,0.8)]"
            style={{
              ...(typeof window !== 'undefined' && window.innerWidth >= 1024 ? viewportAspectStyle : {}),
              border:
                lightMode === 'ring'
                  ? `${typeof window !== 'undefined' && window.innerWidth < 1024 ? 10 : ringBorderWidth}px solid rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},0.98)`
                  : lightMode === 'softbox'
                    ? `6px solid rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},0.95)`
                    : 'none',
              boxShadow:
                lightMode === 'ring'
                  ? `0 0 ${60 + lightIntensity * 1.4}px ${10 + Math.round(lightStrength * 22)}px rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},${Math.min(1, 0.5 + lightStrength * 0.48).toFixed(2)}), inset 0 0 28px rgba(0,0,0,0.35)`
                  : lightMode === 'softbox'
                    ? `0 0 80px rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},0.65)`
                    : 'none',
            }}
          >
            {/* Live Camera Video */}
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover transition-transform duration-200"
              style={{
                transform: mirror ? 'scaleX(-1)' : 'none',
                filter: cameraCssFilter,
                opacity: camEnabled && streamReady ? 1 : 0,
              }}
            />

            {/* Snapchat-style Inner Face-Fill Softbox Glow (actually lifts shadows on your face!) */}
            {lightMode !== 'off' && streamReady && camEnabled && (
              <div
                className="pointer-events-none absolute inset-0 z-[5] transition-opacity duration-300"
                style={{
                  background: `radial-gradient(ellipse 68% 62% at 50% 42%, rgba(${lightRgb.r},${lightRgb.g},${lightRgb.b},${(0.10 + lightStrength * 0.18).toFixed(2)}) 0%, rgba(255,255,255,0) 70%)`,
                  mixBlendMode: 'screen',
                }}
              />
            )}

            {/* Friendly Empty / Camera Welcome Card (clear plain English for non-tech-savvy actors!) */}
            {(!streamReady || !camEnabled) && (
              <div className="st-pop absolute inset-0 flex flex-col items-center justify-center bg-[#0d0f14] px-5 text-center">
                <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-[#ff5c00]/12 text-[#ff5c00]">
                  <Icon name={mediaError ? 'videoOff' : 'camera'} className="h-7 w-7" />
                </div>
                <p className="text-base font-extrabold text-white">
                  {!camEnabled ? 'Camera is paused' : mediaError ? 'Ready when your camera is' : 'Starting your camera...'}
                </p>
                <p className="mt-1 max-w-[260px] text-[11px] leading-relaxed text-white/55">
                  {mediaError
                    ? 'Allow camera access in your browser, or rehearse your lines & Sketch Book right now.'
                    : 'Your tape records privately on your device — nothing uploads unless you choose.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!camEnabled) setCamEnabled(true);
                      else startStream();
                    }}
                    className="rounded-full bg-[#ff5c00] px-4 py-2 text-xs font-bold text-white shadow-[0_0_20px_rgba(255,92,0,0.4)] transition hover:bg-[#ff7326]"
                  >
                    {!camEnabled ? 'Turn Camera On' : 'Enable Camera'}
                  </button>
                  {parsedScript.characters.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomBlocks(null);
                        setScriptText(SAMPLE_SCRIPT);
                        setActiveBlockIdx(0);
                        setActiveTab('rehearse');
                        setDrawerOpen(true);
                      }}
                      className="rounded-full border border-white/15 bg-white/[0.08] px-4 py-2 text-xs font-bold text-white transition hover:bg-white/[0.15]"
                    >
                      Try Sample Scene
                    </button>
                  )}
                </div>

                {/* Simple 3-step guide (Desktop only — mobile stays ultra-clean!) */}
                <div className="mt-5 hidden w-full max-w-[290px] gap-1.5 text-left lg:grid">
                  {[
                    ['1', 'Add your script or PDF'],
                    ['2', 'Pick your role & rehearse with AI'],
                    ['3', 'Turn on Soft Light & hit Record'],
                  ].map(([n, txt]) => (
                    <div key={n} className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-[11px] text-white/75">
                      <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#ff5c00]/25 text-[9px] font-black text-orange-200">{n}</span>
                      <span>{txt}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Framing & Safe Zone Overlay */}
            {showGuides && (
              <div className="pointer-events-none absolute inset-0 z-10">
                <div className="h-full w-full border border-white/[0.06]" style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
                  backgroundSize: '33.333% 33.333%',
                }} />
                {/* Eyeline guide */}
                {!prompterVisible && (
                  <div className="absolute inset-x-0 top-[33.33%] flex justify-end pr-3">
                    <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white/50">
                      Eyeline
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* OVER-CAMERA EYELINE TELEPROMPTER (Dream to Take + Riverside precision!) */}
            {prompterVisible && parsedScript.blocks.length > 0 && (
              <div
                className="absolute inset-x-3 top-3 z-20 mx-auto max-w-[92%] overflow-hidden rounded-2xl border border-white/15 shadow-2xl backdrop-blur-md transition-opacity"
                style={{
                  backgroundColor: `rgba(8, 10, 14, ${prompterOpacity / 100})`,
                  maxHeight: '42%',
                }}
              >
                {/* Thin eyeline indicator bar right under webcam lens */}
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-2.5 py-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff5c00]" />
                    <span className="truncate whitespace-nowrap font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-white/75">
                      {selectedRole || 'Prompter'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPrompterPlaying((p) => !p)}
                      className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-white/20"
                    >
                      {prompterPlaying ? 'Pause' : 'Scroll'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0;
                        setActiveBlockIdx(0);
                      }}
                      className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
                      title="Reset to top"
                    >
                      <Icon name="rotate" className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrompterVisible(false)}
                      className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
                      title="Hide prompter"
                    >
                      <Icon name="x" className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div
                  ref={prompterScrollRef}
                  className="max-h-[190px] overflow-y-auto pl-4 pr-5 py-3 text-center leading-snug"
                  style={{
                    fontSize: `${prompterSize}px`,
                    transform: prompterMirror ? 'scaleX(-1)' : 'none',
                  }}
                >
                  {parsedScript.blocks.map((block) => {
                    if (block.type === 'heading') {
                      return (
                        <div key={block.id} className="my-2 font-mono text-[10px] uppercase tracking-[0.16em] text-amber-300/75">
                          {block.text}
                        </div>
                      );
                    }
                    if (block.type === 'action') {
                      return (
                        <p key={block.id} className="my-1.5 text-[0.68em] italic text-white/45">
                          {block.text}
                        </p>
                      );
                    }
                    const dIdx = dialogueBlocks.findIndex((d) => d.id === block.id);
                    const isMine = block.character === selectedRole;
                    const isCurrent = dIdx === activeBlockIdx;
                    const displayText =
                      isMine && !peeking
                        ? transformForMemoryMode(block.text, memoryMode)
                        : block.text;
                    return (
                      <div
                        key={block.id}
                        onClick={() => {
                          if (dIdx >= 0) setActiveBlockIdx(dIdx);
                        }}
                        className={`my-2.5 cursor-pointer rounded-xl px-2.5 py-1.5 transition ${
                          isCurrent
                            ? 'bg-[#ff5c00]/18 ring-1 ring-[#ff5c00]/50'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        <div className="mb-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.15em]" style={{ color: isMine ? '#ff8a4c' : '#7dd3fc' }}>
                          {block.character} {isMine ? '· YOU' : ''}
                        </div>
                        {block.parenthetical && (
                          <div className="mb-0.5 text-[0.65em] italic text-white/50">{block.parenthetical}</div>
                        )}
                        <div className={`font-semibold ${isMine ? 'text-white' : 'text-sky-100/80'}`}>
                          {displayText}
                        </div>
                      </div>
                    );
                  })}
                  <div className="h-16" />
                </div>
              </div>
            )}

            {/* SLATE FLASH OVERLAY */}
            {showSlateCard && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm">
                <div className="w-full max-w-sm rounded-2xl border border-white/20 bg-[#101216] p-5 text-left shadow-2xl">
                  <div className="flex items-center justify-between border-b border-dashed border-white/20 pb-2.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#ff5c00]">
                      Digital Slate · MuviDB Studio
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSlateCard(false)}
                      className="text-white/50 hover:text-white"
                    >
                      <Icon name="x" className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-4 space-y-2.5 font-mono text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">PROD</span>
                      <span className="font-bold text-white">{projectTitle || 'Self-Tape'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">ROLE</span>
                      <span className="font-bold text-white">{selectedRole || actorRoleInput || 'TBD'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">TALENT</span>
                      <span className="font-bold text-white">{actorName || 'Your Name'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">TAKE</span>
                      <span className="font-bold text-[#ff5c00]">#{takes.length + 1}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* LIVE RECORDING INDICATOR */}
            {isRecording && (
              <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-full border border-red-500/40 bg-black/75 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur">
                <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                <span>REC {formatDuration(recSeconds)}</span>
                {dualCapture && <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9px]">DUAL</span>}
              </div>
            )}

            {/* COUNTDOWN OVERLAY */}
            {countdown > 0 && (
              <div className="absolute inset-0 z-40 grid place-items-center bg-black/55 backdrop-blur-sm">
                <div className="grid h-28 w-28 place-items-center rounded-full border-2 border-[#ff5c00] bg-black/60 font-mono text-6xl font-extrabold text-white shadow-[0_0_60px_rgba(255,92,0,0.5)]">
                  {countdown}
                </div>
              </div>
            )}
          </div>

          {/* ─── MOBILE-ONLY TIKTOK / SNAPCHAT CAMERA OVERLAYS (< lg) ─── */}
          {/* Top Floating Bar: Script Pill + Light + Mic */}
          <div className="absolute inset-x-3 top-[max(0.9rem,env(safe-area-inset-top))] z-30 flex items-center justify-between gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setActiveTab('script');
                setDrawerOpen(true);
              }}
              className="flex max-w-[58%] items-center gap-2 rounded-full border border-white/20 bg-black/55 px-3.5 py-2 text-left text-xs font-bold text-white shadow-lg backdrop-blur-xl active:scale-95"
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${parsedScript.characters.length > 0 ? 'bg-emerald-400' : 'bg-[#ff5c00]'}`} />
              <span className="truncate">
                {parsedScript.characters.length > 0 ? (projectTitle || 'Your Script') : '+ Add Script'}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightMode((m) => (m === 'off' ? 'ring' : 'off'))}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-bold shadow-lg backdrop-blur-xl active:scale-95 ${
                  lightMode !== 'off'
                    ? 'border-white bg-white text-black'
                    : 'border-white/20 bg-black/55 text-white'
                }`}
              >
                <Icon name="sun" className="h-3.5 w-3.5" />
                <span>{lightMode !== 'off' ? 'Light On' : 'Light'}</span>
              </button>

              <button
                type="button"
                onClick={() => setMicEnabled((v) => !v)}
                aria-label={micEnabled ? 'Mute mic' : 'Unmute mic'}
                className={`grid h-9 w-9 place-items-center rounded-full border shadow-lg backdrop-blur-xl active:scale-95 ${
                  micEnabled
                    ? 'border-white/20 bg-black/55 text-white'
                    : 'border-red-400/60 bg-red-500/80 text-white'
                }`}
              >
                <Icon name={micEnabled ? 'mic' : 'micOff'} className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Right-Side Vertical Labeled Rail (exact TikTok / Reels / Snapchat layout!) */}
          <div className="absolute right-3 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-3.5 lg:hidden">
            {[
              {
                label: 'Script',
                icon: 'script',
                active: drawerOpen && activeTab === 'script',
                onClick: () => { setActiveTab('script'); setDrawerOpen(true); },
              },
              {
                label: 'Rehearse',
                icon: 'headphones',
                active: drawerOpen && activeTab === 'rehearse',
                onClick: () => { setActiveTab('rehearse'); setDrawerOpen(true); },
              },
              {
                label: 'Book',
                icon: 'sparkles',
                active: drawerOpen && activeTab === 'book',
                onClick: () => { setActiveTab('book'); setDrawerOpen(true); },
              },
              {
                label: 'Flip',
                icon: 'flip',
                active: false,
                onClick: () => setMirror((v) => !v),
              },
              {
                label: 'More',
                icon: 'sliders',
                active: showMobileMore,
                onClick: () => setShowMobileMore(true),
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <span className={`grid h-11 w-11 place-items-center rounded-full border shadow-lg backdrop-blur-xl ${
                  item.active
                    ? 'border-[#ff5c00] bg-[#ff5c00] text-white'
                    : 'border-white/20 bg-black/50 text-white'
                }`}>
                  <Icon name={item.icon} className="h-5 w-5" />
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                  {item.label}
                </span>
              </button>
            ))}
          </div>

          {/* Bottom Iconic Shutter Bar (Takes · Big RECORD Circle · Prompt) */}
          <div className="absolute inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 flex flex-col items-center gap-2.5 lg:hidden">
            {isRecording && (
              <div className="flex items-center gap-2 rounded-full bg-red-600/95 px-3.5 py-1 text-xs font-black tracking-wider text-white shadow-lg">
                <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                <span className="font-mono">{formatDuration(recSeconds)}</span>
              </div>
            )}

            <div className="flex w-full items-center justify-evenly px-6">
              {/* Takes Gallery */}
              <button
                type="button"
                onClick={() => { setActiveTab('takes'); setDrawerOpen(true); }}
                className="flex w-16 flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <span className="relative grid h-12 w-12 place-items-center rounded-2xl border border-white/25 bg-black/55 text-white shadow-lg backdrop-blur-xl">
                  <Icon name="film" className="h-5 w-5" />
                  {takes.length > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-[20px] place-items-center rounded-full bg-[#ff5c00] px-1 text-[10px] font-black text-white">
                      {takes.length}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                  Takes
                </span>
              </button>

              {/* Big Iconic Shutter Button */}
              <button
                type="button"
                onClick={triggerRecord}
                aria-label={isRecording ? 'Stop recording' : 'Start recording'}
                className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <span className="grid h-[76px] w-[76px] place-items-center rounded-full border-[4px] border-white bg-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.55)] backdrop-blur-sm">
                  <span className={`transition-all duration-200 ${
                    isRecording
                      ? 'h-7 w-7 rounded-lg bg-red-500 shadow-[0_0_24px_rgba(239,68,68,0.8)]'
                      : 'h-[60px] w-[60px] rounded-full bg-[#ff5c00] shadow-[0_0_24px_rgba(255,92,0,0.65)]'
                  }`} />
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                  {isRecording ? 'Stop' : 'Record'}
                </span>
              </button>

              {/* Teleprompter Toggle */}
              <button
                type="button"
                onClick={() => setPrompterVisible((v) => !v)}
                className="flex w-16 flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <span className={`grid h-12 w-12 place-items-center rounded-2xl border shadow-lg backdrop-blur-xl ${
                  prompterVisible
                    ? 'border-[#ff5c00] bg-[#ff5c00] text-white'
                    : 'border-white/25 bg-black/55 text-white'
                }`}>
                  <Icon name="script" className="h-5 w-5" />
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                  Prompt
                </span>
              </button>
            </div>
          </div>

          {/* RIVERSIDE-STYLE PARTNER AVATAR / LIVE REMOTE HUMAN READER TILE */}
          {showPartnerTile && (
            <div className="absolute bottom-3 right-2 z-20 hidden sm:block lg:right-4">
              <PartnerAvatarTile
                name={
                  guestConnected
                    ? 'Remote Reader'
                    : parsedScript.characters.find((c) => c.name !== selectedRole)?.name || 'Scene Partner'
                }
                speaking={speakingCue || guestConnected}
                audioEnergy={partnerEnergy}
                avatar={PRESET_AVATARS.find((a) => a.id === partnerAvatarId) || PRESET_AVATARS[0]}
                customPhoto={partnerCustomPhoto}
                remoteStream={remoteStream}
                isLiveGuest={guestConnected}
                onInviteClick={() => {
                  if (!liveRoomCode) setLiveRoomCode(createRoomCode());
                  setShowLiveModal(true);
                }}
              />
            </div>
          )}
        </div>

        {/* FLOATING GLASS TRANSPORT BAR (Desktop lg+ only — mobile uses TikTok shutter bar!) */}
        <div className="relative z-40 mt-3 hidden w-auto items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#111318]/95 px-3 py-2 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl lg:flex">
          {/* Mic + Live VU */}
          <button
            type="button"
            onClick={() => setMicEnabled((v) => !v)}
            data-tip="Mute / unmute your microphone"
            className={`relative flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition sm:gap-2 sm:px-3 ${
              micEnabled
                ? 'border-white/10 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                : 'border-red-500/40 bg-red-500/15 text-red-300'
            }`}
            title="Toggle microphone"
          >
            <Icon name={micEnabled ? 'mic' : 'micOff'} className="h-4 w-4" />
            <div className="h-1.5 w-7 overflow-hidden rounded-full bg-white/15 sm:w-10">
              <div
                className={`h-full rounded-full transition-all duration-75 ${audioLevel > 0.85 ? 'bg-red-400' : 'bg-emerald-400'}`}
                style={{ width: `${Math.round(audioLevel * 100)}%` }}
              />
            </div>
          </button>

          {/* Cam toggle */}
          <button
            type="button"
            onClick={() => setCamEnabled((v) => !v)}
            className={`grid h-10 w-10 place-items-center rounded-xl border transition ${
              camEnabled
                ? 'border-white/10 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                : 'border-red-500/40 bg-red-500/15 text-red-300'
            }`}
            title="Toggle camera"
          >
            <Icon name={camEnabled ? 'video' : 'videoOff'} className="h-4 w-4" />
          </button>

          {/* Primary RECORD / STOP button */}
          <button
            type="button"
            onClick={triggerRecord}
            className={`mx-1 flex h-11 items-center gap-2 rounded-full px-5 text-xs font-extrabold uppercase tracking-[0.12em] text-white transition active:scale-95 ${
              isRecording
                ? 'bg-red-600 shadow-[0_0_28px_rgba(220,38,38,0.55)] hover:bg-red-500'
                : 'bg-[#ff5c00] shadow-[0_0_28px_rgba(255,92,0,0.45)] hover:bg-[#ff6f1f]'
            }`}
          >
            <span className={`h-2.5 w-2.5 ${isRecording ? 'rounded-[2px] bg-white' : 'rounded-full bg-white'}`} />
            <span>{isRecording ? `Stop ${formatDuration(recSeconds)}` : 'Record'}</span>
          </button>

          {/* Magic Audio DSP Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowAudioPopover((v) => !v);
                setShowLightPopover(false);
                setShowDeviceMenu(false);
              }}
              className={`flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                magicAudioMode !== 'off'
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100'
                  : 'border-white/10 bg-white/[0.06] text-white/75 hover:text-white'
              }`}
              title="Magic Audio — real-time noise cancellation & studio clarity"
            >
              <Icon name="sparkles" className="h-4 w-4" />
              <span className="hidden sm:inline">Magic</span>
            </button>

            {showAudioPopover && (
              <div
                className="absolute bottom-12 left-1/2 z-[60] w-64 -translate-x-1/2 rounded-2xl border border-white/20 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.9)] backdrop-blur-xl"
                style={{ backgroundColor: 'rgba(15, 17, 22, 0.97)' }}
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/85">
                    Magic Audio
                  </span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-200">
                    FREE DSP
                  </span>
                </div>
                <div className="space-y-1.5">
                  {MAGIC_AUDIO_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMagicAudioMode(m.id)}
                      className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                        magicAudioMode === m.id
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-white'
                          : 'border-white/10 bg-white/[0.04] text-white/70 hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-bold">{m.label}</div>
                      <div className="text-[10px] opacity-65">{m.desc}</div>
                    </button>
                  ))}
                </div>
                <label className="mt-3 flex cursor-pointer items-center justify-between border-t border-white/10 pt-2.5 text-[11px] text-white/80">
                  <span>50 Hz Hum / Generator Cut</span>
                  <input
                    type="checkbox"
                    checked={humCut50Hz}
                    onChange={(e) => setHumCut50Hz(e.target.checked)}
                    className="accent-emerald-400"
                  />
                </label>
                <p className="mt-2 text-[10px] text-white/45">
                  Baked cleanly into every recording with zero latency.
                </p>
              </div>
            )}
          </div>

          {/* Ring Light Control Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowLightPopover((v) => !v);
                setShowAudioPopover(false);
                setShowDeviceMenu(false);
              }}
              data-tip="Snapchat-style Soft Light — brightens your face"
              className={`flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                lightMode !== 'off'
                  ? 'border-amber-200/60 bg-white text-black shadow-[0_0_16px_rgba(255,255,255,0.45)]'
                  : 'border-white/10 bg-white/[0.06] text-white/75 hover:text-white'
              }`}
            >
              <Icon name="sun" className="h-4 w-4" />
              <span className="hidden sm:inline">Light</span>
            </button>

            {showLightPopover && (
              <div
                className="st-pop absolute bottom-12 left-1/2 z-[60] w-64 -translate-x-1/2 rounded-2xl border border-white/20 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.9)] backdrop-blur-xl"
                style={{ backgroundColor: 'rgba(15, 17, 22, 0.97)' }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/80">
                    Studio Ring Light
                  </span>
                  <span className="font-mono text-[10px] text-amber-200">{lightKelvin}K</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RING_LIGHT_PRESETS.map((lp) => (
                    <button
                      key={lp.id}
                      type="button"
                      onClick={() => setLightMode(lp.id)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                        lightMode === lp.id
                          ? 'border-amber-300/60 bg-amber-300/20 text-amber-100'
                          : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                      }`}
                    >
                      {lp.label}
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-[10px] font-semibold text-white/60">
                  Intensity ({lightIntensity}%)
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={lightIntensity}
                    onChange={(e) => setLightIntensity(Number(e.target.value))}
                    className="mt-1 w-full accent-amber-300"
                  />
                </label>
                <div className="mt-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-white/60">
                    <span>Color Tone</span>
                    <span className="font-mono text-amber-200">{lightKelvin}K</span>
                  </div>
                  <div className="mb-2 grid grid-cols-3 gap-1.5">
                    {LIGHT_TEMP_PRESETS.map((tp) => {
                      const active = Math.abs(lightKelvin - tp.kelvin) <= 250;
                      return (
                        <button
                          key={tp.id}
                          type="button"
                          onClick={() => setLightKelvin(tp.kelvin)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                            active
                              ? 'border-amber-300/70 bg-amber-300/20 text-amber-100'
                              : 'border-white/10 bg-white/[0.04] text-white/70 hover:text-white'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-black/30"
                            style={{ backgroundColor: tp.swatch }}
                          />
                          {tp.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="range"
                    min="2700"
                    max="6800"
                    step="100"
                    value={lightKelvin}
                    onChange={(e) => setLightKelvin(Number(e.target.value))}
                    className="w-full accent-[#ff5c00]"
                  />
                </div>
                <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5 text-[11px]">
                  <label className="flex cursor-pointer items-center justify-between text-white/75">
                    <span>Subtle lens balance</span>
                    <input type="checkbox" checked={softEnhance} onChange={(e) => setSoftEnhance(e.target.checked)} className="accent-[#ff5c00]" />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between text-white/60">
                    <span>Bake into recording</span>
                    <input type="checkbox" checked={bakeEnhance} onChange={(e) => setBakeEnhance(e.target.checked)} className="accent-[#ff5c00]" />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Teleprompter toggle */}
          <button
            type="button"
            onClick={() => setPrompterVisible((v) => !v)}
            data-tip="Show lines near your lens"
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
              prompterVisible
                ? 'border-[#ff5c00]/45 bg-[#ff5c00]/15 text-orange-100'
                : 'border-white/10 bg-white/[0.06] text-white/75 hover:text-white'
            }`}
          >
            <Icon name="script" className="h-4 w-4" />
            <span className="hidden sm:inline">Prompt</span>
          </button>

          {/* Dual 9:16 + 16:9 simultaneous capture */}
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setDualCapture((v) => !v)}
            data-tip="Save vertical & horizontal from 1 take"
            className={`hidden h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition disabled:opacity-50 sm:flex ${
              dualCapture
                ? 'border-cyan-400/45 bg-cyan-400/15 text-cyan-100'
                : 'border-white/10 bg-white/[0.06] text-white/75 hover:text-white'
            }`}
          >
            <Icon name="dual" className="h-4 w-4" />
            <span className="hidden md:inline">Dual</span>
          </button>

          {/* Mirror */}
          <button
            type="button"
            onClick={() => setMirror((v) => !v)}
            data-tip="Flip camera preview"
            className={`hidden h-10 w-10 shrink-0 place-items-center rounded-xl border transition sm:grid ${
              mirror
                ? 'border-white/25 bg-white/[0.12] text-white'
                : 'border-white/10 bg-white/[0.05] text-white/60 hover:text-white'
            }`}
          >
            <Icon name="flip" className="h-4 w-4" />
          </button>

          {/* Framing guides */}
          <button
            type="button"
            onClick={() => setShowGuides((v) => !v)}
            data-tip="Eyeline & framing grid"
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition ${
              showGuides
                ? 'border-white/25 bg-white/[0.12] text-white'
                : 'border-white/10 bg-white/[0.05] text-white/60 hover:text-white'
            }`}
          >
            <Icon name="grid" className="h-4 w-4" />
          </button>

          {/* Digital Slate */}
          <button
            type="button"
            onClick={() => setShowSlateCard((v) => !v)}
            data-tip="Show audition slate card"
            className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-white/70 transition hover:bg-white/[0.12] hover:text-white sm:grid"
          >
            <Icon name="slate" className="h-4 w-4" />
          </button>

          {/* Device Settings */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowDeviceMenu((v) => !v);
                setShowLightPopover(false);
                setShowAudioPopover(false);
              }}
              className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-white/70 transition hover:bg-white/[0.12] hover:text-white"
              title="Camera & Microphone Settings"
            >
              <Icon name="sliders" className="h-4 w-4" />
            </button>
            {showDeviceMenu && (
              <div
                className="absolute bottom-12 right-0 z-[60] w-72 rounded-2xl border border-white/20 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.9)] backdrop-blur-xl"
                style={{ backgroundColor: 'rgba(15, 17, 22, 0.97)' }}
              >
                <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/80">
                  Devices & Prompter
                </div>
                <label className="block text-[11px] text-white/65">
                  Camera
                  <select
                    value={selectedCam}
                    onChange={(e) => setSelectedCam(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="">Default camera</option>
                    {devices.cameras.map((c, i) => (
                      <option key={c.deviceId || i} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>
                    ))}
                  </select>
                </label>
                <label className="mt-2.5 block text-[11px] text-white/65">
                  Microphone
                  <select
                    value={selectedMic}
                    onChange={(e) => setSelectedMic(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="">Default microphone</option>
                    {devices.mics.map((m, i) => (
                      <option key={m.deviceId || i} value={m.deviceId}>{m.label || `Mic ${i + 1}`}</option>
                    ))}
                  </select>
                </label>
                <div className="mt-3 space-y-2 border-t border-white/10 pt-2.5">
                  <label className="block text-[10px] text-white/60">
                    Scroll Speed ({prompterSpeed} px/s)
                    <input type="range" min="10" max="80" value={prompterSpeed} onChange={(e) => setPrompterSpeed(Number(e.target.value))} className="mt-1 w-full accent-[#ff5c00]" />
                  </label>
                  <label className="block text-[10px] text-white/60">
                    Text Size ({prompterSize}px)
                    <input type="range" min="16" max="36" value={prompterSize} onChange={(e) => setPrompterSize(Number(e.target.value))} className="mt-1 w-full accent-[#ff5c00]" />
                  </label>
                  <label className="block text-[10px] text-white/60">
                    Backdrop Opacity ({prompterOpacity}%)
                    <input type="range" min="35" max="95" value={prompterOpacity} onChange={(e) => setPrompterOpacity(Number(e.target.value))} className="mt-1 w-full accent-[#ff5c00]" />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-white/75">
                    <span>Mirror teleprompter text</span>
                    <input type="checkbox" checked={prompterMirror} onChange={(e) => setPrompterMirror(e.target.checked)} className="accent-[#ff5c00]" />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* MOBILE QUICK SETTINGS SHEET (clean labeled controls instead of mystery icons!) */}
      {showMobileMore && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowMobileMore(false)} />
          <div
            className="st-sheet-up absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-[28px] border-t border-white/15 px-5 pb-8 pt-3 shadow-[0_-24px_64px_rgba(0,0,0,0.75)] backdrop-blur-xl"
            style={{ backgroundColor: 'rgba(14, 16, 21, 0.98)' }}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/25" />
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-black text-white">Camera &amp; Studio Settings</h3>
              <button
                type="button"
                onClick={() => setShowMobileMore(false)}
                className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white"
              >
                Done
              </button>
            </div>

            <div className="space-y-4">
              {/* Soft Light Brightness */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Screen Light &amp; Face Brighten</span>
                  <span className="font-mono text-amber-200">{lightMode === 'off' ? 'Off' : `${lightIntensity}%`}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {RING_LIGHT_PRESETS.map((lp) => (
                    <button
                      key={lp.id}
                      type="button"
                      onClick={() => setLightMode(lp.id)}
                      className={`rounded-xl py-2 text-[11px] font-bold ${
                        lightMode === lp.id ? 'bg-white text-black' : 'bg-white/[0.06] text-white/70'
                      }`}
                    >
                      {lp.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min="15"
                  max="100"
                  value={lightIntensity}
                  onChange={(e) => setLightIntensity(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </div>

              {/* Quality & Audio */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 space-y-2">
                  <p className="text-[11px] font-bold text-white/70">Video Quality</p>
                <div className="flex flex-wrap gap-2">
                  {RESOLUTION_PRESETS.slice(1).map((rp) => (
                    <button
                      key={rp.id}
                      type="button"
                      onClick={() => setResId(rp.id)}
                      className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold ${
                        resId === rp.id ? 'bg-[#ff5c00] text-white' : 'bg-white/[0.08] text-white/80'
                      }`}
                    >
                      {rp.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-white/80">Clean Audio</p>
                <button
                  type="button"
                  onClick={() => setMagicAudioMode((m) => (m === 'off' ? 'studio' : 'off'))}
                  className={`min-h-[42px] w-full rounded-xl py-2.5 text-xs font-bold ${
                    magicAudioMode !== 'off' ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40' : 'bg-white/[0.08] text-white/80'
                  }`}
                >
                  {magicAudioMode !== 'off' ? 'Noise Filter ON' : 'Noise Filter OFF'}
                </button>
              </div>
            </div>

            {/* Simple toggles */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowGuides((v) => !v)}
                className={`min-h-[46px] rounded-2xl border py-3 text-xs font-bold ${
                  showGuides ? 'border-[#ff5c00]/50 bg-[#ff5c00]/20 text-orange-100' : 'border-white/10 bg-white/[0.06] text-white/80'
                }`}
              >
                Eyeline Grid: {showGuides ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => { setShowSlateCard((v) => !v); setShowMobileMore(false); }}
                className="min-h-[46px] rounded-2xl border border-white/10 bg-white/[0.06] py-3 text-xs font-bold text-white"
              >
                Audition Slate
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileMore(false);
                  if (!liveRoomCode) setLiveRoomCode(createRoomCode());
                  setShowLiveModal(true);
                }}
                className="min-h-[46px] rounded-2xl border border-white/10 bg-white/[0.06] py-3 text-xs font-bold text-white"
              >
                Invite Live Reader
              </button>
              <button
                type="button"
                onClick={() => setCamEnabled((v) => !v)}
                className="min-h-[46px] rounded-2xl border border-white/10 bg-white/[0.06] py-3 text-xs font-bold text-white"
              >
                Camera: {camEnabled ? 'On' : 'Off'}
              </button>
            </div>

              {onOpenEditor && (
                <button
                  type="button"
                  onClick={() => { setShowMobileMore(false); onOpenEditor(); }}
                  className="w-full rounded-2xl border border-white/15 bg-white/[0.08] py-3 text-xs font-bold text-white"
                >
                  Switch to Promo Reel Editor →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MOBILE SHEET BACKDROP (< lg) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm lg:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* RIGHT WORKBENCH DRAWER (Desktop side panel · Mobile slide-up bottom sheet!) */}
      {drawerOpen && (
        <aside
          className="st-sheet-up fixed inset-x-0 bottom-0 z-50 flex h-[74dvh] w-full flex-col rounded-t-[28px] border-t border-white/15 shadow-[0_-24px_64px_rgba(0,0,0,0.65)] backdrop-blur-xl lg:static lg:z-20 lg:h-full lg:w-[410px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:border-white/[0.08] lg:shadow-none"
          style={{ backgroundColor: 'rgba(14, 16, 21, 0.97)' }}
        >
          <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/25 lg:hidden" />
          {/* Drawer Tabs (bigger thumb-friendly labels!) */}
          <div className="grid grid-cols-5 border-b border-white/[0.08] p-1.5 gap-1">
            {[
              { id: 'rehearse', label: 'Rehearse', icon: 'headphones' },
              { id: 'script', label: 'Script', icon: 'script' },
              { id: 'book', label: 'Book', icon: 'sparkles' },
              { id: 'brief', label: 'Brief', icon: 'list' },
              { id: 'takes', label: `Takes${takes.length ? ` (${takes.length})` : ''}`, icon: 'film' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
                  activeTab === tab.id
                    ? 'bg-white/[0.12] text-white shadow-inner'
                    : 'text-white/55 hover:bg-white/[0.05] hover:text-white/85'
                }`}
              >
                <Icon name={tab.icon} className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {/* TAB: REHEARSE (Dream to Take core!) */}
            {activeTab === 'rehearse' && (
              <div className="space-y-4">
                {/* Auto-Detected Mode Banner (Monologue vs. Multi-Character Scene!) */}
                {parsedScript.characters.length > 0 && (
                  <div className={`rounded-2xl border p-2.5 text-[11px] ${
                    isMonologue
                      ? 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                      : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-black uppercase tracking-wider">
                        {isMonologue ? 'Monologue Detected · 1 Character' : `Scene Detected · ${parsedScript.characters.length} Characters`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('book')}
                        className="rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-bold text-white hover:bg-white/25"
                      >
                        Sketch Book →
                      </button>
                    </div>
                    <p className="mt-1 text-[10px] opacity-80">
                      {isMonologue
                        ? 'Just you & the camera — AI reader pauses automatically. Use Fade to Memory below to memorize.'
                        : '1) Pick who you are · 2) Check which characters AI reads · 3) Emotions auto-detect on every line (tap badge to tweak).'}
                    </p>
                  </div>
                )}

                <div>
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                    1 · Your Character
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {parsedScript.characters.length ? (
                      parsedScript.characters.map((ch) => (
                        <button
                          key={ch.name}
                          type="button"
                          onClick={() => setSelectedRole(ch.name)}
                          className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                            selectedRole === ch.name
                              ? 'border-[#ff5c00]/60 bg-[#ff5c00]/20 text-orange-100'
                              : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                          }`}
                        >
                          {ch.name} <span className="opacity-50">({ch.count})</span>
                        </button>
                      ))
                    ) : (
                      <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-2.5 text-xs text-white/60">
                        <span className="flex-1">No script loaded yet.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('script')}
                          className="rounded-lg bg-[#ff5c00]/20 px-2.5 py-1 text-[10px] font-bold text-orange-200 hover:bg-[#ff5c00]/35"
                        >
                          Import PDF / Sides
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomBlocks(null);
                            setScriptText(SAMPLE_SCRIPT);
                            setActiveBlockIdx(0);
                          }}
                          className="rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-white/20"
                        >
                          Load Sample
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Fade to Memory Modes */}
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/65">
                      Fade to Memory
                    </span>
                    <button
                      type="button"
                      onMouseDown={() => setPeeking(true)}
                      onMouseUp={() => setPeeking(false)}
                      onMouseLeave={() => setPeeking(false)}
                      onTouchStart={() => setPeeking(true)}
                      onTouchEnd={() => setPeeking(false)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-white/80 hover:bg-white/[0.12]"
                    >
                      <Icon name={peeking ? 'eye' : 'eyeOff'} className="h-3 w-3" />
                      Hold Peek
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {MEMORY_MODES.map((mm) => (
                      <button
                        key={mm.id}
                        type="button"
                        onClick={() => setMemoryMode(mm.id)}
                        className={`min-h-[38px] rounded-xl py-2 text-[11px] font-bold transition ${
                          memoryMode === mm.id
                            ? 'bg-white text-black'
                            : 'bg-white/[0.06] text-white/75 hover:text-white'
                        }`}
                      >
                        {mm.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Solo Scene Reader + ElevenLabs + Cue Mode */}
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/65">
                      AI / Voice Scene Reader
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-white/75">
                      <input type="checkbox" checked={readerEnabled} onChange={(e) => setReaderEnabled(e.target.checked)} className="accent-[#ff5c00]" />
                      On
                    </label>
                  </div>

                  {/* Engine switcher */}
                  <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1">
                    <button
                      type="button"
                      onClick={() => setTtsEngine('elevenlabs')}
                      className={`min-h-[38px] rounded-lg py-2 text-xs font-bold transition ${
                        ttsEngine === 'elevenlabs'
                          ? 'bg-[#ff5c00] text-white'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      ElevenLabs {studioConfig.hasElevenLabs ? '●' : '(off)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTtsEngine('browser')}
                      className={`min-h-[38px] rounded-lg py-2 text-xs font-bold transition ${
                        ttsEngine === 'browser'
                          ? 'bg-white text-black'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      Browser (Free)
                    </button>
                  </div>

                  {/* Per-character AI Co-Reader Checkbox + ElevenLabs Voice Picker */}
                  {!isMonologue && parsedScript.characters.filter((c) => c.name !== selectedRole).length > 0 && (
                    <div className="mt-2.5 space-y-1.5 rounded-xl border border-white/[0.06] bg-black/25 p-2">
                      <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-white/45">
                        2 · AI Reads These Characters
                      </p>
                      {parsedScript.characters
                        .filter((c) => c.name !== selectedRole)
                        .map((ch) => {
                          const enabled = aiReadCharacters[ch.name] !== false;
                          return (
                            <div key={ch.name} className="flex items-center gap-2 text-[10px]">
                              <label className="flex cursor-pointer items-center gap-1.5 w-20 shrink-0">
                                <input
                                  type="checkbox"
                                  checked={enabled}
                                  onChange={(e) =>
                                    setAiReadCharacters((prev) => ({ ...prev, [ch.name]: e.target.checked }))
                                  }
                                  className="accent-[#ff5c00]"
                                />
                                <span className={`truncate font-mono font-bold ${enabled ? 'text-sky-300' : 'text-white/35 line-through'}`}>
                                  {ch.name}
                                </span>
                              </label>
                              {ttsEngine === 'elevenlabs' && studioConfig.hasElevenLabs && elVoices.length > 0 ? (
                                <select
                                  disabled={!enabled}
                                  value={characterVoices[ch.name] || ''}
                                  onChange={(e) => setCharacterVoices((prev) => ({ ...prev, [ch.name]: e.target.value }))}
                                  className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/50 px-2 py-1 text-[10px] text-white disabled:opacity-35"
                                >
                                  <option value="">Auto voice</option>
                                  {elVoices.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.name}{v.accent ? ` (${v.accent})` : ''}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-[9px] text-white/40">{enabled ? 'Browser voice' : 'Muted'}</span>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}

                  {/* Partner Avatar Picker */}
                  <div className="mt-2.5 border-t border-white/[0.08] pt-2.5">
                    <div className="mb-1.5 flex items-center justify-between text-[10px]">
                      <span className="font-mono uppercase tracking-[0.12em] text-white/50">Partner Avatar</span>
                      <label className="flex cursor-pointer items-center gap-1 text-white/60">
                        <input type="checkbox" checked={showPartnerTile} onChange={(e) => setShowPartnerTile(e.target.checked)} className="accent-[#ff5c00]" />
                        Show
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {PRESET_AVATARS.map((av) => (
                        <button
                          key={av.id}
                          type="button"
                          onClick={() => {
                            setPartnerAvatarId(av.id);
                            setPartnerCustomPhoto('');
                          }}
                          className={`grid h-7 w-7 place-items-center rounded-full text-[9px] font-extrabold text-white transition ${
                            partnerAvatarId === av.id && !partnerCustomPhoto ? 'ring-2 ring-[#ff5c00]' : 'opacity-65 hover:opacity-100'
                          }`}
                          style={{ background: av.gradient }}
                          title={av.label}
                        >
                          {av.initials}
                        </button>
                      ))}
                      <label className="ml-auto cursor-pointer rounded-md border border-white/10 bg-white/[0.05] px-2 py-1 text-[10px] font-semibold text-white/75 hover:bg-white/[0.12]">
                        Photo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const rd = new FileReader();
                            rd.onload = () => setPartnerCustomPhoto(String(rd.result || ''));
                            rd.readAsDataURL(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <label className="mt-2.5 block text-[10px] text-white/55">
                    Reader Pace ({readerRate.toFixed(1)}×)
                    <input
                      type="range"
                      min="0.75"
                      max="1.35"
                      step="0.05"
                      value={readerRate}
                      onChange={(e) => setReaderRate(Number(e.target.value))}
                      className="mt-1 w-full accent-[#ff5c00]"
                    />
                  </label>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCueMode((v) => !v)}
                      className={`flex-1 rounded-xl border py-2 text-xs font-bold transition ${
                        cueMode
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                          : 'border-white/10 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                      }`}
                    >
                      {cueMode ? 'Stop Cue Mode' : 'Start Cue Mode'}
                    </button>
                    <button
                      type="button"
                      onClick={advanceCue}
                      className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-xs font-bold text-white hover:bg-white/[0.12]"
                    >
                      Next Cue →
                    </button>
                  </div>
                  <p className="mt-2 font-mono text-[10px] text-white/50">
                    Status: <span className="text-sky-200">{cueStatus}</span>
                  </p>
                </div>

                {/* Interactive Line List */}
                <div className="space-y-2">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                    Scene Lines ({dialogueBlocks.length})
                  </div>
                  {dialogueBlocks.map((b, idx) => {
                    const isMine = b.character === selectedRole;
                    const active = idx === activeBlockIdx;
                    const aiReads = shouldAiReadChar(b.character);
                    const emoId = detectedLineEmotions[b.id] || 'neutral';
                    const emo = getEmotionMeta(emoId);
                    return (
                      <div
                        key={b.id}
                        onClick={() => {
                          setActiveBlockIdx(idx);
                          if (!isMine && aiReads && readerEnabled) speakPartnerLine(b);
                        }}
                        className={`cursor-pointer rounded-xl border p-2.5 text-xs transition ${
                          active
                            ? 'border-[#ff5c00]/60 bg-[#ff5c00]/12'
                            : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
                          <span style={{ color: isMine ? '#ff8a4c' : aiReads ? '#7dd3fc' : '#64748b' }}>
                            {b.character} {isMine ? '· YOU' : aiReads ? '· AI READER' : '· MUTED'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLineEmotions((prev) => ({ ...prev, [b.id]: nextEmotionId(emoId) }));
                              }}
                              title="Tap to change delivery emotion"
                              className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider transition hover:brightness-125"
                              style={{ background: emo.bg, color: emo.color, border: `1px solid ${emo.color}55` }}
                            >
                              {emo.label}
                            </button>
                            {!isMine && aiReads && (
                              <span className="inline-flex items-center text-white/45">
                                <Icon name="volume" className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                        </div>
                        {b.parenthetical && (
                          <p className="mb-0.5 text-[10px] italic text-white/45">{b.parenthetical}</p>
                        )}
                        <p className="leading-relaxed text-white/90">
                          {isMine && !peeking ? transformForMemoryMode(b.text, memoryMode) : b.text}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB: SIDES (PDF + Cohere AI + Editable Line Cards!) */}
            {activeTab === 'script' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={actorName}
                    onChange={(e) => setActorName(e.target.value)}
                    placeholder="Your Name (Slate)"
                    className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#ff5c00]/60 focus:outline-none"
                  />
                  <input
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    placeholder="Project Title"
                    className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#ff5c00]/60 focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.03] px-3 py-3 text-xs font-semibold text-white/80 transition hover:border-[#ff5c00]/60 hover:bg-[#ff5c00]/[0.06]">
                  <Icon name="upload" className="h-4 w-4 text-[#ff5c00]" />
                  <span>{parsingScript ? 'Extracting with Cohere AI...' : 'Import PDF / .txt / .fountain / .fdx'}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.fountain,.fdx"
                    className="hidden"
                    disabled={parsingScript}
                    onChange={(e) => {
                      handleScriptUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex rounded-lg bg-black/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => setSidesMode('edit')}
                      className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition ${
                        sidesMode === 'edit' ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                      }`}
                    >
                      Edit Lines
                    </button>
                    <button
                      type="button"
                      onClick={() => setSidesMode('raw')}
                      className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition ${
                        sidesMode === 'raw' ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                      }`}
                    >
                      Raw Text
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={parsingScript || !scriptText.trim()}
                    onClick={() => handleParseWithCohere()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#ff5c00]/20 px-2.5 py-1 text-[10px] font-bold text-orange-200 transition hover:bg-[#ff5c00]/35 disabled:opacity-40"
                    title="Use Cohere AI to extract characters & dialogue cleanly"
                  >
                    <Icon name="sparkles" className="h-3 w-3" />
                    <span>{parsingScript ? 'Parsing...' : 'Parse w/ Cohere'}</span>
                  </button>
                </div>

                {sidesMode === 'edit' ? (
                  <ScriptBlockEditor
                    blocks={parsedScript.blocks}
                    characters={parsedScript.characters}
                    onChangeBlocks={(nextBlocks) => {
                      setCustomBlocks(nextBlocks);
                      setScriptText(blocksToScriptText(nextBlocks));
                    }}
                    onRenameCharacter={(oldName, newName) => {
                      const next = parsedScript.blocks.map((b) =>
                        b.type === 'dialogue' && b.character === oldName ? { ...b, character: newName } : b
                      );
                      setCustomBlocks(next);
                      setScriptText(blocksToScriptText(next));
                      if (selectedRole === oldName) setSelectedRole(newName);
                    }}
                    onClearAll={() => {
                      setCustomBlocks([]);
                      setScriptText('');
                      setSelectedRole('');
                      setActiveBlockIdx(0);
                    }}
                    onLoadSample={() => {
                      setCustomBlocks(null);
                      setScriptText(SAMPLE_SCRIPT);
                      setActiveBlockIdx(0);
                      showToast('Loaded sample scene');
                    }}
                  />
                ) : (
                  <textarea
                    value={scriptText}
                    onChange={(e) => {
                      setCustomBlocks(null);
                      setScriptText(e.target.value);
                    }}
                    rows={16}
                    placeholder="Paste your audition sides here, then click Parse w/ Cohere or switch to Edit Lines..."
                    className="w-full rounded-xl border border-white/10 bg-black/45 p-3 font-mono text-xs leading-relaxed text-white placeholder:text-white/30 focus:border-[#ff5c00]/60 focus:outline-none"
                  />
                )}

                <div className="flex items-center justify-between pt-1 text-[11px] text-white/50">
                  <span>{parsedScript.characters.length} characters · {dialogueBlocks.length} lines</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('rehearse')}
                    className="font-bold text-[#ff8a4c] hover:text-[#ff5c00]"
                  >
                    Open Rehearse →
                  </button>
                </div>
              </div>
            )}

            {/* TAB: BREAKDOWN & SKETCH / ANIME BOOK (SetSnitch-style!) */}
            {activeTab === 'book' && (
              <StoryboardBookTab
                blocks={parsedScript.blocks}
                scriptText={scriptText}
                projectTitle={projectTitle || 'Untitled Project'}
                scenes={bookScenes}
                setScenes={setBookScenes}
                styleMode={bookStyle}
                setStyleMode={setBookStyle}
                onLoadSample={() => {
                  setCustomBlocks(null);
                  setScriptText(SAMPLE_SCRIPT);
                  setBookScenes(null);
                  setActiveBlockIdx(0);
                  showToast('Loaded sample scene');
                }}
                showToast={showToast}
              />
            )}

            {/* TAB: BRIEF DECODER */}
            {activeTab === 'brief' && (
              <div className="space-y-3">
                <p className="text-xs text-white/55">
                  Paste any casting call or brief to auto-generate your framing, slate, wardrobe, and deadline checklist.
                </p>
                <textarea
                  value={briefText}
                  onChange={(e) => setBriefText(e.target.value)}
                  rows={8}
                  className="w-full rounded-xl border border-white/10 bg-black/45 p-3 text-xs leading-relaxed text-white focus:border-[#ff5c00]/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleDecodeBrief}
                  className="w-full rounded-xl bg-[#ff5c00] py-2 text-xs font-bold text-white transition hover:bg-[#ff6f1f]"
                >
                  Decode Brief & Update Checklist
                </button>

                <div className="space-y-2 pt-2">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                    Pre-Tape Checklist
                  </div>
                  {checklist.map((item) => (
                    <label
                      key={item.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-xs transition ${
                        item.done
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100 line-through opacity-80'
                          : 'border-white/[0.08] bg-white/[0.025] text-white/85 hover:bg-white/[0.05]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() =>
                          setChecklist((prev) =>
                            prev.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c))
                          )
                        }
                        className="mt-0.5 accent-emerald-400"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: TAKES */}
            {activeTab === 'takes' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[11px] text-white/50">
                  <span>Stored privately on this device</span>
                  <span>{takes.length} take{takes.length === 1 ? '' : 's'}</span>
                </div>
                {takes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
                    <div className="mx-auto mb-2 grid h-11 w-11 place-items-center rounded-xl bg-white/[0.06] text-white/45">
                      <Icon name="film" className="h-5 w-5" />
                    </div>
                    <p className="text-xs font-bold text-white">No takes recorded yet</p>
                    <p className="mt-1 text-[11px] text-white/45">
                      Hit <span className="font-semibold text-[#ff8a4c]">Record</span> (or press <kbd className="rounded bg-white/10 px-1">R</kbd>) to roll your first tape.
                    </p>
                  </div>
                ) : (
                  takes.map((take) => (
                    <div key={take.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                      <div className="relative cursor-pointer bg-black" onClick={() => setPreviewTake(take)}>
                        <video src={getTakeUrl(take)} className="h-32 w-full object-cover opacity-90" />
                        <div className="absolute inset-0 grid place-items-center bg-black/25 transition hover:bg-black/10">
                          <div className="grid h-10 w-10 place-items-center rounded-full bg-black/70 text-white ring-1 ring-white/25">
                            <Icon name="play" className="ml-0.5 h-4 w-4" />
                          </div>
                        </div>
                        <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          {formatDuration(take.duration)} · {take.aspectId} · {take.resLabel}
                        </span>
                      </div>
                      <div className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate font-mono text-[11px] font-bold text-white" title={take.name}>
                            {take.name}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleToggleStar(take)}
                            className={take.starred ? 'text-amber-400' : 'text-white/35 hover:text-amber-300'}
                            title="Star best take"
                          >
                            <Icon name={take.starred ? 'starFilled' : 'star'} className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="mt-0.5 text-[10px] text-white/45">{formatBytes(take.size)}</p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDownload(take.blob, take.name)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-white/20"
                          >
                            <Icon name="download" className="h-3 w-3" /> {take.aspectId}
                          </button>
                          {take.dualBlob && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDownload(
                                  take.dualBlob,
                                  take.name.replace(take.aspectId.replace(':', 'x'), (take.dualAspectId || 'alt').replace(':', 'x'))
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/30"
                            >
                              <Icon name="download" className="h-3 w-3" /> {take.dualAspectId}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPublishTake(take)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#ff5c00]/20 px-2.5 py-1 text-[10px] font-bold text-orange-200 hover:bg-[#ff5c00]/35"
                          >
                            <Icon name="send" className="h-3 w-3" /> Publish
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewTake(take);
                              if (!take.transcript) handleTranscribeTake(take);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
                          >
                            <Icon name="sparkles" className="h-3 w-3" /> {take.transcript ? 'Captions' : 'Transcribe'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTake(take)}
                            className="ml-auto rounded-lg p-1 text-white/40 hover:bg-red-500/15 hover:text-red-300"
                            title="Delete take"
                          >
                            <Icon name="trash" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* TAKE PLAYBACK & 100+ LANGUAGE TRANSCRIPT MODAL */}
      {previewTake && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md" onClick={() => setPreviewTake(null)}>
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#101216] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <div>
                <p className="font-mono text-xs font-bold text-white">{previewTake.name}</p>
                <p className="text-[11px] text-white/50">
                  {previewTake.resLabel} · {previewTake.width}×{previewTake.height} · {formatDuration(previewTake.duration)}
                </p>
              </div>
              <button type="button" onClick={() => setPreviewTake(null)} className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white">
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <div className="grid flex-1 gap-4 overflow-y-auto bg-black/80 p-4 md:grid-cols-[1.35fr_1fr]">
              <div className="space-y-3">
                <video ref={previewVideoRef} src={getTakeUrl(previewTake)} controls autoPlay className="max-h-[55vh] w-full rounded-xl bg-black" />
                {previewTake.dualBlob && (
                  <video src={getDualTakeUrl(previewTake)} controls className="max-h-[32vh] w-full rounded-xl bg-black" />
                )}
              </div>

              {/* 100+ Language Transcript & SRT Captions Panel */}
              <div className="flex flex-col rounded-2xl border border-white/10 bg-[#0d1016] p-3.5">
                <div className="flex items-center justify-between gap-2 pb-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300">
                    Transcript · 100+ Langs
                  </span>
                  {previewTake.transcript?.language && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-white/75">
                      {previewTake.transcript.language}
                    </span>
                  )}
                </div>

                <div className="flex gap-1.5 pb-2.5">
                  <select
                    value={transcribeLang}
                    onChange={(e) => setTranscribeLang(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/50 px-2 py-1.5 text-[11px] text-white"
                  >
                    {TRANSCRIBE_LANGUAGES.map((l) => (
                      <option key={l.code || 'auto'} value={l.code}>{l.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={transcribingId === previewTake.id}
                    onClick={() => handleTranscribeTake(previewTake)}
                    className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-black transition hover:bg-sky-400 disabled:opacity-50"
                  >
                    {transcribingId === previewTake.id ? 'Working...' : previewTake.transcript ? 'Re-run' : 'Transcribe'}
                  </button>
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {previewTake.transcript?.segments?.length ? (
                    previewTake.transcript.segments.map((seg, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          if (previewVideoRef.current) {
                            previewVideoRef.current.currentTime = seg.start;
                            previewVideoRef.current.play().catch(() => {});
                          }
                        }}
                        className="flex w-full items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-left transition hover:border-sky-400/40 hover:bg-sky-500/10"
                      >
                        <span className="shrink-0 font-mono text-[10px] font-bold text-sky-300">
                          {formatDuration(seg.start)}
                        </span>
                        <span className="leading-snug text-white/90">{seg.text}</span>
                      </button>
                    ))
                  ) : previewTake.transcript?.text ? (
                    <p className="leading-relaxed text-white/85">{previewTake.transcript.text}</p>
                  ) : (
                    <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[11px] text-white/45">
                      Powered by <strong>Groq Whisper Large v3 Turbo</strong> (Yorùbá, Hausa, Igbo, English, French, Spanish &amp; 95+ more). Click <strong>Transcribe</strong> to generate clickable captions &amp; <code>.SRT</code> export.
                    </div>
                  )}
                </div>

                {previewTake.transcript && (
                  <div className="mt-2.5 flex gap-1.5 border-t border-white/10 pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(previewTake.transcript.text || '');
                        showToast('Transcript copied!');
                      }}
                      className="flex-1 rounded-lg bg-white/10 py-1.5 text-[10px] font-bold text-white hover:bg-white/20"
                    >
                      Copy Text
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const srt = segmentsToSrt(previewTake.transcript.segments?.length ? previewTake.transcript.segments : [{ start: 0, end: previewTake.duration || 5, text: previewTake.transcript.text }]);
                        handleDownload(new Blob([srt], { type: 'text/plain;charset=utf-8' }), previewTake.name.replace(/\.[^.]+$/, '.srt'));
                        showToast('Downloaded .SRT captions');
                      }}
                      className="flex-1 rounded-lg bg-sky-500/20 py-1.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
                    >
                      Download .SRT
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
              <button
                type="button"
                onClick={() => handleDownload(previewTake.blob, previewTake.name)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#ff5c00] px-4 py-2 text-xs font-bold text-white hover:bg-[#ff6f1f]"
              >
                <Icon name="download" className="h-3.5 w-3.5" /> Download {previewTake.aspectId}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PUBLISH TO MUVIDB MODAL */}
      {publishTake && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={() => setPublishTake(null)}>
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#12151b] p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">Publish to MuviDB Profile</h3>
              <button type="button" onClick={() => setPublishTake(null)} className="text-white/50 hover:text-white">
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 font-mono text-[11px] text-white/50">{publishTake.name}</p>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {['audition', 'monologue'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPublishCategory(cat)}
                  className={`rounded-xl border py-2.5 text-xs font-bold capitalize transition ${
                    publishCategory === cat
                      ? 'border-[#ff5c00]/60 bg-[#ff5c00]/20 text-orange-100'
                      : 'border-white/10 bg-white/[0.04] text-white/65'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <label className="mt-4 flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-white/85">
              <span>Keep unlisted / private by default</span>
              <input type="checkbox" checked={publishPrivate} onChange={(e) => setPublishPrivate(e.target.checked)} className="accent-[#ff5c00]" />
            </label>

            <p className="mt-3 text-[11px] text-white/45">
              Local preview mode: download your take now or connect your MuviDB Pro account session in production to upload straight to Cloudflare R2.
            </p>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button type="button" onClick={() => setPublishTake(null)} className="rounded-xl border border-white/10 px-4 py-2 text-xs font-bold text-white/75 hover:text-white">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownload(publishTake.blob, publishTake.name);
                  setPublishTake(null);
                  showToast(`Exported ${publishCategory} (${publishPrivate ? 'private' : 'public'})`);
                }}
                className="rounded-xl bg-[#ff5c00] px-4 py-2 text-xs font-bold text-white hover:bg-[#ff6f1f]"
              >
                Export & Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty-state helper inside Rehearse when no script loaded */}
      {/* LIVE REMOTE HUMAN READER MODAL (WebRTC + Supabase Realtime) */}
      {showLiveModal && (
        <div className="fixed inset-0 z-[88] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={() => setShowLiveModal(false)}>
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#12151b] p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-white">Live Remote Human Reader</h3>
                <p className="text-[11px] text-white/50">Zero-cost peer-to-peer WebRTC room via Supabase Realtime.</p>
              </div>
              <button type="button" onClick={() => setShowLiveModal(false)} className="text-white/50 hover:text-white">
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            {!studioConfig.supabaseUrl || !studioConfig.supabaseAnonKey ? (
              <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                Supabase realtime keys were not detected in `/api/selftape-config`. Restart the dev server if `.env.local` changed.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2.5">
                  <div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/45">Room Code</div>
                    <div className="font-mono text-lg font-extrabold tracking-widest text-[#ff8a4c]">{liveRoomCode}</div>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${guestConnected ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-white/65'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${guestConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                    {liveRoomEnabled ? guestStatus : 'Not started'}
                  </span>
                </div>

                {liveRoomEnabled && (
                  <div className="rounded-xl border border-white/10 bg-black/50 p-2.5">
                    <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.12em] text-white/45">Share this link with your reader</div>
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={`${window.location.origin}/?room=${liveRoomCode}&guest=1`}
                        className="min-w-0 flex-1 rounded-lg bg-white/[0.06] px-2 py-1.5 font-mono text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/?room=${liveRoomCode}&guest=1`);
                          showToast('Invite link copied!');
                        }}
                        className="rounded-lg bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/25"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setLiveRoomEnabled((v) => !v);
                      showToast(liveRoomEnabled ? 'Closed reader room' : `Room ${liveRoomCode} live!`);
                    }}
                    className={`flex-1 rounded-xl py-2.5 text-xs font-bold text-white transition ${
                      liveRoomEnabled ? 'bg-red-600 hover:bg-red-500' : 'bg-[#ff5c00] hover:bg-[#ff6f1f]'
                    }`}
                  >
                    {liveRoomEnabled ? 'End Live Room' : 'Start Live Room'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveRoomCode(createRoomCode())}
                    className="rounded-xl border border-white/10 px-3 py-2.5 text-xs font-bold text-white/75 hover:text-white"
                  >
                    New Code
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[95] -translate-x-1/2 rounded-full border border-white/15 bg-[#12151b]/95 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur">
          {toast}
        </div>
      )}
    </div>
  );
}
