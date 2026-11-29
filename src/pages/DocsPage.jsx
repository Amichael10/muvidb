import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';

const DOC_SECTIONS = [
  {
    group: 'Getting Started',
    items: [
      { id: 'overview', title: 'Introduction', icon: 'solar:book-2-linear' },
      { id: 'quickstart', title: 'Quickstart', icon: 'solar:bolt-linear' },
    ],
  },
  {
    group: 'Platform & Talents',
    items: [
      { id: 'people-vs-talents', title: 'People vs. Talents', icon: 'solar:users-group-rounded-linear' },
      { id: 'casting-calls', title: 'Casting Calls & Auditions', icon: 'solar:case-minimalistic-linear' },
      { id: 'equipment', title: 'Equipment & Studios', icon: 'solar:camera-linear' },
    ],
  },
  {
    group: 'REST API',
    items: [
      { id: 'api-auth', title: 'Authentication', icon: 'solar:key-linear' },
      { id: 'api-films', title: 'Films & Credits', icon: 'solar:clapperboard-linear' },
      { id: 'api-marketplace', title: 'Marketplace & Talents API', icon: 'solar:code-square-linear' },
    ],
  },
  {
    group: 'MCP Server',
    items: [
      { id: 'mcp-setup', title: 'MCP Setup', icon: 'solar:cpu-bolt-linear' },
      { id: 'mcp-tools', title: 'Available MCP Tools', icon: 'solar:widget-2-linear' },
    ],
  },
];

function CodeBlock({ tabs }) {
  const keys = Object.keys(tabs);
  const [active, setActive] = useState(keys[0]);

  const copy = () => {
    navigator.clipboard.writeText(tabs[active]);
    toast.success('Copied to clipboard');
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-hairline bg-surface-2 px-4 py-2">
        <div className="flex items-center gap-1.5">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setActive(k)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                active === k
                  ? 'bg-brand text-black font-bold'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-text-muted hover:text-text-primary"
        >
          <Icon icon="solar:copy-linear" width="13" />
          <span>Copy</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-text-primary font-mono">
        <code>{tabs[active]}</code>
      </pre>
    </div>
  );
}

export default function DocsPage() {
  const [activeId, setActiveId] = useState('overview');
  const [search, setSearch] = useState('');

  const filteredGroups = DOC_SECTIONS.map((g) => ({
    ...g,
    items: g.items.filter((it) => it.title.toLowerCase().includes(search.trim().toLowerCase())),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-10 pb-24">
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          {/* Mintlify-style Left Navigation */}
          <aside className="lg:col-span-3 lg:sticky lg:top-24 space-y-5 border-b lg:border-b-0 lg:border-r border-hairline pb-6 lg:pb-0 lg:pr-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-brand">MuviDB Docs</span>
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-text-muted">v1.0</span>
            </div>

            <div className="relative">
              <Icon icon="solar:magnifer-linear" width="14" className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search docs..."
                className="w-full rounded-xl border border-border bg-surface pl-8 pr-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
              />
            </div>

            <nav className="space-y-5">
              {filteredGroups.map((group) => (
                <div key={group.group} className="space-y-1">
                  <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                    {group.group}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const active = activeId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveId(item.id)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition ${
                            active
                              ? 'bg-surface-2 text-text-primary font-semibold'
                              : 'text-text-secondary hover:bg-surface-2/60 hover:text-text-primary'
                          }`}
                        >
                          <Icon icon={item.icon} width="15" className={active ? 'text-brand' : 'text-text-muted'} />
                          <span>{item.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>

          {/* Center Documentation Content */}
          <main className="lg:col-span-7 space-y-8">
            {activeId === 'overview' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">Getting Started</p>
                <h1 className="font-heading text-3xl font-extrabold tracking-tight text-text-primary">
                  MuviDB Platform, API &amp; MCP Documentation
                </h1>
                <p className="text-sm leading-relaxed text-text-secondary">
                  MuviDB is the authoritative film, theatre, talent, and production marketplace platform for Nollywood and African cinema. Use this guide to understand how verified talent profiles, casting calls, equipment rentals, REST APIs, and the MuviDB MCP Server work together.
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setActiveId('people-vs-talents')}
                    className="rounded-2xl border border-border bg-surface p-5 text-left hover:border-brand/50 transition"
                  >
                    <Icon icon="solar:users-group-rounded-bold" width="20" className="text-brand" />
                    <h3 className="mt-2.5 text-sm font-bold text-text-primary">People vs. Talents</h3>
                    <p className="mt-1 text-xs text-text-muted">How MuviDB separates the encyclopedia from 100%-complete Industry Talents.</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveId('mcp-setup')}
                    className="rounded-2xl border border-border bg-surface p-5 text-left hover:border-brand/50 transition"
                  >
                    <Icon icon="solar:cpu-bolt-bold" width="20" className="text-brand" />
                    <h3 className="mt-2.5 text-sm font-bold text-text-primary">Connect via MCP</h3>
                    <p className="mt-1 text-xs text-text-muted">Query Nollywood films, showtimes, and talent directly from Claude or Cursor.</p>
                  </button>
                </div>
              </section>
            )}

            {activeId === 'quickstart' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">Getting Started</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Quickstart</h1>
                <p className="text-sm text-text-secondary leading-relaxed">
                  Query films, casting calls, or verified talents in seconds using the public API or an API key from <Link to="/developers" className="text-brand font-semibold hover:underline">/developers</Link>.
                </p>
                <CodeBlock
                  tabs={{
                    cURL: `curl -X GET "https://muvidb.com/api/v1/films?query=wedding" \\\n  -H "x-api-key: mvd_live_your_key"`,
                    JavaScript: `const res = await fetch("https://muvidb.com/api/v1/films?query=wedding", {\n  headers: { "x-api-key": "mvd_live_your_key" }\n});\nconst { data } = await res.json();`,
                    Python: `import requests\nr = requests.get("https://muvidb.com/api/v1/films", params={"query": "wedding"}, headers={"x-api-key": "mvd_live_your_key"})\nprint(r.json()["data"])`,
                  }}
                />
              </section>
            )}

            {activeId === 'people-vs-talents' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">Platform &amp; Talents</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">People vs. Industry Talents</h1>
                <div className="rounded-2xl border border-brand/25 bg-brand/[0.05] p-4 text-xs leading-relaxed text-text-secondary">
                  <strong className="text-text-primary">Key Rule:</strong> <code>/people</code> lists every credited cast &amp; crew member in the archive. <code>/talents</code> lists <strong>only claimed, verified profiles that are 100% complete</strong>.
                </div>
                <ul className="space-y-2 text-sm text-text-secondary list-disc pl-5">
                  <li><strong>Headshot</strong>: Verified portrait photo uploaded.</li>
                  <li><strong>Bio &amp; Primary Department</strong>: Professional bio + primary craft (Acting, Directing, Camera, Sound, etc.).</li>
                  <li><strong>Location</strong>: Nationality and birthplace.</li>
                  <li><strong>Social Link</strong>: At least one connected social handle or YouTube channel (updates immediately without admin wait).</li>
                  <li><strong>Verified Credit</strong>: At least 1 published film or stage credit.</li>
                </ul>
                <p className="text-xs text-text-muted">
                  Signed-in industry users see full casting specs (playing age, languages, skills, availability, and agency details) on <Link to="/talents" className="text-brand hover:underline">/talents</Link>, while public visitors see general summaries.
                </p>
              </section>
            )}

            {activeId === 'casting-calls' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">Platform &amp; Talents</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Casting Calls &amp; Walk-In Auditions</h1>
                <p className="text-sm text-text-secondary leading-relaxed">
                  Browse open acting and crew calls at <Link to="/casting-calls" className="text-brand font-semibold hover:underline">/casting-calls</Link>. Walk-in auditions display date, time, venue, and the full audition poster on the detail page without a misleading Apply button.
                </p>
              </section>
            )}

            {activeId === 'equipment' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">Platform &amp; Talents</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Equipment &amp; Studio Rentals</h1>
                <p className="text-sm text-text-secondary leading-relaxed">
                  List cinema cameras, lenses, grip trucks, lighting, audio gear, or studios at <Link to="/marketplace/equipment/new" className="text-brand font-semibold hover:underline">/marketplace/equipment/new</Link> with custom key-value specs, multi-photo galleries, and linked production houses.
                </p>
              </section>
            )}

            {activeId === 'api-auth' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">REST API</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Authentication</h1>
                <p className="text-sm text-text-secondary">
                  Pass your MuviDB API key in the <code className="text-brand">x-api-key</code> header on all <code className="text-brand">/api/v1/*</code> requests. Generate keys from the <Link to="/developers" className="text-brand font-semibold hover:underline">Developer Console</Link>.
                </p>
              </section>
            )}

            {activeId === 'api-films' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">REST API</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Films &amp; Credits API</h1>
                <CodeBlock
                  tabs={{
                    'GET /api/v1/films': `GET https://muvidb.com/api/v1/films?query=jagun&year=2023\nHeaders: x-api-key: mvd_live_your_key`,
                    'GET /api/v1/films/:id': `GET https://muvidb.com/api/v1/films/the-wedding-party-2016\nHeaders: x-api-key: mvd_live_your_key`,
                  }}
                />
              </section>
            )}

            {activeId === 'api-marketplace' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">REST API</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Marketplace &amp; Talents API</h1>
                <CodeBlock
                  tabs={{
                    Talents: `GET https://muvidb.com/api/marketplace?resource=talents&department=Acting&location=Lagos`,
                    'Casting Calls': `GET https://muvidb.com/api/marketplace?resource=opportunities&discipline=acting`,
                    Equipment: `GET https://muvidb.com/api/marketplace?resource=equipment&category=camera&city=Lagos`,
                  }}
                />
              </section>
            )}

            {activeId === 'mcp-setup' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">MCP Server</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Model Context Protocol (MCP) Setup</h1>
                <p className="text-sm text-text-secondary leading-relaxed">
                  Connect AI assistants (Claude Desktop, Cursor, Windsurf, Antigravity) to MuviDB’s live cinema, talent, and casting database via MCP.
                </p>
                <CodeBlock
                  tabs={{
                    'claude_desktop_config.json': `{\n  "mcpServers": {\n    "muvidb": {\n      "command": "npx",\n      "args": ["-y", "@muvidb/mcp-server"],\n      "env": {\n        "MUVIDB_API_KEY": "mvd_live_your_key"\n      }\n    }\n  }\n}`,
                  }}
                />
              </section>
            )}

            {activeId === 'mcp-tools' && (
              <section className="space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">MCP Server</p>
                <h1 className="font-heading text-3xl font-extrabold text-text-primary">Available MCP Tools</h1>
                <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-hairline text-xs">
                  {[
                    ['search_films', 'Search Nollywood & African films by title, genre, year, or streaming platform.'],
                    ['get_showtimes', 'Fetch live Nigerian cinema showtimes by city, cinema chain, or film.'],
                    ['search_talents', 'Find 100% complete verified actors & crew by department, skills, and location.'],
                    ['list_casting_calls', 'List active casting calls, walk-in auditions, and crew opportunities.'],
                    ['list_equipment', 'Query production cameras, lenses, lighting, and studios available for rent.'],
                  ].map(([tool, desc]) => (
                    <div key={tool} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <code className="font-mono font-bold text-brand">{tool}</code>
                      <span className="text-text-secondary">{desc}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </main>

          {/* Right "On this page" Quick Links */}
          <aside className="hidden lg:block lg:col-span-2 sticky top-24 space-y-3 text-xs">
            <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Quick Links</p>
            <div className="space-y-2 border-l border-hairline pl-3 text-text-muted">
              <Link to="/talents" className="block hover:text-text-primary">Industry Talents</Link>
              <Link to="/casting-calls" className="block hover:text-text-primary">Casting Calls</Link>
              <Link to="/people" className="block hover:text-text-primary">All People</Link>
              <Link to="/developers" className="block hover:text-text-primary">API Keys</Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
