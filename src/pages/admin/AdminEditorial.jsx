import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { toast } from 'react-hot-toast';
import { Icon } from '@iconify/react';
import { authHeaders } from '../../lib/apiAuth';
import { getFriendlyErrorMessage } from '../../utils/errors';
import { getAdSettings, setAdSetting } from '../../lib/adSettings';

export default function AdminEditorial() {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'calendar' | 'ideas' | 'drafts' | 'published' | 'series' | 'settings'
  const [adSettings, setAdSettingsState] = useState(getAdSettings);

  const handleToggleAd = (key, title) => {
    const nextVal = !adSettings[key];
    setAdSetting(key, nextVal);
    setAdSettingsState((prev) => ({ ...prev, [key]: nextVal }));
    toast.success(`${title} ad campaign ${nextVal ? 'enabled' : 'paused'} on homepage`);
  };

  // Overview Data
  const [overviewData, setOverviewData] = useState({
    upcomingSlots: [],
    draftsNeedingReview: [],
    reactiveEvents: [],
    recentHistory: [],
  });

  // Calendar Data
  const [calendarSlots, setCalendarSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);

  // Active Draft / Brief View
  const [activeDraft, setActiveDraft] = useState(null);
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);

  // Series List
  const [seriesList, setSeriesList] = useState([]);

  // Journal / Blog state
  const [journalPosts, setJournalPosts] = useState([]);
  const [isLoadingJournal, setIsLoadingJournal] = useState(false);
  const [isGeneratingJournal, setIsGeneratingJournal] = useState(false);
  const [journalCategory, setJournalCategory] = useState('auto');

  const fetchJournalPosts = async () => {
    setIsLoadingJournal(true);
    try {
      const res = await fetch('/api/social?task=journal_list', { headers: await authHeaders() });
      if (!res.ok) throw new Error('Failed to load journal posts');
      const data = await res.json();
      setJournalPosts(data.posts || []);
    } catch (err) {
      console.warn('Journal fetch warning:', err);
    } finally {
      setIsLoadingJournal(false);
    }
  };

  const handleGenerateJournal = async () => {
    setIsGeneratingJournal(true);
    try {
      const res = await fetch('/api/social?task=journal_generate', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: journalCategory === 'auto' ? undefined : journalCategory,
          notifyTelegram: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate journal draft');
      toast.success(`Draft created: ${data.post?.title || 'Fresh article'}`);
      fetchJournalPosts();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setIsGeneratingJournal(false);
    }
  };

  const handleToggleJournalStatus = async (post) => {
    const task = post.status === 'published' ? 'journal_unpublish' : 'journal_publish';
    try {
      const res = await fetch(`/api/social?task=${task}`, {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      toast.success(task === 'journal_publish' ? 'Published live!' : 'Moved back to draft');
      fetchJournalPosts();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDeleteJournalPost = async (post) => {
    if (!window.confirm(`Delete "${post.title}"?`)) return;
    try {
      const res = await fetch('/api/social?task=journal_delete', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      toast.success('Article deleted');
      fetchJournalPosts();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  // Manual Reactive Event Modal
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: '',
    description: '',
    event_type: 'movie_announcement',
    source_url: '',
    urgency: 'medium',
  });

  // Load Overview Data
  const fetchOverview = async () => {
    try {
      const res = await fetch('/api/social?task=overview', { headers: await authHeaders() });
      if (!res.ok) throw new Error('Failed to fetch overview');
      const data = await res.json();
      setOverviewData(data);
    } catch (err) {
      console.warn('Overview fetch warning:', err);
    }
  };

  // Load Calendar Slots
  const fetchCalendar = async () => {
    try {
      const res = await fetch('/api/social?task=calendar', { headers: await authHeaders() });
      if (!res.ok) throw new Error('Failed to fetch calendar');
      const data = await res.json();
      setCalendarSlots(data.slots || []);
    } catch (err) {
      console.warn('Calendar fetch warning:', err);
    }
  };

  // Load Series Registry
  const fetchSeries = async () => {
    try {
      const res = await fetch('/api/social?task=series', { headers: await authHeaders() });
      if (!res.ok) throw new Error('Failed to fetch series');
      const data = await res.json();
      setSeriesList(data.series || []);
    } catch (err) {
      console.warn('Series fetch warning:', err);
    }
  };

  useEffect(() => {
    fetchOverview();
    fetchCalendar();
    fetchSeries();
    fetchJournalPosts();
  }, []);

  // Fetch Candidates for a selected slot's series
  const handleSelectSlot = async (slot) => {
    setSelectedSlot(slot);
    setSelectedCandidate(null);
    setIsLoadingCandidates(true);
    const slug = slot.social_content_series?.slug || 'filmography';

    try {
      const res = await fetch(`/api/social?task=candidates&seriesSlug=${slug}`, { headers: await authHeaders() });
      if (!res.ok) throw new Error('Failed to fetch candidates');
      const data = await res.json();
      setCandidates(data.candidates || []);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setIsLoadingCandidates(false);
    }
  };

  // Generate Editorial Brief (Fact-Pack + Angles + Multi-platform copy)
  const handleGenerateBrief = async () => {
    if (!selectedCandidate || !selectedSlot) {
      toast.error('Please select a candidate entity first.');
      return;
    }

    setIsGeneratingBrief(true);
    const toastId = toast.loading(`Building fact pack & generating copy for ${selectedCandidate.candidate.name}…`);

    try {
      const res = await fetch('/api/social', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'generate_brief',
          entityType: selectedCandidate.candidate.type,
          entityId: selectedCandidate.candidate.id,
          figmaTemplateKey: selectedSlot.social_content_series?.figma_template_key || 'people-filmography',
          calendarId: selectedSlot.id,
          seriesId: selectedSlot.series_id,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to generate brief');
      }

      const data = await res.json();
      setActiveDraft(data);
      toast.success('Editorial Brief Generated!', { id: toastId });
      setActiveTab('drafts');
      fetchCalendar();
      fetchOverview();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err), { id: toastId });
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  // Mark Published
  const handleMarkPublished = async (draftId, calendarId, entityType, entityId, platform = 'instagram') => {
    try {
      const res = await fetch('/api/social', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'mark_published',
          draftId,
          calendarId,
          entityType,
          entityId,
          platform,
        }),
      });

      if (!res.ok) throw new Error('Failed to mark published');
      toast.success('Marked as Published! Entity history updated.');
      fetchOverview();
      fetchCalendar();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  // Delete / Reset Slot Post
  const handleDeleteSlotPost = async (slot, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Reset or delete scheduled content for this slot (${slot.social_content_series?.name || 'slot'})?`)) return;
    try {
      const res = await fetch('/api/social?task=delete_scheduled_post', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ slotId: slot.id, contentItemId: slot.draft_id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete scheduled content');
      }
      toast.success('Slot reset to available');
      fetchCalendar();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  // Save Reactive Event
  const handleSaveEvent = async () => {
    if (!newEvent.title.trim()) {
      toast.error('Title is required');
      return;
    }

    try {
      const { error } = await supabase.from('social_news_events').insert({
        title: newEvent.title.trim(),
        description: newEvent.description.trim() || null,
        event_type: newEvent.event_type,
        source_url: newEvent.source_url.trim() || null,
        urgency: newEvent.urgency,
        source_type: 'manual',
        status: 'new',
      });

      if (error) throw error;
      toast.success('Content opportunity logged!');
      setIsEventModalOpen(false);
      setNewEvent({ title: '', description: '', event_type: 'movie_announcement', source_url: '', urgency: 'medium' });
      fetchOverview();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-7xl mx-auto pb-16">
      {/* Editorial Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-4 border-b border-border">
        <div>
          <p className="text-brand text-[10px] font-black uppercase tracking-[0.3em] mb-1 italic">Internal Editorial Studio</p>
          <h1 className="text-3xl font-black text-text-primary tracking-tight">MuviDB Editorial</h1>
          <p className="text-text-muted text-sm mt-1 max-w-2xl font-medium leading-relaxed opacity-80">
            Calendar-driven content pipeline for African cinema, theatre, critics & streaming. Fact-checked candidate selection, Cohere editorial briefs, and Figma design copy.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsEventModalOpen(true)}
            className="px-4 py-2.5 bg-brand text-black font-black text-xs uppercase tracking-wider rounded-lg hover:brightness-110 transition-all flex items-center gap-2 shadow-sm"
          >
            <Icon icon="solar:add-circle-bold" className="w-4 h-4" />
            + Add Opportunity
          </button>
        </div>
      </header>

      {/* Editorial Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border/80 overflow-x-auto custom-scrollbar pb-1">
        {[
          { id: 'overview', label: 'Overview', icon: 'solar:widget-3-bold' },
          { id: 'journal', label: 'Journal / Blog', icon: 'solar:pen-new-square-bold' },
          { id: 'calendar', label: 'Calendar', icon: 'solar:calendar-bold' },
          { id: 'ideas', label: 'Ideas & News', icon: 'solar:lightbulb-bold' },
          { id: 'drafts', label: 'Drafts & Briefs', icon: 'solar:document-text-bold' },
          { id: 'published', label: 'Published', icon: 'solar:check-circle-bold' },
          { id: 'series', label: 'Content Series', icon: 'solar:layers-bold' },
          { id: 'settings', label: 'Settings', icon: 'solar:settings-bold' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2.5 rounded-t-lg font-bold text-xs flex items-center gap-2 transition-all border-b-2 whitespace-nowrap ${
              activeTab === t.id
                ? 'border-brand text-brand bg-brand/5'
                : 'border-transparent text-text-muted hover:text-text-primary hover:bg-surface-2/40'
            }`}
          >
            <Icon icon={t.icon} className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Key Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-cal p-5 space-y-1">
              <span className="text-[10px] font-black text-text-muted uppercase tracking-widest">Upcoming Slots (7 Days)</span>
              <p className="text-2xl font-black text-brand">{overviewData.upcomingSlots.length}</p>
              <p className="text-xs text-text-muted">Planned calendar slots</p>
            </div>
            <div className="card-cal p-5 space-y-1">
              <span className="text-[10px] font-black text-text-muted uppercase tracking-widest">Drafts Needing Review</span>
              <p className="text-2xl font-black text-yellow-400">{overviewData.draftsNeedingReview.length}</p>
              <p className="text-xs text-text-muted">Ready for human editor review</p>
            </div>
            <div className="card-cal p-5 space-y-1">
              <span className="text-[10px] font-black text-text-muted uppercase tracking-widest">Reactive Opportunities</span>
              <p className="text-2xl font-black text-blue-400">{overviewData.reactiveEvents.length}</p>
              <p className="text-xs text-text-muted">News drops & DB events</p>
            </div>
            <div className="card-cal p-5 space-y-1">
              <span className="text-[10px] font-black text-text-muted uppercase tracking-widest">Recent Publications</span>
              <p className="text-2xl font-black text-green-400">{overviewData.recentHistory.length}</p>
              <p className="text-xs text-text-muted">Logged in entity history</p>
            </div>
          </div>

          {/* Upcoming 7-Day Editorial Schedule */}
          <div className="card-cal p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider text-text-primary">Next 7 Days Schedule</h3>
              <button onClick={() => setActiveTab('calendar')} className="text-xs text-brand font-bold hover:underline">
                View Full Calendar →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {overviewData.upcomingSlots.map((slot) => (
                <div
                  key={slot.id}
                  onClick={() => {
                    handleSelectSlot(slot);
                    setActiveTab('calendar');
                  }}
                  className="p-4 bg-surface-2/40 border border-border rounded-xl hover:border-brand/50 cursor-pointer transition-all space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-brand uppercase tracking-wider">
                      {new Date(slot.scheduled_date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-2 border border-border">
                      {slot.status}
                    </span>
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-text-primary">{slot.social_content_series?.name || 'Content Slot'}</h4>
                    <p className="text-xs text-text-muted line-clamp-1">{slot.social_content_series?.description || 'Recurring post'}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CALENDAR & SELECTION WORKFLOW */}
      {activeTab === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: 30-Day Slots List */}
          <div className="lg:col-span-1 space-y-4">
            <div className="card-cal p-5 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-widest text-brand">30-Day Calendar Slots</h3>
              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1 custom-scrollbar">
                {calendarSlots.map((slot) => (
                  <div
                    key={slot.id}
                    onClick={() => handleSelectSlot(slot)}
                    className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                      selectedSlot?.id === slot.id
                        ? 'border-brand bg-brand/10 ring-1 ring-brand/30'
                        : 'border-border bg-surface-2/30 hover:border-brand/40'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-black text-text-primary">
                        {new Date(slot.scheduled_date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          slot.status === 'published' ? 'bg-green-500/20 text-green-400' : 'bg-surface-2 text-text-muted'
                        }`}>
                          {slot.status}
                        </span>
                        {slot.status !== 'planned' && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSlotPost(slot, e)}
                            className="p-0.5 text-text-muted hover:text-red-400 rounded hover:bg-red-500/10 transition-colors"
                            title="Reset slot and delete scheduled content"
                          >
                            <Icon icon="solar:trash-bin-trash-bold" className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs font-bold text-brand truncate">{slot.social_content_series?.name}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Candidate Rerank & Selection Engine */}
          <div className="lg:col-span-2 space-y-6">
            {selectedSlot ? (
              <div className="card-cal p-6 space-y-6">
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <div>
                    <span className="text-[10px] font-black text-brand uppercase tracking-widest">
                      Slot: {new Date(selectedSlot.scheduled_date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                    </span>
                    <h3 className="text-xl font-black text-text-primary">{selectedSlot.social_content_series?.name}</h3>
                  </div>

                  <button
                    disabled={!selectedCandidate || isGeneratingBrief}
                    onClick={handleGenerateBrief}
                    className="px-5 py-2.5 bg-brand text-black font-black text-xs uppercase tracking-wider rounded-lg hover:brightness-110 disabled:opacity-50 transition-all shadow-md flex items-center gap-2"
                  >
                    <Icon icon="solar:sparkles-bold" className="w-4 h-4" />
                    Generate Brief & Copy
                  </button>
                </div>

                {/* Candidate Selection List */}
                <div className="space-y-3">
                  <h4 className="text-xs font-black text-text-muted uppercase tracking-wider">
                    Scored & Reranked Candidate Possibilities ({candidates.length})
                  </h4>

                  {isLoadingCandidates ? (
                    <div className="p-12 text-center text-sm text-text-muted flex items-center justify-center gap-3">
                      <div className="w-5 h-5 border-2 border-brand/30 border-t-brand rounded-full animate-spin"></div>
                      <span>Querying MuviDB candidate engine...</span>
                    </div>
                  ) : candidates.length === 0 ? (
                    <p className="text-sm text-text-muted italic">No candidates found for this series criteria.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
                      {candidates.map((item, idx) => (
                        <div
                          key={item.candidate.id}
                          onClick={() => setSelectedCandidate(item)}
                          className={`p-3.5 rounded-xl border text-left cursor-pointer transition-all flex items-start gap-3 ${
                            selectedCandidate?.candidate.id === item.candidate.id
                              ? 'border-brand bg-brand/10 ring-2 ring-brand/30'
                              : 'border-border bg-surface-2/30 hover:border-brand/40'
                          }`}
                        >
                          {item.candidate.imageUrl ? (
                            <img src={item.candidate.imageUrl} alt="" className="w-10 h-10 object-cover rounded-lg bg-surface-2 shrink-0" />
                          ) : (
                            <div className="w-10 h-10 bg-surface-2 border border-border rounded-lg flex items-center justify-center font-black text-xs shrink-0">
                              {item.candidate.name.charAt(0)}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h5 className="text-xs font-bold text-text-primary truncate">{item.candidate.name}</h5>
                              <span className="text-[10px] font-black text-brand shrink-0">Score: {item.score}</span>
                            </div>
                            <p className="text-[11px] text-text-muted truncate mt-0.5">{item.candidate.subtext}</p>
                            <p className="text-[10px] text-text-muted/80 line-clamp-1 mt-1 italic">
                              Why: {item.reasons.slice(0, 2).join(' • ')}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="card-cal p-12 text-center text-text-muted space-y-3">
                <Icon icon="solar:calendar-minimalistic-bold" className="w-12 h-12 mx-auto text-text-muted/40" />
                <p className="text-sm font-medium">Select a calendar slot from the left to explore candidate recommendations.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DRAFTS & BRIEF WORKSPACE */}
      {activeTab === 'drafts' && (
        <div className="space-y-6">
          {activeDraft ? (
            <div className="card-cal p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div>
                  <span className="text-[10px] font-black text-brand uppercase tracking-widest">
                    Editorial Brief • {activeDraft.factPack?.entity?.name}
                  </span>
                  <h3 className="text-2xl font-black text-text-primary">{activeDraft.chosenAngle?.title}</h3>
                </div>

                <button
                  onClick={() =>
                    handleMarkPublished(
                      activeDraft.draft?.id,
                      activeDraft.draft?.calendar_id,
                      activeDraft.factPack?.entity?.type,
                      activeDraft.factPack?.entity?.id
                    )
                  }
                  className="px-5 py-2.5 bg-green-500 text-black font-black text-xs uppercase tracking-wider rounded-lg hover:brightness-110 transition-all flex items-center gap-2 shadow-sm"
                >
                  <Icon icon="solar:check-read-bold" className="w-4 h-4" />
                  Mark Published
                </button>
              </div>

              {/* Brief Details Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Figma Design Copy */}
                <div className="lg:col-span-1 space-y-4 bg-surface-2/30 p-4 border border-border rounded-xl">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-brand">Figma Template Key</h4>
                    <span className="text-[10px] font-mono font-bold bg-surface-2 px-2 py-0.5 rounded border border-border">
                      {activeDraft.draft?.figma_template_key || 'people-filmography'}
                    </span>
                  </div>

                  <div className="space-y-3 pt-2">
                    <div>
                      <span className="text-[10px] font-black text-text-muted uppercase">Cover Headline</span>
                      <p className="text-sm font-bold text-text-primary mt-0.5">{activeDraft.copy?.headline}</p>
                    </div>

                    <div>
                      <span className="text-[10px] font-black text-text-muted uppercase">Subheadline</span>
                      <p className="text-xs text-text-muted mt-0.5">{activeDraft.copy?.subheadline}</p>
                    </div>

                    <div className="space-y-2 pt-2">
                      <span className="text-[10px] font-black text-text-muted uppercase">Figma Carousel Slides</span>
                      {(activeDraft.copy?.design_copy?.slides || []).map((slide, idx) => (
                        <div key={idx} className="p-2.5 bg-surface border border-border rounded-lg text-xs space-y-1">
                          <span className="text-[9px] font-black text-brand uppercase">Slide {slide.position}</span>
                          <p className="font-bold text-text-primary">{slide.title}</p>
                          {slide.supporting_text && <p className="text-[11px] text-text-muted">{slide.supporting_text}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Multi-Platform Captions */}
                <div className="lg:col-span-2 space-y-4">
                  <div className="p-4 bg-surface-2/30 border border-border rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-wider text-brand">Instagram Caption</h4>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(activeDraft.copy?.instagram?.caption || '');
                          toast.success('Instagram caption copied!');
                        }}
                        className="text-xs text-brand font-bold hover:underline flex items-center gap-1"
                      >
                        <Icon icon="solar:copy-bold" className="w-3.5 h-3.5" /> Copy
                      </button>
                    </div>
                    <p className="text-xs text-text-primary whitespace-pre-wrap leading-relaxed font-medium">
                      {activeDraft.copy?.instagram?.caption}
                    </p>
                    <p className="text-xs text-brand font-bold italic">{activeDraft.copy?.instagram?.cta}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 bg-surface-2/30 border border-border rounded-xl space-y-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-brand">X / Twitter Text</h4>
                      <p className="text-xs text-text-primary font-medium">{activeDraft.copy?.x?.text}</p>
                    </div>

                    <div className="p-4 bg-surface-2/30 border border-border rounded-xl space-y-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-brand">Threads Post</h4>
                      <p className="text-xs text-text-primary font-medium">{activeDraft.copy?.threads?.text}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="card-cal p-12 text-center text-text-muted space-y-3">
              <Icon icon="solar:document-text-bold" className="w-12 h-12 mx-auto text-text-muted/40" />
              <p className="text-sm font-medium">No active brief selected. Generate a brief from the Calendar tab first.</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 7: EDITORIAL & SPONSORED BANNER SETTINGS */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          <div className="card-cal p-6 space-y-4">
            <div>
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-brand">
                Commercial Display &amp; Placement
              </span>
              <h3 className="font-heading font-black text-lg text-text-primary mt-1">
                Sponsored Banners &amp; Film School Ads
              </h3>
              <p className="text-xs text-text-muted mt-1 max-w-2xl leading-relaxed">
                Control active native advertising campaigns and academy partner banners displayed across the MuviDB homepage.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {/* Del-York Academy School Ad */}
              <div className="p-5 rounded-xl border border-border bg-surface-2/40 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30">
                      Film Academy Ad
                    </span>
                    <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                      adSettings.delyork !== false ? 'text-green-400' : 'text-text-muted'
                    }`}>
                      <span className={`w-2 h-2 rounded-full ${
                        adSettings.delyork !== false ? 'bg-green-400 animate-pulse' : 'bg-border'
                      }`} />
                      {adSettings.delyork !== false ? 'Active on Homepage' : 'Paused / Hidden'}
                    </span>
                  </div>

                  <h4 className="font-heading font-black text-sm text-text-primary">
                    Del-York Creative Academy Campaign
                  </h4>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Editorial Rectangle Bento ad showcasing DCA Hollywood/Nollywood bootcamps, official campus reel, and admissions desk.
                  </p>
                  <p className="text-[11px] text-text-secondary font-mono truncate">
                    Destination: https://delyorkcreative.academy
                  </p>
                </div>

                <div className="pt-3 border-t border-border/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-text-muted">Display Status</span>
                  <button
                    type="button"
                    onClick={() => handleToggleAd('delyork', 'Del-York Creative Academy')}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                      adSettings.delyork !== false
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30'
                        : 'bg-surface border border-border text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <Icon icon={adSettings.delyork !== false ? 'solar:eye-bold' : 'solar:eye-closed-bold'} className="w-4 h-4" />
                    <span>{adSettings.delyork !== false ? 'Visible (Turn Off)' : 'Hidden (Turn On)'}</span>
                  </button>
                </div>
              </div>

              {/* OAFP Guild Gala Banner */}
              <div className="p-5 rounded-xl border border-border bg-surface-2/40 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      Guild Event Ribbon
                    </span>
                    <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                      adSettings.oafp !== false ? 'text-green-400' : 'text-text-muted'
                    }`}>
                      <span className={`w-2 h-2 rounded-full ${
                        adSettings.oafp !== false ? 'bg-green-400 animate-pulse' : 'bg-border'
                      }`} />
                      {adSettings.oafp !== false ? 'Active on Homepage' : 'Paused / Hidden'}
                    </span>
                  </div>

                  <h4 className="font-heading font-black text-sm text-text-primary">
                    The OAFP Honors 2026 Gala Ribbon
                  </h4>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Panorama ribbon celebrating 30+ years of Nollywood legends with presidential banquet RSVP.
                  </p>
                  <p className="text-[11px] text-text-secondary font-mono truncate">
                    Destination: https://oafp-awards.example.com
                  </p>
                </div>

                <div className="pt-3 border-t border-border/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-text-muted">Display Status</span>
                  <button
                    type="button"
                    onClick={() => handleToggleAd('oafp', 'OAFP Honors')}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                      adSettings.oafp !== false
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                        : 'bg-surface border border-border text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <Icon icon={adSettings.oafp !== false ? 'solar:eye-bold' : 'solar:eye-closed-bold'} className="w-4 h-4" />
                    <span>{adSettings.oafp !== false ? 'Visible (Turn Off)' : 'Hidden (Turn On)'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL OPPORTUNITY MODAL */}
      {activeTab === 'journal' && (
        <section className="space-y-6 animate-in fade-in duration-300">
          <div className="card-cal p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-text-primary">Automated MuviDB Journal</h2>
              <p className="text-xs text-text-muted mt-1">
                Every draft rotates editorial voice, headline shape, and human analogy — grounded in real MuviDB database records with internal links for Google Search Console.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={journalCategory}
                onChange={(e) => setJournalCategory(e.target.value)}
                className="bg-surface-2 border border-border text-text-primary rounded-lg px-3 py-2 text-xs font-bold focus:border-brand focus:outline-none"
              >
                <option value="auto">Auto-rotate topic</option>
                <option value="box_office">Box Office</option>
                <option value="streaming">Streaming</option>
                <option value="cinema">In Cinemas</option>
                <option value="stage">Stage & Theatre</option>
                <option value="spotlight">Spotlight</option>
              </select>
              <button
                onClick={handleGenerateJournal}
                disabled={isGeneratingJournal}
                className="px-4 py-2 bg-brand text-black font-black text-xs uppercase tracking-wider rounded-lg hover:brightness-110 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                <Icon
                  icon={isGeneratingJournal ? 'solar:refresh-bold' : 'solar:magic-stick-3-bold'}
                  className={`w-4 h-4 ${isGeneratingJournal ? 'animate-spin' : ''}`}
                />
                {isGeneratingJournal ? 'Writing…' : 'Generate Draft'}
              </button>
            </div>
          </div>

          {isLoadingJournal ? (
            <div className="card-cal p-8 text-center text-sm text-text-muted">Loading journal articles…</div>
          ) : journalPosts.length === 0 ? (
            <div className="card-cal p-10 text-center space-y-2">
              <Icon icon="solar:document-text-linear" className="w-8 h-8 mx-auto text-text-muted" />
              <p className="text-sm font-bold text-text-primary">No Journal articles yet</p>
              <p className="text-xs text-text-muted">Click “Generate Draft” above to write your first fresh article and send a 1-tap preview to Telegram.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {journalPosts.map((post) => (
                <div
                  key={post.id}
                  className="card-cal p-4 flex flex-col sm:flex-row sm:items-center gap-4 justify-between"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    {post.cover_image_url ? (
                      <img
                        src={post.cover_image_url}
                        alt=""
                        className="w-24 h-16 rounded-lg object-cover shrink-0 border border-border/60"
                      />
                    ) : (
                      <div className="w-24 h-16 rounded-lg bg-surface-2 shrink-0 flex items-center justify-center border border-border/60">
                        <Icon icon="solar:document-text-bold" className="w-6 h-6 text-text-muted" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-wider">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            post.status === 'published'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : post.status === 'skipped'
                                ? 'bg-zinc-500/15 text-zinc-400'
                                : 'bg-amber-500/15 text-amber-400'
                          }`}
                        >
                          {post.status}
                        </span>
                        <span className="text-brand">{String(post.category || '').replace(/_/g, ' ')}</span>
                        <span className="text-text-muted">• {String(post.angle_key || '').replace(/_/g, ' ')}</span>
                      </div>
                      <h3 className="text-sm font-black text-text-primary truncate">{post.title}</h3>
                      <p className="text-xs text-text-muted line-clamp-2">{post.excerpt}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {post.status === 'published' && (
                      <a
                        href={`/journal/${post.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 border border-border rounded-lg text-xs font-bold text-text-primary hover:border-brand transition-colors"
                      >
                        View Live
                      </a>
                    )}
                    <button
                      onClick={() => handleToggleJournalStatus(post)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase cursor-pointer ${
                        post.status === 'published'
                          ? 'border border-border text-text-muted hover:text-text-primary'
                          : 'bg-emerald-500 text-black hover:brightness-110'
                      }`}
                    >
                      {post.status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      onClick={() => handleDeleteJournalPost(post)}
                      className="px-2.5 py-1.5 border border-red-500/30 text-red-400 rounded-lg text-xs font-bold hover:bg-red-500/10 cursor-pointer"
                      title="Delete article"
                    >
                      <Icon icon="solar:trash-bin-trash-linear" className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {isEventModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="card-cal max-w-lg w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-brand">+ Add Content Opportunity</h3>
              <button onClick={() => setIsEventModalOpen(false)} className="text-text-muted hover:text-text-primary">✕</button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-black text-text-muted uppercase mb-1">Headline / Title *</label>
                <input
                  type="text"
                  className="w-full bg-surface-2 border border-border text-text-primary rounded-lg px-3 py-2 text-sm focus:border-brand focus:outline-none"
                  placeholder="e.g. King of Boys 3 Confirmed for Cinema Release"
                  value={newEvent.title}
                  onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-text-muted uppercase mb-1">Source URL (optional)</label>
                <input
                  type="url"
                  className="w-full bg-surface-2 border border-border text-text-primary rounded-lg px-3 py-2 text-sm focus:border-brand focus:outline-none"
                  placeholder="https://..."
                  value={newEvent.source_url}
                  onChange={(e) => setNewEvent({ ...newEvent, source_url: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-text-muted uppercase mb-1">Notes / Summary</label>
                <textarea
                  rows={3}
                  className="w-full bg-surface-2 border border-border text-text-primary rounded-lg px-3 py-2 text-sm focus:border-brand focus:outline-none"
                  placeholder="Additional context or editorial ideas..."
                  value={newEvent.description}
                  onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => setIsEventModalOpen(false)} className="px-4 py-2 border border-border rounded-lg text-xs font-bold">
                Cancel
              </button>
              <button onClick={handleSaveEvent} className="px-4 py-2 bg-brand text-black rounded-lg text-xs font-black uppercase">
                Save Opportunity
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
