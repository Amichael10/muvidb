import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { MCP_ENDPOINT_URL } from '../lib/mcpConfig';
import { AiAssistantModal } from '../components/mcp/AiAssistantPrompt';

const MCP_URL = MCP_ENDPOINT_URL;

const MCP_TOOLS = [
  ['search_films', 'Search Nollywood and African films, series, shorts, and stage plays by title, year, or content type.'],
  ['get_film_details', 'Get verified synopsis, runtime, director, distributors, streaming links, and awards for any title.'],
  ['get_film_credits', 'Get verified cast and crew credits with billing order and character names — zero hallucinations.'],
  ['get_where_to_watch', 'Check where a film is streaming (Netflix, Prime Video, YouTube, Showmax) or in Nigerian cinemas.'],
  ['search_people', 'Search African cinema actors, directors, writers, producers, and crew by name or alias.'],
  ['get_person_filmography', 'Fetch a filmmaker or actor’s complete verified filmography grouped by department.'],
  ['get_awards_and_nominations', 'Query African film awards (AMVCA, AMAA, AFRIFF, BON, REFFA, TINFF) by ceremony or year.'],
  ['get_box_office_rankings', 'Get Nollywood box office rankings, all-time record holders, and yearly milestones.'],
];

export default function McpPage() {
  const { isAuthenticated, user } = useAuth();
  const [copiedKey, setCopiedKey] = useState(null);
  const [activeClient, setActiveClient] = useState('chatgpt');
  const [personalToken, setPersonalToken] = useState('');
  const [generatingToken, setGeneratingToken] = useState(false);
  const [assistantModalOpen, setAssistantModalOpen] = useState(false);

  useEffect(() => {
    document.title = 'MuviDB MCP Server | Connect ChatGPT, Claude & AI Agents';
  }, []);

  const copyText = async (text, key, label = 'Copied to clipboard!') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(label);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      toast.error('Unable to copy automatically — please select and copy.');
    }
  };

  const generateToken = async () => {
    setGeneratingToken(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionToken = sessionData?.session?.access_token;
      if (!sessionToken) {
        toast.error('Please sign in again to generate your MCP access token.');
        return;
      }
      const res = await fetch('/api/oauth/create-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        throw new Error(data.message || data.error || 'Could not generate MCP token');
      }
      setPersonalToken(data.token);
      toast.success('Personal MCP token generated!');
    } catch (err) {
      toast.error(err.message || 'Could not generate token');
    } finally {
      setGeneratingToken(false);
    }
  };

  const jsonConfig = `{
  "mcpServers": {
    "muvidb": {
      "url": "${MCP_URL}",
      "headers": {
        "Authorization": "Bearer ${personalToken || '<YOUR_MUVIDB_MCP_TOKEN>'}"
      }
    }
  }
}`;

  return (
    <main className="min-h-screen bg-bg pt-28 pb-24 px-4">
      <div className="max-w-5xl mx-auto space-y-10">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-brand/25 bg-gradient-to-br from-brand/10 via-surface to-surface p-7 sm:p-10 shadow-xl">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand/15 border border-brand/30 text-brand text-[11px] font-black uppercase tracking-wider">
              <Icon icon="solar:cpu-bolt-bold" width="14" />
              <span>Model Context Protocol (MCP)</span>
            </div>
            <h1 className="font-heading text-3xl sm:text-5xl font-black text-text-primary tracking-tight leading-tight">
              Connect MuviDB to <span className="text-brand">ChatGPT, Claude &amp; AI Agents</span>
            </h1>
            <p className="text-sm sm:text-base text-text-muted leading-relaxed">
              Give your AI assistant live access to Nollywood &amp; African cinema filmographies, verified credits, cinema showtimes, streaming availability, awards, and box office rankings — powered directly by MuviDB’s remote OAuth 2.1 MCP server.
            </p>

            {/* Server URL + Copy */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1 flex items-center justify-between gap-3 rounded-xl border border-border bg-bg px-4 py-3">
                <div className="min-w-0">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-text-muted">Remote MCP Endpoint</span>
                  <code className="block text-xs sm:text-sm font-mono font-bold text-text-primary truncate">{MCP_URL}</code>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(MCP_URL, 'mcp-url', 'MCP server URL copied!')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-black text-white hover:brightness-110 transition shrink-0 cursor-pointer"
                >
                  <Icon icon={copiedKey === 'mcp-url' ? 'solar:check-circle-bold' : 'solar:copy-linear'} width="15" />
                  <span>{copiedKey === 'mcp-url' ? 'Copied' : 'Copy URL'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setAssistantModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-3 text-xs font-black text-white hover:brightness-110 transition shrink-0 cursor-pointer"
              >
                <Icon icon="solar:magic-stick-3-bold" width="15" />
                <span>Open in AI Assistant</span>
              </button>
              <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-4 py-3 text-xs font-semibold text-text-secondary shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>OAuth 2.1 Protected · Free Account</span>
              </div>
            </div>
          </div>
        </section>

        <AiAssistantModal open={assistantModalOpen} onClose={() => setAssistantModalOpen(false)} />

        {/* Auth Gate / Token Section */}
        <section className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
          {isAuthenticated ? (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 mb-1">
                  <Icon icon="solar:shield-check-bold" width="16" />
                  <span>Signed in as {user?.email}</span>
                </div>
                <h2 className="text-lg font-black text-text-primary">Authorize or Generate Personal Token</h2>
                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                  ChatGPT and Claude web authenticate automatically via OAuth 2.1 when you add the server URL above. For desktop/CLI clients (Claude Desktop, Cursor, Windsurf, Antigravity), generate a personal Bearer token below.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {personalToken ? (
                  <button
                    type="button"
                    onClick={() => copyText(personalToken, 'mcp-token', 'MCP access token copied!')}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-xs font-black text-emerald-400 hover:bg-emerald-500/20 transition cursor-pointer"
                  >
                    <Icon icon={copiedKey === 'mcp-token' ? 'solar:check-circle-bold' : 'solar:copy-linear'} width="16" />
                    <span>{copiedKey === 'mcp-token' ? 'Token Copied!' : 'Copy Personal Token'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={generateToken}
                    disabled={generatingToken}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-xs font-black text-white hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
                  >
                    <Icon icon={generatingToken ? 'solar:spinner-linear' : 'solar:key-bold'} width="16" className={generatingToken ? 'animate-spin' : ''} />
                    <span>{generatingToken ? 'Generating…' : 'Generate Personal Token'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <Icon icon="solar:lock-keyhole-bold" width="15" />
                  <span>OAuth Authentication Required</span>
                </div>
                <h2 className="text-lg font-black text-text-primary">Sign in to connect your AI assistant</h2>
                <p className="text-xs text-text-muted leading-relaxed max-w-2xl">
                  The MuviDB MCP Server is OAuth-protected to keep query rates fair and free for verified members. Sign in or create a free MuviDB account to authorize ChatGPT/Claude OAuth or generate a personal Bearer token.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  to="/login?redirect=/mcp"
                  className="inline-flex items-center justify-center rounded-xl bg-brand px-5 py-3 text-xs font-black text-white hover:brightness-110 transition"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  className="inline-flex items-center justify-center rounded-xl border border-border bg-surface-2 px-5 py-3 text-xs font-black text-text-primary hover:border-brand/50 transition"
                >
                  Create Free Account
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* How to Use */}
        <section className="rounded-3xl border border-border bg-surface p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <h2 className="text-xl font-black text-text-primary">How to Use MuviDB MCP</h2>
              <p className="text-xs text-text-muted mt-1">Select your AI client to copy the setup configuration.</p>
            </div>
            <div className="inline-flex rounded-xl bg-bg p-1 border border-border">
              <button
                type="button"
                onClick={() => setActiveClient('chatgpt')}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeClient === 'chatgpt' ? 'bg-brand text-white' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                ChatGPT / Claude Web (OAuth)
              </button>
              <button
                type="button"
                onClick={() => setActiveClient('ide')}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeClient === 'ide' ? 'bg-brand text-white' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Claude Desktop / Cursor / Windsurf
              </button>
            </div>
          </div>

          {activeClient === 'chatgpt' ? (
            <ol className="space-y-4 text-xs leading-relaxed">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-brand/15 text-brand font-black flex items-center justify-center shrink-0">1</span>
                <div>
                  <p className="font-bold text-text-primary">Open Connectors / Custom MCP Settings</p>
                  <p className="text-text-muted mt-0.5">In ChatGPT (<strong>Settings → Apps &amp; Connectors</strong>) or Claude Web (<strong>Settings → Connectors</strong>), choose <strong>Add custom MCP</strong>.</p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-brand/15 text-brand font-black flex items-center justify-center shrink-0">2</span>
                <div className="flex-1">
                  <p className="font-bold text-text-primary">Paste the Remote Server URL</p>
                  <div className="mt-2 flex items-center gap-2 max-w-md">
                    <code className="flex-1 rounded-xl border border-border bg-bg px-3.5 py-2 font-mono text-text-primary">{MCP_URL}</code>
                    <button
                      type="button"
                      onClick={() => copyText(MCP_URL, 'guide-url', 'Server URL copied!')}
                      className="rounded-xl border border-border bg-surface-2 px-3 py-2 font-bold text-text-primary hover:border-brand transition cursor-pointer"
                    >
                      {copiedKey === 'guide-url' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-brand/15 text-brand font-black flex items-center justify-center shrink-0">3</span>
                <div>
                  <p className="font-bold text-text-primary">Sign in via OAuth 2.1</p>
                  <p className="text-text-muted mt-0.5">Select <strong>OAuth</strong> authentication. You’ll be redirected to MuviDB to approve access with your account in one click.</p>
                </div>
              </li>
            </ol>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-text-muted">
                Add this block to your <code className="text-text-primary">claude_desktop_config.json</code>, Cursor <code className="text-text-primary">mcp.json</code>, or Windsurf MCP settings:
              </p>
              <div className="relative">
                <pre className="rounded-2xl border border-border bg-bg p-4 text-xs font-mono text-text-primary overflow-x-auto">
                  {jsonConfig}
                </pre>
                <button
                  type="button"
                  onClick={() => copyText(jsonConfig, 'json-cfg', 'MCP config JSON copied!')}
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[11px] font-bold text-text-primary hover:border-brand transition cursor-pointer"
                >
                  <Icon icon={copiedKey === 'json-cfg' ? 'solar:check-circle-bold' : 'solar:copy-linear'} width="14" />
                  <span>{copiedKey === 'json-cfg' ? 'Copied' : 'Copy Config'}</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Available Tools */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-black text-text-primary">Available MCP Tools ({MCP_TOOLS.length})</h2>
            <p className="text-xs text-text-muted mt-0.5">Live tools exposed by <code className="text-text-primary">muvidb-mcp</code>.</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface divide-y divide-border">
            {MCP_TOOLS.map(([tool, desc]) => (
              <div key={tool} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <code className="font-mono font-bold text-brand shrink-0">{tool}</code>
                <span className="text-text-secondary sm:text-right">{desc}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
