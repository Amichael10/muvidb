import { useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { searchYouTubeChannels, formatViewCount } from '../../utils/youtube';

/**
 * Search YouTube by channel name, @handle, or URL (like AdminChannels)
 * and let the user pick their channel from matching results.
 */
export default function YouTubeChannelPicker({
  initialQuery = '',
  placeholder = 'Search YouTube channel by name or @handle…',
  buttonLabel = 'Search YouTube',
  onSelect,
}) {
  const [query, setQuery] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = async () => {
    const q = query.trim().replace(/^www\.youtube\.com/i, 'https://www.youtube.com');
    if (!q) {
      toast.error('Type a channel name, @handle, or YouTube URL');
      return;
    }
    setSearching(true);
    setHasSearched(true);
    try {
      const list = await searchYouTubeChannels(q);
      const normalized = (Array.isArray(list) ? list : []).map((ch) => ({
        ...ch,
        channelId: ch.channelId || ch.channel_id || ch.id,
        channel_id: ch.channel_id || ch.channelId || ch.id,
        title: ch.title || ch.name || '',
        name: ch.name || ch.title || '',
        handle: ch.handle || ch.channel_handle || '',
        channel_handle: ch.channel_handle || ch.handle || '',
        thumbnail: ch.thumbnail || ch.thumbnail_url || '',
        thumbnail_url: ch.thumbnail_url || ch.thumbnail || '',
        banner: ch.banner || ch.banner_url || '',
        subscribers: ch.subscribers ?? ch.subscriber_count ?? 0,
        videos: ch.videos ?? ch.video_count ?? 0,
      }));
      setResults(normalized);
      if (!normalized.length) {
        toast.error('No YouTube channels matched that search.');
      }
    } catch (err) {
      console.error('YouTube search error:', err);
      toast.error('Failed to search YouTube.');
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSearch();
            }
          }}
          placeholder={placeholder}
          className="flex-1 rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary outline-none focus:border-brand"
        />
        <button
          type="button"
          disabled={searching}
          onClick={handleSearch}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-500 hover:bg-red-500/15 disabled:opacity-50"
        >
          <Icon icon={searching ? 'solar:restart-linear' : 'solar:magnifer-linear'} className={searching ? 'animate-spin' : ''} width="15" />
          <span>{searching ? 'Searching…' : buttonLabel}</span>
        </button>
      </div>

      {results.length > 0 && (
        <div className="max-h-56 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-surface shadow-lg">
          {results.map((ch) => (
            <button
              key={ch.channelId}
              type="button"
              onClick={() => {
                onSelect?.(ch);
                setResults([]);
                setHasSearched(false);
              }}
              className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-surface-2"
            >
              <img
                src={ch.thumbnail || '/images/person-placeholder.png'}
                alt={ch.title}
                className="h-10 w-10 shrink-0 rounded-full border border-border object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-text-primary">{ch.title}</p>
                <p className="truncate text-[11px] text-text-muted">
                  {ch.handle || ch.channelId}
                  {Number(ch.subscribers) > 0 ? ` · ${formatViewCount(ch.subscribers)} subscribers` : ''}
                  {Number(ch.videos) > 0 ? ` · ${ch.videos} videos` : ''}
                </p>
              </div>
              <span className="shrink-0 rounded-lg bg-brand/10 px-2.5 py-1 text-[10px] font-bold text-brand">
                Select
              </span>
            </button>
          ))}
        </div>
      )}

      {hasSearched && !searching && results.length === 0 && (
        <p className="text-[11px] text-text-muted">No matching channels found. Try the exact channel name or @handle.</p>
      )}
    </div>
  );
}
