import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { formatRole } from '../lib/creditRoles';
import { authHeaders } from '../lib/apiAuth';
import { professionalRoleLabel, isCriticOnlyUser } from '../lib/professionalRoles';
import { getProfileProgress } from '../lib/professionalProfile';
import { formatViewCount } from '../utils/youtube';
import { fetchPersonStageCredits } from '../lib/plays';
import {
  fetchPersonCommercials,
  deletePersonCommercial,
  updatePersonCommercial,
  COMMERCIAL_MEDIA_TYPES,
} from '../lib/commercials';
import ViewAllLink from '../components/ui/ViewAllLink';
import CreditRequestModal from '../components/professional/CreditRequestModal';
import CommercialWorkModal from '../components/professional/CommercialWorkModal';
import ProfileEditorModal from '../components/professional/ProfileEditorModal';
import CareerPassportModal from '../components/professional/CareerPassportModal';
import CareerPassportWelcome from '../components/professional/CareerPassportWelcome';
import PhotoUploadModal from '../components/professional/PhotoUploadModal';
import VideoUploadModal from '../components/professional/VideoUploadModal';
import ProVideoTheaterModal from '../components/professional/ProVideoTheaterModal';
import PortfolioEditorModal from '../components/professional/PortfolioEditorModal';
import DashboardWalkthroughModal from '../components/professional/DashboardWalkthroughModal';
import ProMarketplaceTab from '../components/professional/ProMarketplaceTab';
import { submitProProfileUpdate } from '../lib/proModeration';
import YouTubeChannelPicker from '../components/youtube/YouTubeChannelPicker';

const NIGERIAN_GUILDS = [
  { id: 'agn', label: 'Actors Guild of Nigeria (AGN)', badge: 'AGN' },
  { id: 'dgn', label: 'Directors Guild of Nigeria (DGN)', badge: 'DGN' },
  { id: 'tampan', label: 'Theatre Arts & Motion Pictures Practitioners Association (TAMPAN)', badge: 'TAMPAN' },
  { id: 'ancop', label: 'Association of Nollywood Core Producers (ANCOP)', badge: 'ANCOP' },
  { id: 'cdgn', label: 'Creative Designers Guild of Nigeria (CDGN)', badge: 'CDGN' },
  { id: 'sag_aftra', label: 'SAG-AFTRA (International)', badge: 'SAG-AFTRA' },
];

const OPEN_STATUSES = ['submitted', 'pending', 'in_review', 'needs_information'];

function StatusPill({ status }) {
  const normalized = String(status || 'pending');
  const display = normalized === 'auto_published' ? 'published' : normalized.replaceAll('_', ' ');
  const tone = normalized === 'approved' || normalized === 'auto_published'
    ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
    : normalized === 'rejected' || normalized === 'reverted'
      ? 'border-red-500/20 bg-red-500/10 text-red-400'
      : 'border-amber-500/20 bg-amber-500/10 text-amber-400';
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${tone}`}>
      {display}
    </span>
  );
}

function MetricCard({ icon, label, value, detail, highlight }) {
  return (
    <article className="group rounded-2xl border border-border bg-surface p-4 transition hover:-translate-y-0.5 hover:border-brand/40">
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-semibold text-text-muted">{label}</p>
        <span className={`rounded-lg p-2 ${highlight ? 'bg-red-500/10 text-red-400' : 'bg-brand/10 text-brand'}`}>
          <Icon icon={icon} width="16" />
        </span>
      </div>
      <p className="mt-2.5 text-2xl font-bold tracking-tight text-text-primary">{value}</p>
      <p className="mt-0.5 truncate text-xs text-text-muted">{detail}</p>
    </article>
  );
}

function EmptyState({ icon, title, body, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-white/[.015] px-6 py-10 text-center">
      <Icon icon={icon} width="32" className="mx-auto text-brand" />
      <h3 className="mt-3 text-sm font-black text-text-primary">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function formatMoney(value, currency = 'NGN') {
  const amount = Number(value) || 0;
  const prefix = currency === 'NGN' ? '₦' : `${currency} `;
  if (amount >= 1_000_000_000) return `${prefix}${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `${prefix}${(amount / 1_000_000).toFixed(1)}M`;
  return `${prefix}${amount.toLocaleString()}`;
}

export default function ProDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [access, setAccess] = useState(null);
  const [claim, setClaim] = useState(null);
  const [credits, setCredits] = useState([]);
  const [stageCredits, setStageCredits] = useState([]);
  const [commercials, setCommercials] = useState([]);
  const [commercialModalOpen, setCommercialModalOpen] = useState(false);
  const [editingCommercial, setEditingCommercial] = useState(null);
  const [creditRequests, setCreditRequests] = useState([]);
  const [profileRequests, setProfileRequests] = useState([]);

  const initialTab = searchParams.get('tab') || 'overview';
  const [activeTab, setActiveTabState] = useState(initialTab);
  const setActiveTab = (tabId) => {
    setActiveTabState(tabId);
    if (tabId === 'overview') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: tabId }, { replace: true });
    }
  };
  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && paramTab !== activeTab) setActiveTabState(paramTab);
  }, [searchParams]);
  const [showWalkthrough, setShowWalkthrough] = useState(false);

  // Check if user should see skippable walkthrough
  useEffect(() => {
    try {
      const seen = localStorage.getItem('muvidb_pro_walkthrough_seen');
      if (!seen) {
        const timer = setTimeout(() => setShowWalkthrough(true), 800);
        return () => clearTimeout(timer);
      }
    } catch (_) {}
  }, []);

  // Filmography Toolbar State
  const [creditMedium, setCreditMedium] = useState('screen'); // 'screen' | 'stage'
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [releaseFilter, setReleaseFilter] = useState('all');
  const [sortKey, setSortKey] = useState('year_desc');

  // Edit Credit & Stage Credit Request States
  const [editingCredit, setEditingCredit] = useState(null);
  const [savingCreditEdit, setSavingCreditEdit] = useState(false);
  const [addingStageCredit, setAddingStageCredit] = useState(false);
  const [stagePlayQuery, setStagePlayQuery] = useState('');
  const [stagePlayResults, setStagePlayResults] = useState([]);
  const [selectedPlay, setSelectedPlay] = useState(null);
  const [stageNewPlayMode, setStageNewPlayMode] = useState(false);
  const [stageForm, setStageForm] = useState({
    play_title: '',
    year: new Date().getFullYear(),
    venue: '',
    role: 'Actor',
    character_name: '',
    note: '',
  });
  const [savingStageCredit, setSavingStageCredit] = useState(false);

  // Photos & Media State
  const [photoCategoryFilter, setPhotoCategoryFilter] = useState('all');
  const [videoCategoryFilter, setVideoCategoryFilter] = useState('all');

  // Modals & Action States
  const [addingCredit, setAddingCredit] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [editingPortfolio, setEditingPortfolio] = useState(false);
  const [togglingTalents, setTogglingTalents] = useState(false);

  const handleToggleShowInTalents = async () => {
    if (!person?.id || togglingTalents) return;
    const nextValue = person?.show_in_talents === false;
    setTogglingTalents(true);
    try {
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'update-own-profile',
          fields: { show_in_talents: nextValue },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update visibility');
      toast.success(
        nextValue
          ? 'Listed in Industry Talents (/talents)'
          : 'Hidden from /talents. Your /people profile remains public.'
      );
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not update Industry Talents visibility');
    } finally {
      setTogglingTalents(false);
    }
  };

  // Inline Form States (Less Pop-ups)
  const [inlineRepOpen, setInlineRepOpen] = useState(false);
  const [repForm, setRepForm] = useState({
    agency: '',
    agent_name: '',
    agent_email: '',
    agent_phone: '',
    manager_name: '',
    manager_email: '',
    publicist: '',
    guilds: ['agn'],
    territory: 'Pan-African & International',
  });
  const [savingRep, setSavingRep] = useState(false);

  const [inlineAwardOpen, setInlineAwardOpen] = useState(false);
  const [editingAwardIndex, setEditingAwardIndex] = useState(null);
  const [awardForm, setAwardForm] = useState({
    name: '',
    category: '',
    year: new Date().getFullYear(),
    status: 'Winner',
    organization: '',
  });
  const [savingAward, setSavingAward] = useState(false);

  const [theaterVideo, setTheaterVideo] = useState(null);
  const [passportOpen, setPassportOpen] = useState(false);
  const [passportInitialTab, setPassportInitialTab] = useState('spotlight');
  const [welcomeOpen, setWelcomeOpen] = useState(false);

  const openShareStudio = (tab = 'spotlight') => {
    setPassportInitialTab(tab);
    setPassportOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('share') === 'spotlight' && access?.people) {
      openShareStudio('spotlight');
    }
  }, [searchParams, access]);
  const [exporting, setExporting] = useState(null);

  // Quick YouTube Channel Connect (Overview)
  const [ytConnectOpen, setYtConnectOpen] = useState(false);
  const [ytConnectInput, setYtConnectInput] = useState('');
  const [ytConnectPreview, setYtConnectPreview] = useState(null);
  const [ytChecking, setYtChecking] = useState(false);
  const [ytSaving, setYtSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setLoadError(false);
    try {
      const { data: accessRow, error: accessError } = await supabase
        .from('actor_profile_access')
        .select('*,people(*)')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle();

      if (accessError) throw accessError;
      setAccess(accessRow || null);

      if (!accessRow) {
        const [{ data: claimRow, error: claimError }, { data: criticRow }] = await Promise.all([
          supabase
            .from('profile_claims')
            .select('*,people(*)')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('critics')
            .select('id')
            .eq('claimed_by', user.id)
            .limit(1)
            .maybeSingle(),
        ]);

        if (claimError) throw claimError;
        if (!claimRow && (criticRow?.id || isCriticOnlyUser(user))) {
          navigate('/critic-dashboard', { replace: true });
          return;
        }
        setClaim(claimRow || null);
        setCredits([]);
        setStageCredits([]);
        setCommercials([]);
        setCreditRequests([]);
        setProfileRequests([]);
        return;
      }

      const [creditResponse, stageCreditResponse, commercialsResponse, requestResponse, profileResponse] = await Promise.all([
        fetch(`/api/content?resource=person-credits&personId=${encodeURIComponent(accessRow.person_id)}`).then((res) =>
          res.ok ? res.json() : Promise.reject(new Error('credits unavailable'))
        ),
        fetchPersonStageCredits(accessRow.person_id),
        fetchPersonCommercials(accessRow.person_id, { includeAll: true }),
        supabase
          .from('actor_credit_requests')
          .select('*')
          .eq('submitted_by', user.id)
          .eq('person_id', accessRow.person_id)
          .order('created_at', { ascending: false }),
        supabase
          .from('contributions')
          .select('id,type,status,payload,note,created_at,reviewed_at')
          .eq('submitted_by', user.id)
          .in('type', ['edit_person', 'edit_credit', 'stage_credit'])
          .eq('target_id', accessRow.person_id)
          .order('created_at', { ascending: false }),
      ]);

      if (requestResponse.error) throw requestResponse.error;
      if (profileResponse.error) throw profileResponse.error;

      setCredits(creditResponse.credits || []);
      setStageCredits(stageCreditResponse || []);
      setCommercials(commercialsResponse || []);
      setCreditRequests(requestResponse.data || []);
      setProfileRequests(profileResponse.data || []);
    } catch (error) {
      console.error('Professional dashboard failed to load', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    document.title = 'MuviDB Pro Creator Dashboard | MuviDB';
    load();
  }, [load]);

  const person = access?.people || {};
  const progress = useMemo(() => getProfileProgress(person, credits), [person, credits]);
  const pendingRemoval = useMemo(
    () => new Set(creditRequests.filter((r) => r.request_type === 'remove' && OPEN_STATUSES.includes(r.status)).map((r) => r.credit_id)),
    [creditRequests]
  );
  const openRequests = [...creditRequests, ...profileRequests].filter((r) => OPEN_STATUSES.includes(r.status));
  const hasPendingProfileUpdate = profileRequests.some((r) => OPEN_STATUSES.includes(r.status));

  // Extract Highlights / Photos / Videos from person record
  const youtubeStats = person.youtube_stats || {};
  const highlights = Array.isArray(youtubeStats.instagram_highlights) ? youtubeStats.instagram_highlights : [];
  const photosList = useMemo(() => highlights.filter((h) => h.type === 'photo'), [highlights]);
  const videosList = useMemo(() => highlights.filter((h) => h.type === 'video'), [highlights]);
  const awardsList = Array.isArray(person.awards) ? person.awards : [];
  const repData = youtubeStats.representation || {};

  const pendingRepRequest = profileRequests.find(
    (r) => OPEN_STATUSES.includes(r.status) && r.payload?.fields?.representation
  );
  const pendingAwardsRequest = profileRequests.find(
    (r) => OPEN_STATUSES.includes(r.status) && r.payload?.fields?.awards
  );

  useEffect(() => {
    if (repData && Object.keys(repData).length) {
      setRepForm({
        agency: repData.agency || '',
        agent_name: repData.agent_name || '',
        agent_email: repData.agent_email || '',
        agent_phone: repData.agent_phone || '',
        manager_name: repData.manager_name || '',
        manager_email: repData.manager_email || '',
        publicist: repData.publicist || '',
        guilds: Array.isArray(repData.guilds) && repData.guilds.length ? repData.guilds : ['agn'],
        territory: repData.territory || 'Pan-African & International',
      });
    }
  }, [person.id, repData.agency, repData.agent_name, repData.manager_name]);

  const handleSaveRepresentation = async (e) => {
    e.preventDefault();
    setSavingRep(true);
    try {
      const updatedRep = {
        agency: repForm.agency.trim() || null,
        agent_name: repForm.agent_name.trim() || null,
        agent_email: repForm.agent_email.trim() || null,
        agent_phone: repForm.agent_phone.trim() || null,
        manager_name: repForm.manager_name.trim() || null,
        manager_email: repForm.manager_email.trim() || null,
        publicist: repForm.publicist.trim() || null,
        guilds: repForm.guilds,
        territory: repForm.territory || 'Pan-African & International',
        updated_at: new Date().toISOString(),
      };

      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'update-own-profile',
          representation: updatedRep,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update representation');

      toast.success('Representation & guild memberships updated!');
      setInlineRepOpen(false);
      load();
    } catch (err) {
      console.error('Representation submit error:', err);
      toast.error('Failed to submit representation updates.');
    } finally {
      setSavingRep(false);
    }
  };

  const handleSaveAward = async (e) => {
    e.preventDefault();
    if (!awardForm.name.trim()) {
      return toast.error('Please enter the award or organization name.');
    }
    setSavingAward(true);
    try {
      const newAwardItem = {
        name: awardForm.name.trim(),
        category: awardForm.category.trim() || 'General Recognition',
        year: Number(awardForm.year) || new Date().getFullYear(),
        status: awardForm.status || 'Winner',
        organization: awardForm.organization.trim() || null,
        created_at: new Date().toISOString(),
      };

      const existingAwards = Array.isArray(person.awards) ? [...person.awards] : [];
      const isEditing = editingAwardIndex !== null && existingAwards[editingAwardIndex];
      const updatedAwards = isEditing
        ? existingAwards.map((item, idx) => (idx === editingAwardIndex ? { ...item, ...newAwardItem, created_at: item.created_at || newAwardItem.created_at } : item))
        : [newAwardItem, ...existingAwards];

      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'self-save-awards',
          personId: person.id,
          awards: updatedAwards,
          changeSummary: `${isEditing ? 'Edited' : 'Added'} ${newAwardItem.status}: "${newAwardItem.name}" (${newAwardItem.year}) - ${newAwardItem.category}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save award');

      toast.success(isEditing ? 'Award updated!' : 'Award added to your profile!');
      setAwardForm({
        name: '',
        category: '',
        year: new Date().getFullYear(),
        status: 'Winner',
        organization: '',
      });
      setEditingAwardIndex(null);
      setInlineAwardOpen(false);
      load();
    } catch (err) {
      console.error('Award save error:', err);
      toast.error(err?.message || 'Failed to save award.');
    } finally {
      setSavingAward(false);
    }
  };

  const handleStartEditAward = (award, index) => {
    setEditingAwardIndex(index);
    setAwardForm({
      name: award.name || '',
      category: award.category || '',
      year: award.year || new Date().getFullYear(),
      status: award.status || 'Winner',
      organization: award.organization || '',
    });
    setInlineAwardOpen(true);
  };

  const handleDeleteAward = async (award, index) => {
    if (!window.confirm(`Remove "${award.name}" (${award.year || ''}) from your awards?`)) return;
    setSavingAward(true);
    try {
      const existingAwards = Array.isArray(person.awards) ? [...person.awards] : [];
      const updatedAwards = existingAwards.filter((_, idx) => idx !== index);
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'self-save-awards',
          personId: person.id,
          awards: updatedAwards,
          changeSummary: `Removed award: "${award.name}" (${award.year || 'N/A'})`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to remove award');
      toast.success('Award removed.');
      load();
    } catch (err) {
      console.error('Award delete error:', err);
      toast.error(err?.message || 'Failed to remove award.');
    } finally {
      setSavingAward(false);
    }
  };

  const roles = (user?.professional_roles?.length ? user.professional_roles : [person?.known_for_department || 'actor']).map(
    professionalRoleLabel
  );

  const youtubeViews = Number(youtubeStats.views) || 0;
  const youtubeSubscribers = Number(youtubeStats.subscribers) || 0;
  const uniqueCreditsForBo = useMemo(() => {
    const seen = new Set();
    return credits.filter((c) => {
      const fid = c.films?.id || c.film_id;
      if (!fid || seen.has(fid)) return false;
      seen.add(fid);
      return true;
    });
  }, [credits]);

  const cinemaBoxOffice = uniqueCreditsForBo.reduce((sum, credit) => {
    const film = credit.films || {};
    const bo = Number(film.streaming_links?.box_office?.domestic || film.box_office_domestic || film.box_office_worldwide) || 0;
    return sum + (Number.isFinite(bo) ? bo : 0);
  }, 0);

  const uniqueStageCreditsForBo = useMemo(() => {
    const seen = new Set();
    return (stageCredits || []).filter((c) => {
      const pid = c.plays?.id || c.play_id;
      if (!pid || seen.has(pid)) return false;
      seen.add(pid);
      return true;
    });
  }, [stageCredits]);

  const stageBoxOffice = uniqueStageCreditsForBo.reduce((sum, credit) => {
    const play = credit.plays || {};
    const bo = Number(play.box_office_domestic || 0);
    return sum + (Number.isFinite(bo) ? bo : 0);
  }, 0);

  const reportedBoxOffice = cinemaBoxOffice + stageBoxOffice;

  // Filtered & Sorted Credits
  const filteredCredits = useMemo(() => {
    return credits.filter((c) => {
      const film = c.films || {};
      const titleMatch = !searchQuery || (film.title || '').toLowerCase().includes(searchQuery.toLowerCase()) || (c.character_name || '').toLowerCase().includes(searchQuery.toLowerCase());
      if (!titleMatch) return false;

      // Role filter
      if (roleFilter === 'acting' && c.role !== 'actor') return false;
      if (roleFilter === 'directing' && c.role !== 'director') return false;
      if (roleFilter === 'producing' && !['producer', 'executive_producer'].includes(c.role)) return false;

      // Release filter
      if (releaseFilter === 'cinema' && film.release_type !== 'cinema' && !film.box_office_source) return false;
      if (releaseFilter === 'youtube' && !film.youtube_watch_url && film.release_type !== 'youtube') return false;
      if (releaseFilter === 'streaming' && !['netflix', 'prime', 'amazon', 'showmax'].includes(film.release_type)) return false;

      return true;
    }).sort((a, b) => {
      if (sortKey === 'year_desc') return (b.films?.year || 0) - (a.films?.year || 0);
      if (sortKey === 'year_asc') return (a.films?.year || 0) - (b.films?.year || 0);
      if (sortKey === 'title_asc') return (a.films?.title || '').localeCompare(b.films?.title || '');
      if (sortKey === 'box_office') {
        const aBox = Number(a.films?.box_office_domestic || a.films?.box_office_worldwide) || Number(a.films?.view_count) || 0;
        const bBox = Number(b.films?.box_office_domestic || b.films?.box_office_worldwide) || Number(b.films?.view_count) || 0;
        return bBox - aBox;
      }
      return 0;
    });
  }, [credits, searchQuery, roleFilter, releaseFilter, sortKey]);

  const requestRemoval = async (credit) => {
    const title = credit.films?.title || 'this credit';
    if (!window.confirm(`Remove your credit on "${title}" from your filmography?`)) return;
    try {
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'self-remove-credit',
          personId: access.person_id,
          creditId: credit.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'We couldn’t remove this credit.');

      toast.success('Credit removed from your filmography.');
      load();
    } catch (error) {
      console.error('Credit removal failed', error);
      toast.error(error?.message || 'We couldn’t remove this credit. Please try again.');
    }
  };

  // Search plays for Stage Credit request
  useEffect(() => {
    if (!addingStageCredit || stageNewPlayMode || stagePlayQuery.trim().length < 2 || selectedPlay) {
      setStagePlayResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('plays')
        .select('id,title,year,poster_url,venue')
        .ilike('title', `%${stagePlayQuery.trim()}%`)
        .limit(6);
      setStagePlayResults(data || []);
    }, 250);
    return () => clearTimeout(timer);
  }, [addingStageCredit, stageNewPlayMode, stagePlayQuery, selectedPlay]);

  const handleSubmitCreditEdit = async (e) => {
    e.preventDefault();
    if (!editingCredit?.credit) return;
    setSavingCreditEdit(true);
    try {
      const c = editingCredit.credit;
      const role = editingCredit.role.trim() || c.role;
      const characterName = editingCredit.character_name.trim() || null;
      const billingOrder = editingCredit.billing_order !== '' ? Number(editingCredit.billing_order) : null;
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'self-edit-credit',
          personId: access.person_id,
          creditId: c.id,
          role,
          characterName,
          billingOrder,
          note: editingCredit.note?.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update credit');
      toast.success('Credit updated!');
      setEditingCredit(null);
      load();
    } catch (err) {
      console.error('Credit edit failed:', err);
      toast.error(err?.message || 'Failed to update credit.');
    } finally {
      setSavingCreditEdit(false);
    }
  };

  const handleSubmitStageCredit = async (e) => {
    e.preventDefault();
    if (!stageNewPlayMode && !selectedPlay) return toast.error('Select a stage play or switch to add a new play.');
    if (stageNewPlayMode && !stageForm.play_title.trim()) return toast.error('Enter the stage play title.');
    setSavingStageCredit(true);
    try {
      const playTitle = stageNewPlayMode ? stageForm.play_title.trim() : selectedPlay.title;
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'self-stage-credit',
          personId: access.person_id,
          subAction: 'add',
          playId: stageNewPlayMode ? null : selectedPlay.id,
          newPlay: stageNewPlayMode
            ? { title: playTitle, year: Number(stageForm.year) || new Date().getFullYear(), venue: stageForm.venue.trim() || null }
            : null,
          role: stageForm.role || 'Actor',
          characterName: stageForm.character_name.trim() || null,
          note: stageForm.note?.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save stage credit');
      toast.success('Stage credit added!');
      setAddingStageCredit(false);
      setSelectedPlay(null);
      setStagePlayQuery('');
      setStageForm({ play_title: '', year: new Date().getFullYear(), venue: '', role: 'Actor', character_name: '', note: '' });
      load();
    } catch (err) {
      console.error('Stage credit save failed:', err);
      toast.error(err?.message || 'Failed to save stage credit.');
    } finally {
      setSavingStageCredit(false);
    }
  };

  const handleRemoveStageCredit = async (sc) => {
    const title = sc.plays?.title || sc.play_title || 'this stage play';
    if (!window.confirm(`Remove "${title}" from your stage credits?`)) return;
    try {
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'self-stage-credit',
          personId: access.person_id,
          subAction: 'remove',
          stageCreditId: sc.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to remove stage credit');
      toast.success('Stage credit removed.');
      load();
    } catch (err) {
      console.error('Stage credit removal failed:', err);
      toast.error(err?.message || 'Failed to remove stage credit.');
    }
  };

  // Set Primary Headshot
  const handleSetPrimaryPhoto = async (photoUrl) => {
    try {
      const updatedHighlights = highlights.map((h) => ({
        ...h,
        is_primary: h.url === photoUrl,
      }));

      const { error } = await supabase
        .from('people')
        .update({
          photo_url: photoUrl,
          youtube_stats: {
            ...youtubeStats,
            instagram_highlights: updatedHighlights,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', person.id);

      if (error) throw error;
      toast.success('Primary headshot updated successfully!');
      load();
    } catch (err) {
      toast.error('Failed to set primary photo.');
    }
  };

  // Delete Media Item
  const handleDeleteMedia = async (mediaId) => {
    if (!window.confirm('Are you sure you want to remove this item from your portfolio?')) return;
    try {
      const updatedHighlights = highlights.filter((h) => h.id !== mediaId);
      const { error } = await supabase
        .from('people')
        .update({
          youtube_stats: {
            ...youtubeStats,
            instagram_highlights: updatedHighlights,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', person.id);

      if (error) throw error;
      toast.success('Media removed from your portfolio.');
      load();
    } catch (err) {
      toast.error('Failed to remove media.');
    }
  };

  const exportCv = async (format) => {
    setExporting(format);
    try {
      const response = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ action: 'export-professional-cv', format }),
      });
      if (!response.ok) throw new Error('export failed');
      const blob = await response.blob();
      const filename = `${person.name}-${format}.pdf`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(`${format === 'resume' ? 'Resume' : 'Detailed CV'} downloaded.`);
    } catch (error) {
      console.error('Professional PDF export failed', error);
      toast.error('We couldn’t prepare your PDF right now. Please try again.');
    } finally {
      setExporting(null);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-bg px-4 pb-20 pt-28">
        <div className="mx-auto max-w-7xl animate-pulse space-y-6">
          <div className="h-64 rounded-3xl bg-surface-2" />
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="h-24 rounded-2xl bg-surface-2" />
            <div className="h-24 rounded-2xl bg-surface-2" />
            <div className="h-24 rounded-2xl bg-surface-2" />
            <div className="h-24 rounded-2xl bg-surface-2" />
          </div>
          <div className="h-96 rounded-3xl bg-surface-2" />
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="min-h-screen bg-bg px-4 pb-20 pt-32">
        <section className="mx-auto max-w-xl rounded-3xl border border-border bg-surface p-9 text-center">
          <Icon icon="solar:cloud-cross-linear" width="40" className="mx-auto text-brand" />
          <h1 className="mt-4 text-2xl font-black text-text-primary">Dashboard Connection Issue</h1>
          <p className="mt-3 text-sm leading-6 text-text-muted">Your data is safe. Please check your network and refresh.</p>
          <button onClick={load} className="mt-6 rounded-xl bg-brand px-6 py-3 text-xs font-black text-text-primary">
            Try again
          </button>
        </section>
      </main>
    );
  }

  if (!access) {
    return (
      <main className="min-h-screen bg-bg px-4 pb-20 pt-32">
        <section className="mx-auto max-w-2xl rounded-3xl border border-border bg-surface p-8 text-center md:p-12">
          {claim?.status === 'pending' ? (
            <>
              <Icon icon="solar:hourglass-line-bold" width="42" className="mx-auto text-brand" />
              <p className="mt-5 text-[10px] font-black uppercase tracking-[.24em] text-brand">Profile claim</p>
              <h1 className="mt-2 text-3xl font-black text-text-primary">Your claim is under review</h1>
              <p className="mt-4 text-sm leading-7 text-text-muted">
                MuviDB will contact <strong className="text-text-primary">{claim.social_handle}</strong> on {claim.social_platform}.
              </p>
            </>
          ) : (
            <>
              <Icon icon="solar:user-check-linear" width="42" className="mx-auto text-brand" />
              <h1 className="mt-5 text-3xl font-black text-text-primary">Connect or create your professional profile</h1>
              <p className="mt-4 text-sm leading-7 text-text-muted">
                Already credited on MuviDB? Find and claim your existing page. New to the archive or still building your credits? Create a fresh profile to unlock your Pro workspace, Casting Specs, and Creator Link.
              </p>
              <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Link to="/claim" className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-7 py-3 text-xs font-black text-white hover:brightness-110 transition">
                  <Icon icon="solar:magnifer-linear" width="16" />
                  <span>Find my profile</span>
                </Link>
                <Link to="/claim?mode=create" className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-7 py-3 text-xs font-black text-text-primary hover:border-brand/50 transition">
                  <Icon icon="solar:user-plus-linear" width="16" className="text-brand" />
                  <span>Create a fresh profile</span>
                </Link>
              </div>
              <p className="mt-5 rounded-xl border border-border bg-surface-2/70 px-4 py-3 text-xs leading-relaxed text-text-muted">
                <strong className="text-text-primary">Note:</strong> If we already have an existing profile for you on MuviDB, please search and claim it first. Any fresh profile that matches an existing record will be merged so all your credits stay in one place.
              </p>
              <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/5 px-4 py-3 text-xs text-text-muted flex flex-wrap items-center justify-between gap-3">
                <span>
                  <strong className="text-text-primary">Are you a Film Critic or Reviewer?</strong> Publish uncensored reviews &amp; open your Press Shop in Critic Studio.
                </span>
                <Link to="/critic-dashboard" className="font-black text-brand hover:underline shrink-0">
                  Open Critic Studio →
                </Link>
              </div>
            </>
          )}
        </section>
      </main>
    );
  }

  const TAB_TITLES = {
    overview: 'Studio Overview',
    filmography: 'Credits & Filmography',
    commercials: 'Commercials & Brand Work',
    portfolio: 'Creator Link Studio',
    photos: 'Headshots & Production Stills',
    videos: 'Video Showreels',
    awards: 'Awards & Recognition',
    representation: 'Agency, Management & Guilds',
    intelligence: 'AI Studio & Career Insights',
    requests: 'Editorial Verification & Status',
    casting: 'Opportunities & Casting Calls',
    rentals: 'Gear & Studio Rentals',
  };

  const SIDE_NAV_SECTIONS = [
    {
      category: 'Studio',
      items: [
        { id: 'overview', label: 'Overview', icon: 'solar:home-smile-angle-bold' },
        { id: 'filmography', label: 'Credits & Filmography', icon: 'solar:clapperboard-bold', count: credits.length },
        { id: 'commercials', label: 'Brand Work / Ads', icon: 'solar:tv-bold', count: commercials.length },
        { id: 'portfolio', label: 'Creator Link', icon: 'solar:link-circle-bold', badge: 'PUBLIC' },
        { id: 'photos', label: 'Headshots & Stills', icon: 'solar:camera-bold', count: photosList.length },
        { id: 'videos', label: 'Showreels', icon: 'solar:videocamera-record-bold', count: videosList.length },
      ],
    },
    {
      category: 'Career',
      items: [
        { id: 'representation', label: 'Agency & Guilds', icon: 'solar:users-group-two-rounded-bold' },
        { id: 'awards', label: 'Awards & Honors', icon: 'solar:cup-star-bold', count: awardsList.length },
        { id: 'requests', label: 'Verification Status', icon: 'solar:inbox-bold', count: openRequests.length },
      ],
    },
    {
      category: 'Marketplace',
      items: [
        { id: 'casting', label: 'Casting & Crew Calls', icon: 'solar:case-minimalistic-bold' },
        { id: 'rentals', label: 'Gear & Rentals', icon: 'solar:camera-linear' },
      ],
    },
  ];

  const isFullWidthPortfolio = false;

  return (
    <main className="relative min-h-screen bg-bg text-text-primary">
      {/* Cinematic Ambient Glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(circle_at_80%_0%,rgba(255,83,31,.09),transparent_45%),radial-gradient(circle_at_20%_20%,rgba(255,255,255,.02),transparent_35%)]" />

      <div className="relative mx-auto flex max-w-7xl gap-8 px-4 sm:px-6 pt-[80px] pb-20">
        {/* Desktop Side Navigation Rail (Flat Notion/Conceptzilla style, no rounded box or scrollbar) */}
        {!isFullWidthPortfolio && (
          <aside className="hidden lg:flex w-56 xl:w-60 shrink-0 flex-col sticky top-24 self-start border-r border-hairline pr-5">
            <nav data-tour="sidebar-nav" className="space-y-6">
              {SIDE_NAV_SECTIONS.map((section, sIdx) => (
                <div key={sIdx} className="space-y-1">
                  <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                    {section.category}
                  </p>
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={
                            item.id === 'overview'
                              ? 'Studio home & profile summary'
                              : item.id === 'filmography'
                              ? 'Manage your film and stage credits'
                              : item.id === 'portfolio'
                              ? 'Customize your public Creator Link page'
                              : item.id === 'casting'
                              ? 'View your posted calls, applications, and applicants'
                              : item.id === 'rentals'
                              ? 'Manage your listed gear and rental enquiries'
                              : item.label
                          }
                          onClick={() => setActiveTab(item.id)}
                          className={`group flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition ${
                            isActive
                              ? 'bg-surface-2 text-text-primary font-semibold'
                              : 'text-text-secondary hover:bg-surface-2/60 hover:text-text-primary font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              icon={item.icon}
                              width="16"
                              className={isActive ? 'text-brand' : 'text-text-muted group-hover:text-text-primary'}
                            />
                            <span className="truncate">{item.label}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.count !== undefined && (
                              <span
                                className={`grid min-w-[20px] place-items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                                  isActive ? 'bg-brand/15 text-brand' : 'bg-surface-2 text-text-muted'
                                }`}
                              >
                                {item.count}
                              </span>
                            )}
                            {item.badge && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isActive
                                    ? 'bg-brand/15 text-brand'
                                    : 'bg-surface-2 text-text-muted'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>
        )}

        {/* Main Content Area */}
        <div className="min-w-0 flex-1 space-y-6">
          {/* Top Control Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
            <div className="min-w-0">
              {isFullWidthPortfolio ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline mb-1"
                >
                  <Icon icon="solar:arrow-left-linear" width="14" />
                  <span>Back to Studio</span>
                </button>
              ) : (
                <div className="text-xs font-semibold text-brand">MuviDB Pro</div>
              )}
              <h1 className="font-heading text-xl font-bold tracking-tight text-text-primary truncate">
                {TAB_TITLES[activeTab] || 'Creator Studio'}
              </h1>
            </div>
          </div>

          {/* Mobile Segmented Capsule Navigation (Hidden on desktop lg:) */}
          <div className="lg:hidden sticky top-20 z-30">
            <nav
              className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-surface/95 p-1.5 shadow-xl backdrop-blur-xl no-scrollbar scrollbar-none"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {[
                { id: 'overview', label: 'Overview', icon: 'solar:home-smile-angle-bold' },
                { id: 'filmography', label: 'Credits', icon: 'solar:clapperboard-bold', count: credits.length },
                { id: 'commercials', label: 'Commercials', icon: 'solar:tv-bold', count: commercials.length },
                { id: 'casting', label: 'Casting & Crew Calls', icon: 'solar:case-minimalistic-bold' },
                { id: 'rentals', label: 'Rentals', icon: 'solar:camera-linear' },
                { id: 'portfolio', label: 'Creator Link', icon: 'solar:link-circle-bold' },
                { id: 'photos', label: 'Photos', icon: 'solar:camera-bold', count: photosList.length },
                { id: 'videos', label: 'Showreels', icon: 'solar:videocamera-record-bold', count: videosList.length },
                { id: 'awards', label: 'Awards', icon: 'solar:cup-star-bold', count: awardsList.length },
                { id: 'representation', label: 'Agency', icon: 'solar:users-group-two-rounded-bold' },
                { id: 'requests', label: 'Status', icon: 'solar:inbox-bold', count: openRequests.length },
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`group relative flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-brand text-black shadow-sm'
                        : 'text-text-muted hover:bg-surface-2 hover:text-text-primary'
                    }`}
                  >
                    <Icon icon={tab.icon} width="16" className={isActive ? 'text-black' : 'text-text-muted group-hover:text-text-primary'} />
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`grid min-w-[18px] place-items-center rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                          isActive
                            ? 'bg-black/15 text-black'
                            : 'bg-surface-2 text-text-muted'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* TAB 0: OVERVIEW (Notion-Inspired Calm Workspace Home) */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Calm Notion-Style Greeting */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
                    Welcome back, {(person.name || 'Creator').split(' ')[0]}
                  </h2>
                  <p className="mt-1 text-sm text-text-muted">
                    Your Nollywood studio, verified credits, and marketplace workspace.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 font-medium text-text-secondary">
                    <Icon icon="solar:verified-check-bold" width="13" className="text-brand" />
                    Verified Talent
                  </span>
                  {hasPendingProfileUpdate && (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-400">
                      In Review
                    </span>
                  )}
                </div>
              </div>

              {/* Notion 2-Column Bento: Recent Credits (Warm Tint) + Profile Summary */}
              <div className="grid gap-4 lg:grid-cols-12">
                {/* Left: Recent Credits Card */}
                <div className="lg:col-span-7 rounded-2xl border border-brand/20 bg-brand/[0.04] p-5">
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="flex items-center gap-2">
                      <Icon icon="solar:clapperboard-bold" width="16" className="text-brand" />
                      <h3 className="text-sm font-bold text-text-primary">Recent Credits</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('filmography')}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      View all ({credits.length})
                    </button>
                  </div>

                  {credits.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface/50 p-6 text-center">
                      <p className="text-xs text-text-muted">No credits on record yet.</p>
                      <button
                        type="button"
                        onClick={() => setAddingCredit(true)}
                        className="mt-3 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-black"
                      >
                        Add Your First Credit
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {credits.slice(0, 4).map((c) => {
                        const film = c.films || {};
                        return (
                          <Link
                            key={c.id}
                            to={`/films/${film.slug || c.film_id}`}
                            className="flex items-center justify-between gap-3 rounded-xl bg-surface/70 px-3 py-2 border border-hairline hover:border-brand/30 transition"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={film.poster_url || '/images/placeholder-poster.png'}
                                alt={film.title || 'Film'}
                                className="h-9 w-7 rounded object-cover shrink-0 border border-border"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-text-primary">{film.title || 'Untitled'}</p>
                                <p className="truncate text-[11px] text-text-muted">
                                  {c.character_name ? `as ${c.character_name}` : formatRole(c.role)}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                              {film.year || '—'}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Compact Profile & Strength Card */}
                <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-border bg-surface p-5">
                  <div>
                    <div className="flex items-center gap-3.5">
                      <div className="group relative shrink-0">
                        <img
                          src={person.photo_url || '/images/person-placeholder.png'}
                          alt={person.name}
                          className="h-14 w-14 rounded-xl border border-border object-cover"
                        />
                        <button
                          onClick={() => setUploadingPhoto(true)}
                          className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/70 opacity-0 transition group-hover:opacity-100"
                          title="Change Photo"
                        >
                          <Icon icon="solar:camera-bold" width="16" className="text-brand" />
                        </button>
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-text-primary">{person.name}</h3>
                        <p className="truncate text-xs font-medium text-brand">{roles.slice(0, 3).join(' · ')}</p>
                        {person.birthplace && (
                          <p className="mt-0.5 truncate text-[11px] text-text-muted">{person.birthplace}</p>
                        )}
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-text-muted line-clamp-2">
                      {person.bio || 'Add a professional biography so producers and casting directors can discover your profile.'}
                    </p>
                  </div>

                  <div className="mt-4 pt-4 border-t border-hairline">
                    {progress.percent >= 100 ? (
                      <div className={`rounded-xl border px-3 py-2.5 text-xs ${
                        person?.show_in_talents !== false
                          ? 'border-emerald-500/20 bg-emerald-500/10'
                          : 'border-border bg-surface-2'
                      }`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`flex items-center gap-1.5 font-semibold ${
                            person?.show_in_talents !== false ? 'text-emerald-500' : 'text-text-secondary'
                          }`}>
                            <Icon
                              icon={person?.show_in_talents !== false ? 'solar:check-circle-bold' : 'solar:eye-closed-linear'}
                              width="15"
                            />
                            {person?.show_in_talents !== false ? 'Listed in Industry Talents' : 'Hidden from Industry Talents'}
                          </span>
                          <Link to="/talents" className={`text-[11px] font-semibold hover:underline ${
                            person?.show_in_talents !== false ? 'text-emerald-500' : 'text-text-muted'
                          }`}>
                            View /talents →
                          </Link>
                        </div>
                        <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 border-t border-black/10 dark:border-white/10 pt-2 text-[11px] text-text-muted">
                          <span>Appear in /talents directory</span>
                          <input
                            type="checkbox"
                            checked={person?.show_in_talents !== false}
                            disabled={togglingTalents}
                            onChange={handleToggleShowInTalents}
                            className="h-3.5 w-3.5 accent-brand cursor-pointer"
                          />
                        </label>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-text-muted">Industry Talents eligibility</span>
                          <span className="font-bold text-text-primary">{progress.percent}%</span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: `${progress.percent}%` }} />
                        </div>
                        <p className="mt-1.5 text-[10px] text-text-muted">
                          Complete 100% of your claimed profile to appear on{' '}
                          <Link to="/talents" className="text-brand hover:underline">/talents</Link>.
                        </p>
                        {(() => {
                          const nextMissing = progress.checks.find((c) => !c.complete);
                          if (!nextMissing) return null;
                          return (
                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate text-text-muted">Next: {nextMissing.label}</span>
                              <button
                                type="button"
                                onClick={() => (nextMissing.key === 'credit' ? setAddingCredit(true) : setEditingProfile(true))}
                                className="shrink-0 font-semibold text-brand hover:underline"
                              >
                                Complete →
                              </button>
                            </div>
                          );
                        })()}
                        <label className="mt-2.5 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-[11px] text-text-muted">
                          <span>Appear in /talents when complete</span>
                          <input
                            type="checkbox"
                            checked={person?.show_in_talents !== false}
                            disabled={togglingTalents}
                            onChange={handleToggleShowInTalents}
                            className="h-3.5 w-3.5 accent-brand cursor-pointer"
                          />
                        </label>
                      </>
                    )}
                    <div className="mt-3.5 grid grid-cols-3 gap-2">
                      <button
                        onClick={() => setEditingProfile(true)}
                        className="rounded-xl border border-border bg-surface-2 py-2 text-xs font-semibold text-text-primary transition hover:border-brand/40"
                      >
                        Edit Bio
                      </button>
                      <button
                        onClick={() => openShareStudio('spotlight')}
                        className="rounded-xl border border-brand/40 bg-brand/15 py-2 text-xs font-bold text-brand transition hover:bg-brand hover:text-black"
                      >
                        Share Card
                      </button>
                      <button
                        onClick={() => openShareStudio('pdf')}
                        className="rounded-xl bg-brand py-2 text-xs font-bold text-black transition hover:brightness-110"
                      >
                        Export EPK
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Official YouTube Channel & Company Studio Cards */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-red-500/10 text-red-500">
                        <Icon icon="logos:youtube-icon" width="18" />
                      </span>
                      <div>
                        <h3 className="text-xs font-bold text-text-primary">Official YouTube Channel</h3>
                        <p className="text-[11px] text-text-muted">
                          {person.youtube_channel_id ? (person.youtube_handle || person.youtube_channel_id) : 'Not connected yet'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setYtConnectOpen((v) => !v)}
                      className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-brand hover:border-brand/40"
                    >
                      {person.youtube_channel_id ? 'Change' : 'Connect'}
                    </button>
                  </div>

                  {ytConnectOpen && (
                    <div className="space-y-2.5 pt-2 border-t border-border">
                      <YouTubeChannelPicker
                        initialQuery={ytConnectInput}
                        placeholder="Search channel by name (e.g. Lizzygold TV) or @handle…"
                        onSelect={(ch) => setYtConnectPreview(ch)}
                      />
                      {ytConnectPreview && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 p-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img src={ytConnectPreview.thumbnail || '/images/person-placeholder.png'} alt="" className="h-9 w-9 rounded-full object-cover" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-text-primary">{ytConnectPreview.title}</p>
                              <p className="text-[10px] text-text-muted">{formatViewCount(ytConnectPreview.subscribers || 0)} subscribers</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={ytSaving}
                            onClick={async () => {
                              setYtSaving(true);
                              try {
                                const res = await fetch('/api/actor-claims', {
                                  method: 'POST',
                                  headers: await authHeaders({ 'Content-Type': 'application/json' }),
                                  body: JSON.stringify({
                                    action: 'update-own-profile',
                                    fields: {
                                      youtube_channel_id: ytConnectPreview.channelId,
                                      youtube_handle: ytConnectPreview.handle || null,
                                    },
                                  }),
                                });
                                if (!res.ok) throw new Error('Failed to connect channel');
                                toast.success('YouTube channel connected!');
                                setYtConnectOpen(false);
                                setYtConnectPreview(null);
                                load();
                              } catch (err) {
                                toast.error(err.message);
                              } finally {
                                setYtSaving(false);
                              }
                            }}
                            className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-bold text-white"
                          >
                            {ytSaving ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-border bg-surface p-5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                      <Icon icon="solar:buildings-2-bold" width="18" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-text-primary">
                        {user?.hasCompany ? 'Your Company Studio' : 'Production Company / Agency / Academy'}
                      </h3>
                      <p className="text-[11px] text-text-muted truncate">
                        {user?.hasCompany
                          ? 'Manage your film slate, cast/crew, and talent roster.'
                          : 'Own or run a studio, agency, or academy? Claim or register it.'}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={user?.hasCompany ? '/company/dashboard' : '/claim/company'}
                    className="shrink-0 rounded-lg bg-brand px-3.5 py-2 text-[11px] font-bold text-white hover:bg-brand/90 transition"
                  >
                    {user?.hasCompany ? 'Open Studio →' : 'Claim Company →'}
                  </Link>
                </div>
              </div>

              {/* 2 Suggested Action Cards */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Link
                  to="/marketplace/opportunities"
                  className="group rounded-2xl border border-border bg-surface p-4 transition hover:border-brand/40 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted">
                      <Icon icon="solar:case-minimalistic-linear" width="14" className="text-brand" />
                      <span>Suggested Action</span>
                    </div>
                    <h3 className="mt-1 text-sm font-bold text-text-primary group-hover:text-brand transition">
                      Browse Casting &amp; Crew Calls
                    </h3>
                  </div>
                  <Icon icon="solar:arrow-right-linear" width="18" className="text-text-muted group-hover:text-brand shrink-0" />
                </Link>

                <Link
                  to="/workspace/marketplace"
                  className="group rounded-2xl border border-border bg-surface p-4 transition hover:border-brand/40 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted">
                      <Icon icon="solar:widget-2-linear" width="14" className="text-sky-400" />
                      <span>Workspace</span>
                    </div>
                    <h3 className="mt-1 text-sm font-bold text-text-primary group-hover:text-brand transition">
                      Applications, Pipeline &amp; Equipment
                    </h3>
                  </div>
                  <Icon icon="solar:arrow-right-linear" width="18" className="text-text-muted group-hover:text-brand shrink-0" />
                </Link>
              </div>

              {/* Notion-Style Workspace Summary List */}
              <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <Icon icon="solar:checklist-minimalistic-linear" width="16" className="text-text-muted" />
                    <h3 className="text-sm font-bold text-text-primary">Studio Summary</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingCredit(true)}
                    className="rounded-lg border border-border bg-surface-2 px-3 py-1 text-xs font-semibold text-text-primary hover:border-brand/40 transition"
                  >
                    + Add Credit
                  </button>
                </div>

                <div className="divide-y divide-hairline">
                  {[
                    {
                      dot: 'bg-brand',
                      title: 'Total Repertoire',
                      meta: stageCredits.length > 0 ? `${credits.length} screen · ${stageCredits.length} stage` : 'Verified Nollywood credits',
                      pill: `${credits.length + stageCredits.length} credits`,
                      pillColor: 'bg-brand/15 text-brand',
                      tab: 'filmography',
                    },
                    ...(reportedBoxOffice > 0
                      ? [{
                          dot: 'bg-emerald-400',
                          title: 'Theatrical Gross',
                          meta: stageBoxOffice > 0 ? `Cinema ₦${(cinemaBoxOffice / 1000000).toFixed(1)}M · Stage ₦${(stageBoxOffice / 1000000).toFixed(1)}M` : 'Verified Box Office',
                          pill: reportedBoxOffice >= 1000000 ? `₦${(reportedBoxOffice / 1000000).toFixed(1)}M` : `₦${reportedBoxOffice.toLocaleString()}`,
                          pillColor: 'bg-emerald-500/15 text-emerald-400',
                          tab: 'filmography',
                        }]
                      : []),
                    {
                      dot: 'bg-sky-400',
                      title: 'Portfolio Media',
                      meta: `${photosList.length} photos · ${videosList.length} video reels`,
                      pill: `${highlights.length} items`,
                      pillColor: 'bg-sky-500/15 text-sky-400',
                      tab: 'photos',
                    },
                    {
                      dot: 'bg-amber-400',
                      title: 'Industry Awards',
                      meta: `${awardsList.filter((a) => a.status === 'Winner').length} wins · ${awardsList.filter((a) => a.status !== 'Winner').length} nominations`,
                      pill: `${awardsList.length} awards`,
                      pillColor: 'bg-amber-500/15 text-amber-400',
                      tab: 'awards',
                    },
                    {
                      dot: 'bg-red-400',
                      title: 'YouTube Channel Views',
                      meta: youtubeViews ? 'Synced from linked channel' : 'Connect in representation',
                      pill: youtubeViews ? formatViewCount(youtubeViews) : 'Not linked',
                      pillColor: youtubeViews ? 'bg-red-500/15 text-red-400' : 'bg-surface-2 text-text-muted',
                      tab: 'representation',
                    },
                    {
                      dot: 'bg-purple-400',
                      title: 'Open Requests & Status',
                      meta: repData.agency ? `Rep: ${repData.agency}` : 'Profile & credit updates',
                      pill: `${openRequests.length} open`,
                      pillColor: 'bg-purple-500/15 text-purple-400',
                      tab: 'requests',
                    },
                  ].map((row) => (
                    <button
                      key={row.title}
                      type="button"
                      onClick={() => setActiveTab(row.tab)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-surface-2/60 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${row.dot}`} />
                        <span className="text-xs font-semibold text-text-primary">{row.title}</span>
                        <span className="hidden sm:inline truncate text-xs text-text-muted">— {row.meta}</span>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.pillColor}`}>
                        {row.pill}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: CREATOR LINK STUDIO */}
          {activeTab === 'portfolio' && (
            <div className="space-y-6">
              <PortfolioEditorModal
                isOpen={true}
                isInline={true}
                person={person}
                onSaved={load}
              />
            </div>
          )}

          {/* TAB 1: FILMOGRAPHY & CREDITS */}
          {activeTab === 'filmography' && (
          <div className="space-y-4">
            {/* Screen vs Stage Segmented Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3">
              <div className="inline-flex rounded-xl border border-border bg-surface-2 p-1">
                <button
                  type="button"
                  onClick={() => setCreditMedium('screen')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-black transition ${
                    creditMedium === 'screen' ? 'bg-brand text-white shadow' : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  <Icon icon="solar:clapperboard-bold" width="16" />
                  Screen Credits ({credits.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCreditMedium('stage')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-black transition ${
                    creditMedium === 'stage' ? 'bg-brand text-white shadow' : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  <Icon icon="solar:masks-bold" width="16" />
                  Stage &amp; Theatre ({stageCredits.length})
                </button>
              </div>
              {creditMedium === 'stage' ? (
                <button
                  type="button"
                  onClick={() => setAddingStageCredit((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-black text-white shadow-lg shadow-brand/20 hover:bg-brand/90"
                >
                  <Icon icon={addingStageCredit ? 'solar:close-circle-bold' : 'solar:add-circle-bold'} width="16" />
                  {addingStageCredit ? 'Cancel' : 'Request Stage Credit'}
                </button>
              ) : null}
            </div>

            {creditMedium === 'screen' && editingCredit && (
              <form onSubmit={handleSubmitCreditEdit} className="space-y-4 rounded-2xl border border-brand/30 bg-surface p-5 shadow-xl">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-brand">Credit Edit Request · Admin Approval</p>
                    <h4 className="text-sm font-black text-text-primary">{editingCredit.credit.films?.title || 'Untitled Film'}</h4>
                  </div>
                  <button type="button" onClick={() => setEditingCredit(null)} className="text-text-muted hover:text-text-primary">
                    <Icon icon="solar:close-circle-linear" width="20" />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-text-muted">Role / Department</label>
                    <input
                      type="text"
                      required
                      value={editingCredit.role}
                      onChange={(e) => setEditingCredit({ ...editingCredit, role: e.target.value })}
                      placeholder="e.g. Actor, Director"
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-text-muted">Character Name</label>
                    <input
                      type="text"
                      value={editingCredit.character_name}
                      onChange={(e) => setEditingCredit({ ...editingCredit, character_name: e.target.value })}
                      placeholder="e.g. Inspector Tunde"
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-text-muted">Billing Order</label>
                    <input
                      type="number"
                      min="1"
                      value={editingCredit.billing_order}
                      onChange={(e) => setEditingCredit({ ...editingCredit, billing_order: e.target.value })}
                      placeholder="e.g. 1"
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-text-muted">Note / Reference (optional)</label>
                  <input
                    type="text"
                    value={editingCredit.note}
                    onChange={(e) => setEditingCredit({ ...editingCredit, note: e.target.value })}
                    placeholder="e.g. Credited as Lead in end credits"
                    className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEditingCredit(null)} className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted">Cancel</button>
                  <button type="submit" disabled={savingCreditEdit} className="rounded-xl bg-brand px-5 py-2 text-xs font-black text-white disabled:opacity-50">
                    {savingCreditEdit ? 'Saving…' : 'Save Credit'}
                  </button>
                </div>
              </form>
            )}

            {creditMedium === 'stage' && (
              <div className="space-y-4">
                {addingStageCredit && (
                  <form onSubmit={handleSubmitStageCredit} className="space-y-4 rounded-2xl border border-brand/30 bg-surface p-5 shadow-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wider text-brand">Stage &amp; Theatre</p>
                        <h4 className="text-sm font-black text-text-primary">Add Stage Play Credit</h4>
                      </div>
                      <div className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => { setStageNewPlayMode(false); setSelectedPlay(null); }}
                          className={`rounded-md px-3 py-1 ${!stageNewPlayMode ? 'bg-brand text-white' : 'text-text-muted'}`}
                        >
                          Existing Play
                        </button>
                        <button
                          type="button"
                          onClick={() => { setStageNewPlayMode(true); setSelectedPlay(null); }}
                          className={`rounded-md px-3 py-1 ${stageNewPlayMode ? 'bg-brand text-white' : 'text-text-muted'}`}
                        >
                          New Play
                        </button>
                      </div>
                    </div>

                    {!stageNewPlayMode ? (
                      <div>
                        <label className="text-[10px] font-bold uppercase text-text-muted">Search Stage Play *</label>
                        {selectedPlay ? (
                          <div className="mt-1.5 flex items-center justify-between rounded-xl border border-brand/40 bg-brand/5 px-3.5 py-2.5">
                            <div>
                              <p className="text-xs font-black text-text-primary">{selectedPlay.title}</p>
                              <p className="text-[11px] text-text-muted">{selectedPlay.year || 'TBA'}{selectedPlay.venue ? ` · ${selectedPlay.venue}` : ''}</p>
                            </div>
                            <button type="button" onClick={() => setSelectedPlay(null)} className="text-xs font-bold text-brand hover:underline">Change</button>
                          </div>
                        ) : (
                          <div className="mt-1">
                            <input
                              type="text"
                              value={stagePlayQuery}
                              onChange={(e) => setStagePlayQuery(e.target.value)}
                              placeholder="Type play title to search…"
                              className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                            />
                            {stagePlayResults.length > 0 && (
                              <div className="mt-2 grid gap-1.5">
                                {stagePlayResults.map((p) => (
                                  <button
                                    type="button"
                                    key={p.id}
                                    onClick={() => setSelectedPlay(p)}
                                    className="flex items-center justify-between rounded-xl border border-border bg-surface-2 px-3 py-2 text-left text-xs hover:border-brand"
                                  >
                                    <span className="font-bold text-text-primary">{p.title}</span>
                                    <span className="text-[11px] text-text-muted">{p.year || ''} {p.venue ? `· ${p.venue}` : ''}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label className="text-[10px] font-bold uppercase text-text-muted">Play Title *</label>
                          <input
                            type="text"
                            required
                            value={stageForm.play_title}
                            onChange={(e) => setStageForm({ ...stageForm, play_title: e.target.value })}
                            placeholder="e.g. Death and the King's Horseman"
                            className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-text-muted">Year</label>
                          <input
                            type="number"
                            value={stageForm.year}
                            onChange={(e) => setStageForm({ ...stageForm, year: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="text-[10px] font-bold uppercase text-text-muted">Theatre / Venue</label>
                          <input
                            type="text"
                            value={stageForm.venue}
                            onChange={(e) => setStageForm({ ...stageForm, venue: e.target.value })}
                            placeholder="e.g. MUSON Centre, Lagos"
                            className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-text-muted">Role *</label>
                        <select
                          value={stageForm.role}
                          onChange={(e) => setStageForm({ ...stageForm, role: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                        >
                          {['Actor', 'Director', 'Playwright', 'Producer', 'Stage Manager', 'Choreographer', 'Lighting Designer'].map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-text-muted">Character Name (if Actor)</label>
                        <input
                          type="text"
                          value={stageForm.character_name}
                          onChange={(e) => setStageForm({ ...stageForm, character_name: e.target.value })}
                          placeholder="e.g. Elesin Oba"
                          className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-text-muted">Verification Note / Playbill Link</label>
                      <input
                        type="text"
                        value={stageForm.note}
                        onChange={(e) => setStageForm({ ...stageForm, note: e.target.value })}
                        placeholder="Optional link or production run details"
                        className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setAddingStageCredit(false)} className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted">Cancel</button>
                      <button type="submit" disabled={savingStageCredit} className="rounded-xl bg-brand px-5 py-2 text-xs font-black text-white disabled:opacity-50">
                        {savingStageCredit ? 'Saving…' : 'Add Stage Credit'}
                      </button>
                    </div>
                  </form>
                )}

                {stageCredits.length === 0 ? (
                  <EmptyState
                    icon="solar:masks-bold"
                    title="No stage & theatre credits yet"
                    body="Add your theatre and live stage production credits to showcase on your public profile."
                    action={
                      <button type="button" onClick={() => setAddingStageCredit(true)} className="rounded-xl bg-brand px-4 py-2 text-xs font-black text-white">
                        Add Stage Credit
                      </button>
                    }
                  />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {stageCredits.map((sc) => {
                      const play = sc.plays || {};
                      return (
                        <article key={sc.id} className="flex gap-3 rounded-2xl border border-border bg-surface p-3.5">
                          <img
                            src={play.poster_url || '/images/film-placeholder.webp'}
                            alt=""
                            className="h-20 w-14 shrink-0 rounded-xl border border-border object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <Link to={`/stage/${play.slug || sc.play_id}`} className="block truncate text-xs font-black text-text-primary hover:text-brand">
                              {play.title || sc.play_title || 'Stage Play'}
                            </Link>
                            <p className="mt-0.5 text-[11px] font-bold text-brand">{sc.role || 'Performer'}</p>
                            {sc.character_name && <p className="truncate text-[11px] text-text-muted">as {sc.character_name}</p>}
                            <p className="mt-1 text-[10px] text-text-muted">{play.year || 'TBA'}{play.venue ? ` · ${play.venue}` : ''}</p>
                            <div className="mt-2 flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleRemoveStageCredit(sc)}
                                className="text-[10px] font-bold text-text-muted hover:text-red-400"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {creditMedium === 'screen' && (
            <>
            {/* Toolbar: Search, Role Filter, Release Filter, View Toggle, Sort */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5">
              {/* Search Bar */}
              <div className="relative min-w-[220px] flex-1">
                <Icon icon="solar:magnifer-linear" className="absolute left-3.5 top-3 text-text-muted" width="16" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search titles, characters..."
                  className="w-full rounded-xl border border-border bg-surface-2 py-2 pl-10 pr-4 text-xs font-bold text-text-primary outline-none focus:border-brand"
                />
              </div>

              {/* Role Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: 'All Roles' },
                  { id: 'acting', label: 'Acting' },
                  { id: 'directing', label: 'Directing' },
                  { id: 'producing', label: 'Producing' },
                ].map((rf) => (
                  <button
                    key={rf.id}
                    onClick={() => setRoleFilter(rf.id)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-black transition ${
                      roleFilter === rf.id ? 'bg-brand text-white' : 'bg-surface-2 text-text-muted hover:bg-surface-2 hover:text-text-primary'
                    }`}
                  >
                    {rf.label}
                  </button>
                ))}
              </div>

              {/* Sort & View Mode */}
              <div className="flex items-center gap-2">
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value)}
                  className="rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text-primary outline-none focus:border-brand"
                >
                  <option value="year_desc">Year (Newest)</option>
                  <option value="year_asc">Year (Oldest)</option>
                  <option value="title_asc">Title (A–Z)</option>
                  <option value="box_office">Box Office / Views</option>
                </select>

                <div className="hidden sm:flex rounded-xl border border-border bg-surface-2 p-1">
                  <button
                    onClick={() => setViewMode('table')}
                    className={`rounded-lg p-1.5 transition ${viewMode === 'table' ? 'bg-brand text-white' : 'text-text-muted hover:text-text-primary'}`}
                    title="Table View"
                  >
                    <Icon icon="solar:list-bold" width="16" />
                  </button>
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`rounded-lg p-1.5 transition ${viewMode === 'grid' ? 'bg-brand text-white' : 'text-text-muted hover:text-text-primary'}`}
                    title="Poster Grid View"
                  >
                    <Icon icon="solar:widget-4-bold" width="16" />
                  </button>
                </div>
              </div>
            </div>

            {/* Results Count & Add Credit CTA */}
            <div className="flex items-center justify-between px-1 text-xs text-text-muted">
              <span>Showing {filteredCredits.length} of {credits.length} verified productions</span>
              <button onClick={() => setAddingCredit(true)} className="inline-flex items-center gap-1.5 text-xs font-black text-brand hover:underline">
                <Icon icon="solar:add-circle-bold" width="16" /> Add missing credit
              </button>
            </div>

            {/* Mobile Card Stack View (Eliminates mobile horizontal table scroll) */}
            <div className="block sm:hidden space-y-3">
              {filteredCredits.length === 0 ? (
                <EmptyState
                  icon="solar:clapperboard-text-linear"
                  title="No credits found"
                  body="Try adjusting your search or add a missing title to your filmography."
                  action={<button onClick={() => setAddingCredit(true)} className="text-xs font-black text-brand">Add credit →</button>}
                />
              ) : (
                filteredCredits.map((credit) => {
                  const film = credit.films || {};
                  const boxOffice = Number(film.streaming_links?.box_office?.domestic || film.box_office_domestic || film.box_office_worldwide) || 0;
                  return (
                    <article key={credit.id} className="rounded-2xl border border-border bg-surface p-3.5 flex gap-3.5 items-start">
                      <img
                        src={film.poster_url || '/images/film-placeholder.webp'}
                        alt=""
                        className="h-20 w-14 shrink-0 rounded-xl border border-border object-cover shadow"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <Link
                            to={`/films/${film.slug || credit.film_id}`}
                            className="font-black text-sm text-text-primary hover:text-brand line-clamp-1"
                          >
                            {film.title || 'Untitled Film'}
                          </Link>
                          <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-black text-text-primary">
                            {film.year || 'N/A'}
                          </span>
                        </div>

                        <p className="mt-0.5 text-xs font-bold text-brand">{formatRole(credit.role)}</p>
                        {credit.character_name && (
                          <p className="text-[11px] text-text-muted truncate">as {credit.character_name}</p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
                          <div>
                            {boxOffice > 0 ? (
                              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[9px] font-black text-emerald-300">
                                {formatMoney(boxOffice, film.box_office_currency || 'NGN')}
                              </span>
                            ) : Number(film.view_count) > 0 ? (
                              <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[9px] font-black text-red-300">
                                {formatViewCount(film.view_count)} views
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingCredit({ credit, role: credit.role || '', character_name: credit.character_name || '', billing_order: credit.billing_order ?? '', note: '' })}
                              className="rounded-lg border border-border px-2 py-1 text-[10px] font-bold text-brand transition hover:border-brand/40"
                            >
                              Edit
                            </button>
                            <button
                              disabled={pendingRemoval.has(credit.id)}
                              onClick={() => requestRemoval(credit)}
                              className="rounded-lg border border-border px-2 py-1 text-[10px] font-bold text-text-muted transition hover:border-red-500/40 hover:text-red-400 disabled:opacity-50"
                            >
                              {pendingRemoval.has(credit.id) ? 'Pending' : 'Remove'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Desktop Table View */}
            {viewMode === 'table' && (
              <div className="hidden sm:block overflow-hidden rounded-2xl border border-border bg-surface">
                <div className="overflow-x-auto no-scrollbar" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-surface-2/60 text-[10px] font-black uppercase tracking-wider text-text-muted">
                      <tr>
                        <th className="py-3.5 pl-4 pr-2">Poster</th>
                        <th className="px-4 py-3.5">Production Title</th>
                        <th className="px-4 py-3.5">Role / Character</th>
                        <th className="px-4 py-3.5">Year</th>
                        <th className="px-4 py-3.5">Metrics / Box Office</th>
                        <th className="py-3.5 pl-4 pr-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline font-medium text-text-muted">
                      {filteredCredits.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center">
                            <EmptyState
                              icon="solar:clapperboard-text-linear"
                              title="No credits matched your filter"
                              body="Try searching a different title or add a missing production to your filmography."
                              action={<button onClick={() => setAddingCredit(true)} className="text-xs font-black text-brand">Add credit →</button>}
                            />
                          </td>
                        </tr>
                      ) : (
                        filteredCredits.map((credit) => {
                          const film = credit.films || {};
                          const boxOffice = Number(film.streaming_links?.box_office?.domestic || film.box_office_domestic || film.box_office_worldwide) || 0;
                          return (
                            <tr key={credit.id} className="transition hover:bg-surface-2/60">
                              <td className="py-3 pl-4 pr-2">
                                <img
                                  src={film.poster_url || '/images/film-placeholder.webp'}
                                  alt=""
                                  className="h-12 w-9 rounded-lg border border-border object-cover shadow"
                                />
                              </td>
                              <td className="px-4 py-3">
                                <Link
                                  to={`/films/${film.slug || credit.film_id}`}
                                  className="font-black text-text-primary hover:text-brand"
                                >
                                  {film.title || 'Untitled Film'}
                                </Link>
                                <div className="mt-0.5 flex flex-wrap gap-1.5">
                                  {film.release_type && (
                                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[9px] font-bold uppercase text-text-muted">
                                      {film.release_type}
                                    </span>
                                  )}
                                  {film.average_rating > 0 && (
                                    <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                                      ⭐ {Number(film.average_rating).toFixed(1)}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-bold text-text-primary">{formatRole(credit.role)}</p>
                                {credit.character_name && (
                                  <p className="text-[11px] text-text-muted">as <span className="text-brand">{credit.character_name}</span></p>
                                )}
                              </td>
                              <td className="px-4 py-3 font-bold text-text-primary">
                                {film.year || 'N/A'}
                              </td>
                              <td className="px-4 py-3">
                                {boxOffice > 0 ? (
                                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                                    {formatMoney(boxOffice, film.box_office_currency || 'NGN')}
                                  </span>
                                ) : Number(film.view_count) > 0 ? (
                                  <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-[10px] font-black text-red-300">
                                    {formatViewCount(film.view_count)} views
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-text-muted">—</span>
                                )}
                              </td>
                              <td className="py-3 pl-4 pr-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingCredit({ credit, role: credit.role || '', character_name: credit.character_name || '', billing_order: credit.billing_order ?? '', note: '' })}
                                    className="rounded-lg border border-border px-2.5 py-1 text-[10px] font-bold text-brand transition hover:border-brand/40"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    disabled={pendingRemoval.has(credit.id)}
                                    onClick={() => requestRemoval(credit)}
                                    className="rounded-lg border border-border px-2.5 py-1 text-[10px] font-bold text-text-muted transition hover:border-red-500/40 hover:text-red-400 disabled:opacity-50"
                                  >
                                    {pendingRemoval.has(credit.id) ? 'Pending' : 'Remove'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Poster Grid View */}
            {viewMode === 'grid' && (
              <div className="hidden sm:grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredCredits.map((credit) => {
                  const film = credit.films || {};
                  return (
                    <article key={credit.id} className="group overflow-hidden rounded-2xl border border-border bg-surface transition hover:-translate-y-1 hover:border-brand/40">
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black">
                        <img
                          src={film.poster_url || '/images/film-placeholder.webp'}
                          alt={film.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <div className="absolute right-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-black text-text-primary backdrop-blur-md">
                          {film.year || 'N/A'}
                        </div>
                      </div>
                      <div className="p-3.5">
                        <Link to={`/films/${film.slug || credit.film_id}`} className="block truncate text-sm font-black text-text-primary group-hover:text-brand">
                          {film.title || 'Untitled'}
                        </Link>
                        <p className="mt-1 text-xs text-brand">{formatRole(credit.role)}</p>
                        {credit.character_name && (
                          <p className="truncate text-[11px] text-text-muted">as {credit.character_name}</p>
                        )}
                        <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2">
                          <button
                            type="button"
                            onClick={() => setEditingCredit({ credit, role: credit.role || '', character_name: credit.character_name || '', billing_order: credit.billing_order ?? '', note: '' })}
                            className="text-[10px] font-bold text-brand hover:underline"
                          >
                            Edit Credit
                          </button>
                          <button
                            disabled={pendingRemoval.has(credit.id)}
                            onClick={() => requestRemoval(credit)}
                            className="text-[10px] font-bold text-text-muted hover:text-red-400"
                          >
                            {pendingRemoval.has(credit.id) ? 'Pending' : 'Remove'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            </>
            )}
          </div>
        )}


        {/* Tab 2: Photos & Headshots */}
        {activeTab === 'photos' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-brand">Portfolio Gallery</p>
                <h3 className="text-base font-black text-text-primary">Professional Headshots & Production Stills</h3>
              </div>
              <button
                onClick={() => setUploadingPhoto(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-text-primary shadow-lg shadow-brand/20 hover:bg-brand/90"
              >
                <Icon icon="solar:camera-add-bold" width="18" /> Upload High-Res Photo
              </button>
            </div>

            {photosList.length === 0 ? (
              <EmptyState
                icon="solar:camera-bold"
                title="No portfolio photos yet"
                body="Upload professional headshots, production stills, behind-the-scenes moments, and red carpet captures."
                action={
                  <button onClick={() => setUploadingPhoto(true)} className="rounded-xl bg-brand px-5 py-2.5 text-xs font-black text-text-primary">
                    Upload Your First Photo
                  </button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {photosList.map((photo) => (
                  <article key={photo.id || photo.url} className="group relative overflow-hidden rounded-2xl border border-border bg-surface">
                    <div className="relative aspect-[3/4] w-full overflow-hidden bg-black">
                      <img src={photo.url} alt={photo.title || 'Portfolio photo'} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      {photo.is_primary && (
                        <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[9px] font-black text-text-primary shadow-lg">
                          <Icon icon="solar:star-bold" width="12" /> Primary Avatar
                        </span>
                      )}
                      <span className="absolute right-2.5 top-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[9px] font-black uppercase text-white backdrop-blur-md">
                        {photo.category?.replaceAll('_', ' ') || 'Photo'}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <p className="truncate text-xs font-black text-text-primary">{photo.title || 'Official Photo'}</p>
                      {photo.photographer && <p className="text-[10px] text-text-muted">Photo by: {photo.photographer}</p>}

                      <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2.5 text-[11px]">
                        {!photo.is_primary && (
                          <button
                            onClick={() => handleSetPrimaryPhoto(photo.url)}
                            className="font-bold text-brand hover:underline"
                          >
                            Set as Primary
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteMedia(photo.id)}
                          className="font-bold text-text-muted hover:text-red-400"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Videos & Showreels */}
        {activeTab === 'videos' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-brand">Performance Reels</p>
                <h3 className="text-base font-black text-text-primary">Showreels, Monologues & Film Scene Clips</h3>
              </div>
              <button
                onClick={() => setUploadingVideo(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-text-primary shadow-lg shadow-brand/20 hover:bg-brand/90"
              >
                <Icon icon="solar:videocamera-record-bold" width="18" /> Add Video / Reel
              </button>
            </div>

            {videosList.length === 0 ? (
              <EmptyState
                icon="solar:videocamera-record-bold"
                title="No video reels added yet"
                body="Add acting showreels, dramatic monologues, audition tapes, or link scene clips directly from your films."
                action={
                  <button onClick={() => setUploadingVideo(true)} className="rounded-xl bg-brand px-5 py-2.5 text-xs font-black text-text-primary">
                    Add Your First Reel
                  </button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {videosList.map((video) => (
                  <article key={video.id || video.url} className="group overflow-hidden rounded-2xl border border-border bg-surface transition hover:border-brand/40">
                    <div
                      onClick={() => setTheaterVideo(video)}
                      className="relative aspect-video w-full cursor-pointer overflow-hidden bg-black"
                    >
                      <img src={video.thumbnail || '/images/film-placeholder.webp'} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      <div className="absolute inset-0 grid place-items-center bg-black/30 transition group-hover:bg-black/50">
                        <span className="grid h-12 w-12 place-items-center rounded-full bg-brand/90 text-white shadow-xl transition group-hover:scale-110">
                          <Icon icon="solar:play-bold" width="22" />
                        </span>
                      </div>
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[9px] font-black uppercase text-brand backdrop-blur-md">
                        {video.category?.replaceAll('_', ' ') || 'Reel'}
                      </span>
                    </div>

                    <div className="p-4">
                      <h4 className="truncate text-xs font-black text-text-primary">{video.title}</h4>
                      {video.film_title && (
                        <p className="mt-1 truncate text-[11px] text-text-muted">
                          Tagged: <strong className="text-text-primary">{video.film_title}</strong>
                        </p>
                      )}
                      {video.character_name && (
                        <p className="text-[10px] text-brand">as {video.character_name}</p>
                      )}

                      <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2.5 text-[11px]">
                        <button
                          onClick={() => setTheaterVideo(video)}
                          className="font-black text-brand hover:underline"
                        >
                          Play Reel →
                        </button>
                        <button
                          onClick={() => handleDeleteMedia(video.id)}
                          className="font-bold text-text-muted hover:text-red-400"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Commercials & Brand Work */}
        {activeTab === 'commercials' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-brand">Commercial Portfolio</p>
                <h3 className="text-base font-black text-text-primary">Commercials & Brand Campaigns</h3>
                <p className="mt-0.5 text-xs text-text-muted">
                  Add TVCs, digital spots, radio/voiceovers, print, or billboard campaigns (e.g., Moniepoint, MTN). Kept separate from your filmography count.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingCommercial(null);
                  setCommercialModalOpen(true);
                }}
                className="flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-black uppercase tracking-wider text-black hover:brightness-110 cursor-pointer"
              >
                <Icon icon="solar:add-circle-bold" width="16" />
                Add Commercial
              </button>
            </div>

            {commercials.length === 0 ? (
              <EmptyState
                icon="solar:tv-bold"
                title="No commercial work added yet"
                body="Showcase brand commercials, voiceovers, and sponsored campaigns so casting directors and agencies can book you faster."
                action={
                  <button
                    onClick={() => {
                      setEditingCommercial(null);
                      setCommercialModalOpen(true);
                    }}
                    className="rounded-xl bg-brand px-4 py-2 text-xs font-black uppercase tracking-wider text-black hover:brightness-110 cursor-pointer"
                  >
                    + Add Your First Commercial
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {commercials.map((item) => {
                  const typeLabel =
                    COMMERCIAL_MEDIA_TYPES.find((t) => t.id === item.media_type)?.label || item.media_type;
                  return (
                    <article
                      key={item.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface transition hover:border-brand/40"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
                        {item.thumbnail_url ? (
                          <img
                            src={item.thumbnail_url}
                            alt={`${item.brand} — ${item.title}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-brand/15 to-surface-2 p-4 text-center">
                            <Icon icon="solar:tv-bold" width="28" className="text-brand/70 mb-1" />
                            <span className="text-xs font-black uppercase tracking-wider text-text-primary/80">
                              {item.brand}
                            </span>
                          </div>
                        )}
                        <span className="absolute left-2.5 top-2.5 rounded-full bg-black/75 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur-sm">
                          {item.brand}
                        </span>
                        {item.is_featured && (
                          <span className="absolute right-2.5 top-2.5 rounded-full bg-brand px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black">
                            Featured
                          </span>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col p-4">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-brand">
                          {typeLabel} {item.year ? `• ${item.year}` : ''}
                        </p>
                        <h4 className="mt-1 text-sm font-black text-text-primary line-clamp-1">{item.title}</h4>
                        <p className="text-xs text-text-muted mt-0.5">{item.role}</p>
                        {item.agency_or_production && (
                          <p className="text-[11px] text-text-muted/80 mt-0.5 truncate">
                            Agency: {item.agency_or_production}
                          </p>
                        )}
                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-hairline pt-3 mt-3 text-[11px]">
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => {
                                setEditingCommercial(item);
                                setCommercialModalOpen(true);
                              }}
                              className="font-bold text-text-primary hover:text-brand cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              onClick={async () => {
                                try {
                                  await updatePersonCommercial(item.id, { is_featured: !item.is_featured });
                                  toast.success(item.is_featured ? 'Unpinned' : 'Pinned as featured');
                                  load();
                                } catch (err) {
                                  toast.error(err?.message || 'Could not update');
                                }
                              }}
                              className="font-bold text-text-muted hover:text-brand cursor-pointer"
                            >
                              {item.is_featured ? 'Unpin' : 'Pin'}
                            </button>
                          </div>
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Remove "${item.brand} — ${item.title}"?`)) return;
                              try {
                                await deletePersonCommercial(item.id);
                                toast.success('Commercial removed');
                                load();
                              } catch (err) {
                                toast.error(err?.message || 'Could not delete');
                              }
                            }}
                            className="font-bold text-text-muted hover:text-red-400 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Awards & Honors */}
        {activeTab === 'awards' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-brand">Recognition</p>
                <h3 className="text-base font-black text-text-primary">Industry Awards & Nominations</h3>
              </div>
              <button
                onClick={() => {
                  if (inlineAwardOpen) {
                    setInlineAwardOpen(false);
                    setEditingAwardIndex(null);
                  } else {
                    setEditingAwardIndex(null);
                    setAwardForm({ name: '', category: '', year: new Date().getFullYear(), status: 'Winner', organization: '' });
                    setInlineAwardOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-black text-text-primary shadow-lg shadow-brand/20 transition hover:bg-brand/90"
              >
                <Icon icon={inlineAwardOpen ? 'solar:close-circle-bold' : 'solar:add-circle-bold'} width="16" />
                {inlineAwardOpen ? 'Cancel' : 'Add Award / Nomination'}
              </button>
            </div>

            {/* Inline Award Submission Form (No Pop-ups!) */}
            {inlineAwardOpen && (
              <form onSubmit={handleSaveAward} className="space-y-4 rounded-2xl border border-brand/30 bg-surface p-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-amber-500/15 text-amber-400">
                      <Icon icon="solar:cup-star-bold" width="18" />
                    </span>
                    <div>
                      <h4 className="text-sm font-black text-text-primary">{editingAwardIndex !== null ? 'Edit Award or Nomination' : 'Add Award or Industry Nomination'}</h4>
                      <p className="text-[11px] text-text-muted">Changes go to admin review and notify on Telegram before publishing.</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setInlineAwardOpen(false)} className="text-text-muted hover:text-text-primary">
                    <Icon icon="solar:close-circle-linear" width="20" />
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-text-muted">Award Name / Honor *</label>
                    <input
                      type="text"
                      required
                      value={awardForm.name}
                      onChange={(e) => setAwardForm({ ...awardForm, name: e.target.value })}
                      placeholder="e.g. Africa Magic Viewers' Choice Awards (AMVCA)"
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-text-muted">Category</label>
                    <input
                      type="text"
                      value={awardForm.category}
                      onChange={(e) => setAwardForm({ ...awardForm, category: e.target.value })}
                      placeholder="e.g. Best Actor in a Leading Role (Drama)"
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-text-muted">Year</label>
                    <input
                      type="number"
                      value={awardForm.year}
                      onChange={(e) => setAwardForm({ ...awardForm, year: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-text-muted">Result</label>
                    <select
                      value={awardForm.status}
                      onChange={(e) => setAwardForm({ ...awardForm, status: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    >
                      <option value="Winner">Winner / Won</option>
                      <option value="Nominee">Nominee / Nominated</option>
                      <option value="Honoree">Special Honoree / Recognition</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[10px] font-bold uppercase text-text-muted">Organization / Production Association</label>
                    <input
                      type="text"
                      value={awardForm.organization}
                      onChange={(e) => setAwardForm({ ...awardForm, organization: e.target.value })}
                      placeholder="e.g. Multichoice / AMVCA Board of Jurors"
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setInlineAwardOpen(false)}
                    className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted hover:text-text-primary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAward}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-black text-text-primary shadow-lg shadow-brand/20 transition hover:bg-brand/90 disabled:opacity-50"
                  >
                    {savingAward ? (
                      <>
                        <Icon icon="solar:restart-circle-bold" className="animate-spin" width="16" /> Submitting...
                      </>
                    ) : (
                      <>
                        <Icon icon="solar:check-circle-bold" width="16" /> Save Award
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {pendingAwardsRequest && (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300">
                <Icon icon="solar:hourglass-line-bold" width="20" className="shrink-0 text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-black">Award Update Pending Editorial Review</p>
                  <p className="text-[11px] text-amber-300/80">Your recent award submission is queued for admin approval. Admin was notified on Telegram.</p>
                </div>
              </div>
            )}

            {awardsList.length === 0 ? (
              <EmptyState
                icon="solar:cup-star-bold"
                title="No awards listed yet"
                body="Add your verified awards, festival selections, and nominations to showcase on your public MuviDB Pro profile."
                action={
                  <button
                    onClick={() => setInlineAwardOpen(true)}
                    className="rounded-xl bg-brand px-4 py-2 text-xs font-black text-text-primary"
                  >
                    Add Your First Award
                  </button>
                }
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {awardsList.map((award, i) => (
                  <article key={i} className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
                    <div className="flex items-start gap-3.5">
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${award.status === 'Winner' ? 'bg-amber-500/15 text-amber-400' : 'bg-surface-2 text-text-muted'}`}>
                        <Icon icon="solar:cup-star-bold" width="22" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${award.status === 'Winner' ? 'bg-amber-500/15 text-amber-400' : 'bg-surface-2 text-text-muted'}`}>
                            {award.status || 'Nominee'}
                          </span>
                          <span className="text-[10px] font-bold text-text-muted">{award.year}</span>
                        </div>
                        <h4 className="mt-1 text-xs font-black text-text-primary">{award.name}</h4>
                        <p className="mt-0.5 text-[11px] text-text-muted">{award.category}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-3 border-t border-border/60 pt-2.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleStartEditAward(award, i)}
                        className="font-bold text-brand hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={savingAward}
                        onClick={() => handleDeleteAward(award, i)}
                        className="font-bold text-text-muted hover:text-red-400 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 5: Representation & Guilds */}
        {activeTab === 'representation' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-brand">Talent Representation & Guilds</p>
                <h3 className="text-base font-black text-text-primary">Agent, Manager & Professional Guild Credentials</h3>
              </div>
              <button
                onClick={() => setInlineRepOpen(!inlineRepOpen)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-black text-text-primary shadow-lg shadow-brand/20 transition hover:bg-brand/90"
              >
                <Icon icon={inlineRepOpen ? 'solar:close-circle-bold' : 'solar:pen-2-bold'} width="16" />
                {inlineRepOpen ? 'Cancel' : 'Edit Contacts & Guilds'}
              </button>
            </div>

            {pendingRepRequest && (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300">
                <Icon icon="solar:hourglass-line-bold" width="20" className="shrink-0 text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-black">Representation Updates In Review</p>
                  <p className="text-[11px] text-amber-300/80">Your proposed contact & guild changes are in the moderation queue awaiting approval. Admin was notified on Telegram.</p>
                </div>
              </div>
            )}

            {/* Inline Representation Editor (No Pop-ups!) */}
            {inlineRepOpen && (
              <form onSubmit={handleSaveRepresentation} className="space-y-6 rounded-2xl border border-brand/30 bg-surface p-5 md:p-6 shadow-2xl">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h4 className="text-sm font-black text-text-primary">Edit Representation, Contacts & Guild Memberships</h4>
                    <p className="text-[11px] text-text-muted">Update your agent, manager, and affiliations. Changes publish immediately on your profile.</p>
                  </div>
                  <button type="button" onClick={() => setInlineRepOpen(false)} className="text-text-muted hover:text-text-primary">
                    <Icon icon="solar:close-circle-linear" width="20" />
                  </button>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  {/* Agency & Agent */}
                  <div className="space-y-3 rounded-2xl border border-border bg-surface-2/60 p-4">
                    <p className="text-[10px] font-black uppercase text-brand">Talent Agency & Agent</p>
                    <div>
                      <label className="text-[10px] font-bold text-text-muted">Agency Name</label>
                      <input
                        type="text"
                        value={repForm.agency}
                        onChange={(e) => setRepForm({ ...repForm, agency: e.target.value })}
                        placeholder="e.g. The Temple Management Company"
                        className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-text-muted">Agent Name</label>
                      <input
                        type="text"
                        value={repForm.agent_name}
                        onChange={(e) => setRepForm({ ...repForm, agent_name: e.target.value })}
                        placeholder="e.g. Femi Adeyemi"
                        className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-bold text-text-muted">Agent Email</label>
                        <input
                          type="email"
                          value={repForm.agent_email}
                          onChange={(e) => setRepForm({ ...repForm, agent_email: e.target.value })}
                          placeholder="agent@agency.com"
                          className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-text-muted">WhatsApp / Phone</label>
                        <input
                          type="text"
                          value={repForm.agent_phone}
                          onChange={(e) => setRepForm({ ...repForm, agent_phone: e.target.value })}
                          placeholder="+234 800 000 0000"
                          className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Manager & Publicist */}
                  <div className="space-y-3 rounded-2xl border border-border bg-surface-2/60 p-4">
                    <p className="text-[10px] font-black uppercase text-brand">Management & Public Relations</p>
                    <div>
                      <label className="text-[10px] font-bold text-text-muted">Manager / Management Company</label>
                      <input
                        type="text"
                        value={repForm.manager_name}
                        onChange={(e) => setRepForm({ ...repForm, manager_name: e.target.value })}
                        placeholder="e.g. Raw Artistry Management (London / Lagos)"
                        className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-text-muted">Manager Email</label>
                      <input
                        type="email"
                        value={repForm.manager_email}
                        onChange={(e) => setRepForm({ ...repForm, manager_email: e.target.value })}
                        placeholder="management@rawartistry.com"
                        className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-text-muted">Publicist / PR Agency</label>
                      <input
                        type="text"
                        value={repForm.publicist}
                        onChange={(e) => setRepForm({ ...repForm, publicist: e.target.value })}
                        placeholder="e.g. MediaRoom Hub PR & Communications"
                        className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                </div>

                {/* Guild Memberships Selection */}
                <div className="rounded-2xl border border-border bg-surface-2/60 p-4">
                  <p className="text-[10px] font-black uppercase text-brand">Guild & Union Affiliations</p>
                  <p className="mt-1 text-xs text-text-muted">Select all industry guilds and unions you currently hold membership in:</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {NIGERIAN_GUILDS.map((g) => {
                      const isSelected = repForm.guilds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setRepForm({
                              ...repForm,
                              guilds: isSelected
                                ? repForm.guilds.filter((id) => id !== g.id)
                                : [...repForm.guilds, g.id],
                            });
                          }}
                          className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                            isSelected
                              ? 'border-brand bg-brand/10 text-white'
                              : 'border-border bg-surface-2/60 text-text-muted hover:border-border'
                          }`}
                        >
                          <span className={`grid h-6 w-6 place-items-center rounded-md text-xs ${isSelected ? 'bg-brand text-white' : 'bg-surface-2 text-text-muted'}`}>
                            <Icon icon={isSelected ? 'solar:check-square-bold' : 'solar:square-linear'} width="16" />
                          </span>
                          <span className="text-xs font-bold leading-tight">{g.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setInlineRepOpen(false)}
                    className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted hover:text-text-primary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingRep}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-black text-text-primary shadow-lg shadow-brand/20 transition hover:bg-brand/90 disabled:opacity-50"
                  >
                    {savingRep ? (
                      <>
                        <Icon icon="solar:restart-circle-bold" className="animate-spin" width="16" /> Submitting...
                      </>
                    ) : (
                      <>
                        <Icon icon="solar:check-circle-bold" width="16" /> Save Changes
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Read-only Display Cards */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-3xl border border-border bg-surface p-6 md:p-7">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-brand">Talent Representation</p>
                    <h3 className="text-lg font-black text-text-primary">Agent & Manager Contacts</h3>
                  </div>
                  <button
                    onClick={() => setInlineRepOpen(true)}
                    className="rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-black text-brand hover:border-brand/40"
                  >
                    Edit Contacts
                  </button>
                </div>

                <div className="mt-5 space-y-4 text-xs">
                  <div className="rounded-2xl border border-border bg-surface-2/60 p-4">
                    <p className="text-[10px] font-black uppercase text-brand">Talent Agency</p>
                    <p className="mt-1 text-sm font-black text-text-primary">{repData.agency || 'Not specified'}</p>
                    {repData.agent_name && <p className="mt-1 text-text-muted">Agent: {repData.agent_name}</p>}
                    {repData.agent_email && <p className="text-text-muted">Email: {repData.agent_email}</p>}
                    {repData.agent_phone && <p className="text-text-muted">WhatsApp/Phone: {repData.agent_phone}</p>}
                  </div>

                  <div className="rounded-2xl border border-border bg-surface-2/60 p-4">
                    <p className="text-[10px] font-black uppercase text-brand">Personal Management & Publicist</p>
                    <p className="mt-1 text-sm font-black text-text-primary">{repData.manager_name || 'Direct Management'}</p>
                    {repData.manager_email && <p className="mt-1 text-text-muted">Email: {repData.manager_email}</p>}
                    {repData.publicist && <p className="text-text-muted">PR: {repData.publicist}</p>}
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-border bg-surface p-6 md:p-7">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-brand">Affiliations</p>
                    <h3 className="text-lg font-black text-text-primary">Guild & Union Memberships</h3>
                  </div>
                  <button
                    onClick={() => setInlineRepOpen(true)}
                    className="rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-black text-brand hover:border-brand/40"
                  >
                    Manage Guilds
                  </button>
                </div>

                <div className="mt-5 space-y-2.5">
                  {(repData.guilds || ['agn']).map((g) => (
                    <div key={g} className="flex items-center justify-between rounded-xl border border-border bg-surface-2/60 p-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand/10 text-brand">
                          <Icon icon="solar:shield-check-bold" width="18" />
                        </span>
                        <span className="text-xs font-black uppercase tracking-wide text-text-primary">
                          {NIGERIAN_GUILDS.find((item) => item.id === g)?.label || `${g.toUpperCase()} Member`}
                        </span>
                      </div>
                      <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[9px] font-black text-emerald-400">Verified</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* Tab 6: Requests & History */}
        {activeTab === 'requests' && (
          <section className="rounded-3xl border border-border bg-surface p-6 md:p-7">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-brand">Editorial Queue</p>
                <h3 className="text-lg font-black text-text-primary">Submitted Requests & Status</h3>
              </div>
              <span className="text-xs font-bold text-text-muted">{creditRequests.length + profileRequests.length} Total</span>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {creditRequests.length === 0 && profileRequests.length === 0 && (
                <div className="md:col-span-2">
                  <EmptyState icon="solar:inbox-linear" title="No requests in review" body="Profile updates and credit submissions will appear here with editorial feedback." />
                </div>
              )}
              {profileRequests.map((req) => (
                <article key={req.id} className="rounded-2xl border border-border bg-surface-2/60 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-[9px] font-black uppercase text-brand">Profile Update</p>
                      <h4 className="mt-1 text-xs font-black text-text-primary">Profile details change</h4>
                    </div>
                    <StatusPill status={req.status} />
                  </div>
                  <p className="mt-3 text-[10px] text-text-muted">Submitted {new Date(req.created_at).toLocaleDateString()}</p>
                </article>
              ))}
              {creditRequests.map((req) => (
                <article key={req.id} className="rounded-2xl border border-border bg-surface-2/60 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-[9px] font-black uppercase text-brand">{req.request_type.replaceAll('_', ' ')}</p>
                      <h4 className="mt-1 text-xs font-black text-text-primary">
                        {req.proposed_film?.title || credits.find((c) => c.film_id === req.film_id || c.id === req.credit_id)?.films?.title || 'Credit Submission'}
                      </h4>
                    </div>
                    <StatusPill status={req.status} />
                  </div>
                  <p className="mt-3 text-[10px] text-text-muted">Submitted {new Date(req.created_at).toLocaleDateString()}</p>
                </article>
              ))}
            </div>
          </section>
        )}

          {activeTab === 'casting' && <ProMarketplaceTab mode="casting" />}
          {activeTab === 'rentals' && <ProMarketplaceTab mode="rentals" />}
        </div>
      </div>

      {/* Mobile Sticky Quick Action Dock (< lg) */}
      <div className="fixed bottom-0 inset-x-0 z-40 lg:hidden p-3 bg-black/85 backdrop-blur-xl border-t border-border flex items-center justify-between gap-3">
        <button
          onClick={() => openShareStudio('spotlight')}
          className="flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl border border-border bg-surface-2 text-xs font-black text-text-primary hover:border-brand/40 transition active:scale-95"
        >
          <Icon icon="solar:qr-code-bold" className="text-brand" width="16" />
          <span>Share Card</span>
        </button>
        <button
          onClick={() => setAddingCredit(true)}
          className="flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-brand text-white text-xs font-black shadow-lg shadow-brand/25 transition active:scale-95"
        >
          <Icon icon="solar:add-circle-bold" width="16" />
          <span>+ Add Credit</span>
        </button>
      </div>

      {/* Modals */}
      {addingCredit && <CreditRequestModal person={person} onClose={() => setAddingCredit(false)} onSaved={load} />}
      <CommercialWorkModal
        isOpen={commercialModalOpen}
        onClose={() => {
          setCommercialModalOpen(false);
          setEditingCommercial(null);
        }}
        personId={person.id}
        userId={user?.id}
        initialEntry={editingCommercial}
        onSaved={() => load()}
      />
      {editingProfile && <ProfileEditorModal person={person} onClose={() => setEditingProfile(false)} onSaved={load} />}
      {uploadingPhoto && <PhotoUploadModal person={person} onClose={() => setUploadingPhoto(false)} onSaved={load} />}
      {uploadingVideo && <VideoUploadModal person={person} credits={credits} onClose={() => setUploadingVideo(false)} onSaved={load} />}
      {theaterVideo && <ProVideoTheaterModal video={theaterVideo} onClose={() => setTheaterVideo(null)} />}
      {welcomeOpen && <CareerPassportWelcome firstName={person.name?.split(' ')[0]} onDismiss={() => setWelcomeOpen(false)} onCreate={() => { setWelcomeOpen(false); openShareStudio('spotlight'); }} />}
      {passportOpen && (
        <CareerPassportModal
          person={{ ...person, claimed: true }}
          credits={credits}
          stageCredits={stageCredits}
          audienceViewsOverride={youtubeViews}
          boxOfficeOverride={reportedBoxOffice}
          initialTab={passportInitialTab}
          personalized
          onClose={() => setPassportOpen(false)}
        />
      )}
      {showWalkthrough && <DashboardWalkthroughModal isOpen={showWalkthrough} onClose={() => setShowWalkthrough(false)} />}
    </main>
  );
}
