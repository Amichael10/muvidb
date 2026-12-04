import PendingMediaReview from '../../components/admin/PendingMediaReview';
import { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { searchPeopleByName } from '../../lib/peopleSearch';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import Drawer from '../../components/admin/Drawer';
import ConfirmModal from '../../components/admin/ConfirmModal';
import SkeletonRow from '../../components/admin/SkeletonRow';
import { extractChannelIdentifier, fetchChannelData, getPersonYoutubeChannelUrl } from '../../lib/youtube';
import MergeModal from '../../components/admin/MergeModal';
import ImageField from '../../components/admin/ImageField';
import AddCreditModal from '../../components/admin/AddCreditModal';
import AwardsEditor from '../../components/admin/AwardsEditor';
import SearchableRolePicker from '../../components/admin/SearchableRolePicker';
import { syncPersonAwardsToFilms } from '../../lib/awardsSync';
import PersonMediaEditor from '../../components/admin/PersonMediaEditor';
import PersonRepresentationEditor from '../../components/admin/PersonRepresentationEditor';
import PersonCastingSpecsEditor from '../../components/admin/PersonCastingSpecsEditor';
import { ALL_ROLES, CAST_ROLE, formatRole, normalizeRole } from '../../lib/creditRoles';
import { Icon } from '@iconify/react';
import { useAuth } from '../../context/AuthContext';
import { authHeaders } from '../../lib/apiAuth';
import PersonSocialLookupModal from '../../components/admin/PersonSocialLookupModal';
import { logAdminAction } from '../../lib/adminLogger';
import { toTitleCase, toSentenceCase, formatPersonName } from '../../utils/format';
import { useLocalStorageDraft } from '../../hooks/useLocalStorageDraft';
import { getFriendlyErrorMessage } from '../../utils/errors';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { AFRICAN_NATIONALITIES } from '../../utils/africanCountries';

function FoldableSection({
  title,
  icon,
  badge,
  isOpen,
  onToggle,
  actions,
  children,
  className = '',
}) {
  return (
    <div className={`rounded-2xl border border-border bg-surface-2/30 overflow-hidden transition-all shadow-sm ${className}`}>
      <div
        onClick={onToggle}
        className="flex items-center justify-between px-5 py-3.5 bg-surface-2/70 hover:bg-surface-2 cursor-pointer transition-colors select-none group"
      >
        <div className="flex items-center gap-3">
          <span className="text-xl transition-transform duration-200 group-hover:scale-110">{icon}</span>
          <div className="flex items-center gap-2.5">
            <h4 className="text-sm font-bold text-text-primary tracking-wide">{title}</h4>
            {badge !== undefined && badge !== null && badge !== '' && (
              <span className="text-[11px] font-mono font-bold bg-brand/15 text-brand border border-brand/25 rounded-full px-2.5 py-0.5">
                {badge}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {actions}
          <button
            type="button"
            onClick={onToggle}
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface transition-colors"
            title={isOpen ? 'Collapse section' : 'Expand section'}
          >
            <Icon
              icon="solar:alt-arrow-down-linear"
              className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180 text-brand' : ''}`}
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="p-5 border-t border-border/60">
          {children}
        </div>
      )}
    </div>
  );
}

export default function AdminPeople() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [people, setPeople] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 25;
  const initialSearch = searchParams.get('search') || '';
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, search ? 400 : 0);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const urlQ = searchParams.get('search') || '';
    if (urlQ && urlQ !== search) {
      setSearch(urlQ);
      setDebouncedSearch(urlQ);
    }
  }, [searchParams]);

  const [verifiedFilter, setVerifiedFilter] = useState('All'); 
  const [spotlightFilter, setSpotlightFilter] = useState('All'); 
  const [profileStatus, setProfileStatus] = useState('All'); 
  const [sortBy, setSortBy] = useState('Recently Added'); 

  // Modals/Drawers state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState(null);
  const [deletingPerson, setDeletingPerson] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedPersonIds, setSelectedPersonIds] = useState([]);
  const [personBatchDeleteIds, setPersonBatchDeleteIds] = useState(null);
  const [isBatchDeletingPeople, setIsBatchDeletingPeople] = useState(false);
  const [personCredits, setPersonCredits] = useState([]);
  const [showAddCredit, setShowAddCredit] = useState(false);
  const [deletingCredit, setDeletingCredit] = useState(null);
  const [socialLookupTarget, setSocialLookupTarget] = useState(null);
  const [isGeneratingBio, setIsGeneratingBio] = useState(false);
  const [isDeletingCredit, setIsDeletingCredit] = useState(false);
  const [updatingCreditId, setUpdatingCreditId] = useState(null);

  // Foldable sections state for the edit drawer
  const [collapsedSections, setCollapsedSections] = useState({
    personal: false,
    credits: false,
    youtube: true,
    youtubeFilmography: true,
    social: true,
    media: true,
    representation: true,
    castingSpecs: true,
    awards: true,
    settings: true,
  });
  const [creditFilterQuery, setCreditFilterQuery] = useState('');
  const [creditDisplayLimit, setCreditDisplayLimit] = useState(30);

  const toggleSection = (key) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const expandAllSections = () => {
    setCollapsedSections({
      personal: false,
      credits: false,
      youtube: false,
      youtubeFilmography: false,
      social: false,
      media: false,
      representation: false,
      awards: false,
      settings: false,
    });
  };

  const collapseAllSections = () => {
    setCollapsedSections({
      personal: true,
      credits: true,
      youtube: true,
      youtubeFilmography: true,
      social: true,
      media: true,
      representation: true,
      awards: true,
      settings: true,
    });
  };

  // Shared by the drawer's initial load and the add-credit modal's save.
  const refetchCredits = async (personId) => {
    const { data } = await supabase
      .from('credits')
      .select(`
        id, role, character_name, billing_order,
        films(id, title, year, poster_url)
      `)
      .eq('person_id', personId)
      .order('billing_order');

    const creditsList = data || [];
    setPersonCredits(creditsList);
    if (creditsList.length > 15) {
      setCollapsedSections((prev) => ({ ...prev, credits: true }));
    }
  };

  const filteredCredits = useMemo(() => {
    if (!creditFilterQuery.trim()) return personCredits;
    const q = creditFilterQuery.toLowerCase().trim();
    return personCredits.filter(
      (c) =>
        (c.films?.title || '').toLowerCase().includes(q) ||
        (c.role || '').toLowerCase().includes(q) ||
        (c.character_name || '').toLowerCase().includes(q) ||
        String(c.films?.year || '').includes(q)
    );
  }, [personCredits, creditFilterQuery]);

  const visibleCredits = useMemo(() => {
    return filteredCredits.slice(0, creditDisplayLimit);
  }, [filteredCredits, creditDisplayLimit]);

  const updateCreditField = async (credit, patch) => {
    if (!editingPerson) return;
    setUpdatingCreditId(credit.id);

    const nextRole = patch.role !== undefined ? normalizeRole(patch.role) : normalizeRole(credit.role);
    if (patch.role !== undefined) {
      const dupe = personCredits.some(
        (c) =>
          c.id !== credit.id &&
          (c.films?.id || c.film_id) === credit.films?.id &&
          normalizeRole(c.role) === nextRole,
      );
      if (dupe) {
        setUpdatingCreditId(null);
        return toast.error(`Already credited as ${formatRole(nextRole)} on this film.`);
      }
    }

    const payload = { ...patch };
    if (payload.role !== undefined) payload.role = nextRole;
    // Character name only applies to cast; clear it when switching away from actor.
    if (payload.role !== undefined && payload.role !== CAST_ROLE) {
      payload.character_name = null;
    }

    const { error } = await supabase.from('credits').update(payload).eq('id', credit.id);
    setUpdatingCreditId(null);

    if (error) {
      if (error.code === '23505') {
        return toast.error(`Already credited as ${formatRole(nextRole)} on this film.`);
      }
      return toast.error(getFriendlyErrorMessage(error));
    }

    setPersonCredits((prev) =>
      prev.map((c) => (c.id === credit.id ? { ...c, ...payload } : c)),
    );
    await logAdminAction(
      user,
      'update',
      'credit',
      credit.id,
      `${editingPerson.name} → ${credit.films?.title || 'film'}`,
      payload,
    );
    toast.success('Credit updated');
  };

  const handleDeleteCredit = async () => {
    if (!deletingCredit || !editingPerson) return;
    setIsDeletingCredit(true);
    const { error } = await supabase.from('credits').delete().eq('id', deletingCredit.id);
    setIsDeletingCredit(false);

    if (error) return toast.error(getFriendlyErrorMessage(error));

    setPersonCredits((prev) => prev.filter((c) => c.id !== deletingCredit.id));
    await logAdminAction(
      user,
      'delete',
      'credit',
      deletingCredit.id,
      `${editingPerson.name} → ${deletingCredit.films?.title || 'film'}`,
      { role: deletingCredit.role },
    );
    toast.success('Credit removed');
    setDeletingCredit(null);
  };
  const [youtubeFilmography, setYoutubeFilmography] = useState([]);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);
  const [isMerging, setIsMerging] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    aliases: [],
    biography: '',
    photo_url: '',
    date_of_birth: '',
    date_of_death: '',
    is_deceased: false,
    gender: 'Prefer not to say',
    nationality: 'Nigerian',
    is_verified: false,
    is_spotlight: false,
    popularity_score: 0,
    known_for_department: 'Actor', // Actor, Skit Maker, Producer, etc.
    youtube_channel_id: '',
    youtube_handle: '',
    youtube_stats: { subscribers: '0', views: '0', videos: '0', thumbnail: null, banner: null },
    instagram_url: '',
    facebook_url: '',
    twitter_url: '',
    instagram_highlights: ['', '', ''],
    awards: [] // [{ organization, year, season, category, work, film_id, won }]
  });

  const [isSaving, setIsSaving] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [youtubeChannelInput, setYoutubeChannelInput] = useState('');
  const activeFetchIdRef = useRef(0);

  const draftKey = isDrawerOpen ? (editingPerson ? `MuviDB_draft_person_${editingPerson.id}` : 'MuviDB_draft_person_new') : null;
  const draftData = useMemo(() => ({ ...formData, youtube_channel_id: youtubeChannelInput || formData.youtube_channel_id || formData.youtube_handle }), [formData, youtubeChannelInput]);
  const { clearDraft } = useLocalStorageDraft(draftKey, draftData, isDrawerOpen);
  const [draftRestoredMessage, setDraftRestoredMessage] = useState('');

  // Server-Side Fetching with Race-Condition Protection & Resilient Fallback
  const fetchPeople = async () => {
    const fetchId = ++activeFetchIdRef.current;
    setIsLoading(true);
    try {
      const cleanSearch = (debouncedSearch || '').trim();

      const sortConfigs = {
        'Most Popular': { col: 'popularity_score', asc: false },
        'Recently Added': { col: 'created_at', asc: false },
        'Newest': { col: 'created_at', asc: false },
        'A-Z': { col: 'name', asc: true },
        'Z-A': { col: 'name', asc: false },
        'Oldest': { col: 'created_at', asc: true }
      };
      
      const sort = sortConfigs[sortBy] || sortConfigs['Most Popular'];

      if (cleanSearch) {
        let rows = await searchPeopleByName(cleanSearch, { limit: 1000, select: '*' });
        if (fetchId !== activeFetchIdRef.current) return;
        rows = rows.filter(person => {
          if (verifiedFilter === 'Verified' && !person.is_verified) return false;
          if (verifiedFilter === 'Member' && person.is_verified) return false;
          if (spotlightFilter === 'Spotlight' && !person.is_spotlight) return false;
          if (spotlightFilter === 'Regular' && person.is_spotlight) return false;
          if (profileStatus === 'Incomplete' && person.bio != null && person.photo_url != null) return false;
          if (profileStatus === 'Complete' && (!person.bio || !person.photo_url)) return false;
          return true;
        });
        const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
        // Preserve the admin's separate film/YouTube counts for visible results.
        const counts = await Promise.all(pageRows.map(person => supabase.rpc('get_people_with_counts', {
          p_search: person.id, p_limit: 1, p_offset: 0,
        })));
        if (fetchId !== activeFetchIdRef.current) return;
        setTotalCount(rows.length);
        setPeople(pageRows.map((person, index) => ({
          ...person,
          ...(counts[index].data?.find(row => row.id === person.id) || {}),
        })));
        return;
      }

      // Build data fetching promise
      const dataPromise = supabase.rpc('get_people_with_counts', {
        p_search: cleanSearch,
        p_verified: verifiedFilter.toLowerCase(),
        p_spotlight: spotlightFilter.toLowerCase(),
        p_sort_col: sort.col,
        p_sort_asc: sort.asc,
        p_offset: (page - 1) * pageSize,
        p_limit: pageSize,
        p_status: profileStatus.toLowerCase()
      });

      // Build count query promise
      let countQuery = supabase
        .from('people')
        .select('*', { count: 'exact', head: true });

      if (cleanSearch) {
        countQuery = countQuery.ilike('name', `%${cleanSearch}%`);
      }
      if (profileStatus === 'Incomplete') {
        countQuery = countQuery.or('bio.is.null,photo_url.is.null');
      } else if (profileStatus === 'Complete') {
        countQuery = countQuery
          .not('bio', 'is', null)
          .not('photo_url', 'is', null)
          .neq('bio', '')
          .neq('photo_url', '');
      }

      if (verifiedFilter === 'Verified') {
        countQuery = countQuery.eq('is_verified', true);
      } else if (verifiedFilter === 'Member') {
        countQuery = countQuery.eq('is_verified', false);
      }

      if (spotlightFilter === 'Spotlight') {
        countQuery = countQuery.eq('is_spotlight', true);
      } else if (spotlightFilter === 'Regular') {
        countQuery = countQuery.eq('is_spotlight', false);
      }

      const [dataResult, countResult] = await Promise.allSettled([dataPromise, countQuery]);

      if (fetchId !== activeFetchIdRef.current) {
        // Discard stale out-of-order request
        return;
      }

      // Update count safely
      if (countResult.status === 'fulfilled' && !countResult.value.error) {
        setTotalCount(countResult.value.count || 0);
      }

      // Process RPC data or fallback to direct table query
      if (dataResult.status === 'fulfilled' && !dataResult.value.error && Array.isArray(dataResult.value.data)) {
        setPeople(dataResult.value.data);
        if (countResult.status !== 'fulfilled' || countResult.value.error) {
          setTotalCount(dataResult.value.data.length >= pageSize ? 1000 : dataResult.value.data.length);
        }
      } else {
        console.warn('RPC get_people_with_counts failed or timed out, executing direct query fallback:', dataResult.value?.error);
        
        let fallbackQuery = supabase
          .from('people')
          .select(`
            id, name, photo_url, is_verified, is_spotlight, popularity_score,
            known_for_department, created_at, film_count
          `);

        if (cleanSearch) {
          const searchTokens = cleanSearch.split(/\s+/).filter(Boolean);
          if (searchTokens.length === 1) {
            fallbackQuery = fallbackQuery.ilike('name', `%${searchTokens[0]}%`);
          } else {
            // Multi-token match
            searchTokens.forEach(token => {
              fallbackQuery = fallbackQuery.ilike('name', `%${token}%`);
            });
          }
        }

        if (profileStatus === 'Incomplete') {
          fallbackQuery = fallbackQuery.or('bio.is.null,photo_url.is.null');
        } else if (profileStatus === 'Complete') {
          fallbackQuery = fallbackQuery
            .not('bio', 'is', null)
            .not('photo_url', 'is', null)
            .neq('bio', '')
            .neq('photo_url', '');
        }

        if (verifiedFilter === 'Verified') {
          fallbackQuery = fallbackQuery.eq('is_verified', true);
        } else if (verifiedFilter === 'Member') {
          fallbackQuery = fallbackQuery.eq('is_verified', false);
        }

        if (spotlightFilter === 'Spotlight') {
          fallbackQuery = fallbackQuery.eq('is_spotlight', true);
        } else if (spotlightFilter === 'Regular') {
          fallbackQuery = fallbackQuery.eq('is_spotlight', false);
        }

        fallbackQuery = fallbackQuery
          .order(sort.col, { ascending: sort.asc })
          .range((page - 1) * pageSize, page * pageSize - 1);

        const { data: fbData, error: fbErr } = await fallbackQuery;

        if (fetchId !== activeFetchIdRef.current) return;

        if (fbErr) {
          throw fbErr;
        }

        const formattedFb = (fbData || []).map(p => ({
          ...p,
          traditional_credits_count: p.film_count || 0,
          youtube_filmography_count: 0,
          total_filmography_count: p.film_count || 0
        }));

        setPeople(formattedFb);
      }
    } catch (error) {
      if (fetchId === activeFetchIdRef.current) {
        console.error('Error fetching people:', error);
        toast.error(getFriendlyErrorMessage(error), { id: 'admin-people-fetch' });
      }
    } finally {
      if (fetchId === activeFetchIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    setPage(1);
    setSelectedPersonIds([]);
  }, [debouncedSearch, verifiedFilter, spotlightFilter, profileStatus, sortBy]);

  useEffect(() => {
    fetchPeople();
  }, [page, debouncedSearch, sortBy, profileStatus, spotlightFilter, verifiedFilter]);

  const handleToggleVerify = async (person) => {
    try {
      const newStatus = !person.is_verified;
      const { error } = await supabase
        .from('people')
        .update({ is_verified: newStatus })
        .eq('id', person.id);

      if (error) throw error;
      
      await logAdminAction(user, 'update', 'person', person.id, person.name, { is_verified: newStatus, field: 'verified' });
      
      setPeople(people.map(p => p.id === person.id ? { ...p, is_verified: newStatus } : p));
      toast.success(newStatus ? 'Profile verified ✓' : 'Verification removed');
    } catch (error) {
      console.error('Error toggling verification:', error);
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  const handleToggleSpotlight = async (person) => {
    try {
      const newStatus = !person.is_spotlight;
      const { error } = await supabase
        .from('people')
        .update({ is_spotlight: newStatus })
        .eq('id', person.id);

      if (error) throw error;
      
      await logAdminAction(user, 'update', 'person', person.id, person.name, { is_spotlight: newStatus, field: 'spotlight' });
      
      setPeople(people.map(p => p.id === person.id ? { ...p, is_spotlight: newStatus } : p));
      toast.success(newStatus ? 'Added to Spotlight ★' : 'Removed from Spotlight');
    } catch (error) {
      console.error('Error toggling spotlight:', error);
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  const handleDelete = async () => {
    if (!deletingPerson) return;
    setIsDeleting(true);
    try {
      // 1. Delete credits first to avoid FK constraints
      await supabase.from('credits').delete().eq('person_id', deletingPerson.id);
      
      // 2. Unlink any channels owned by this person
      await supabase.from('channels').update({ owner_person_id: null }).eq('owner_person_id', deletingPerson.id);

      // 3. Unlink any user accounts linked to this person
      await supabase.from('users').update({ linked_profile_id: null }).eq('linked_profile_id', deletingPerson.id);

      // 4. Delete from people
      const { error } = await supabase
        .from('people')
        .delete()
        .eq('id', deletingPerson.id);

      if (error) throw error;

      await logAdminAction(user, 'delete', 'person', deletingPerson.id, deletingPerson.name);

      setPeople(people.filter(p => p.id !== deletingPerson.id));
      setSelectedPersonIds((prev) => prev.filter((id) => id !== deletingPerson.id));
      toast.success('Person deleted successfully');
      setDeletingPerson(null);
    } catch (error) {
      console.error('Error deleting person:', error);
      toast.error(`Deletion Failed: ${getFriendlyErrorMessage(error)}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const openAddDrawer = (ignoreDraft = false) => {
    let draft = null;
    if (!ignoreDraft) {
      try {
        const stored = localStorage.getItem('MuviDB_draft_person_new');
        if (stored) draft = JSON.parse(stored);
      } catch (e) {}
    }
    setDraftRestoredMessage(draft ? 'Unsaved changes restored from draft.' : '');

    setEditingPerson(null);
    setYoutubeChannelInput('');
    setFormData(draft || {
      name: '',
      aliases: [],
      biography: '',
      photo_url: '',
      date_of_birth: '',
      date_of_death: '',
      is_deceased: false,
      gender: 'Prefer not to say',
      known_for_department: 'Actor',
      nationality: 'Nigerian',
      is_verified: false,
      is_spotlight: false,
      popularity_score: 0,
      tmdb_id: '',
      youtube_channel_id: '',
      youtube_handle: '',
      youtube_stats: { subscribers: '0', views: '0', videos: '0', thumbnail: null, banner: null },
      instagram_url: '',
      facebook_url: '',
      twitter_url: '',
      instagram_highlights: ['', '', ''],
      awards: []
    });
    setIsDrawerOpen(true);
  };

  const openEditDrawer = async (person, ignoreDraft = false) => {
    setIsDrawerOpen(true);
    let draft = null;
    if (!ignoreDraft) {
      try {
        const stored = localStorage.getItem(`MuviDB_draft_person_${person.id}`);
        if (stored) draft = JSON.parse(stored);
      } catch (e) {}
    }
    setDraftRestoredMessage(draft ? 'Unsaved changes restored from draft.' : '');

    setEditingPerson(person);

    // Fetch full person details since get_people_with_counts omits heavy fields
    const { data: fullPerson } = await supabase
      .from('people')
      .select('*')
      .eq('id', person.id)
      .single();
    
    const p = fullPerson || person;
    let aliasRows = [];
    try {
      const { data: aData, error: aErr } = await supabase.from('person_aliases').select('alias').eq('person_id', person.id).order('alias');
      if (!aErr && aData) aliasRows = aData;
    } catch (err) {
      console.warn('Could not fetch person aliases:', err);
    }
    const highlightsRaw = p.instagram_highlights || p.youtube_stats?.instagram_highlights || [];
    const highlightsArr = Array.isArray(highlightsRaw) ? highlightsRaw : [];

    const baseForm = {
      name: p.name || '',
      aliases: (aliasRows || []).map(row => row.alias).filter(Boolean),
      biography: p.biography || p.bio || '',
      photo_url: p.photo_url || '',
      date_of_birth: p.date_of_birth || '',
      date_of_death: p.date_of_death || '',
      is_deceased: Boolean(p.is_deceased || p.date_of_death),
      gender: p.gender || 'Prefer not to say',
      known_for_department: p.known_for_department || 'Actor',
      nationality: p.nationality || 'Nigerian',
      is_verified: p.is_verified || false,
      is_spotlight: p.is_spotlight || false,
      popularity_score: p.popularity_score || 0,
      tmdb_id: p.tmdb_id || '',
      youtube_channel_id: p.youtube_channel_id || '',
      youtube_handle: p.youtube_handle || '',
      youtube_stats: p.youtube_stats || { subscribers: '0', views: '0', videos: '0', thumbnail: null, banner: null },
      instagram_url: p.instagram_url || '',
      facebook_url: p.facebook_url || '',
      twitter_url: p.twitter_url || '',
      instagram_highlights: [
        highlightsArr[0] || '',
        highlightsArr[1] || '',
        highlightsArr[2] || ''
      ],
      awards: Array.isArray(p.awards) ? p.awards : []
    };
    // Merge over the base rather than replacing it: a draft saved before a field
    // existed on this form has no key for it, and save would then write the
    // empty default over real data (awards would be wiped).
    setFormData(draft ? { ...baseForm, ...draft, awards: Array.isArray(draft.awards) ? draft.awards : baseForm.awards } : baseForm);
    setYoutubeChannelInput(draft?.youtube_channel_id || draft?.youtube_handle || getPersonYoutubeChannelUrl(p) || '');
    
    try {
      await refetchCredits(person.id);
    } catch (err) {
      console.warn('Error refetching credits:', err);
    }

    // Fetch qualifying YT videos
    if (person.youtube_channel_id) {
       const minDuration = person.known_for_department === 'Actor' ? 2100 : 900; // 35m or 15m
       const { data: ytVideos } = await supabase
         .from('channel_videos')
         .select('*')
         .eq('channel_id', person.youtube_channel_id)
         .gte('duration_seconds', minDuration)
         .order('published_at', { ascending: false });
       setYoutubeFilmography(ytVideos || []);
    } else {
       setYoutubeFilmography([]);
    }

    setIsDrawerOpen(true);
  };

  useEffect(() => {
    const editId = searchParams.get('edit') || searchParams.get('person_id');
    if (editId && (!editingPerson || editingPerson.id !== editId)) {
      (async () => {
        const { data: p } = await supabase.from('people').select('*').eq('id', editId).maybeSingle();
        if (p) {
          openEditDrawer(p);
        }
      })();
    }
  }, [searchParams]);

  const handleFetchYoutube = async () => {
    const identifierRaw =
      youtubeChannelInput.trim() || formData.youtube_channel_id || formData.youtube_handle;
    if (!identifierRaw) {
      toast.error('Enter a channel URL, @handle, or channel ID first');
      return;
    }

    const t = toast.loading('Connecting to YouTube API...');
    try {
      const ident = extractChannelIdentifier(identifierRaw.trim());
      const ytData = await fetchChannelData(ident);

      setFormData(prev => ({
        ...prev,
        youtube_channel_id: ytData.channelId,
        youtube_handle: ytData.handle || prev.youtube_handle,
        youtube_stats: {
          subscribers: ytData.subscribers,
          views: ytData.views,
          videos: ytData.videos,
          thumbnail: ytData.thumbnail,
          banner: ytData.banner,
          last_updated: ytData.lastUpdated
        }
      }));
      setYoutubeChannelInput(`https://www.youtube.com/channel/${ytData.channelId}`);
      toast.success(`Fetched: ${ytData.title}`, { id: t });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err), { id: t });
    }
  };

  const handleGenerateImdbBio = async () => {
    const targetName = String(formData.name || '').trim();
    if (!targetName) {
      toast.error('Enter the actor’s name first.');
      return;
    }
    setIsGeneratingBio(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'generate_person_imdb_bio',
          data: {
            personId: editingPerson?.id || undefined,
            name: targetName,
            knownFor: formData.known_for_department,
            nationality: formData.nationality,
            birthDate: formData.date_of_birth,
            currentBio: formData.biography,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.bio) {
        throw new Error(data.error || 'Could not generate IMDb bio');
      }
      setFormData((prev) => ({ ...prev, biography: data.bio }));
      toast.success('IMDb-style bio written by Gemini!');
    } catch (err) {
      toast.error(err.message || 'Bio generation failed');
    } finally {
      setIsGeneratingBio(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let youtube_channel_id = formData.youtube_channel_id;
      let youtube_handle = formData.youtube_handle;
      let youtube_stats = formData.youtube_stats;

      if (youtubeChannelInput.trim()) {
        const ident = extractChannelIdentifier(youtubeChannelInput.trim());
        if (ident?.type === 'id') {
          youtube_channel_id = ident.value;
        } else if (ident?.type === 'handle') {
          youtube_handle = String(ident.value).replace(/^@/, '');
        }
      }

      const dataToSave = {
        name: toTitleCase(formData.name),
        bio: formData.biography ? toSentenceCase(formData.biography) : (formData.bio || null),
        date_of_birth: formData.date_of_birth || null,
        gender: formData.gender || 'Prefer not to say',
        known_for_department: formData.known_for_department || 'Actor',
        nationality: formData.nationality || 'Nigerian',
        photo_url: formData.photo_url || null,
        is_verified: Boolean(formData.is_verified),
        is_spotlight: Boolean(formData.is_spotlight),
        popularity_score: parseInt(formData.popularity_score) || 0,
        tmdb_id: formData.tmdb_id || null,
        slug: formData.slug || (formData.name ? formData.name.toLowerCase().replace(/[^a-zA-Z0-9\s]/g, '').trim().replace(/\s+/g, '-') : null),
        mubi_slug: formData.mubi_slug || formData.slug || (formData.name ? formData.name.toLowerCase().replace(/[^a-zA-Z0-9\s]/g, '').trim().replace(/\s+/g, '-') : null),
        youtube_channel_id,
        youtube_handle,
        instagram_url: formData.instagram_url?.trim() || null,
        facebook_url: formData.facebook_url?.trim() || null,
        twitter_url: formData.twitter_url?.trim() || null,
        youtube_stats: {
          ...(youtube_stats || {}),
          instagram_highlights: (formData.instagram_highlights || []).map(h => (h || '').trim()).filter(Boolean)
        },
        // Awards / nominations (jsonb)
        awards: (formData.awards || [])
          .filter((a) => (a.organization || '').trim() || (a.category || '').trim())
          .map((a) => ({
            organization: (a.organization || '').trim() || 'AMVCA',
            year: a.year ? parseInt(a.year, 10) : null,
            season: a.season ? parseInt(a.season, 10) : null,
            category: (a.category || '').trim() || null,
            work: (a.work || '').trim() || null,
            film_id: a.film_id || null,
            won: a.won === true,
          }))
      };
      const aliasesToSave = [...new Set((formData.aliases || []).map(alias => String(alias).trim()).filter(Boolean))];

      if (formData.date_of_death) {
        dataToSave.date_of_death = formData.date_of_death;
        dataToSave.is_deceased = true;
      } else if (formData.is_deceased) {
        dataToSave.is_deceased = true;
      }

      const executeSave = async (payload) => {
        if (editingPerson) {
          const { error } = await supabase
            .from('people')
            .update(payload)
            .eq('id', editingPerson.id);
          if (error) throw error;
          await logAdminAction(user, 'update', 'person', editingPerson.id, payload.name);
          return editingPerson.id;
        } else {
          const { data, error } = await supabase
            .from('people')
            .insert([payload])
            .select('id');
          if (error) throw error;
          const newPersonId = data?.[0]?.id;
          await logAdminAction(user, 'create', 'person', newPersonId, payload.name);
          return newPersonId;
        }
      };

      try {
        const savedPersonId = await executeSave(dataToSave);
        if (savedPersonId) {
          try {
            const { error: delErr } = await supabase.from('person_aliases').delete().eq('person_id', savedPersonId);
            if (delErr) throw delErr;
            if (aliasesToSave.length) {
              const { error: aliasError } = await supabase.from('person_aliases').insert(
                aliasesToSave.map(alias => ({ person_id: savedPersonId, alias, source: 'admin' }))
              );
              if (aliasError) throw aliasError;
            }
          } catch (aliasErr) {
            console.error('Failed to sync person aliases:', aliasErr);
            toast.error('Profile saved, but alias sync failed (please apply DB permissions): ' + (aliasErr.message || aliasErr));
          }

          // Auto-sync awards to linked films
          if (dataToSave.awards?.length) {
            try {
              await syncPersonAwardsToFilms(savedPersonId, dataToSave.name, dataToSave.awards);
            } catch (syncErr) {
              console.warn('Awards auto-sync to films had non-fatal error:', syncErr);
            }
          }
        }
        toast.success(editingPerson ? 'Profile updated' : 'Person added');
      } catch (saveErr) {
        // If date_of_death / is_deceased column does not exist in schema yet, retry without them
        if (saveErr?.message?.includes('date_of_death') || saveErr?.message?.includes('is_deceased')) {
          console.warn('date_of_death column not in database schema yet. Retrying save without it...');
          const stripped = { ...dataToSave };
          delete stripped.date_of_death;
          delete stripped.is_deceased;
          await executeSave(stripped);
        } else {
          throw saveErr;
        }
      }

      clearDraft();
      setIsDrawerOpen(false);
      fetchPeople();
    } catch (error) {
      console.error('Error saving person:', error);
      toast.error(getFriendlyErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (isDrawerOpen) {
      const handler = setTimeout(() => {
        const key = editingPerson ? `MuviDB_draft_person_${editingPerson.id}` : 'MuviDB_draft_person_new';
        localStorage.setItem(key, JSON.stringify({ ...formData, youtube_channel_id: youtubeChannelInput }));
      }, 1000);
      return () => clearTimeout(handler);
    }
  }, [formData, youtubeChannelInput, isDrawerOpen, editingPerson]);

  const formatNumber = (num) => {
    if (!num) return '0';
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };

  const handleRecalculateScores = async () => {
    setIsRecalculating(true);
    try {
      const { error } = await supabase.rpc('refresh_all_popularity_scores');
      if (error) throw error;
      toast.success('Popularity scores updated');
      await fetchPeople();
    } catch (error) {
      console.error('Error recalculating scores:', error);
      toast.error(getFriendlyErrorMessage(error));
    } finally {
      setIsRecalculating(false);
    }
  };

  const togglePersonSelect = (id) => {
    setSelectedPersonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBatchDelete = async () => {
    if (!personBatchDeleteIds || personBatchDeleteIds.length === 0) return;
    setIsBatchDeletingPeople(true);
    const t = toast.loading(`Deleting ${personBatchDeleteIds.length} profiles...`);
    try {
      await supabase.from('credits').delete().in('person_id', personBatchDeleteIds);
      await supabase.from('channels').update({ owner_person_id: null }).in('owner_person_id', personBatchDeleteIds);
      await supabase.from('users').update({ linked_profile_id: null }).in('linked_profile_id', personBatchDeleteIds);
      const { error } = await supabase.from('people').delete().in('id', personBatchDeleteIds);
      if (error) throw error;
      
      for (const id of personBatchDeleteIds) {
        await logAdminAction(user, 'delete', 'person', id, `Batch deleted person ID: ${id}`);
      }
      
      toast.success(`Deleted ${personBatchDeleteIds.length} profiles`, { id: t });
      setPeople(people.filter(p => !personBatchDeleteIds.includes(p.id)));
      setSelectedPersonIds([]);
      setPersonBatchDeleteIds(null);
    } catch (err) {
      console.error(err);
      toast.error(`Batch delete failed: ${getFriendlyErrorMessage(err)}`, { id: t });
    } finally {
      setIsBatchDeletingPeople(false);
    }
  };


  const toggleSelectAllFilteredPeople = () => {
    if (people.length > 0 && people.every(p => selectedPersonIds.includes(p.id))) {
      setSelectedPersonIds([]);
    } else {
      setSelectedPersonIds(people.map(p => p.id));
    }
  };

  const handleMerge = async (primaryId, secondaryIds, enrichedData = null) => {
    const t = toast.loading('Executing intelligent merge...');
    setIsMerging(true);
    try {
      // 1. Perform relational merge for each secondary
      for (const secId of secondaryIds) {
        const { error } = await supabase.rpc('merge_people', { 
          p_primary_id: primaryId, 
          p_secondary_id: secId,
          p_metadata: enrichedData // Pass metadata directly to the RPC
        });
        if (error) throw error;
      }
      
      await logAdminAction(user, 'update', 'person', primaryId, `Merged secondary ID(s) into person profile`, { secondaryIds });
      
      toast.success('Merge successful: Data enriched & relations moved', { id: t });
      setIsMergeModalOpen(false);
      setSelectedPersonIds([]);
      fetchPeople();
    } catch (error) {
      console.error('Merge error:', error);
      toast.error(`Merge failed: ${getFriendlyErrorMessage(error)}`, { id: t });
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="admin-page space-y-6">
      <PendingMediaReview />
      <div className="admin-page-header flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <p className="text-brand text-xs font-bold mb-1">Database</p>
          <h1 className="text-3xl font-bold text-text-primary tracking-tight">People</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold text-text-muted">
            <span className="rounded-md border border-border bg-surface-2 px-2.5 py-1">
              {totalCount.toLocaleString()} profiles
            </span>
            <span className="rounded-md border border-border bg-surface-2 px-2.5 py-1">
              Page {page}
            </span>
            {debouncedSearch && (
              <span className="rounded-md border border-brand/25 bg-brand/10 px-2.5 py-1 text-brand">
                Search: {debouncedSearch}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={handleRecalculateScores} disabled={isRecalculating} className="bg-surface-2 border border-border px-4 py-2 rounded-lg text-xs font-bold text-text-primary hover:bg-surface-3 transition-colors">
            <Icon icon="solar:refresh-linear" className="inline-block w-4 h-4 mr-1.5 align-[-3px]" />
            {isRecalculating ? 'Updating...' : 'Synchronize popularity'}
          </button>
          <button onClick={openAddDrawer} className="bg-brand text-white font-black px-6 py-2.5 rounded-xl text-xs hover:scale-[1.05] active:scale-[0.95] transition-all flex items-center gap-2 shadow-lg shadow-brand/20">
            <Icon icon="solar:plus-linear" className="text-lg" />
            Add person
          </button>
        </div>
      </div>

      <div className="admin-filter-card">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 relative">
            <Icon icon="solar:magnifer-linear" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search records..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-surface-2 border border-border rounded-md pl-10 pr-9 py-2 text-sm text-text-primary outline-none focus:border-brand transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors text-xs p-1"
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>
          <select value={profileStatus} onChange={(e) => setProfileStatus(e.target.value)} className="lg:col-span-2 bg-surface-2 border border-border rounded-md px-4 py-2 text-sm text-text-primary cursor-pointer">
            <option value="All">All Status</option>
            <option value="Incomplete">Incomplete</option>
            <option value="Complete">Complete</option>
          </select>
          <select value={spotlightFilter} onChange={(e) => setSpotlightFilter(e.target.value)} className="lg:col-span-2 bg-surface-2 border border-border rounded-md px-4 py-2 text-sm text-text-primary cursor-pointer">
            <option value="All">Any Spotlight</option>
            <option value="Spotlight">Spotlight Only</option>
            <option value="Regular">Regular Only</option>
          </select>
          <select value={verifiedFilter} onChange={(e) => setVerifiedFilter(e.target.value)} className="lg:col-span-2 bg-surface-2 border border-border rounded-md px-4 py-2 text-sm text-text-primary cursor-pointer">
            <option value="All">Any Verification</option>
            <option value="Verified">Verified Only</option>
            <option value="Member">Members Only</option>
          </select>
          <select value={debouncedSearch.trim() ? 'Relevance' : sortBy} disabled={Boolean(debouncedSearch.trim())} onChange={(e) => setSortBy(e.target.value)} className="lg:col-span-2 bg-surface-2 border border-border rounded-md px-4 py-2 text-sm text-text-primary cursor-pointer">
            {debouncedSearch.trim() && <option value="Relevance">Relevance</option>}
            <option value="Recently Added">Recently Added</option>
            <option value="Most Popular">Most Popular</option>
            <option value="A-Z">Alphabetical (A-Z)</option>
            <option value="Z-A">Alphabetical (Z-A)</option>
            <option value="Oldest">Oldest First</option>
          </select>
        </div>
      </div>

      {selectedPersonIds.length > 0 && (
        <div className="admin-selection-bar flex items-center justify-between p-4 animate-in slide-in-from-top-2">
          <span className="text-sm font-bold text-brand">{selectedPersonIds.length} profiles selected</span>
          <div className="flex gap-2">
            {selectedPersonIds.length >= 2 && (
              <button onClick={() => setIsMergeModalOpen(true)} className="bg-brand text-white px-4 py-1.5 rounded text-xs font-bold hover:scale-[1.02] transition-all">Merge</button>
            )}
            <button onClick={() => setPersonBatchDeleteIds([...selectedPersonIds])} className="bg-red-500 text-white px-4 py-1.5 rounded text-xs font-bold hover:bg-red-600 transition-colors">Delete</button>
          </div>
        </div>
      )}

      <div className="card-cal admin-table-card p-0 overflow-hidden">
        <div className="overflow-x-auto">
        <table className="admin-data-table w-full text-left">
          <thead>
            <tr className="border-b border-border text-[10px] font-bold text-text-muted bg-surface-2/30 uppercase tracking-wider">
              <th className="px-6 py-5 w-12"><input type="checkbox" onChange={toggleSelectAllFilteredPeople} checked={people.length > 0 && people.every(p => selectedPersonIds.includes(p.id))} className="rounded border-border bg-surface-3 text-brand focus:ring-brand accent-brand" /></th>
              <th className="px-6 py-5">Profile</th>
              <th className="px-6 py-5">Statistics</th>
              <th className="px-6 py-5 text-center">Status</th>
              <th className="px-6 py-5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? Array(5).fill(0).map((_, i) => (
              <tr key={i}>
                <td colSpan="5">
                  <SkeletonRow />
                </td>
              </tr>
            )) : people.length === 0 ? (
              <tr><td colSpan="5" className="px-6 py-10 text-center text-text-muted">No records found.</td></tr>
            ) : people.map(p => (
              <tr key={p.id} className={`group hover:bg-surface-2/50 transition-colors ${selectedPersonIds.includes(p.id) ? 'bg-brand/5' : ''}`}>
                <td className="px-6 py-4"><input type="checkbox" checked={selectedPersonIds.includes(p.id)} onChange={() => togglePersonSelect(p.id)} className="rounded border-border bg-surface-3 text-brand focus:ring-brand accent-brand" /></td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    {p.photo_url ? <img src={p.photo_url} className="w-10 h-10 rounded object-cover shadow-sm grayscale group-hover:grayscale-0 transition-all" /> : <div className="w-10 h-10 rounded bg-surface-2 flex items-center justify-center text-[10px] font-bold text-text-muted">?</div>}
                    <div className="min-w-0 max-w-xl">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSocialLookupTarget({ person: p, fromDrawer: false })}
                          title="Search Instagram / Facebook, find photos & write IMDb bio"
                          className="font-bold text-text-primary hover:text-brand hover:underline text-left leading-tight transition-colors"
                        >
                          {formatPersonName(p.name)}
                        </button>
                        {p.is_spotlight && (
                          <Icon icon="solar:star-bold" className="w-3 h-3 text-brand" />
                        )}
                      </div>
                      <span className="text-[10px] text-text-muted font-mono">{p.id.slice(0, 8)}</span>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex flex-col gap-1 text-xs font-bold">
                    <div className="flex items-center gap-2">
                      <span className="text-brand">🎬</span>
                      <span className="text-text-primary">{p.total_filmography_count || 0}</span>
                      <span className="text-[10px] text-text-muted font-medium">
                        ({p.traditional_credits_count || 0} films + {p.youtube_filmography_count || 0} YT)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-brand">👁</span>
                      <span className="text-text-primary">{formatNumber(p.popularity_score)}</span>
                      <span className="text-[10px] text-text-muted font-medium uppercase tracking-widest">{p.known_for_department}</span>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 text-center">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${p.is_verified ? 'bg-brand/10 text-brand border-brand/20' : 'bg-surface-2 text-text-muted border-border'}`}>
                    {p.is_verified ? 'Verified' : 'Member'}
                  </span>
                </td>
                  <td className="px-6 py-4 text-right">
                    <div className="admin-row-actions flex justify-end gap-2">
                      <button 
                        onClick={() => handleToggleSpotlight(p)} 
                        className={`p-2 rounded-lg transition-all border border-transparent hover:border-border hover:shadow-sm ${p.is_spotlight ? 'bg-brand/10 text-brand' : 'bg-surface-2 text-text-muted hover:text-brand'}`}
                        title={p.is_spotlight ? 'Remove from Spotlight' : 'Add to Spotlight'}
                      >
                        <Icon icon={p.is_spotlight ? "solar:star-bold" : "solar:star-linear"} className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSocialLookupTarget({ person: p, fromDrawer: false })}
                        className="p-2 bg-surface-2 rounded-lg text-text-muted hover:text-brand hover:bg-brand/10 transition-all"
                        title="Search IG / FB, Photos & IMDb Bio"
                      >
                        <Icon icon="mdi:instagram" className="w-4 h-4" />
                      </button>
                      <button onClick={() => openEditDrawer(p)} className="p-2 bg-surface-2 rounded-lg hover:bg-brand hover:text-white transition-all text-sm">✎</button>
                      <button onClick={() => setDeletingPerson(p)} className="p-2 bg-surface-2 text-red-500 rounded-lg hover:bg-red-500 hover:text-white transition-all text-sm">✖</button>
                    </div>
                  </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        {/* Pagination Footer */}
          {(() => {
            const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
            const getPageNumbers = () => {
              const pages = [];
              if (totalPages <= 7) {
                for (let i = 1; i <= totalPages; i++) pages.push(i);
              } else {
                if (page <= 4) {
                  for (let i = 1; i <= 5; i++) pages.push(i);
                  pages.push('...');
                  pages.push(totalPages);
                } else if (page >= totalPages - 3) {
                  pages.push(1);
                  pages.push('...');
                  for (let i = totalPages - 4; i <= totalPages; i++) pages.push(i);
                } else {
                  pages.push(1);
                  pages.push('...');
                  pages.push(page - 1);
                  pages.push(page);
                  pages.push(page + 1);
                  pages.push('...');
                  pages.push(totalPages);
                }
              }
              return pages;
            };
  
            return (
              <div className="flex flex-col lg:flex-row items-center justify-between gap-4 px-6 py-6 border-t border-border bg-surface-2/30">
                <div className="text-xs font-bold text-text-muted uppercase tracking-widest text-center lg:text-left">
                  Showing <span className="text-text-primary">{totalCount === 0 ? 0 : (page - 1) * pageSize + 1}</span> to <span className="text-text-primary">{Math.min(page * pageSize, totalCount)}</span> of <span className="text-text-primary">{totalCount}</span> Items
                </div>
                
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <button
                    onClick={() => setPage(1)}
                    disabled={page === 1 || isLoading}
                    className="px-3 py-2 text-xs font-bold text-text-primary rounded-md hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1"
                  >
                    <Icon icon="solar:double-alt-arrow-left-linear" width="16" />
                    First
                  </button>
                  <button
                    onClick={() => setPage(prev => Math.max(1, prev - 1))}
                    disabled={page === 1 || isLoading}
                    className="px-3 py-2 text-xs font-bold text-text-primary rounded-md hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1"
                  >
                    <Icon icon="solar:alt-arrow-left-linear" width="16" />
                    Prev
                  </button>
  
                  {getPageNumbers().map((p, i) => (
                    p === '...' ? (
                      <span key={`dots-${i}`} className="px-2 text-text-muted">...</span>
                    ) : (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        className={`min-w-[32px] h-8 flex items-center justify-center rounded-md text-xs font-bold transition-all ${
                          page === p 
                            ? 'bg-brand text-white shadow-md' 
                            : 'text-text-primary hover:bg-surface-2'
                        }`}
                      >
                        {p}
                      </button>
                    )
                  ))}
  
                  <button
                    onClick={() => setPage(prev => (prev < totalPages ? prev + 1 : prev))}
                    disabled={page === totalPages || isLoading}
                    className="px-3 py-2 text-xs font-bold text-text-primary rounded-md hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1"
                  >
                    Next
                    <Icon icon="solar:alt-arrow-right-linear" width="16" />
                  </button>
                  <button
                    onClick={() => setPage(totalPages)}
                    disabled={page === totalPages || isLoading}
                    className="px-3 py-2 text-xs font-bold text-text-primary rounded-md hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1"
                  >
                    Last
                    <Icon icon="solar:double-alt-arrow-right-linear" width="16" />
                  </button>
  
                  <div className="flex items-center gap-2 ml-2 pl-2 lg:ml-4 lg:pl-4 border-l border-border">
                    <span className="text-xs font-bold text-text-muted">Go to</span>
                    <input 
                      key={page}
                      type="number" 
                      defaultValue={page}
                      min={1}
                      max={totalPages}
                      onBlur={(e) => {
                        const val = parseInt(e.target.value);
                        if (!isNaN(val) && val >= 1 && val <= totalPages) {
                          setPage(val);
                        } else {
                          e.target.value = page;
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const val = parseInt(e.currentTarget.value);
                          if (!isNaN(val) && val >= 1 && val <= totalPages) {
                            setPage(val);
                          } else {
                            e.currentTarget.value = page;
                          }
                        }
                      }}
                      className="w-16 px-2 py-1 text-xs font-bold bg-surface border border-border rounded-md text-center focus:outline-none focus:border-brand text-text-primary"
                    />
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        <MergeModal
        isOpen={isMergeModalOpen}
        onClose={() => setIsMergeModalOpen(false)}
        items={people.filter(p => selectedPersonIds.includes(p.id))}
        onConfirm={handleMerge}
        type="person"
      />

      <Drawer isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} title={editingPerson ? 'Edit Record' : 'Add New Record'}>
        <div className="h-full flex flex-col">
          {draftRestoredMessage && (
            <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-500">
                <Icon icon="lucide:history" className="w-4 h-4" />
                <span className="text-sm font-medium">{draftRestoredMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearDraft();
                  setDraftRestoredMessage('');
                  setIsDrawerOpen(false);
                  setTimeout(() => {
                    if (editingPerson) openEditDrawer(editingPerson, true);
                    else openAddDrawer(true);
                  }, 100);
                }}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg transition-colors border border-slate-700 hover:border-slate-600"
              >
                Discard Draft
              </button>
            </div>
          )}
        <ErrorBoundary>
        <form onSubmit={handleSave} className="p-6 sm:p-8 space-y-6 flex-1 overflow-y-auto">
          {/* Section Toolbar: Expand All / Collapse All */}
          <div className="sticky -top-6 sm:-top-8 z-20 -mx-6 sm:-mx-8 px-6 sm:px-8 py-3 bg-surface/95 backdrop-blur-md border-b border-border flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2">
              <Icon icon="solar:layers-minimalistic-bold" className="w-4 h-4 text-brand" />
              <span className="text-xs font-bold text-text-primary">Profile Sections</span>
              {editingPerson && personCredits.length > 0 && (
                <span className="text-[11px] font-mono font-bold bg-brand/10 text-brand border border-brand/20 px-2 py-0.5 rounded-full">
                  {personCredits.length} Credits
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAllSections}
                className="px-2.5 py-1 text-[11px] font-bold bg-surface-2 hover:bg-surface-3 text-text-primary border border-border rounded-lg transition-all"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={collapseAllSections}
                className="px-2.5 py-1 text-[11px] font-bold bg-surface-2 hover:bg-surface-3 text-text-muted hover:text-text-primary border border-border rounded-lg transition-all"
              >
                Collapse All
              </button>
            </div>
          </div>

          {/* 1. Personal Details */}
          <FoldableSection
            title="Personal Details"
            icon="👤"
            isOpen={!collapsedSections.personal}
            onToggle={() => toggleSection('personal')}
          >
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-text-primary mb-2">Full Name</label>
                <input 
                  required 
                  value={formData.name} 
                  onChange={e => setFormData({...formData, name: e.target.value})} 
                  onBlur={e => setFormData({...formData, name: toTitleCase(e.target.value)})}
                  className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none transition-colors" 
                  placeholder="e.g. Funke Akindele" 
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-primary mb-2">Aliases</label>
                <p className="mb-2 text-[11px] text-text-muted">Add stage names and channel spellings used in credits. OCR and people search will match these automatically.</p>
                <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-surface-2 p-2">
                  {(formData.aliases || []).map((alias, index) => (
                    <span key={`${alias}-${index}`} className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs font-semibold text-brand">
                      {alias}
                      <button type="button" aria-label={`Remove alias ${alias}`} onClick={() => setFormData(prev => ({ ...prev, aliases: prev.aliases.filter((_, i) => i !== index) }))} className="text-brand/70 hover:text-red-300">×</button>
                    </span>
                  ))}
                  <input
                    aria-label="Add person alias"
                    placeholder="Type an alias and press Enter"
                    className="min-w-[220px] flex-1 bg-transparent px-2 py-1 text-xs text-text-primary outline-none"
                    onKeyDown={e => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const value = e.currentTarget.value.trim();
                      if (value && !(formData.aliases || []).some(alias => alias.toLowerCase() === value.toLowerCase())) setFormData(prev => ({ ...prev, aliases: [...(prev.aliases || []), value] }));
                      e.currentTarget.value = '';
                    }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2">Gender</label>
                  <select 
                    value={formData.gender} 
                    onChange={e => setFormData({...formData, gender: e.target.value})} 
                    className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none appearance-none cursor-pointer"
                  >
                    <option>Female</option>
                    <option>Male</option>
                    <option>Non-binary</option>
                    <option>Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2">Primary Role</label>
                  <SearchableRolePicker
                    value={formData.known_for_department}
                    onChange={(val) => setFormData({ ...formData, known_for_department: val })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2">Nationality</label>
                  <select
                    value={formData.nationality || ''}
                    onChange={e => setFormData({...formData, nationality: e.target.value})}
                    className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none"
                  >
                    <option value="">Select nationality</option>
                    {formData.nationality && !AFRICAN_NATIONALITIES.includes(formData.nationality) && (
                      <option value={formData.nationality}>{formData.nationality}</option>
                    )}
                    {AFRICAN_NATIONALITIES.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2">Date of Birth</label>
                  <input 
                    type="date" 
                    value={formData.date_of_birth || ''} 
                    onChange={e => setFormData({...formData, date_of_birth: e.target.value})} 
                    className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2 flex items-center justify-between">
                    <span>Date of Death</span>
                    <span className="text-[10px] text-text-muted font-normal">Optional (if deceased)</span>
                  </label>
                  <input 
                    type="date" 
                    value={formData.date_of_death || ''} 
                    onChange={e => setFormData({...formData, date_of_death: e.target.value, is_deceased: Boolean(e.target.value)})} 
                    className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-text-primary">Profile Image</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!String(formData.name || '').trim()) {
                        toast.error('Enter actor name first');
                        return;
                      }
                      setSocialLookupTarget({ person: editingPerson || { name: formData.name }, fromDrawer: true });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-black transition-colors"
                  >
                    <Icon icon="mdi:instagram" className="w-3.5 h-3.5" />
                    Search IG / FB & Photos
                  </button>
                </div>
                <ImageField
                  label=""
                  value={formData.photo_url}
                  onChange={url => setFormData({ ...formData, photo_url: url })}
                  bucket="people"
                  aspect="square"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="block text-xs font-bold text-text-primary">Biography</label>
                  <button
                    type="button"
                    onClick={handleGenerateImdbBio}
                    disabled={isGeneratingBio}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-black transition-colors disabled:opacity-50"
                  >
                    <Icon icon="solar:magic-stick-3-linear" className={`w-3.5 h-3.5 ${isGeneratingBio ? 'animate-spin' : ''}`} />
                    {isGeneratingBio ? 'Writing Bio...' : 'Write IMDb Bio (Gemini)'}
                  </button>
                </div>
                <textarea 
                  value={formData.biography} 
                  onChange={e => setFormData({...formData, biography: e.target.value})} 
                  className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none h-32 resize-none leading-relaxed custom-scrollbar" 
                  placeholder="Professional biography..." 
                />
              </div>
            </div>
          </FoldableSection>

          {/* 2. YouTube Data */}
          <FoldableSection
            title="YouTube Data"
            icon="📺"
            badge={formData.youtube_stats?.subscribers ? `${Number(formData.youtube_stats.subscribers).toLocaleString()} subs` : null}
            isOpen={!collapsedSections.youtube}
            onToggle={() => toggleSection('youtube')}
            actions={
              <button
                type="button"
                onClick={handleFetchYoutube}
                className="text-[10px] font-bold text-brand bg-brand/10 border border-brand/20 px-3 py-1 rounded-xl hover:bg-brand/20 transition-all flex items-center gap-1.5"
              >
                Refresh Stats
              </button>
            }
          >
            <div className="p-4 bg-surface-2 border border-border rounded-xl space-y-4">
              <div>
                <label className="block text-xs font-bold text-text-muted mb-1.5">Channel URL or ID</label>
                <input 
                  value={youtubeChannelInput} 
                  onChange={e => setYoutubeChannelInput(e.target.value)} 
                  className="w-full bg-surface border border-border p-3 rounded-lg text-xs focus:border-brand outline-none" 
                  placeholder="https://youtube.com/@handle" 
                />
              </div>
              {formData.youtube_stats && (
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div className="bg-surface p-3 rounded-lg border border-border/50 text-center">
                    <div className="text-xs font-bold text-text-primary">{(Number(formData.youtube_stats.subscribers) || 0).toLocaleString()}</div>
                    <div className="text-[9px] font-bold text-text-muted">Subscribers</div>
                  </div>
                  <div className="bg-surface p-3 rounded-lg border border-border/50 text-center">
                    <div className="text-xs font-bold text-text-primary">{(Number(formData.youtube_stats.videos) || 0).toLocaleString()}</div>
                    <div className="text-[9px] font-bold text-text-muted">Videos</div>
                  </div>
                </div>
              )}
            </div>
          </FoldableSection>

          {/* 3. Film Credits (Foldable with Fast Search and Pagination for 250+ credits) */}
          {editingPerson && (
            <FoldableSection
              title="Film Credits"
              icon="🎞️"
              badge={personCredits.length > 0 ? `${personCredits.length}` : null}
              isOpen={!collapsedSections.credits}
              onToggle={() => toggleSection('credits')}
              actions={
                <button
                  type="button"
                  onClick={() => setShowAddCredit(true)}
                  className="flex items-center gap-1.5 text-xs font-bold text-brand bg-brand/10 hover:bg-brand hover:text-white border border-brand/20 px-3 py-1 rounded-xl transition-all"
                >
                  <Icon icon="solar:add-circle-linear" width="16" />
                  <span>Add credit</span>
                </button>
              }
            >
              <div className="space-y-4">
                {/* Search & Fast Filtering when person has credits */}
                {personCredits.length > 6 && (
                  <div className="flex items-center gap-2 bg-surface-2 border border-border rounded-xl px-3 py-2">
                    <Icon icon="solar:magnifer-linear" className="w-4 h-4 text-text-muted shrink-0" />
                    <input
                      type="text"
                      placeholder={`Search ${personCredits.length} credits by title, role, year...`}
                      value={creditFilterQuery}
                      onChange={(e) => {
                        setCreditFilterQuery(e.target.value);
                        setCreditDisplayLimit(30);
                      }}
                      className="w-full bg-transparent text-xs text-text-primary placeholder:text-text-muted outline-none"
                    />
                    {creditFilterQuery && (
                      <button
                        type="button"
                        onClick={() => setCreditFilterQuery('')}
                        className="text-text-muted hover:text-text-primary text-xs"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {personCredits.length === 0 ? (
                  <p className="text-xs text-text-muted italic py-3 text-center">
                    No credits yet. Click &quot;Add credit&quot; to attach this person to a film.
                  </p>
                ) : filteredCredits.length === 0 ? (
                  <p className="text-xs text-text-muted italic py-3 text-center">
                    No credits matching &quot;{creditFilterQuery}&quot;.
                  </p>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      {visibleCredits.map(credit => {
                        const roleValue = normalizeRole(credit.role);
                        const knownRole = ALL_ROLES.some((r) => r.value === roleValue);
                        const busy = updatingCreditId === credit.id;

                        return (
                          <div key={credit.id} className="flex items-start gap-3 p-3 bg-surface-2 border border-border rounded-xl group hover:border-brand/30 transition-all">
                            <div className="w-10 h-14 bg-surface rounded border border-border overflow-hidden flex-shrink-0">
                              {credit.films?.poster_url ? (
                                <img src={credit.films.poster_url} className="w-full h-full object-cover" alt="" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[8px] bg-surface-3 text-text-muted">NO POSTER</div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-text-primary truncate">{credit.films?.title}</div>
                                  {credit.films?.year && (
                                    <div className="text-[10px] text-text-muted mt-0.5 font-medium">{credit.films.year}</div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDeletingCredit(credit)}
                                  disabled={busy}
                                  className="p-1.5 text-text-muted hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all flex-shrink-0"
                                  title="Remove credit"
                                >
                                  <Icon icon="solar:trash-bin-trash-linear" width="16" />
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={roleValue}
                                  onChange={(e) => updateCreditField(credit, { role: e.target.value })}
                                  disabled={busy}
                                  className="bg-surface border border-border rounded-lg px-2 py-1.5 text-[10px] text-text-primary font-bold focus:border-brand outline-none disabled:opacity-50"
                                >
                                  {!knownRole && roleValue && (
                                    <option value={roleValue}>{formatRole(roleValue)}</option>
                                  )}
                                  {ALL_ROLES.map((r) => (
                                    <option key={r.value} value={r.value}>{r.label}</option>
                                  ))}
                                </select>
                                {roleValue === CAST_ROLE && (
                                  <input
                                    type="text"
                                    placeholder="Character name"
                                    defaultValue={credit.character_name || ''}
                                    key={`${credit.id}-${credit.character_name || ''}`}
                                    onBlur={(e) => {
                                      const next = e.target.value.trim();
                                      const prev = (credit.character_name || '').trim();
                                      if (next === prev) return;
                                      updateCreditField(credit, {
                                        character_name: next ? toTitleCase(next) : null,
                                      });
                                    }}
                                    disabled={busy}
                                    className="flex-1 min-w-[8rem] bg-surface border border-border rounded-lg px-2 py-1.5 text-[10px] text-text-primary font-medium focus:border-brand outline-none disabled:opacity-50"
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {filteredCredits.length > creditDisplayLimit && (
                      <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                        <span className="text-text-muted text-[11px]">
                          Showing {visibleCredits.length} of {filteredCredits.length} credits
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCreditDisplayLimit(prev => prev + 50)}
                            className="px-3 py-1 rounded-lg bg-surface border border-border text-[11px] font-semibold hover:border-brand transition"
                          >
                            Show 50 more
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditDisplayLimit(filteredCredits.length)}
                            className="px-3 py-1 rounded-lg bg-brand/10 text-brand border border-brand/20 text-[11px] font-semibold hover:bg-brand/20 transition"
                          >
                            Show all ({filteredCredits.length})
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </FoldableSection>
          )}

          {/* 4. YouTube Filmography */}
          {editingPerson && youtubeFilmography.length > 0 && (
            <FoldableSection
              title="YouTube Filmography"
              icon="🎬"
              badge={`${youtubeFilmography.length} videos`}
              isOpen={!collapsedSections.youtubeFilmography}
              onToggle={() => toggleSection('youtubeFilmography')}
            >
              <div className="grid grid-cols-1 gap-3">
                {youtubeFilmography.map(video => (
                  <div key={video.video_id} className="flex items-center gap-4 p-3 bg-surface-2 border border-border rounded-xl group hover:border-brand/30 transition-all">
                    <div className="w-20 aspect-video bg-surface rounded-lg border border-border overflow-hidden flex-shrink-0">
                      {video.thumbnail_url ? (
                        <img src={video.thumbnail_url} className="w-full h-full object-cover" alt="" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[8px] bg-surface-3 text-text-muted">NO THUMB</div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-text-primary truncate">{video.title}</div>
                      <div className="text-[10px] text-text-muted mt-0.5 font-medium">
                        {Math.floor(video.duration_seconds / 60)}m {video.duration_seconds % 60}s • {new Date(video.published_at).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </FoldableSection>
          )}

          {/* 5. Social Profiles */}
          <FoldableSection
            title="Social Profiles"
            icon="🔗"
            isOpen={!collapsedSections.social}
            onToggle={() => toggleSection('social')}
            actions={
              <button
                type="button"
                onClick={() => {
                  if (!String(formData.name || '').trim()) {
                    toast.error('Enter actor name first');
                    return;
                  }
                  setSocialLookupTarget({ person: editingPerson || { name: formData.name }, fromDrawer: true });
                }}
                className="text-[10px] font-bold text-brand bg-brand/10 border border-brand/20 px-3 py-1 rounded-xl hover:bg-brand/20 transition-all"
              >
                Find IG / FB
              </button>
            }
          >
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-text-primary mb-2">Instagram URL</label>
                <input 
                  value={formData.instagram_url || ''} 
                  onChange={e => setFormData({...formData, instagram_url: e.target.value})} 
                  placeholder="https://instagram.com/username"
                  className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-primary mb-2">Facebook URL</label>
                <input 
                  value={formData.facebook_url || ''} 
                  onChange={e => setFormData({...formData, facebook_url: e.target.value})} 
                  placeholder="https://facebook.com/username"
                  className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-primary mb-2">X (Twitter) URL</label>
                <input 
                  value={formData.twitter_url || ''} 
                  onChange={e => setFormData({...formData, twitter_url: e.target.value})} 
                  placeholder="https://x.com/username"
                  className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                />
              </div>

              <div className="pt-3 border-t border-border/60 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-1">
                    Featured Instagram Highlights (Max 3 Posts)
                  </label>
                  <p className="text-[10px] text-text-muted">
                    Paste public Instagram photo or Reel URLs to curate 3 clean highlight cards on their profile.
                  </p>
                </div>
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-text-muted w-14 shrink-0">Post {idx + 1}</span>
                    <input
                      type="url"
                      value={(formData.instagram_highlights || [])[idx] || ''}
                      onChange={(e) => {
                        const next = [...(formData.instagram_highlights || ['', '', ''])];
                        next[idx] = e.target.value;
                        setFormData({ ...formData, instagram_highlights: next });
                      }}
                      placeholder="https://www.instagram.com/p/..."
                      className="flex-1 bg-surface-2 border border-border p-2.5 rounded-lg text-xs focus:border-brand outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          </FoldableSection>

          {/* 6. Actor Media & Gallery */}
          {editingPerson && (
            <FoldableSection
              title="Media & Gallery"
              icon="📸"
              isOpen={!collapsedSections.media}
              onToggle={() => toggleSection('media')}
            >
              <PersonMediaEditor
                personId={editingPerson.id}
                personName={formData.name}
              />
            </FoldableSection>
          )}

          {/* 7. Talent Agency & Management Representation */}
          {editingPerson && (
            <FoldableSection
              title="Talent Agency & Management"
              icon="💼"
              isOpen={!collapsedSections.representation}
              onToggle={() => toggleSection('representation')}
            >
              <PersonRepresentationEditor
                personId={editingPerson.id}
                personName={formData.name}
              />
            </FoldableSection>
          )}

          {/* 8. Industry Casting & Department Specs */}
          {editingPerson && (
            <FoldableSection
              title="Casting, Industry Specs & Department Skills"
              icon="🎭"
              isOpen={!collapsedSections.castingSpecs}
              onToggle={() => toggleSection('castingSpecs')}
            >
              <PersonCastingSpecsEditor
                personId={editingPerson.id}
                personName={formData.name}
                knownDepartment={formData.known_for_department}
              />
            </FoldableSection>
          )}

          {/* 9. Awards & Honors */}
          <FoldableSection
            title="Awards & Nominations"
            icon="🏆"
            badge={formData.awards?.length ? `${formData.awards.length}` : null}
            isOpen={!collapsedSections.awards}
            onToggle={() => toggleSection('awards')}
          >
            <AwardsEditor
              variant="person"
              value={formData.awards}
              onChange={(awards) => setFormData({ ...formData, awards })}
            />
          </FoldableSection>

          {/* 9. Settings & Visibility */}
          <FoldableSection
            title="Settings & Visibility"
            icon="⚙️"
            isOpen={!collapsedSections.settings}
            onToggle={() => toggleSection('settings')}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2">TMDB ID</label>
                  <input 
                    value={formData.tmdb_id || ''} 
                    onChange={e => setFormData({...formData, tmdb_id: e.target.value})} 
                    className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-primary mb-2">Popularity Score</label>
                  <input 
                    type="number" 
                    value={formData.popularity_score} 
                    onChange={e => setFormData({...formData, popularity_score: e.target.value})} 
                    className="w-full bg-surface-2 border border-border p-3 rounded-lg text-sm focus:border-brand outline-none" 
                  />
                </div>
              </div>
              
              <div className="flex items-center justify-between p-4 bg-surface-2 border border-border rounded-xl hover:border-brand/20 transition-all">
                <div>
                  <h4 className="text-sm font-bold text-text-primary">Verified Profile</h4>
                  <p className="text-[10px] text-text-muted font-bold">Display verification badge.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, is_verified: !formData.is_verified })}
                  className={`relative w-10 h-5 rounded-full transition-colors duration-200 ${
                    formData.is_verified ? 'bg-brand shadow-lg shadow-brand/20' : 'bg-border'
                  }`}
                >
                  <div className={`absolute top-1 left-1 w-3 h-3 rounded-full bg-white transition-transform duration-200 ${
                    formData.is_verified ? 'translate-x-5' : 'translate-x-0'
                  }`} />
                </button>
              </div>

              <div className="flex items-center justify-between p-4 bg-surface-2 border border-border rounded-xl hover:border-brand/20 transition-all">
                <div>
                  <h4 className="text-sm font-bold text-text-primary">Spotlight</h4>
                  <p className="text-[10px] text-text-muted font-bold">Feature on landing page.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, is_spotlight: !formData.is_spotlight })}
                  className={`relative w-10 h-5 rounded-full transition-colors duration-200 ${
                    formData.is_spotlight ? 'bg-brand shadow-lg shadow-brand/20' : 'bg-border'
                  }`}
                >
                  <div className={`absolute top-1 left-1 w-3 h-3 rounded-full bg-white transition-transform duration-200 ${
                    formData.is_spotlight ? 'translate-x-5' : 'translate-x-0'
                  }`} />
                </button>
              </div>
            </div>
          </FoldableSection>

          <div className="sticky bottom-0 bg-surface pt-4 pb-2 border-t border-border z-10">
            <button 
              type="submit" 
              disabled={isSaving} 
              className="w-full bg-brand text-white p-4 rounded-xl font-bold hover:scale-[1.01] active:scale-[0.99] transition-all shadow-xl shadow-brand/20 disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : editingPerson ? 'Update' : 'Add Profile'}
            </button>
          </div>
        </form>
        </ErrorBoundary>
        </div>
      </Drawer>
      {showAddCredit && editingPerson && (
        <AddCreditModal
          person={editingPerson}
          existingCredits={personCredits}
          onClose={() => setShowAddCredit(false)}
          onSaved={() => refetchCredits(editingPerson.id)}
        />
      )}
      {deletingCredit && (
        <ConfirmModal
          onCancel={() => !isDeletingCredit && setDeletingCredit(null)}
          onConfirm={handleDeleteCredit}
          title="Remove Credit"
          message={`Remove ${formatRole(deletingCredit.role)} credit for “${deletingCredit.films?.title || 'this film'}”?`}
          confirmLabel="Remove Credit"
          isProcessing={isDeletingCredit}
        />
      )}
      {deletingPerson && (
        <ConfirmModal
          onCancel={() => !isDeleting && setDeletingPerson(null)}
          onConfirm={handleDelete}
          title="Delete Person"
          message={`Are you sure you want to delete "${formatPersonName(deletingPerson.name)}"? This will permanently remove them from the database.`}
          confirmLabel="Delete Person"
          isProcessing={isDeleting}
        />
      )}
      {personBatchDeleteIds && (
        <ConfirmModal
          onCancel={() => !isBatchDeletingPeople && setPersonBatchDeleteIds(null)}
          onConfirm={handleBatchDelete}
          title="Delete Multiple Profiles"
          message={`Are you sure you want to permanently delete ${personBatchDeleteIds.length} profiles? This action cannot be undone.`}
          confirmLabel="Delete All Selected"
          isProcessing={isBatchDeletingPeople}
        />
      )}
      <PersonSocialLookupModal
        isOpen={Boolean(socialLookupTarget)}
        person={socialLookupTarget?.person || null}
        draftValues={socialLookupTarget?.fromDrawer ? formData : null}
        saveDirectlyToDb={!socialLookupTarget?.fromDrawer}
        onApplied={(patch) => {
          if (socialLookupTarget?.fromDrawer || (editingPerson?.id && editingPerson.id === socialLookupTarget?.person?.id)) {
            setFormData((prev) => ({
              ...prev,
              ...patch,
              biography: patch.biography ?? patch.bio ?? prev.biography,
            }));
          }
          if (!socialLookupTarget?.fromDrawer && socialLookupTarget?.person?.id) {
            const targetId = socialLookupTarget.person.id;
            setPeople((prev) =>
              prev.map((row) =>
                row.id === targetId
                  ? {
                      ...row,
                      ...(patch.photo_url !== undefined ? { photo_url: patch.photo_url } : {}),
                      ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
                      ...(patch.instagram_url !== undefined ? { instagram_url: patch.instagram_url } : {}),
                      ...(patch.facebook_url !== undefined ? { facebook_url: patch.facebook_url } : {}),
                      ...(patch.twitter_url !== undefined ? { twitter_url: patch.twitter_url } : {}),
                    }
                  : row,
              ),
            );
          }
        }}
        onClose={() => setSocialLookupTarget(null)}
      />
    </div>
  );
}

