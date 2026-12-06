import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { AI_ASSISTANT_CLIENTS, MCP_ENDPOINT_URL } from '../../lib/mcpConfig';

function ChatGptGlyph({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5Z" />
    </svg>
  );
}

function ClaudeGlyph({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" className={className} aria-hidden="true">
      <line x1="12" y1="2.5" x2="12" y2="21.5" />
      <line x1="2.5" y1="12" x2="21.5" y2="12" />
      <line x1="5.2" y1="5.2" x2="18.8" y2="18.8" />
      <line x1="18.8" y1="5.2" x2="5.2" y2="18.8" />
      <line x1="8.2" y1="3.3" x2="15.8" y2="20.7" />
      <line x1="20.7" y1="8.2" x2="3.3" y2="15.8" />
    </svg>
  );
}

function AssistantBadges() {
  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      <span className="w-6 h-6 rounded-md bg-white text-neutral-900 border border-black/10 flex items-center justify-center shadow-xs">
        <ChatGptGlyph className="w-3.5 h-3.5" />
      </span>
      <span className="w-6 h-6 rounded-md bg-[#D97757] text-white flex items-center justify-center shadow-xs">
        <ClaudeGlyph className="w-3.5 h-3.5" />
      </span>
    </span>
  );
}

export function AiAssistantStrip({
  text = 'Search Nollywood & African cinema directly in your favorite AI assistant.',
  className = '',
  darkSurface = false,
  onExplore,
}) {
  const [modalOpen, setModalOpen] = useState(false);

  const handleOpen = () => {
    if (onExplore) onExplore();
    else setModalOpen(true);
  };

  return (
    <>
      <div
        className={`flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs transition-colors ${
          darkSurface
            ? 'bg-white/[0.04] border-white/10 text-white/80'
            : 'bg-surface/90 border-border text-text-secondary'
        } ${className}`}
      >
        <AssistantBadges />
        <p className="text-[11px] sm:text-xs leading-snug">
          <span>{text} </span>
          <button
            type="button"
            onClick={handleOpen}
            className="font-bold underline underline-offset-4 text-brand hover:text-brand/80 transition-colors cursor-pointer"
          >
            Explore options
          </button>
        </p>
      </div>

      {!onExplore && (
        <AiAssistantModal open={modalOpen} onClose={() => setModalOpen(false)} />
      )}
    </>
  );
}

export function AiAssistantModal({ open, onClose }) {
  const [copiedNotice, setCopiedNotice] = useState('');

  useEffect(() => {
    if (!open) {
      setCopiedNotice('');
      return undefined;
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleLaunchClient = async (client) => {
    if (client.directoryUrl) {
      window.open(client.directoryUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    try {
      await navigator.clipboard.writeText(MCP_ENDPOINT_URL);
      setCopiedNotice(client.id);
      toast.success(`MCP URL copied! Paste into ${client.name} (${client.settingsHint})`);
    } catch {
      setCopiedNotice(client.id);
    }

    window.open(client.settingsUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-[220] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-assistant-modal-title"
    >
      <div
        className="relative w-full max-w-md rounded-3xl border border-border bg-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top connected glyph banner */}
        <div className="relative flex items-center justify-center pt-8 pb-6 px-6 bg-gradient-to-b from-brand/12 via-brand/5 to-transparent border-b border-border/60">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI assistant options"
            className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-surface-2 transition-colors cursor-pointer"
          >
            <Icon icon="solar:close-circle-linear" width="22" />
          </button>

          <div className="relative flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white text-neutral-900 border border-black/10 shadow-lg flex items-center justify-center">
              <ChatGptGlyph className="w-6 h-6" />
            </div>

            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-brand to-amber-600 p-2.5 shadow-xl shadow-brand/25 flex items-center justify-center ring-4 ring-surface">
              <img
                src="/favicon.svg"
                alt="MuviDB"
                className="w-full h-full object-contain brightness-0 invert"
              />
            </div>

            <div className="w-12 h-12 rounded-2xl bg-[#D97757] text-white shadow-lg flex items-center justify-center">
              <ClaudeGlyph className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-7 space-y-5">
          <div className="space-y-2">
            <h2
              id="ai-assistant-modal-title"
              className="font-heading text-xl font-black text-text-primary tracking-tight"
            >
              Use MuviDB in your favorite AI assistant.
            </h2>
            <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
              Search Nollywood &amp; African films, verify cast credits, check cinema showtimes, and look up box office records — right from the AI assistant you already use.{' '}
              <Link
                to="/mcp"
                onClick={onClose}
                className="font-semibold underline underline-offset-4 text-text-primary hover:text-brand transition-colors"
              >
                Learn more
              </Link>
            </p>
          </div>

          <div className="divide-y divide-border rounded-2xl border border-border bg-bg/60 overflow-hidden">
            {AI_ASSISTANT_CLIENTS.map((client) => (
              <div
                key={client.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-text-primary">{client.name}</p>
                  <p className="text-[11px] text-text-muted truncate">
                    {copiedNotice === client.id
                      ? `URL copied · ${client.settingsHint}`
                      : client.directoryUrl
                        ? '1-click connect via directory'
                        : client.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleLaunchClient(client)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand/12 hover:bg-brand/20 border border-brand/25 px-3.5 py-2 text-xs font-bold text-brand transition-colors shrink-0 cursor-pointer"
                >
                  <span>Open</span>
                  <Icon icon="solar:arrow-right-up-linear" width="14" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-text-muted">
            <code className="truncate font-mono text-[10px] px-2.5 py-1 rounded-lg bg-surface-2 border border-border">
              {MCP_ENDPOINT_URL}
            </code>
            <Link
              to="/mcp"
              onClick={onClose}
              className="font-bold text-brand hover:underline shrink-0"
            >
              Setup Guide →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
