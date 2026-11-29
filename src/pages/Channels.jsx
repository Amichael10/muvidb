import { useState, useEffect, useRef } from 'react';
import { Link, useLoaderData, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatViewCount } from '../utils/youtube';
import YouTubeChannelPicker from '../components/youtube/YouTubeChannelPicker';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-hot-toast';
import { Skeleton } from '../components/ui/Skeleton';
import PageHeader from '../components/ui/PageHeader';
import { Icon } from '@iconify/react';
import ImageWithFallback from '../components/ui/ImageWithFallback';
import { toTitleCase, toSentenceCase, formatPersonName } from '../utils/format';

const CATEGORIES = [
  'All', 'Movies', 'Comedy', 'Series', 'Yoruba', 'Faith',
  'Celebrity', 'Network', 'Music', 'Studio', 'Skit Makers',
];

const CATEGORY_LABELS = {
  skit_maker: 'Skit Makers',
  'Skit Makers': 'Skit Makers',
  movie_channel: 'Movie Channels',
  Movies: 'Movies',
  Comedy: 'Comedy',
  Series: 'Series',
  Faith: 'Faith',
  Yoruba: 'Yoruba',
  Celebrity: 'Celebrity',
  Network: 'Network',
  Music: 'Music',
  Studio: 'Studio',
  actor: 'Actors',
};

function ChannelCard({ channel }) {
  return (
    <Link
      to={`/channels/${channel.slug || channel.id}`}
      className="group block bg-surface rounded-lg overflow-hidden border border-border hover:border-brand transition-all duration-500 shadow-sm"
    >
      {/* Banner */}
      <div className="h-20 w-full overflow-hidden bg-surface-2/10 relative">
        <ImageWithFallback
          src={channel.banner_url}
          alt=""
          fallbackType="banner"
          name={toTitleCase(channel.name)}
          className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-all duration-700"
        />
      </div>

      {/* Content */}
      <div className="px-4 pb-5 relative">
        {/* Avatar */}
        <div className="absolute -top-8 left-4">
          <div className="relative">
             <div className="absolute -inset-1 bg-brand/20 blur-lg rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
             <ImageWithFallback
               src={channel.thumbnail_url}
               alt={toTitleCase(channel.name)}
               fallbackType="avatar"
               name={toTitleCase(channel.name)}
               className="relative w-16 h-16 rounded-xl border-4 border-surface object-cover shadow-xl group-hover:scale-105 transition-transform duration-500"
             />
          </div>
        </div>

        <div className="pt-10">
          <div className="flex items-start justify-between gap-2 mb-2">
            <h3 className="text-text-primary font-bold text-sm leading-tight line-clamp-1 group-hover:text-brand transition-colors font-heading">
              {toTitleCase(channel.name)}
            </h3>
            {channel.is_featured && (
               <div className="w-1.5 h-1.5 rounded-full bg-brand animate-pulse shadow-[0_0_8px_var(--brand)]"></div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {channel.category && (
              <span className="text-[10px] font-bold text-text-muted bg-surface-2 px-2 py-0.5 rounded border border-border">
                {CATEGORY_LABELS[channel.category] || channel.category}
              </span>
            )}
            {channel.country && (
              <span className="text-[10px] font-bold text-text-muted bg-surface-2 px-2 py-0.5 rounded border border-border">
                {channel.country}
              </span>
            )}
            {channel.subscriber_count > 0 && (
              <span className="text-[10px] font-bold text-text-muted">
                {formatViewCount(channel.subscriber_count)}
              </span>
            )}
          </div>

          {channel.description && (
            <p className="text-text-muted text-[10px] mt-3 line-clamp-2 leading-relaxed italic opacity-80">
              {toSentenceCase(channel.description)}
            </p>
          )}

          {channel.owner_name && (
            <p className="text-brand text-[10px] font-bold mt-3 truncate">
              {formatPersonName(channel.owner_name)}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}

function ChannelSkeleton() {
  return (
    <div className="bg-surface rounded-lg overflow-hidden border border-border">
      <div className="h-20 bg-surface-2 animate-shimmer" />
      <div className="px-4 pb-5 pt-10 space-y-4 relative">
        <div className="absolute -top-8 left-4">
           <div className="w-16 h-16 rounded-xl border-4 border-surface bg-surface-2 animate-shimmer shadow-lg" />
        </div>
        <div className="space-y-2">
          <div className="h-4 w-3/4 bg-surface-2 rounded-md animate-shimmer" />
          <div className="h-3 w-1/2 bg-surface-2 rounded-md animate-shimmer opacity-60" />
        </div>
        <div className="pt-2 space-y-2">
          <div className="h-2 w-full bg-surface-2 rounded-full animate-shimmer opacity-40" />
          <div className="h-2 w-5/6 bg-surface-2 rounded-full animate-shimmer opacity-40" />
        </div>
        <div className="h-4 w-20 bg-surface-2 rounded animate-shimmer" />
      </div>
    </div>
  );
}

export default function Channels() {
  const loaderData = useLoaderData();
  const navigate = useNavigate();
  const { user } = useAuth();
  const seeded = !!loaderData?.seeded && (loaderData.channels?.length ?? 0) > 0;
  const [channels, setChannels] = useState(loaderData?.channels ?? []);
  const [loading, setLoading] = useState(!seeded);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const skipInitialFetch = useRef(seeded);

  // Fan Channel Submission Modal
  const [submitOpen, setSubmitOpen] = useState(false);
  const [ytQuery, setYtQuery] = useState('');
  const [ytPreview, setYtPreview] = useState(null);
  const [ytChecking, setYtChecking] = useState(false);
  const [submitCategory, setSubmitCategory] = useState('Movies');
  const [submitOwnerName, setSubmitOwnerName] = useState('');
  const [submitNote, setSubmitNote] = useState('');
  const [submittingChannel, setSubmittingChannel] = useState(false);

  useEffect(() => {
    // Title comes from the route `meta` export — do not overwrite after hydrate.
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    fetchChannels();
  }, [search, activeCategory]);

  const fetchChannels = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('channels')
        .select('*')
        .order('subscriber_count', { ascending: false, nullsFirst: false })
        .limit(96);

      if (search) {
        query = query.ilike('name', `%${search}%`);
      }

      if (activeCategory !== 'All') {
        const catVal = activeCategory === 'Skit Makers' ? 'skit_maker' : activeCategory;
        query = query.eq('category', catVal);
      }

      const { data, error } = await query;
      if (error) throw error;
      setChannels(data || []);
    } catch (err) {
      console.error('channels fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const featured = channels.filter(c => c.is_featured);
  const rest = channels.filter(c => !c.is_featured);

  return (
    <div className="min-h-screen bg-bg">
      <PageHeader
        icon="solar:videocamera-record-bold"
        eyebrow="Creators"
        title="Channels"
        description="The beating heart of Nollywood. Discover the visionary creators, independent studios, and global networks shaping African entertainment."
      >
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <form onSubmit={handleSearch} className="flex gap-2 flex-1 min-w-[260px] max-w-lg">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  placeholder="Search archive…"
                  className="w-full bg-surface border border-border rounded-lg px-6 py-4 pl-12 text-xs font-medium text-text-primary placeholder-text-muted focus:outline-none focus:border-brand transition-all"
                />
                <Icon icon="solar:magnifer-linear" className="absolute left-4 top-1/2 -translate-y-1/2 opacity-30 text-text-primary" width="20" />
              </div>
              <button
                type="submit"
                className="bg-brand text-white font-bold px-8 py-4 rounded-lg hover:shadow-brand/20 hover:scale-[1.02] transition-all text-xs"
              >
                Search Hubs
              </button>
            </form>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  toast('Sign in to submit a YouTube channel');
                  navigate('/login?next=/channels');
                  return;
                }
                setSubmitOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-brand/40 bg-brand/10 px-5 py-4 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
            >
              <Icon icon="solar:add-circle-bold" width="16" />
              <span>Submit a Channel</span>
            </button>
          </div>
      </PageHeader>

      <div className="max-w-7xl mx-auto border-x border-border min-h-[600px] pb-20">
        {/* Category tabs */}
        <div className="p-8 md:p-12 border-b border-border bg-surface-2/5">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-6 py-2 rounded-md text-xs font-bold transition-all whitespace-nowrap ${
                  activeCategory === cat
                    ? 'bg-brand text-white shadow-lg shadow-brand/20'
                    : 'bg-surface border border-border text-text-muted hover:text-text-primary hover:border-brand/40'
                }`}
              >
                {CATEGORY_LABELS[cat] || cat}
              </button>
            ))}
          </div>
        </div>

        <div className="p-8 md:p-12">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <ChannelSkeleton key={i} />
              ))}
            </div>
          ) : channels.length === 0 ? (
            <div className="text-center py-32 bg-surface-2/10 rounded-xl border-2 border-dashed border-border">
              <Icon icon="solar:videocamera-record-linear" className="text-4xl mx-auto mb-4 opacity-20 text-brand" />
              <h3 className="text-text-muted font-black uppercase tracking-widest text-xs">No hubs found matching your filters</h3>
            </div>
          ) : (
            <div className="space-y-16">
              {/* Featured section */}
              {featured.length > 0 && activeCategory === 'All' && !search && (
                <div>
                  <h2 className="text-text-primary font-bold text-xl mb-8 font-heading tracking-tighter uppercase italic flex items-center gap-3">
                    <span className="w-8 h-px bg-brand"></span>
                    Featured Hubs
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                    {featured.map(c => <ChannelCard key={c.id} channel={c} />)}
                  </div>
                </div>
              )}

              {/* All/rest */}
              {(rest.length > 0 || search || activeCategory !== 'All') && (
                <div>
                  {featured.length > 0 && activeCategory === 'All' && !search && (
                    <h2 className="text-text-primary font-bold text-xl mb-8 font-heading tracking-tighter uppercase italic flex items-center gap-3">
                       <span className="w-8 h-px bg-brand"></span>
                       Industry Archive
                    </h2>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                    {(search || activeCategory !== 'All' ? channels : rest).map(c => (
                      <ChannelCard key={c.id} channel={c} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fan Channel Submission Modal */}
      {submitOpen && (
        <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-bold text-text-primary">Submit a YouTube Channel</h3>
                <p className="text-[11px] text-text-muted mt-0.5">Search by @handle, URL, or Channel ID — admins will review &amp; start syncing it.</p>
              </div>
              <button type="button" onClick={() => setSubmitOpen(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="20" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase tracking-wider text-text-muted mb-1">Search YouTube Channel by Name or @handle *</label>
                <YouTubeChannelPicker
                  initialQuery={ytQuery}
                  placeholder="Type channel name (e.g. NollywoodPictureTV) or @handle…"
                  buttonLabel="Search YouTube"
                  onSelect={(ch) => setYtPreview(ch)}
                />
              </div>

              {ytPreview && (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <img src={ytPreview.thumbnail || '/images/person-placeholder.png'} alt="" className="h-12 w-12 rounded-xl object-cover border border-border" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-text-primary">{ytPreview.title}</p>
                    <p className="text-[11px] text-text-muted">
                      {ytPreview.handle || ytPreview.channelId} · {formatViewCount(ytPreview.subscribers || 0)} subscribers · {ytPreview.videos || 0} videos
                    </p>
                  </div>
                  <Icon icon="solar:verified-check-bold" width="20" className="text-emerald-500 shrink-0" />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-text-muted mb-1">Category</label>
                  <select
                    value={submitCategory}
                    onChange={(e) => setSubmitCategory(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary outline-none focus:border-brand"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>{CATEGORY_LABELS[c] || c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-text-muted mb-1">Channel Owner (if known)</label>
                  <input
                    type="text"
                    value={submitOwnerName}
                    onChange={(e) => setSubmitOwnerName(e.target.value)}
                    placeholder="e.g. Bimbo Ademoye, Omoni Oboli"
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-text-muted mb-1">Note (Optional)</label>
                <input
                  type="text"
                  value={submitNote}
                  onChange={(e) => setSubmitNote(e.target.value)}
                  placeholder="Why should MuviDB track this channel?"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary outline-none focus:border-brand"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button type="button" onClick={() => setSubmitOpen(false)} className="rounded-xl border border-border px-4 py-2 font-bold text-text-muted">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!ytPreview || submittingChannel}
                  onClick={async () => {
                    if (!ytPreview) return toast.error('Search and select a channel first');
                    setSubmittingChannel(true);
                    try {
                      const channelUrl = `https://www.youtube.com/channel/${ytPreview.channelId}`;
                      const { error } = await supabase.from('contributions').insert({
                        type: 'new_channel',
                        submitted_by: user.id,
                        status: 'pending',
                        note: submitNote.trim() || `Fan channel submission: ${ytPreview.title}`,
                        payload: {
                          name: ytPreview.title,
                          channel_id: ytPreview.channelId,
                          channel_handle: ytPreview.handle || null,
                          channel_url: channelUrl,
                          category: submitCategory,
                          owner_name: submitOwnerName.trim() || null,
                          thumbnail_url: ytPreview.thumbnail || null,
                          banner_url: ytPreview.banner || null,
                          subscriber_count: Number(ytPreview.subscribers) || 0,
                          description: ytPreview.description || null,
                        },
                      });
                      if (error) throw error;
                      toast.success('Channel submitted! Admin will review and start syncing.');
                      setSubmitOpen(false);
                      setYtPreview(null);
                      setYtQuery('');
                      setSubmitOwnerName('');
                      setSubmitNote('');
                    } catch (err) {
                      console.error('Channel submit failed:', err);
                      toast.error(err.message || 'Could not submit channel');
                    } finally {
                      setSubmittingChannel(false);
                    }
                  }}
                  className="rounded-xl bg-brand px-5 py-2 font-bold text-white hover:bg-brand/90 disabled:opacity-50"
                >
                  {submittingChannel ? 'Submitting…' : 'Submit Channel'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
