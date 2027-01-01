import React from 'react';
import { Icon } from './Icons.jsx';

export default function ScriptBlockEditor({
  blocks,
  characters,
  onChangeBlocks,
  onRenameCharacter,
  onClearAll,
  onLoadSample,
}) {
  const charNames = characters.map((c) => c.name);

  const updateBlock = (idx, patch) => {
    const next = blocks.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    onChangeBlocks(next);
  };

  const removeBlock = (idx) => {
    onChangeBlocks(blocks.filter((_, i) => i !== idx));
  };

  const addBlock = (type = 'dialogue') => {
    const defaultChar = charNames[0] || 'CHARACTER';
    onChangeBlocks([
      ...blocks,
      {
        id: `ed-${Date.now()}`,
        type,
        character: type === 'dialogue' ? defaultChar : null,
        parenthetical: null,
        text: type === 'heading' ? 'INT. LOCATION - DAY' : '',
      },
    ]);
  };

  return (
    <div className="space-y-3">
      {/* Editable Character Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
          Characters ({charNames.length})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onLoadSample}
            className="text-[10px] font-bold text-sky-300 hover:text-sky-200"
          >
            Load Sample
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="text-[10px] font-bold text-red-300/80 hover:text-red-200"
          >
            Clear All
          </button>
        </div>
      </div>

      {charNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {charNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                const renamed = window.prompt(`Rename character "${name}" to:`, name);
                if (renamed && renamed.trim() && renamed.trim().toUpperCase() !== name) {
                  onRenameCharacter(name, renamed.trim().toUpperCase());
                }
              }}
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] font-bold text-white/85 hover:border-[#ff5c00]/50"
              title="Click to rename this character across every line"
            >
              <span>{name}</span>
              <span className="text-white/35">✎</span>
            </button>
          ))}
        </div>
      )}

      {/* Editable Lines */}
      <div className="space-y-2">
        {blocks.map((b, idx) => (
          <div
            key={b.id || idx}
            className="rounded-xl border border-white/[0.08] bg-black/35 p-2.5"
          >
            <div className="mb-1.5 flex items-center gap-1.5">
              <select
                value={b.type}
                onChange={(e) => {
                  const t = e.target.value;
                  updateBlock(idx, {
                    type: t,
                    character: t === 'dialogue' ? b.character || charNames[0] || 'CHARACTER' : null,
                  });
                }}
                className="rounded-md border border-white/10 bg-[#12151b] px-1.5 py-0.5 text-[10px] font-bold text-white/80"
              >
                <option value="dialogue">Dialogue</option>
                <option value="action">Action</option>
                <option value="heading">Scene</option>
              </select>

              {b.type === 'dialogue' && (
                <input
                  value={b.character || ''}
                  onChange={(e) => updateBlock(idx, { character: e.target.value.toUpperCase() })}
                  placeholder="CHARACTER"
                  className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#12151b] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#ff8a4c] focus:border-[#ff5c00]/60 focus:outline-none"
                />
              )}

              <button
                type="button"
                onClick={() => removeBlock(idx)}
                className="ml-auto rounded p-0.5 text-white/35 hover:bg-red-500/15 hover:text-red-300"
                title="Delete line"
              >
                <Icon name="trash" className="h-3.5 w-3.5" />
              </button>
            </div>

            {b.type === 'dialogue' && (
              <input
                value={b.parenthetical || ''}
                onChange={(e) => updateBlock(idx, { parenthetical: e.target.value || null })}
                placeholder="(optional direction, e.g. softly)"
                className="mb-1.5 w-full rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1 text-[10px] italic text-white/60 placeholder:text-white/25 focus:border-white/20 focus:outline-none"
              />
            )}

            <textarea
              value={b.text}
              onChange={(e) => updateBlock(idx, { text: e.target.value })}
              rows={b.type === 'heading' ? 1 : 2}
              className="w-full resize-y rounded-lg border border-white/[0.06] bg-black/40 px-2 py-1.5 text-xs leading-relaxed text-white focus:border-[#ff5c00]/60 focus:outline-none"
            />
          </div>
        ))}
      </div>

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => addBlock('dialogue')}
          className="flex-1 rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-[11px] font-bold text-white hover:bg-white/[0.1]"
        >
          + Dialogue Line
        </button>
        <button
          type="button"
          onClick={() => addBlock('action')}
          className="flex-1 rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-[11px] font-bold text-white/75 hover:bg-white/[0.1]"
        >
          + Action / Beat
        </button>
      </div>
    </div>
  );
}
