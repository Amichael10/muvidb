import { useState, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { authHeaders } from '../../lib/apiAuth';

export default function AdminAutomation() {
  const [automationJobs, setAutomationJobs] = useState([]);
  const [automationLoading, setAutomationLoading] = useState(false);
  const [imdbActorInput, setImdbActorInput] = useState('');
  const [imdbLoading, setImdbLoading] = useState(false);
  const [imdbProgress, setImdbProgress] = useState(null);

  useEffect(() => {
    fetchAutomationJobs();
  }, []);

  const fetchAutomationJobs = async () => {
    try {
      const res = await fetch('/api/automation?action=status');
      if (res.ok) {
        const data = await res.json();
        if (data.jobs) setAutomationJobs(data.jobs);
      }
    } catch (e) {
      console.error('Failed to fetch automation jobs', e);
    }
  };

  const triggerJob = async (jobId) => {
    let endpoint = '';
    if (jobId === 'channel_fetcher') endpoint = '/api/automation?action=fetch-channels';
    if (jobId === 'actor_enricher') endpoint = '/api/automation?action=enrich-actors';

    if (!endpoint) return;

    setAutomationLoading(true);
    toast(`Triggering ${jobId}...`, { icon: '🔄' });
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: await authHeaders() });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP error ${res.status}`);
      }
      toast.success('Job triggered successfully!');
      fetchAutomationJobs();
    } catch (e) {
      toast.error(`Failed to trigger: ${e.message}`);
    }
    setAutomationLoading(false);
  };

  const triggerImdbScrape = async () => {
    if (!imdbActorInput.trim()) return toast.error('Enter an actor name or IMDb link');
    setImdbLoading(true);
    setImdbProgress({
      actor: imdbActorInput.trim(),
      processed: 0,
      total: 0,
      moviesAdded: 0,
      moviesUpdated: 0,
      creditsAdded: 0,
      companiesLinked: 0,
      awardsAdded: 0,
      movies: [],
      done: false,
    });
    toast(`Scraping IMDb profile & film pages for ${imdbActorInput}...`, { icon: '🎬' });
    try {
      let offset = 0;
      let personId = null;
      let resolvedActorName = null;
      let extractedFilms = null;
      let totals = {
        actor: imdbActorInput.trim(),
        processed: 0,
        total: 0,
        moviesAdded: 0,
        moviesUpdated: 0,
        creditsAdded: 0,
        companiesLinked: 0,
        awardsAdded: 0,
        movies: [],
        done: false,
      };

      while (true) {
        const res = await fetch('/api/scrape-imdb-actor', {
          method: 'POST',
          headers: await authHeaders(),
          body: JSON.stringify({
            actorName: imdbActorInput,
            offset,
            batchSize: 4,
            ...(personId ? { personId } : {}),
            ...(resolvedActorName ? { resolvedActorName } : {}),
            ...(extractedFilms ? { extractedFilms } : {}),
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `HTTP error ${res.status}`);
        }
        const data = await res.json();
        personId = data.personId || personId;
        resolvedActorName = data.actor || resolvedActorName;
        if (data.extractedFilms) extractedFilms = data.extractedFilms;

        totals = {
          actor: data.actor || totals.actor,
          processed: Math.min(data.totalFilms || 0, (data.processedOffset || 0) + (data.processedCount || 0)),
          total: data.totalFilms || totals.total,
          moviesAdded: totals.moviesAdded + (data.moviesAdded || 0),
          moviesUpdated: totals.moviesUpdated + (data.moviesUpdated || 0),
          creditsAdded: totals.creditsAdded + (data.creditsAdded || 0),
          companiesLinked: totals.companiesLinked + (data.companiesLinked || 0),
          awardsAdded: totals.awardsAdded + (data.awardsAdded || 0),
          movies: [...totals.movies, ...(data.movies || [])],
          done: Boolean(data.done),
        };
        setImdbProgress(totals);

        if (data.done || data.nextOffset == null) break;
        offset = data.nextOffset;
      }

      toast.success(
        `Scraped ${totals.actor}: ${totals.moviesAdded} added, ${totals.moviesUpdated} enriched, ${totals.creditsAdded} credits, ${totals.companiesLinked} companies.`,
      );
      setImdbActorInput('');
    } catch (e) {
      toast.error(`Failed to scrape: ${e.message}`);
    }
    setImdbLoading(false);
  };

  return (
    <div className="animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="font-heading font-bold text-3xl text-text-primary">Automation Jobs</h2>
          <p className="text-text-muted mt-1 text-sm">Manage background tasks and continuous data pipelines.</p>
        </div>
        <button 
          onClick={fetchAutomationJobs}
          className="flex items-center gap-2 bg-surface border border-border px-4 py-2 rounded-xl text-sm font-bold text-text-primary hover:bg-surface-2 transition-colors"
        >
          <Icon icon="solar:refresh-bold" />
          Refresh
        </button>
      </div>
      
      {/* Direct link banner to Endpoints & Sync runner */}
      <div className="mb-8 p-5 rounded-2xl bg-gradient-to-r from-brand/15 via-brand/5 to-surface border border-brand/30 shadow-lg shadow-brand/5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-brand text-white flex items-center justify-center flex-shrink-0 shadow-md shadow-brand/30">
            <Icon icon="solar:server-minimalistic-bold" className="text-2xl" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-text-primary">API & Endpoints Runner</h3>
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-brand text-white font-mono font-bold">Dedicated Page</span>
            </div>
            <p className="text-xs text-text-muted mt-1">
              Trigger and live-monitor all backend sync APIs: Nile & Reach Cinemas, Box Office Digest, YouTube Channels, TMDB, Stage Plays & Review Mining.
            </p>
          </div>
        </div>
        <Link
          to="/admin/endpoints"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:brightness-110 active:scale-95 transition-all shadow-md shadow-brand/20 flex-shrink-0"
        >
          <Icon icon="solar:play-circle-bold" className="text-base" />
          Open Endpoints Runner
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Actor Enricher Card */}
        <div className="bg-surface border border-border rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand/10 flex items-center justify-center text-brand">
                  <Icon icon="solar:user-id-bold" className="text-xl" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-text-primary">People Enrichment</h3>
                  <span className="text-xs text-text-muted">Prepares sourced proposals (5 per batch)</span>
                </div>
              </div>
              {automationJobs.find(j => j.id === 'actor_enricher')?.status === 'running' ? (
                <span className="flex items-center gap-2 text-xs font-bold bg-amber-500/10 text-amber-500 px-3 py-1 rounded-xl">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> Running
                </span>
              ) : (
                <span className="flex items-center gap-2 text-xs font-bold bg-green-500/10 text-green-500 px-3 py-1 rounded-xl">
                  <span className="w-2 h-2 rounded-full bg-green-500" /> Idle
                </span>
              )}
            </div>
            
            <div className="space-y-3 mb-6 bg-bg/50 p-4 rounded-xl border border-border/50">
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Last Message:</span>
                <span className="font-mono text-xs text-text-primary text-right max-w-[60%] truncate" title={automationJobs.find(j => j.id === 'actor_enricher')?.last_message}>
                  {automationJobs.find(j => j.id === 'actor_enricher')?.last_message || 'No data'}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Last Run:</span>
                <span className="font-mono text-xs text-text-primary">
                  {automationJobs.find(j => j.id === 'actor_enricher')?.last_run 
                    ? new Date(automationJobs.find(j => j.id === 'actor_enricher').last_run).toLocaleString() 
                    : 'Never'}
                </span>
              </div>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/admin/people-enrichment"
              className="flex items-center justify-center gap-2 border border-border bg-surface-2 px-4 py-3 text-sm font-bold text-text-primary hover:border-brand hover:text-brand"
            >
              <Icon icon="solar:clipboard-check-linear" />
              Review queue
            </Link>
            <button
              onClick={() => triggerJob('actor_enricher')}
              disabled={automationLoading}
              className="flex items-center justify-center gap-2 bg-brand px-4 py-3 text-sm font-bold text-white hover:bg-brand/90 disabled:opacity-50"
            >
              <Icon icon="solar:play-bold" />
              Build 5 proposals
            </button>
          </div>
        </div>

        {/* Channel Fetcher Card */}
        <div className="bg-surface border border-border rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center text-red-500">
                  <Icon icon="solar:play-stream-bold" className="text-xl" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-text-primary">Channel Fetcher</h3>
                  <span className="text-xs text-text-muted">Runs every 2 hours via Daemon</span>
                </div>
              </div>
              {automationJobs.find(j => j.id === 'channel_fetcher')?.status === 'running' ? (
                <span className="flex items-center gap-2 text-xs font-bold bg-amber-500/10 text-amber-500 px-3 py-1 rounded-xl">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> Running
                </span>
              ) : (
                <span className="flex items-center gap-2 text-xs font-bold bg-green-500/10 text-green-500 px-3 py-1 rounded-xl">
                  <span className="w-2 h-2 rounded-full bg-green-500" /> Idle
                </span>
              )}
            </div>
            
            <div className="space-y-3 mb-6 bg-bg/50 p-4 rounded-xl border border-border/50">
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Last Message:</span>
                <span className="font-mono text-xs text-text-primary text-right max-w-[60%] truncate" title={automationJobs.find(j => j.id === 'channel_fetcher')?.last_message}>
                  {automationJobs.find(j => j.id === 'channel_fetcher')?.last_message || 'No data'}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Last Run:</span>
                <span className="font-mono text-xs text-text-primary">
                  {automationJobs.find(j => j.id === 'channel_fetcher')?.last_run 
                    ? new Date(automationJobs.find(j => j.id === 'channel_fetcher').last_run).toLocaleString() 
                    : 'Never'}
                </span>
              </div>
            </div>
          </div>
          
          <button 
            onClick={() => triggerJob('channel_fetcher')}
            disabled={automationLoading}
            className="w-full bg-surface-2 hover:bg-surface-3 border border-border text-text-primary font-bold py-3 px-4 rounded-xl transition-colors disabled:opacity-50 flex justify-center items-center gap-2"
          >
            <Icon icon="solar:play-bold" />
            Run Manual Batch Now
          </button>
        </div>
      </div>

      <div className="mt-8">
        <h3 className="font-heading font-bold text-2xl text-text-primary mb-4">Manual Enrichments</h3>
        <div className="bg-surface border border-border rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-4">
             <div className="w-10 h-10 rounded-xl bg-yellow-500/10 flex items-center justify-center text-yellow-500">
                <Icon icon="solar:clapperboard-play-bold" className="text-xl" />
             </div>
             <div>
               <h3 className="font-bold text-lg text-text-primary">IMDb Actor Scrape</h3>
               <p className="text-xs text-text-muted">Instantly fetch an actor&apos;s bio, filmography, synopses, posters, backdrops, full ensemble, runtimes, companies, awards &amp; release dates</p>
             </div>
          </div>
          
          <div className="flex gap-4 items-center">
            <input 
              type="text" 
              value={imdbActorInput}
              onChange={(e) => setImdbActorInput(e.target.value)}
              placeholder="e.g. https://www.imdb.com/name/nm... or Funke Akindele"
              className="flex-1 bg-bg border border-border rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-brand"
            />
            <button 
              onClick={triggerImdbScrape}
              disabled={imdbLoading || !imdbActorInput.trim()}
              className="bg-yellow-500 hover:bg-yellow-600 text-black font-bold py-3 px-6 rounded-xl transition-colors disabled:opacity-50 flex items-center gap-2 whitespace-nowrap"
            >
              {imdbLoading ? <Icon icon="solar:spinner-bold" className="animate-spin" /> : <Icon icon="solar:magic-stick-3-bold" />}
              {imdbLoading ? 'Enriching...' : 'Scrape Actor'}
            </button>
          </div>

          {imdbProgress && (
            <div className="mt-4 rounded-xl border border-border bg-bg p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-text-primary">
                  {imdbProgress.done ? `Finished: ${imdbProgress.actor}` : `Enriching ${imdbProgress.actor}...`}
                </span>
                <span className="text-text-muted">
                  {imdbProgress.total
                    ? `${imdbProgress.processed} / ${imdbProgress.total} films processed`
                    : 'Reading actor page...'}
                </span>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-text-secondary">
                <span>Added: <strong className="text-text-primary">{imdbProgress.moviesAdded}</strong></span>
                <span>Enriched: <strong className="text-text-primary">{imdbProgress.moviesUpdated}</strong></span>
                <span>Ensemble Credits: <strong className="text-text-primary">{imdbProgress.creditsAdded}</strong></span>
                <span>Companies: <strong className="text-text-primary">{imdbProgress.companiesLinked}</strong></span>
                <span>Awards: <strong className="text-text-primary">{imdbProgress.awardsAdded}</strong></span>
              </div>
              {imdbProgress.movies.length > 0 && (
                <p className="text-[11px] text-text-muted line-clamp-2">
                  Films: {imdbProgress.movies.join(', ')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
