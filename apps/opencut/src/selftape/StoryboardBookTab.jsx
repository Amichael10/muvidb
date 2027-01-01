import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icons.jsx';
import {
  buildScriptBreakdownLocal,
  EMOTIONS,
  getEmotionMeta,
  nextEmotionId,
} from './emotionDetector.js';
import StoryboardPanelSvg from './StoryboardPanelSvg.jsx';

const BOOK_STYLES = [
  { id: 'anime', label: 'Anime / Manga' },
  { id: 'sketch', label: 'Pencil Sketch' },
  { id: 'comic', label: 'Graphic Novel' },
  { id: 'lookbook', label: 'Lookbook' },
];

const TRADE_BADGES = [
  { key: 'cast', label: 'Cast', cls: 'border-rose-400/40 bg-rose-500/15 text-rose-200' },
  { key: 'props', label: 'Props', cls: 'border-amber-400/40 bg-amber-500/15 text-amber-200' },
  { key: 'wardrobe', label: 'Wardrobe', cls: 'border-sky-400/40 bg-sky-500/15 text-sky-200' },
  { key: 'vehicles', label: 'Vehicles', cls: 'border-purple-400/40 bg-purple-500/15 text-purple-200' },
  { key: 'sfx', label: 'SFX / Mood', cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' },
  { key: 'locations', label: 'Set', cls: 'border-orange-400/40 bg-orange-500/15 text-orange-200' },
];

export default function StoryboardBookTab({
  blocks = [],
  scriptText = '',
  projectTitle = 'Untitled Project',
  scenes,
  setScenes,
  styleMode = 'anime',
  setStyleMode,
  onLoadSample,
  showToast,
}) {
  const [runningBreakdown, setRunningBreakdown] = useState(false);
  const [sketchingId, setSketchingId] = useState('');
  const [batchProgress, setBatchProgress] = useState(null); // { done, total }
  const [aiNotice, setAiNotice] = useState('');
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [engineLabel, setEngineLabel] = useState('');

  // Auto-seed deterministic local breakdown so user sees a working Book IMMEDIATELY
  const effectiveScenes = useMemo(() => {
    if (Array.isArray(scenes) && scenes.length > 0) return scenes;
    if (!blocks.length) return [];
    return buildScriptBreakdownLocal(blocks);
  }, [scenes, blocks]);

  const activeScene = effectiveScenes[Math.min(activeSceneIdx, Math.max(0, effectiveScenes.length - 1))] || null;

  const runAiBreakdown = async () => {
    if (!scriptText.trim()) {
      showToast?.('Load or paste a script first');
      return;
    }
    setRunningBreakdown(true);
    try {
      const res = await fetch('/api/selftape-breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: scriptText }),
      });
      const data = await res.json();
      if (Array.isArray(data.scenes) && data.scenes.length > 0) {
        setScenes(data.scenes);
        setActiveSceneIdx(0);
        setEngineLabel('Cohere AI');
        showToast?.(`Broke down ${data.scenes.length} scene${data.scenes.length !== 1 ? 's' : ''} with Cohere AI`);
      } else {
        const local = buildScriptBreakdownLocal(blocks);
        setScenes(local);
        setActiveSceneIdx(0);
        setEngineLabel('Instant Local');
        showToast?.('Breakdown ready (local instant parser)');
      }
    } catch {
      const local = buildScriptBreakdownLocal(blocks);
      setScenes(local);
      setEngineLabel('Instant Local');
      showToast?.('Breakdown ready (local instant parser)');
    } finally {
      setRunningBreakdown(false);
    }
  };

  const renderAiPanel = async (sceneId, shot) => {
    setSketchingId(shot.id);
    setAiNotice('');
    try {
      const res = await fetch('/api/selftape-sketch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visualPrompt: shot.visualPrompt || shot.action, styleMode }),
      });
      const data = await res.json();
      if (data.imageUrl) {
        const base = effectiveScenes.map((sc) =>
          sc.id !== sceneId
            ? sc
            : {
                ...sc,
                shots: sc.shots.map((sh) => (sh.id === shot.id ? { ...sh, imageUrl: data.imageUrl } : sh)),
              }
        );
        setScenes(base);
        showToast?.(`AI panel painted (${data.engine})`);
        return { ok: true };
      }
      const msg = data.message || 'Showing instant illustrated panel.';
      setAiNotice(msg);
      showToast?.(msg);
      return { ok: false, message: msg };
    } catch {
      const msg = 'Could not reach AI painter — showing instant illustrated panel.';
      setAiNotice(msg);
      showToast?.(msg);
      return { ok: false, message: msg };
    } finally {
      setSketchingId('');
    }
  };

  // One-tap: paint every shot in the active scene in the selected style!
  const generateAllPanels = async () => {
    if (!activeScene?.shots?.length || batchProgress) return;
    setAiNotice('');
    let working = effectiveScenes;
    const total = activeScene.shots.length;
    for (let i = 0; i < total; i++) {
      const shot = activeScene.shots[i];
      setBatchProgress({ done: i, total });
      try {
        const res = await fetch('/api/selftape-sketch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visualPrompt: shot.visualPrompt || shot.action, styleMode }),
        });
        const data = await res.json();
        if (data.imageUrl) {
          working = working.map((sc) =>
            sc.id !== activeScene.id
              ? sc
              : {
                  ...sc,
                  shots: sc.shots.map((sh) => (sh.id === shot.id ? { ...sh, imageUrl: data.imageUrl } : sh)),
                }
          );
          setScenes(working);
        } else {
          // Stop batch early if key credits/quota are depleted
          const msg = data.message || 'AI image credits unavailable right now.';
          setAiNotice(msg);
          showToast?.(msg);
          setBatchProgress(null);
          return;
        }
      } catch {
        setAiNotice('AI painter unreachable right now.');
        setBatchProgress(null);
        return;
      }
    }
    setBatchProgress(null);
    showToast?.(`Painted all ${total} panels in ${BOOK_STYLES.find((s) => s.id === styleMode)?.label}!`);
  };

  const cycleShotEmotion = (sceneId, shotId) => {
    const next = effectiveScenes.map((sc) =>
      sc.id !== sceneId
        ? sc
        : {
            ...sc,
            shots: sc.shots.map((sh) =>
              sh.id === shotId ? { ...sh, emotion: nextEmotionId(sh.emotion) } : sh
            ),
          }
    );
    setScenes(next);
  };

  const addElementTag = (sceneId, key) => {
    const label = TRADE_BADGES.find((b) => b.key === key)?.label || key;
    const val = window.prompt(`Add ${label} item:`);
    if (!val || !val.trim()) return;
    const next = effectiveScenes.map((sc) =>
      sc.id !== sceneId
        ? sc
        : {
            ...sc,
            elements: {
              ...sc.elements,
              [key]: Array.from(new Set([...(sc.elements?.[key] || []), val.trim()])),
            },
          }
    );
    setScenes(next);
  };

  const removeElementTag = (sceneId, key, val) => {
    const next = effectiveScenes.map((sc) =>
      sc.id !== sceneId
        ? sc
        : {
            ...sc,
            elements: {
              ...sc.elements,
              [key]: (sc.elements?.[key] || []).filter((x) => x !== val),
            },
          }
    );
    setScenes(next);
  };

  if (!effectiveScenes.length) {
    return (
      <div className="space-y-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-4 text-center">
        <p className="text-xs font-bold text-white">Turn any script into a Breakdown &amp; Sketch Book</p>
        <p className="text-[11px] leading-relaxed text-white/55">
          Like SetSnitch — extract cast, props, wardrobe, locations &amp; shot lists, then view every beat as an **Anime**, **Pencil Sketch**, **Graphic Novel**, or **Color Lookbook**.
        </p>
        <button
          type="button"
          onClick={onLoadSample}
          className="rounded-xl bg-[#ff5c00] px-4 py-2 text-xs font-bold text-white hover:bg-[#ff7020]"
        >
          Load Sample Script
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Top Action Bar (thumb-friendly mobile sizes!) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={runningBreakdown}
          onClick={runAiBreakdown}
          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ff5c00] px-3.5 py-2.5 text-xs font-bold text-white shadow-[0_0_20px_rgba(255,92,0,0.3)] transition hover:bg-[#ff7020] disabled:opacity-70"
        >
          {runningBreakdown ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white" />
          ) : (
            <Icon name="sparkles" className="h-4 w-4" />
          )}
          <span>{runningBreakdown ? 'Analyzing...' : 'AI Breakdown'}</span>
        </button>
        <button
          type="button"
          onClick={() => setBookModalOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/[0.14]"
        >
          <Icon name="eye" className="h-4 w-4" />
          <span>Open Book</span>
        </button>
      </div>

      {/* Style Switcher */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white/65">
            Book Style
          </span>
          {engineLabel && (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              {engineLabel}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {BOOK_STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStyleMode(st.id)}
              className={`min-h-[40px] rounded-xl py-2 text-xs font-bold transition ${
                styleMode === st.id
                  ? 'bg-white text-black shadow-sm'
                  : 'bg-white/[0.06] text-white/75 hover:text-white'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* One-tap Generate All Panels in Selected Style */}
        <button
          type="button"
          disabled={Boolean(batchProgress) || !activeScene?.shots?.length}
          onClick={generateAllPanels}
          className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#ff5c00]/45 bg-[#ff5c00]/18 px-3 py-2 text-xs font-bold text-orange-100 transition hover:bg-[#ff5c00]/30 disabled:opacity-60"
        >
          {batchProgress ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <span>Painting panel {batchProgress.done + 1} / {batchProgress.total}...</span>
            </>
          ) : (
            <>
              <Icon name="sparkles" className="h-4 w-4 text-[#ff8a4c]" />
              <span>Paint All Panels as {BOOK_STYLES.find((s) => s.id === styleMode)?.label}</span>
            </>
          )}
        </button>

        {aiNotice && (
          <p className="mt-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-xs leading-relaxed text-amber-100">
            {aiNotice}
          </p>
        )}
      </div>

      {/* Scene Picker */}
      {effectiveScenes.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {effectiveScenes.map((sc, i) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setActiveSceneIdx(i)}
              className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition ${
                i === activeSceneIdx
                  ? 'border-[#ff5c00]/60 bg-[#ff5c00]/20 text-orange-100'
                  : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white'
              }`}
            >
              SC {sc.number}
            </button>
          ))}
        </div>
      )}

      {/* Shimmer loading state while Cohere breaks down the script */}
      {runningBreakdown && (
        <div className="st-pop space-y-2.5 rounded-2xl border border-[#ff5c00]/30 bg-white/[0.03] p-3">
          <div className="h-3 w-1/2 rounded-full st-shimmer" />
          <div className="h-2.5 w-full rounded-full st-shimmer" />
          <div className="flex gap-1.5 pt-1">
            <div className="h-5 w-14 rounded-md st-shimmer" />
            <div className="h-5 w-16 rounded-md st-shimmer" />
            <div className="h-5 w-12 rounded-md st-shimmer" />
          </div>
          <div className="aspect-[16/9] w-full rounded-xl st-shimmer" />
        </div>
      )}

      {/* Active Scene Breakdown Card (Trade Colors!) */}
      {activeScene && !runningBreakdown && (
        <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-black/35 p-3">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#ff8a4c]">
              Scene {activeScene.number} · {activeScene.intExt} · {activeScene.timeOfDay}
            </p>
            <h3 className="mt-0.5 text-xs font-extrabold text-white">{activeScene.heading}</h3>
            {activeScene.summary && (
              <p className="mt-1 text-[11px] leading-relaxed text-white/60">{activeScene.summary}</p>
            )}
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
            {TRADE_BADGES.map(({ key, label, cls }) => {
              const items = activeScene.elements?.[key] || [];
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-white/45">
                      {label} ({items.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => addElementTag(activeScene.id, key)}
                      className="text-[10px] font-bold text-white/45 hover:text-[#ff8a4c]"
                    >
                      + Add
                    </button>
                  </div>
                  {items.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {items.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => removeElementTag(activeScene.id, key, item)}
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition hover:opacity-75 ${cls}`}
                          title="Click to remove"
                        >
                          {item} ×
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Shot List / Storyboard Panels Preview */}
      {activeScene && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
              Panels ({activeScene.shots?.length || 0})
            </span>
            <span className="text-[10px] text-white/40">Tap emotion badge to cycle</span>
          </div>

          {(activeScene.shots || []).map((shot) => {
            const emo = getEmotionMeta(shot.emotion);
            return (
              <div
                key={shot.id}
                className="space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-2.5"
              >
                <StoryboardPanelSvg
                  shot={shot}
                  styleMode={styleMode}
                  sceneMeta={activeScene}
                />
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-white/60">
                      {shot.cameraMove}
                    </span>
                    <button
                      type="button"
                      onClick={() => cycleShotEmotion(activeScene.id, shot.id)}
                      className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider transition hover:brightness-125"
                      style={{ background: emo.bg, color: emo.color, border: `1px solid ${emo.color}55` }}
                      title="Click to change emotion mood"
                    >
                      {emo.label}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={sketchingId === shot.id}
                    onClick={() => renderAiPanel(activeScene.id, shot)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 text-[9px] font-bold text-white/80 hover:bg-white/[0.12] disabled:opacity-60"
                  >
                    {sketchingId === shot.id ? (
                      <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-white/30 border-t-[#ff8a4c]" />
                    ) : (
                      <Icon name="sparkles" className="h-2.5 w-2.5 text-[#ff8a4c]" />
                    )}
                    <span>{sketchingId === shot.id ? 'Painting...' : 'AI Paint'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* FULL-SCREEN PRINTABLE ANIME / STORYBOARD BOOK MODAL (portaled to body so aside backdrop-filter never clips it) */}
      {bookModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col bg-[#07080a]/96 backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d0f14] px-5 py-3">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff5c00]">
                MuviDB Studio · Script Book ({BOOK_STYLES.find((s) => s.id === styleMode)?.label})
              </p>
              <h2 className="text-base font-black text-white">{projectTitle}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5">
                {BOOK_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStyleMode(st.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      styleMode === st.id ? 'bg-[#ff5c00] text-white' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold text-black hover:bg-white/90"
              >
                Print / PDF Book
              </button>
              <button
                type="button"
                onClick={() => setBookModalOpen(false)}
                className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/[0.12]"
              >
                Close
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-5xl space-y-10">
              {effectiveScenes.map((sc) => (
                <section
                  key={sc.id}
                  className={`rounded-2xl p-6 shadow-2xl ${
                    styleMode === 'sketch'
                      ? 'bg-[#f5f2ea] text-[#222]'
                      : styleMode === 'anime'
                        ? 'bg-[#f8fafc] text-[#0f172a]'
                        : 'border border-white/10 bg-[#10121a] text-white'
                  }`}
                >
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-current/15 pb-3">
                    <div>
                      <p className="font-mono text-[10px] font-black uppercase tracking-[0.2em] opacity-60">
                        Scene {sc.number} · {sc.intExt} · {sc.timeOfDay}
                      </p>
                      <h3 className="text-xl font-black tracking-tight">{sc.heading}</h3>
                      {sc.summary && <p className="mt-1 text-xs opacity-75">{sc.summary}</p>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(sc.elements?.cast || []).map((c) => (
                        <span key={c} className="rounded-full bg-[#ff5c00]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#ff5c00]">
                          {c}
                        </span>
                      ))}
                      {(sc.elements?.props || []).slice(0, 4).map((p) => (
                        <span key={p} className="rounded-full border border-current/20 px-2 py-0.5 text-[10px] font-semibold opacity-75">
                          Prop: {p}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {(sc.shots || []).map((shot) => (
                      <div key={shot.id} className="space-y-2">
                        <StoryboardPanelSvg shot={shot} styleMode={styleMode} sceneMeta={sc} />
                        <div className="flex items-center justify-between text-[11px] opacity-80">
                          <span className="font-mono font-bold">
                            {shot.shotNumber} · {shot.shotType} ({shot.lens}) · {shot.cameraMove}
                          </span>
                          <span className="font-bold uppercase tracking-wider text-[10px]">
                            {EMOTIONS.find((e) => e.id === shot.emotion)?.label || 'Grounded'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
