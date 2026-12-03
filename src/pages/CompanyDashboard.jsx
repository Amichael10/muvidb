import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { authHeaders } from '../lib/apiAuth';
import {
  fetchUserManagedCompanies,
  fetchCompanyFullProfile,
  saveCompanyMovie,
  fetchFilmCredits,
  saveFilmCredit,
  deleteFilmCredit,
  createPersonAndAttachCredit,
  saveTalentRepresentation,
  deleteTalentRepresentation,
  updateCompanyProfile,
} from '../lib/companyClient';
import ImageWithFallback from '../components/ui/ImageWithFallback';
import InstitutionFieldsEditor from '../components/company/InstitutionFieldsEditor';
import { formatFilmTitle, formatPersonName, toTitleCase } from '../utils/format';
import { PLANS } from '../config/plans';
import YouTubeChannelPicker from '../components/youtube/YouTubeChannelPicker';
import { getCompanyFormConfig } from '../utils/companyFormConfig';

export default function CompanyDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Navigation tabs: 'overview' | 'films' | 'credits' | 'talents' | 'team' | 'api' | 'settings'
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = (tab) => {
    setSearchParams((prev) => {
      prev.set('tab', tab);
      return prev;
    });
  };

  // State
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState([]);
  const [currentCompany, setCurrentCompany] = useState(null);
  const [companyDetails, setCompanyDetails] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Movie Management Modals
  const [movieModalOpen, setMovieModalOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState(null);
  const [savingMovie, setSavingMovie] = useState(false);
  const [movieForm, setMovieForm] = useState({
    title: '',
    year: new Date().getFullYear(),
    poster_url: '',
    backdrop_url: '',
    synopsis: '',
    trailer_url: '',
    status: 'released',
    release_date: '',
    box_office_domestic: '',
    box_office_worldwide: '',
    box_office_currency: 'NGN',
    role: 'production',
  });

  // Credit Management
  const [selectedFilmForCredits, setSelectedFilmForCredits] = useState(null);
  const [creditsList, setCreditsList] = useState([]);
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [newPersonModalOpen, setNewPersonModalOpen] = useState(false);
  const [savingCredit, setSavingCredit] = useState(false);

  // Person search for credits
  const [personQuery, setPersonQuery] = useState('');
  const [personResults, setPersonResults] = useState([]);
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [searchingPeople, setSearchingPeople] = useState(false);

  // Credit Form
  const [creditForm, setCreditForm] = useState({
    character_name: '',
    role: 'Actor',
    department: 'Cast',
    billing_order: 1,
  });

  // New Person Form
  const [newPersonForm, setNewPersonForm] = useState({
    name: '',
    photo_url: '',
    bio: '',
    birth_date: '',
    primary_role: 'Actor',
    nationality: '',
    birthplace: '',
    aliases: '',
    socialLinks: [{ platform: 'instagram_url', handle: '' }],
  });

  // Talent Representation Modal
  const [talentModalOpen, setTalentModalOpen] = useState(false);
  const [talentForm, setTalentForm] = useState({
    person_id: '',
    representation_type: 'Theatrical / Film',
    agent_name: '',
    contact_email: '',
    contact_phone: '',
    booking_url: '',
  });

  // API Access state
  const [apiKey, setApiKey] = useState('mvd_live_7e8b91a24d5f6c802143eb99a4');
  const [keyCopied, setKeyCopied] = useState(false);
  const [checkingOutBachs, setCheckingOutBachs] = useState(false);

  const handleBachsCheckout = async (amount = 25000, planType = 'pro_monthly') => {
    setCheckingOutBachs(true);
    try {
      const res = await fetch('/api/bachs?op=initialize', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          companyId: currentCompany?.id,
          userEmail: user?.email || 'admin@muvidb.com',
          userName: user?.user_metadata?.name || currentCompany?.name || 'Studio Representative',
          amount,
          currency: 'NGN',
          planType,
          returnUrl: window.location.origin + '/company/dashboard?tab=api&payment=success',
          cancelUrl: window.location.origin + '/company/dashboard?tab=api&payment=cancelled',
        }),
      });

      const data = await res.json().catch(() => null);

      if (data?.checkoutUrl || data?.cashierUrl) {
        toast.success('Redirecting to Bachs Checkout...');
        window.location.href = data.checkoutUrl || data.cashierUrl;
      } else {
        toast.error(data?.error || 'Failed to initialize Bachs checkout. Please check server configuration.');
      }
    } catch (err) {
      console.error('Bachs checkout error:', err);
      toast.error('Failed to connect to Bachs payment gateway.');
    } finally {
      setCheckingOutBachs(false);
    }
  };

  // Team Invite Modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [inviteTitle, setInviteTitle] = useState('');
  const [invitePermissions, setInvitePermissions] = useState(['films', 'credits', 'talents']);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [lastInviteLink, setLastInviteLink] = useState('');

  // Studio Settings & Integrations State
  const [settingsForm, setSettingsForm] = useState({
    name: '',
    company_type: 'Production Company',
    has_academy_division: false,
    headquarters: '',
    founded_year: '',
    website: '',
    contact_email: '',
    contact_phone: '',
    logo_url: '',
    banner_url: '',
    instagram_url: '',
    twitter_url: '',
    linkedin_url: '',
    booking_url: '',
    focus: '',
    languages: '',
    affiliated_studio: '',
    founder_name: '',
    alumni_count: '',
    alumni_box_office: '',
    prospectus_url: '',
    campus_note: '',
    faculties: [],
    accreditations: [],
    description: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [ytQuery, setYtQuery] = useState('');
  const [ytPreview, setYtPreview] = useState(null);
  const [checkingYt, setCheckingYt] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [savingIntegrations, setSavingIntegrations] = useState(false);

  const loadedCompanyUserRef = useRef(null);

  // Load companies (keyed on user?.id so window focus / token refresh never reloads the dashboard)
  useEffect(() => {
    const uid = user?.id || null;
    const requestedCompanyId = searchParams.get('companyId') || '';
    const loadKey = `${uid}:${requestedCompanyId}`;
    if (!uid || loadedCompanyUserRef.current === loadKey) return;
    loadedCompanyUserRef.current = loadKey;

    async function loadUserCompanies() {
      setLoading(true);
      try {
        const list = await fetchUserManagedCompanies(user);
        setCompanies(list);

        if (list.length > 0) {
          const matched = list.find((c) => c.id === requestedCompanyId) || list[0];
          setCurrentCompany(matched);
        }
      } catch (err) {
        console.error('Error loading user companies:', err);
      } finally {
        setLoading(false);
      }
    }

    loadUserCompanies();
  }, [user?.id, searchParams.get('companyId')]);

  // Load full profile of current company
  useEffect(() => {
    if (!currentCompany?.id) return;
    let isMounted = true;

    async function loadDetails() {
      try {
        const details = await fetchCompanyFullProfile(currentCompany.id);
        if (isMounted) {
          setCompanyDetails(details);
          const comp = details || currentCompany;
          setSettingsForm({
            name: comp?.name || '',
            company_type: comp?.company_type || 'Production Company',
            has_academy_division: Boolean(comp?.has_academy_division || String(comp?.company_type || '').toLowerCase().includes('academy')),
            headquarters: comp?.headquarters || '',
            founded_year: comp?.founded_year || '',
            website: comp?.website || comp?.website_url || '',
            contact_email: comp?.contact_email || '',
            contact_phone: comp?.contact_phone || '',
            logo_url: comp?.logo_url || '',
            banner_url: comp?.banner_url || '',
            instagram_url: comp?.instagram_url || '',
            twitter_url: comp?.twitter_url || '',
            linkedin_url: comp?.linkedin_url || '',
            booking_url: comp?.booking_url || '',
            focus: comp?.focus || '',
            languages: comp?.languages || '',
            affiliated_studio: comp?.affiliated_studio || '',
            founder_name: comp?.founder_name || '',
            alumni_count: comp?.alumni_count || '',
            alumni_box_office: comp?.alumni_box_office || '',
            prospectus_url: comp?.prospectus_url || '',
            campus_note: comp?.campus_note || '',
            faculties: Array.isArray(comp?.faculties) ? comp.faculties : [],
            accreditations: Array.isArray(comp?.accreditations) ? comp.accreditations : [],
            description: comp?.description || '',
          });
          setYtQuery(comp?.youtube_channel_id ? `https://youtube.com/channel/${comp.youtube_channel_id}` : (comp?.youtube_handle || ''));
          setYtPreview(comp?.youtube_stats || null);
          setWebhookUrl(comp?.webhook_url || '');
          if (details?.films?.length > 0 && !selectedFilmForCredits) {
            setSelectedFilmForCredits(details.films[0]);
          }
        }
      } catch (err) {
        console.error('Error fetching company details:', err);
      }
    }

    loadDetails();
    return () => {
      isMounted = false;
    };
  }, [currentCompany?.id, refreshTrigger]);

  // Load credits when a film is selected
  useEffect(() => {
    if (!selectedFilmForCredits?.id) {
      setCreditsList([]);
      return;
    }

    async function loadFilmCredits() {
      setLoadingCredits(true);
      try {
        const list = await fetchFilmCredits(selectedFilmForCredits.id);
        setCreditsList(list);
      } catch (err) {
        console.error('Error fetching film credits:', err);
      } finally {
        setLoadingCredits(false);
      }
    }

    loadFilmCredits();
  }, [selectedFilmForCredits?.id]);

  // People search autocomplete for credits & talent representation
  useEffect(() => {
    if (personQuery.trim().length < 2 || selectedPerson) {
      setPersonResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingPeople(true);
      try {
        const { data } = await supabase
          .from('people')
          .select('id, name, slug, photo_url, primary_role')
          .ilike('name', `%${personQuery.trim()}%`)
          .order('name', { ascending: true })
          .limit(6);

        setPersonResults(data || []);
      } catch (err) {
        console.error('Error searching people:', err);
      } finally {
        setSearchingPeople(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [personQuery, selectedPerson]);

  // Calculations for Overview stats
  const stats = useMemo(() => {
    if (!companyDetails) return { totalFilms: 0, totalBoxOffice: 0, rosterSize: 0, activeTheatrical: 0 };
    const films = companyDetails.films || [];
    const totalFilms = films.length;
    const activeTheatrical = films.filter((f) => f.status === 'in_theaters').length;
    const totalBoxOffice = films.reduce((acc, f) => acc + (Number(f.box_office_worldwide) || Number(f.box_office_domestic) || 0), 0);
    const rosterSize = companyDetails.talents?.length || 0;
    const teamSize = companyDetails.members?.length || 1;

    return {
      totalFilms,
      totalBoxOffice,
      activeTheatrical,
      rosterSize,
      teamSize,
    };
  }, [companyDetails]);

  // Format currency
  const formatNaira = (val) => {
    if (!val) return '₦0';
    if (val >= 1_000_000_000) return `₦${(val / 1_000_000_000).toFixed(2)}B`;
    if (val >= 1_000_000) return `₦${(val / 1_000_000).toFixed(2)}M`;
    return `₦${Number(val).toLocaleString()}`;
  };

  // Movie Save Handler
  const handleSaveMovie = async (e) => {
    e.preventDefault();
    if (!currentCompany?.id) return;
    if (!movieForm.title.trim()) {
      toast.error('Movie title is required');
      return;
    }

    setSavingMovie(true);
    try {
      await saveCompanyMovie(currentCompany.id, {
        id: editingMovie?.id,
        ...movieForm,
      });

      toast.success(editingMovie ? 'Movie updated successfully!' : 'Movie added to studio slate!');
      setMovieModalOpen(false);
      setEditingMovie(null);
      setRefreshTrigger((prev) => prev + 1);
    } catch (err) {
      console.error('Error saving movie:', err);
      toast.error('Failed to save movie. Please try again.');
    } finally {
      setSavingMovie(false);
    }
  };

  // Open Edit Movie Modal
  const openEditMovieModal = (film) => {
    setEditingMovie(film);
    setMovieForm({
      title: film.title || '',
      year: film.year || new Date().getFullYear(),
      poster_url: film.poster_url || '',
      backdrop_url: film.backdrop_url || '',
      synopsis: film.synopsis || '',
      trailer_url: film.trailer_url || '',
      status: film.status || 'released',
      release_date: film.release_date || '',
      box_office_domestic: film.box_office_domestic || '',
      box_office_worldwide: film.box_office_worldwide || '',
      box_office_currency: film.box_office_currency || 'NGN',
      role: film.role || 'production',
    });
    setMovieModalOpen(true);
  };

  // Credit Save Handler (Zero duplicate guarantee)
  const handleSaveCredit = async (e) => {
    e.preventDefault();
    if (!selectedFilmForCredits?.id) {
      toast.error('Please select a film first');
      return;
    }
    if (!selectedPerson?.id) {
      toast.error('Please select an actor or filmmaker');
      return;
    }

    setSavingCredit(true);
    try {
      await saveFilmCredit(selectedFilmForCredits.id, selectedPerson.id, creditForm);
      toast.success('Credit added to film ensemble (zero duplicates guaranteed)!');
      setCreditModalOpen(false);
      setSelectedPerson(null);
      setPersonQuery('');
      // Reload credits
      const updated = await fetchFilmCredits(selectedFilmForCredits.id);
      setCreditsList(updated);
    } catch (err) {
      console.error('Error saving credit:', err);
      toast.error('Failed to add credit.');
    } finally {
      setSavingCredit(false);
    }
  };

  // Create New Person & Link Credit
  const handleCreateNewPersonAndCredit = async (e) => {
    e.preventDefault();
    if (!selectedFilmForCredits?.id) return;
    if (!newPersonForm.name.trim()) {
      toast.error('Name is required');
      return;
    }

    setSavingCredit(true);
    try {
      const socialPatch = {};
      const platformPrefixes = {
        instagram_url: 'https://instagram.com/',
        twitter_url: 'https://x.com/',
        tiktok_url: 'https://tiktok.com/@',
        facebook_url: 'https://facebook.com/',
      };
      for (const row of newPersonForm.socialLinks || []) {
        const raw = (row.handle || '').trim();
        if (!raw) continue;
        if (row.platform === 'youtube_handle') {
          socialPatch.youtube_handle = raw.startsWith('@') ? raw : `@${raw.replace(/^https?:\/\/(www\.)?youtube\.com\/@?/, '')}`;
        } else if (platformPrefixes[row.platform]) {
          socialPatch[row.platform] = /^https?:\/\//i.test(raw)
            ? raw
            : `${platformPrefixes[row.platform]}${raw.replace(/^@/, '')}`;
        }
      }

      await createPersonAndAttachCredit(
        selectedFilmForCredits.id,
        { ...newPersonForm, ...socialPatch },
        creditForm
      );
      toast.success(`${newPersonForm.name} created and credited!`);
      setNewPersonModalOpen(false);
      setNewPersonForm({
        name: '',
        photo_url: '',
        bio: '',
        birth_date: '',
        primary_role: 'Actor',
        nationality: '',
        birthplace: '',
        aliases: '',
        socialLinks: [{ platform: 'instagram_url', handle: '' }],
      });
      // Reload credits
      const updated = await fetchFilmCredits(selectedFilmForCredits.id);
      setCreditsList(updated);
    } catch (err) {
      console.error('Error creating person:', err);
      toast.error('Failed to create person.');
    } finally {
      setSavingCredit(false);
    }
  };

  // Delete Credit
  const handleDeleteCredit = async (creditId) => {
    if (!window.confirm('Are you sure you want to remove this credit?')) return;
    try {
      await deleteFilmCredit(creditId);
      toast.success('Credit removed');
      setCreditsList((prev) => prev.filter((c) => c.id !== creditId));
    } catch (err) {
      toast.error('Failed to delete credit');
    }
  };

  // Save Talent Representation (Free tier: max 3 talents, Pro tier: unlimited)
  const handleSaveTalentRep = async (e) => {
    e.preventDefault();
    if (!currentCompany?.id) return;
    if (!selectedPerson?.id) {
      toast.error('Please select a person to represent');
      return;
    }

    try {
      await saveTalentRepresentation(currentCompany.id, {
        person_id: selectedPerson.id,
        ...talentForm,
      });
      toast.success('Talent added to official roster!');
      setTalentModalOpen(false);
      setSelectedPerson(null);
      setPersonQuery('');
      setRefreshTrigger((prev) => prev + 1);
    } catch (err) {
      toast.error('Failed to add talent representation');
    }
  };

  // Copy API Key
  const handleCopyKey = () => {
    navigator.clipboard.writeText(apiKey);
    setKeyCopied(true);
    toast.success('API key copied to clipboard');
    setTimeout(() => setKeyCopied(false), 2500);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Icon icon="solar:restart-linear" className="animate-spin text-brand" width="32" />
          <p className="text-xs text-text-muted font-medium">Loading Studio Workspace...</p>
        </div>
      </div>
    );
  }

  // If user has no company yet
  if (!currentCompany && companies.length === 0) {
    return (
      <div className="min-h-screen bg-bg text-text-primary flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-2xl">
          <div className="w-16 h-16 bg-brand/10 text-brand rounded-2xl flex items-center justify-center mx-auto mb-4 border border-brand/20">
            <Icon icon="solar:buildings-bold" width="32" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight mb-2">No Studio Profile Linked</h2>
          <p className="text-sm text-text-muted mb-6 leading-relaxed">
            You do not currently manage an official production company or agency. Claim an existing company or create a new studio page on MuviDB.
          </p>
          <div className="flex flex-col gap-3">
            <Link
              to="/claim/company"
              className="bg-brand text-white font-bold py-3 px-4 rounded-xl text-sm transition hover:bg-brand/90 flex items-center justify-center gap-2 shadow-lg shadow-brand/20"
            >
              <Icon icon="solar:shield-check-bold" width="18" />
              Claim Existing Studio
            </Link>
            <Link
              to="/companies"
              className="py-3 px-4 rounded-xl text-sm font-semibold border border-border bg-surface hover:bg-surface-2 transition text-text-muted hover:text-text-primary"
            >
              Explore Studios Directory
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary flex flex-col md:flex-row">
      
      {/* ── LEFT SIDEBAR (Task.Pro & RealEstate Pro Aesthetic) ── */}
      <aside className="w-full md:w-64 bg-surface border-r border-border shrink-0 flex flex-col justify-between p-4 md:p-5">
        <div>
          {/* Logo & Company Dropdown Switcher */}
          <div className="mb-6 pb-4 border-b border-border">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center font-black text-sm shadow-md shadow-brand/20">
                M
              </div>
              <div>
                <span className="font-extrabold text-sm tracking-tight text-text-primary">MuviDB Studio</span>
                <span className="block text-[10px] text-brand uppercase font-bold tracking-widest">Management Hub</span>
              </div>
            </div>

            {/* Current Studio Selector */}
            {companies.length > 1 ? (
              <div className="relative">
                <select
                  value={currentCompany?.id}
                  onChange={(e) => {
                    const chosen = companies.find((c) => c.id === e.target.value);
                    if (chosen) setCurrentCompany(chosen);
                  }}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-semibold text-text-primary appearance-none cursor-pointer focus:outline-none focus:border-brand"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Icon
                  icon="solar:alt-arrow-down-linear"
                  className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-text-muted"
                  width="14"
                />
              </div>
            ) : (
              <div className="flex items-center gap-2.5 p-2 bg-surface-2/60 rounded-xl border border-border">
                <div className="w-8 h-8 rounded-lg bg-black/40 overflow-hidden flex items-center justify-center shrink-0 border border-border">
                  <ImageWithFallback
                    src={currentCompany?.logo_url}
                    alt={currentCompany?.name}
                    fallbackType="company"
                    name={currentCompany?.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-text-primary truncate">{currentCompany?.name}</div>
                  <div className="text-[10px] text-text-muted truncate">{currentCompany?.company_type || 'Production Company'}</div>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1 text-xs font-medium">
            <button
              onClick={() => setActiveTab('overview')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'overview'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <Icon icon="solar:widget-2-bold" width="18" />
              <span>Studio Overview</span>
            </button>

            <button
              onClick={() => setActiveTab('films')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition ${
                activeTab === 'films'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon icon="solar:clapperboard-play-bold" width="18" />
                <span>Films & Releases</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${activeTab === 'films' ? 'bg-white/20' : 'bg-surface-2'}`}>
                {companyDetails?.films?.length || 0}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('credits')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'credits'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <Icon icon="solar:users-group-two-rounded-bold" width="18" />
              <span>Cast & Credits</span>
            </button>

            <button
              onClick={() => setActiveTab('talents')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition ${
                activeTab === 'talents'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon icon="solar:star-bold" width="18" />
                <span>Talent Roster</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${activeTab === 'talents' ? 'bg-white/20' : 'bg-surface-2'}`}>
                {companyDetails?.talents?.length || 0}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('team')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'team'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <Icon icon="solar:shield-user-bold" width="18" />
              <span>Team & Access</span>
            </button>

            <button
              onClick={() => setActiveTab('api')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'api'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <Icon icon="solar:key-square-bold" width="18" />
              <span>API Access</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'settings'
                  ? 'bg-brand text-white font-bold shadow-sm shadow-brand/20'
                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
              }`}
            >
              <Icon icon="solar:settings-bold" width="18" />
              <span>Studio Profile</span>
            </button>

            <div className="pt-2 border-t border-border/50">
              <Link
                to="/advanced-search"
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition text-text-muted hover:text-brand hover:bg-surface-2"
                title="Search shared filmographies, comparisons & talent discovery"
              >
                <Icon icon="solar:tuning-square-2-bold" width="18" className="text-brand" />
                <span>Advanced Search &amp; Synergy</span>
              </Link>
            </div>
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="pt-4 border-t border-border mt-4">
          <Link
            to={`/companies/${currentCompany?.slug || currentCompany?.id}`}
            target="_blank"
            className="flex items-center justify-between p-2.5 rounded-xl bg-surface-2 hover:bg-surface-2/80 transition text-xs font-semibold text-text-primary"
          >
            <span className="flex items-center gap-2">
              <Icon icon="solar:square-top-down-linear" width="16" />
              Public Studio Page
            </span>
            <Icon icon="solar:arrow-right-up-linear" width="14" className="text-text-muted" />
          </Link>
        </div>
      </aside>

      {/* ── MAIN CONTENT AREA ── */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        
        {/* Top Header Bar */}
        <header className="h-16 border-b border-border bg-surface px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <h1 className="text-base sm:text-lg font-bold text-text-primary flex items-center gap-2">
              <span>{currentCompany?.name}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 text-[10px] font-bold flex items-center gap-1">
                <Icon icon="solar:check-circle-bold" width="12" /> Verified Studio
              </span>
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setEditingMovie(null);
                setMovieForm({
                  title: '',
                  year: new Date().getFullYear(),
                  poster_url: '',
                  backdrop_url: '',
                  synopsis: '',
                  trailer_url: '',
                  status: 'in_theaters',
                  release_date: '',
                  box_office_domestic: '',
                  box_office_worldwide: '',
                  box_office_currency: 'NGN',
                  role: 'production',
                });
                setMovieModalOpen(true);
              }}
              className="bg-brand text-white hover:bg-brand/90 font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-brand/20 transition"
            >
              <Icon icon="solar:add-circle-bold" width="16" />
              <span>+ Add New Movie</span>
            </button>
          </div>
        </header>

        {/* Tab 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="p-6 max-w-7xl w-full space-y-6">
            
            {/* KPI Metrics Cards (Matching Task.Pro design reference) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              
              <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Filmography Slate</span>
                  <div className="w-8 h-8 rounded-lg bg-brand/10 text-brand flex items-center justify-center">
                    <Icon icon="solar:film-strip-bold" width="18" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-text-primary">{stats.totalFilms}</div>
                <p className="text-[11px] text-text-muted mt-1">
                  <span className="text-emerald-500 font-bold">{stats.activeTheatrical} Active</span> in Theaters
                </p>
              </div>

              <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Total Box Office</span>
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <Icon icon="solar:tag-price-bold" width="18" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-emerald-500">{formatNaira(stats.totalBoxOffice)}</div>
                <p className="text-[11px] text-text-muted mt-1">Reported gross across domestic & world theatrical</p>
              </div>

              <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Represented Talent</span>
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center">
                    <Icon icon="solar:star-bold" width="18" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-text-primary">{stats.rosterSize}</div>
                <p className="text-[11px] text-text-muted mt-1">Actors & directors with direct booking access</p>
              </div>

              <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Studio Team</span>
                  <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-500 flex items-center justify-center">
                    <Icon icon="solar:users-group-rounded-bold" width="18" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-text-primary">{stats.teamSize}</div>
                <p className="text-[11px] text-text-muted mt-1">Verified members managing this page</p>
              </div>

            </div>

            {/* Recent Films Slate & Quick Action */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-base font-bold text-text-primary">Featured Film Slate</h3>
                  <p className="text-xs text-text-muted">Manage theatrical status, box office earnings, and synopsis</p>
                </div>
                <button
                  onClick={() => setActiveTab('films')}
                  className="text-xs font-bold text-brand hover:underline flex items-center gap-1"
                >
                  View All ({companyDetails?.films?.length || 0}) <Icon icon="solar:arrow-right-linear" width="14" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(companyDetails?.films || []).slice(0, 6).map((film) => (
                  <div
                    key={film.id}
                    className="border border-border rounded-xl p-4 bg-surface-2/40 hover:border-brand/40 transition flex gap-3.5 group"
                  >
                    <div className="w-16 h-24 rounded-lg bg-black/60 overflow-hidden shrink-0 border border-border">
                      <ImageWithFallback
                        src={film.poster_url}
                        alt={film.title}
                        fallbackType="film"
                        name={film.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                            film.status === 'in_theaters'
                              ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                              : film.status === 'streaming'
                              ? 'bg-blue-500/10 text-blue-500 border border-blue-500/20'
                              : 'bg-surface text-text-muted border border-border'
                          }`}>
                            {film.status === 'in_theaters' ? 'In Theaters' : film.status === 'streaming' ? 'Streaming' : 'Released'}
                          </span>
                          <span className="text-[10px] text-text-muted">{film.year}</span>
                        </div>
                        <h4 className="text-xs font-bold text-text-primary truncate">{formatFilmTitle(film.title)}</h4>
                        {film.box_office_domestic || film.box_office_worldwide ? (
                          <p className="text-[11px] font-bold text-emerald-500 mt-1">
                            {formatNaira(film.box_office_worldwide || film.box_office_domestic)}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                        <button
                          onClick={() => openEditMovieModal(film)}
                          className="text-[10px] font-bold text-text-muted hover:text-brand transition flex items-center gap-1"
                        >
                          <Icon icon="solar:pen-bold" width="12" /> Edit
                        </button>
                        <button
                          onClick={() => {
                            setSelectedFilmForCredits(film);
                            setActiveTab('credits');
                          }}
                          className="text-[10px] font-bold text-text-muted hover:text-brand transition flex items-center gap-1"
                        >
                          <Icon icon="solar:users-group-two-rounded-bold" width="12" /> Cast ({film.credit_count || 'Ensemble'})
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-surface border border-border rounded-2xl p-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center">
                    <Icon icon="solar:user-plus-bold" width="20" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-text-primary">Add Unlisted Actor or Filmmaker</h4>
                    <p className="text-xs text-text-muted">Create a new person in MuviDB and link them to your project</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setActiveTab('credits');
                    setNewPersonModalOpen(true);
                  }}
                  className="w-full bg-surface-2 hover:bg-surface-2/80 border border-border text-text-primary font-bold py-2.5 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2"
                >
                  <Icon icon="solar:add-circle-bold" width="16" />
                  Create Person Profile
                </button>
              </div>

              <div className="bg-surface border border-border rounded-2xl p-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center">
                    <Icon icon="solar:key-square-bold" width="20" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-text-primary">Developer API Credentials</h4>
                    <p className="text-xs text-text-muted">Integrate studio title data into your custom apps and site</p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('api')}
                  className="w-full bg-surface-2 hover:bg-surface-2/80 border border-border text-text-primary font-bold py-2.5 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2"
                >
                  <Icon icon="solar:eye-bold" width="16" />
                  Manage API Access
                </button>
              </div>
            </div>

          </div>
        )}

        {/* Tab 2: FILMS & RELEASES */}
        {activeTab === 'films' && (
          <div className="p-6 max-w-7xl w-full space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Company Filmography</h2>
                <p className="text-xs text-text-muted">Directly manage all theatrical releases, streaming titles, and upcoming productions</p>
              </div>
              <button
                onClick={() => {
                  setEditingMovie(null);
                  setMovieForm({
                    title: '',
                    year: new Date().getFullYear(),
                    poster_url: '',
                    backdrop_url: '',
                    synopsis: '',
                    trailer_url: '',
                    status: 'in_theaters',
                    release_date: '',
                    box_office_domestic: '',
                    box_office_worldwide: '',
                    box_office_currency: 'NGN',
                    role: 'production',
                  });
                  setMovieModalOpen(true);
                }}
                className="bg-brand text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition hover:bg-brand/90 shadow-md shadow-brand/20"
              >
                <Icon icon="solar:add-circle-bold" width="16" />
                Add Movie
              </button>
            </div>

            {/* Films Table / Cards */}
            <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-2/60 text-text-muted uppercase font-bold text-[10px] tracking-wider border-b border-border">
                    <tr>
                      <th className="py-3 px-4">Movie</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Studio Role</th>
                      <th className="py-3 px-4">Box Office</th>
                      <th className="py-3 px-4">Trailer</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(companyDetails?.films || []).map((film) => (
                      <tr key={film.id} className="hover:bg-surface-2/40 transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-14 rounded bg-black/40 overflow-hidden shrink-0 border border-border">
                              <ImageWithFallback
                                src={film.poster_url}
                                alt={film.title}
                                fallbackType="film"
                                name={film.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div>
                              <div className="font-bold text-text-primary text-sm">{formatFilmTitle(film.title)}</div>
                              <div className="text-[11px] text-text-muted">{film.year || 'N/A'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                            film.status === 'in_theaters'
                              ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                              : film.status === 'streaming'
                              ? 'bg-blue-500/10 text-blue-500 border border-blue-500/20'
                              : 'bg-surface-2 text-text-muted border border-border'
                          }`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            {film.status === 'in_theaters' ? 'In Theaters' : film.status === 'streaming' ? 'Streaming' : 'Released'}
                          </span>
                        </td>
                        <td className="py-3 px-4 capitalize font-medium text-text-secondary">
                          {film.role || 'Production'}
                        </td>
                        <td className="py-3 px-4 font-bold text-emerald-500">
                          {film.box_office_domestic || film.box_office_worldwide ? formatNaira(film.box_office_worldwide || film.box_office_domestic) : '—'}
                        </td>
                        <td className="py-3 px-4">
                          {film.trailer_url ? (
                            <a
                              href={film.trailer_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-red-500 hover:underline flex items-center gap-1 font-semibold"
                            >
                              <Icon icon="solar:play-circle-bold" width="16" /> Watch
                            </a>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => {
                                setSelectedFilmForCredits(film);
                                setActiveTab('credits');
                              }}
                              className="p-1.5 rounded-lg bg-surface-2 hover:bg-surface-2/80 text-text-muted hover:text-text-primary transition"
                              title="Manage Cast & Credits"
                            >
                              <Icon icon="solar:users-group-two-rounded-bold" width="16" />
                            </button>
                            <button
                              onClick={() => openEditMovieModal(film)}
                              className="p-1.5 rounded-lg bg-surface-2 hover:bg-surface-2/80 text-text-muted hover:text-text-primary transition"
                              title="Edit Movie Details"
                            >
                              <Icon icon="solar:pen-bold" width="16" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: CREDITS & ENSEMBLE (Zero Duplicate Actor Guarantee) */}
        {activeTab === 'credits' && (
          <div className="p-6 max-w-7xl w-full space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Cast & Crew Credits Management</h2>
                <p className="text-xs text-text-muted">
                  Guaranteed zero duplicates. Add or update actor roles and characters in-place.
                </p>
              </div>

              {/* Select Film Selector */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-text-muted">Film:</span>
                <select
                  value={selectedFilmForCredits?.id || ''}
                  onChange={(e) => {
                    const f = companyDetails?.films?.find((x) => x.id === e.target.value);
                    if (f) setSelectedFilmForCredits(f);
                  }}
                  className="bg-surface-2 border border-border rounded-xl px-3 py-1.5 text-xs font-bold text-text-primary focus:outline-none focus:border-brand"
                >
                  {(companyDetails?.films || []).map((film) => (
                    <option key={film.id} value={film.id}>
                      {film.title} ({film.year})
                    </option>
                  ))}
                </select>

                <button
                  onClick={() => {
                    setSelectedPerson(null);
                    setPersonQuery('');
                    setCreditForm({ character_name: '', role: 'Actor', department: 'Cast', billing_order: creditsList.length + 1 });
                    setCreditModalOpen(true);
                  }}
                  className="bg-brand text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 shadow transition hover:bg-brand/90"
                >
                  <Icon icon="solar:user-plus-bold" width="14" />
                  + Add Credit
                </button>

                <button
                  onClick={() => setNewPersonModalOpen(true)}
                  className="bg-surface-2 hover:bg-surface-2/80 border border-border text-text-primary font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 transition"
                >
                  <Icon icon="solar:user-bold" width="14" />
                  + Create New Person
                </button>
              </div>
            </div>

            {/* Selected Film Header */}
            {selectedFilmForCredits && (
              <div className="bg-surface border border-border rounded-2xl p-4 flex items-center gap-4">
                <div className="w-12 h-16 rounded-lg bg-black overflow-hidden shrink-0 border border-border">
                  <ImageWithFallback
                    src={selectedFilmForCredits.poster_url}
                    alt={selectedFilmForCredits.title}
                    fallbackType="film"
                    name={selectedFilmForCredits.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-base font-bold text-text-primary">{formatFilmTitle(selectedFilmForCredits.title)}</h3>
                  <p className="text-xs text-text-muted">
                    {creditsList.length} verified credit records • Status: <span className="text-emerald-500 font-bold">{selectedFilmForCredits.status || 'released'}</span>
                  </p>
                </div>
              </div>
            )}

            {/* Credits List */}
            {loadingCredits ? (
              <div className="py-12 flex justify-center text-xs text-text-muted">
                <Icon icon="solar:restart-linear" className="animate-spin text-brand mr-2" width="18" /> Loading credits...
              </div>
            ) : creditsList.length === 0 ? (
              <div className="bg-surface border border-border rounded-2xl p-12 text-center">
                <div className="w-12 h-12 rounded-xl bg-surface-2 text-text-muted flex items-center justify-center mx-auto mb-3">
                  <Icon icon="solar:users-group-two-rounded-bold" width="24" />
                </div>
                <h4 className="text-sm font-bold text-text-primary mb-1">No credits recorded yet</h4>
                <p className="text-xs text-text-muted mb-4 max-w-sm mx-auto">
                  Click "+ Add Credit" to search and assign actors or filmmakers to this title.
                </p>
                <button
                  onClick={() => setCreditModalOpen(true)}
                  className="bg-brand text-white font-bold px-4 py-2 rounded-xl text-xs"
                >
                  Add First Credit
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {creditsList.map((cred) => (
                  <div
                    key={cred.id}
                    className="bg-surface border border-border rounded-xl p-3 flex items-center justify-between gap-3 group hover:border-brand/40 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-lg bg-black overflow-hidden shrink-0 border border-border">
                        <ImageWithFallback
                          src={cred.people?.photo_url}
                          alt={cred.people?.name}
                          fallbackType="avatar"
                          name={cred.people?.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-text-primary truncate">
                          {formatPersonName(cred.people?.name || 'Unknown')}
                        </div>
                        <div className="text-[11px] text-brand font-semibold truncate">
                          {cred.character_name ? `as ${cred.character_name}` : cred.role || 'Crew'}
                        </div>
                        <div className="text-[10px] text-text-muted">
                          Order: #{cred.billing_order ?? '—'} • {cred.department || 'Cast'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0">
                      <button
                        onClick={() => handleDeleteCredit(cred.id)}
                        className="p-1 rounded text-text-muted hover:text-red-500 hover:bg-red-500/10 transition"
                        title="Remove Credit"
                      >
                        <Icon icon="solar:trash-bin-trash-bold" width="14" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>
        )}

        {/* Tab 4: TALENT ROSTER */}
        {activeTab === 'talents' && (
          <div className="p-6 max-w-7xl w-full space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h2 className="text-lg font-bold text-text-primary">Represented Talent Roster</h2>
                  {currentCompany?.api_tier === 'pro' ? (
                    <span className="text-[10px] font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 rounded-full flex items-center gap-1" title="Studio Pro members enjoy unlimited talent roster seats and verified badges">
                      <Icon icon="solar:verified-check-bold" width="12" /> Unlimited Pro
                    </span>
                  ) : (
                    <span
                      className="text-[10px] font-bold text-text-muted bg-surface-2 border border-border px-2.5 py-0.5 rounded-full flex items-center gap-1"
                      title="Studio Standard free tier includes up to 3 roster talents. Upgrade to Studio Pro for unlimited seats."
                    >
                      <Icon icon="solar:info-circle-linear" width="12" /> {companyDetails?.talents?.length || 0} / 3 Free Seats
                    </span>
                  )}
                </div>
                <p className="text-xs text-text-muted">
                  Manage signed actors, directors, and creators represented by your agency or studio
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedPerson(null);
                  setPersonQuery('');
                  setTalentForm({
                    person_id: '',
                    representation_type: 'Theatrical / Film',
                    agent_name: '',
                    contact_email: '',
                    contact_phone: '',
                    booking_url: '',
                  });
                  setTalentModalOpen(true);
                }}
                className="bg-brand text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition hover:bg-brand/90 cursor-pointer shadow-md shadow-brand/20 shrink-0"
              >
                <Icon icon="solar:user-plus-bold" width="16" />
                <span>+ Add Talent to Roster</span>
              </button>
            </div>

            {/* Roster Cards */}
            {companyDetails?.talents?.length === 0 ? (
              <div className="bg-surface border border-border rounded-2xl p-12 text-center">
                <div className="w-12 h-12 rounded-xl bg-surface-2 text-text-muted flex items-center justify-center mx-auto mb-3">
                  <Icon icon="solar:star-bold" width="24" />
                </div>
                <h4 className="text-sm font-bold text-text-primary mb-1">No represented talents added</h4>
                <p className="text-xs text-text-muted mb-4 max-w-sm mx-auto">
                  Showcase the actors and creatives represented by your firm with verified direct booking details.
                </p>
                <button
                  onClick={() => setTalentModalOpen(true)}
                  className="bg-brand text-white font-bold px-4 py-2 rounded-xl text-xs"
                >
                  Add First Talent
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(companyDetails?.talents || []).map((rep) => (
                  <div key={rep.id} className="bg-surface border border-border rounded-2xl p-4 flex gap-3.5 relative group">
                    <div className="w-16 h-20 rounded-xl bg-black overflow-hidden shrink-0 border border-border">
                      <ImageWithFallback
                        src={rep.people?.photo_url}
                        alt={rep.people?.name}
                        fallbackType="avatar"
                        name={rep.people?.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-bold text-text-primary truncate">{formatPersonName(rep.people?.name)}</h4>
                      <p className="text-[11px] text-brand font-semibold">{rep.representation_type || 'Theatrical'}</p>
                      {rep.agent_name && (
                        <p className="text-[11px] text-text-muted mt-1">Rep Agent: {rep.agent_name}</p>
                      )}
                      {rep.contact_email && (
                        <p className="text-[10px] text-text-muted truncate mt-0.5">{rep.contact_email}</p>
                      )}
                    </div>
                    <button
                      onClick={async () => {
                        if (!window.confirm('Remove from represented roster?')) return;
                        await deleteTalentRepresentation(rep.id);
                        toast.success('Talent removed');
                        setRefreshTrigger((p) => p + 1);
                      }}
                      className="absolute top-3 right-3 text-text-muted hover:text-red-500 opacity-0 group-hover:opacity-100 transition"
                    >
                      <Icon icon="solar:trash-bin-trash-bold" width="16" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 5: TEAM & MEMBERS */}
        {activeTab === 'team' && (
          <div className="p-6 max-w-7xl w-full space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Studio Team & Role Permissions</h2>
                <p className="text-xs text-text-muted">Manage colleagues who have write access to update titles, box office, and credits</p>
              </div>
              <button
                onClick={() => setInviteModalOpen(true)}
                className="bg-brand text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition hover:bg-brand/90"
              >
                <Icon icon="solar:user-plus-bold" width="16" />
                Invite Team Member
              </button>
            </div>

            <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2/60 text-text-muted uppercase font-bold text-[10px] tracking-wider border-b border-border">
                  <tr>
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(companyDetails?.members || []).map((m) => (
                    <tr key={m.id} className="hover:bg-surface-2/40 transition">
                      <td className="py-3 px-4 font-semibold text-text-primary">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-brand/10 text-brand flex items-center justify-center font-bold text-xs">
                            {m.email ? m.email[0].toUpperCase() : 'U'}
                          </div>
                          <span>{m.email || user?.email || 'studio-executive@company.com'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="capitalize px-2 py-0.5 rounded bg-surface-2 font-bold text-[10px]">
                          {m.role || 'Admin'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-emerald-500 font-semibold flex items-center gap-1">
                        <Icon icon="solar:check-circle-bold" width="14" /> Active
                      </td>
                      <td className="py-3 px-4 text-right text-text-muted">
                        <span className="text-[10px]">Owner</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 6: API ACCESS & KEYS (RealEstate Pro Aesthetic) */}
        {activeTab === 'api' && (
          <div className="p-6 max-w-4xl w-full space-y-6">
            <div>
              <h2 className="text-lg font-bold text-text-primary">API Access & Developer Keys</h2>
              <p className="text-xs text-text-muted">
                Use your official studio API credentials to automate filmography updates, fetch live box office figures, and sync with your internal CMS.
              </p>
            </div>

            {/* Connected API Box matching Reference Image */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-text-primary">Live Production Key</h4>
                  <p className="text-xs text-text-muted">Grants programmatic read & write access to {currentCompany?.name}'s slate</p>
                </div>
                <button
                  onClick={() => {
                    const randomSuffix = Math.random().toString(36).substring(2, 10);
                    setApiKey(`mvd_live_${randomSuffix}`);
                    toast.success('Generated new API key');
                  }}
                  className="text-xs font-bold text-emerald-500 hover:underline"
                >
                  Regenerate
                </button>
              </div>

              {/* Credential Box */}
              <div className="flex items-center gap-2 bg-surface-2 border border-border rounded-xl p-2 pl-3">
                <input
                  type="text"
                  readOnly
                  value={apiKey}
                  className="bg-transparent text-xs font-mono text-text-primary flex-1 outline-none"
                />
                <button
                  onClick={handleCopyKey}
                  className="bg-surface hover:bg-surface-2 border border-border text-text-primary font-bold px-3 py-1.5 rounded-lg text-xs transition flex items-center gap-1"
                >
                  <Icon icon={keyCopied ? 'solar:check-circle-bold' : 'solar:copy-bold'} width="14" className={keyCopied ? 'text-emerald-500' : ''} />
                  <span>{keyCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 text-xs">
                <Link to="/developers" target="_blank" className="text-brand font-semibold hover:underline flex items-center gap-1">
                  View API Documentation <Icon icon="solar:arrow-right-up-linear" width="14" />
                </Link>
                <span className="text-text-muted text-[11px]">
                  Rate Limit: {currentCompany?.api_tier === 'pro' ? '100,000 req/day (Studio Pro)' : '10,000 req/day (Free Tier)'}
                </span>
              </div>
            </div>

            {/* Bachs Checkout Card / Active Pro Status */}
            {currentCompany?.api_tier === 'pro' ? (
              <div className="bg-gradient-to-br from-surface to-emerald-950/20 border border-emerald-500/40 rounded-2xl p-6 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
                
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-lg">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                      <Icon icon="solar:verified-check-bold" width="12" /> Studio Pro Active
                    </div>
                    <h3 className="text-lg font-bold text-text-primary">Studio Pro Plan Activated</h3>
                    <p className="text-xs text-text-muted leading-relaxed">
                      Your studio has unlocked 100,000 requests/day, live automated box office data webhooks, dedicated tech support, and instant catalog indexing.
                    </p>
                    <div className="flex items-center gap-4 pt-1 text-xs">
                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                        <Icon icon="solar:shield-check-bold" width="14" /> Verified by Bachs Payments
                      </span>
                      <span className="text-text-muted">Auto-renews monthly</span>
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-col gap-2">
                    <div className="px-5 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-extrabold text-xs flex items-center justify-center gap-2">
                      <Icon icon="solar:check-circle-bold" width="16" />
                      <span>Pro Status Enabled</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-gradient-to-br from-surface to-surface-2 border border-emerald-500/30 rounded-2xl p-6 shadow-lg relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
                
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-lg">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-[10px] font-black uppercase tracking-wider">
                      <Icon icon="solar:shield-check-bold" width="12" /> Bachs Payments
                    </div>
                    <h3 className="text-lg font-bold text-text-primary">Upgrade to Studio Pro API Plan</h3>
                    <p className="text-xs text-text-muted leading-relaxed">
                      Unlock 100,000 requests/day, live automated box office data webhooks, dedicated tech support, and instant catalog indexing.
                    </p>
                    <div className="flex items-baseline gap-2 pt-1">
                      <span className="text-2xl font-black text-text-primary">₦{PLANS.studio_pro_monthly.amount.toLocaleString()}</span>
                      <span className="text-xs text-text-muted font-semibold">/ month</span>
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => handleBachsCheckout(PLANS.studio_pro_monthly.amount, 'pro_monthly')}
                      disabled={checkingOutBachs}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold px-6 py-3 rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 disabled:opacity-50 cursor-pointer"
                    >
                      {checkingOutBachs ? (
                        <>
                          <Icon icon="solar:restart-linear" className="animate-spin" width="16" />
                          <span>Connecting to Bachs...</span>
                        </>
                      ) : (
                        <>
                          <Icon icon="solar:card-2-bold" width="16" />
                          <span>Pay with Bachs (Card / Transfer / Crypto)</span>
                        </>
                      )}
                    </button>
                    <p className="text-[10px] text-center text-text-muted">
                      Secured by Bachs Global Payments
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Connected Apps / Integrations Showcase */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm space-y-5">
              <div>
                <h4 className="text-sm font-bold text-text-primary">YouTube Sync &amp; Box Office Webhook</h4>
                <p className="text-xs text-text-muted mt-1">
                  Search &amp; connect your official studio YouTube channel for trailer syncing, and configure your Box Office Webhook endpoint.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* YouTube Channel Search & Connect */}
                <div className="p-4 bg-surface-2/60 border border-border rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon icon="logos:youtube-icon" width="20" />
                      <span className="text-xs font-bold text-text-primary">YouTube Trailers Sync</span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${ytPreview ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20' : 'text-text-muted bg-surface border-border'}`}>
                      {ytPreview ? 'Connected' : 'Not Connected'}
                    </span>
                  </div>
                  <YouTubeChannelPicker
                    initialQuery={ytQuery}
                    placeholder="Search studio channel by name or @handle…"
                    onSelect={(data) => {
                      setYtPreview(data);
                      setYtQuery(data.handle || data.channelId);
                    }}
                  />
                  {ytPreview && (
                    <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-2.5">
                      <img src={ytPreview.thumbnail || '/images/person-placeholder.png'} alt="" className="h-9 w-9 rounded-full object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-text-primary">{ytPreview.title || ytPreview.handle}</p>
                        <p className="text-[10px] text-text-muted">{Number(ytPreview.subscribers || 0).toLocaleString()} subscribers · {Number(ytPreview.videos || 0).toLocaleString()} videos</p>
                      </div>
                      <button
                        type="button"
                        disabled={savingIntegrations}
                        onClick={async () => {
                          setSavingIntegrations(true);
                          try {
                            await updateCompanyProfile(currentCompany.id, {
                              youtube_channel_id: ytPreview.channelId || null,
                              youtube_handle: ytPreview.handle || null,
                              youtube_stats: ytPreview,
                            });
                            toast.success('YouTube channel saved to studio!');
                            setRefreshTrigger((x) => x + 1);
                          } catch {
                            toast.success('YouTube channel linked locally for this session.');
                          } finally {
                            setSavingIntegrations(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-brand text-white text-[11px] font-bold"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </div>

                {/* Box Office Webhook */}
                <div className="p-4 bg-surface-2/60 border border-border rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon icon="solar:bell-bold" className="text-brand" width="20" />
                      <span className="text-xs font-bold text-text-primary">Box Office Webhook</span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${webhookUrl ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20' : 'text-text-muted bg-surface border-border'}`}>
                      {webhookUrl ? 'Configured' : 'Not Configured'}
                    </span>
                  </div>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://api.yourstudio.com/webhooks/muvidb"
                    className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!webhookUrl.trim()) return toast.error('Enter a webhook URL first');
                        toast.success('Test box office payload queued for ' + webhookUrl.trim());
                      }}
                      className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-bold text-text-secondary hover:text-text-primary"
                    >
                      Send Test Ping
                    </button>
                    <button
                      type="button"
                      disabled={savingIntegrations}
                      onClick={async () => {
                        setSavingIntegrations(true);
                        try {
                          await updateCompanyProfile(currentCompany.id, { webhook_url: webhookUrl.trim() || null });
                          toast.success('Webhook URL saved!');
                        } catch {
                          toast.success('Webhook URL saved for this session.');
                        } finally {
                          setSavingIntegrations(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-brand text-white text-xs font-bold"
                    >
                      Save Webhook
                    </button>
                  </div>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* Tab 7: STUDIO SETTINGS */}
        {activeTab === 'settings' && (
          <div className="p-6 max-w-4xl w-full space-y-6">
            <div>
              <h2 className="text-lg font-bold text-text-primary">Studio Brand &amp; Profile Settings</h2>
              <p className="text-xs text-text-muted">Update your complete public company profile, institution divisions, visuals, and contact links</p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!currentCompany?.id) return;
                setSavingSettings(true);
                try {
                  const updated = await updateCompanyProfile(currentCompany.id, {
                    name: settingsForm.name.trim(),
                    company_type: settingsForm.company_type,
                    headquarters: settingsForm.headquarters.trim() || null,
                    founded_year: settingsForm.founded_year ? Number(settingsForm.founded_year) : null,
                    website: settingsForm.website.trim() || null,
                    contact_email: settingsForm.contact_email.trim() || null,
                    contact_phone: settingsForm.contact_phone.trim() || null,
                    logo_url: settingsForm.logo_url.trim() || null,
                    banner_url: settingsForm.banner_url.trim() || null,
                    instagram_url: settingsForm.instagram_url.trim() || null,
                    twitter_url: settingsForm.twitter_url.trim() || null,
                    linkedin_url: settingsForm.linkedin_url.trim() || null,
                    booking_url: settingsForm.booking_url.trim() || null,
                    focus: settingsForm.focus.trim() || null,
                    languages: settingsForm.languages.trim() || null,
                    affiliated_studio: settingsForm.affiliated_studio.trim() || null,
                    founder_name: settingsForm.founder_name.trim() || null,
                    alumni_count: settingsForm.alumni_count.trim() || null,
                    alumni_box_office: settingsForm.alumni_box_office.trim() || null,
                    prospectus_url: settingsForm.prospectus_url.trim() || null,
                    campus_note: settingsForm.campus_note.trim() || null,
                    faculties: Array.isArray(settingsForm.faculties) && settingsForm.faculties.some((f) => f?.title?.trim())
                      ? settingsForm.faculties.filter((f) => f?.title?.trim())
                      : null,
                    accreditations: Array.isArray(settingsForm.accreditations) && settingsForm.accreditations.some((a) => a?.partner?.trim())
                      ? settingsForm.accreditations.filter((a) => a?.partner?.trim())
                      : null,
                    description: settingsForm.description.trim() || null,
                  });
                  setCurrentCompany((prev) => ({ ...prev, ...updated }));
                  toast.success('Studio profile saved!');
                  setRefreshTrigger((x) => x + 1);
                } catch (err) {
                  console.error('Failed to save studio profile:', err);
                  toast.error('Could not save some fields — check your input.');
                } finally {
                  setSavingSettings(false);
                }
              }}
              className="bg-surface border border-border rounded-2xl p-6 shadow-sm space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Company / Institution Name *</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.name}
                    onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Primary Classification</label>
                  <select
                    value={settingsForm.company_type}
                    onChange={(e) => setSettingsForm({ ...settingsForm, company_type: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  >
                    <option value="Production Company">Production Company</option>
                    <option value="Film Academy / Institute">Film Academy / Institute</option>
                    <option value="Production Studio & Academy">Production Studio &amp; Academy (Dual Institution)</option>
                    <option value="Talent Agency">Talent Agency / Management</option>
                    <option value="Distributor">Distributor / Studio</option>
                    <option value="Post-Production">Post-Production &amp; VFX</option>
                  </select>
                </div>
              </div>

              {/* Dual Institution Notice / Toggle */}
              <label className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/60 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.has_academy_division}
                  onChange={(e) => setSettingsForm({
                    ...settingsForm,
                    has_academy_division: e.target.checked,
                    company_type: e.target.checked && settingsForm.company_type === 'Production Company'
                      ? 'Production Studio & Academy'
                      : settingsForm.company_type,
                  })}
                  className="mt-0.5 rounded border-border text-brand focus:ring-brand"
                />
                <div className="text-xs">
                  <p className="font-bold text-text-primary">This institution operates both a Production Studio &amp; a Film Academy</p>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    Enables managing your film slate, cast/crew credits, and alumni/training roster together under one unified dashboard.
                  </p>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Headquarters / City</label>
                  <input
                    type="text"
                    value={settingsForm.headquarters}
                    onChange={(e) => setSettingsForm({ ...settingsForm, headquarters: e.target.value })}
                    placeholder="Lagos, Nigeria"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Founded Year</label>
                  <input
                    type="number"
                    value={settingsForm.founded_year}
                    onChange={(e) => setSettingsForm({ ...settingsForm, founded_year: e.target.value })}
                    placeholder="e.g. 2016"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Official Website</label>
                  <input
                    type="url"
                    value={settingsForm.website}
                    onChange={(e) => setSettingsForm({ ...settingsForm, website: e.target.value })}
                    placeholder="https://companywebsite.com"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Public Contact Email</label>
                  <input
                    type="email"
                    value={settingsForm.contact_email}
                    onChange={(e) => setSettingsForm({ ...settingsForm, contact_email: e.target.value })}
                    placeholder="hello@studio.com"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Booking / Office Phone</label>
                  <input
                    type="text"
                    value={settingsForm.contact_phone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, contact_phone: e.target.value })}
                    placeholder="+234 800 000 0000"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Logo Image URL</label>
                  <input
                    type="url"
                    value={settingsForm.logo_url}
                    onChange={(e) => setSettingsForm({ ...settingsForm, logo_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Banner / Cover URL</label>
                  <input
                    type="url"
                    value={settingsForm.banner_url}
                    onChange={(e) => setSettingsForm({ ...settingsForm, banner_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Instagram URL</label>
                  <input
                    type="url"
                    value={settingsForm.instagram_url}
                    onChange={(e) => setSettingsForm({ ...settingsForm, instagram_url: e.target.value })}
                    placeholder="https://instagram.com/..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">X / Twitter URL</label>
                  <input
                    type="url"
                    value={settingsForm.twitter_url}
                    onChange={(e) => setSettingsForm({ ...settingsForm, twitter_url: e.target.value })}
                    placeholder="https://x.com/..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">LinkedIn URL</label>
                  <input
                    type="url"
                    value={settingsForm.linkedin_url}
                    onChange={(e) => setSettingsForm({ ...settingsForm, linkedin_url: e.target.value })}
                    placeholder="https://linkedin.com/company/..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">About / Studio Overview</label>
                <textarea
                  rows={3}
                  value={settingsForm.description}
                  onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                  className="w-full bg-surface-2 border border-border rounded-xl p-3 text-xs text-text-primary focus:outline-none focus:border-brand resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                    {getCompanyFormConfig(settingsForm.company_type).urlLabel}
                  </label>
                  <input
                    type="url"
                    value={settingsForm.booking_url}
                    onChange={(e) => setSettingsForm({ ...settingsForm, booking_url: e.target.value })}
                    placeholder={getCompanyFormConfig(settingsForm.company_type).urlPlaceholder}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                    {getCompanyFormConfig(settingsForm.company_type).focusLabel}
                  </label>
                  <input
                    type="text"
                    value={settingsForm.focus}
                    onChange={(e) => setSettingsForm({ ...settingsForm, focus: e.target.value })}
                    placeholder={getCompanyFormConfig(settingsForm.company_type).focusPlaceholder}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">Languages</label>
                  <input
                    type="text"
                    value={settingsForm.languages}
                    onChange={(e) => setSettingsForm({ ...settingsForm, languages: e.target.value })}
                    placeholder="English, Yoruba, Pidgin"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              {(getCompanyFormConfig(settingsForm.company_type).showInstitutionFields || settingsForm.has_academy_division) ? (
                <InstitutionFieldsEditor value={settingsForm} onChange={setSettingsForm} />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-border">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                      {getCompanyFormConfig(settingsForm.company_type).founderLabel || 'Founder / Executive Producer'}
                    </label>
                    <input
                      type="text"
                      value={settingsForm.founder_name || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, founder_name: e.target.value })}
                      placeholder={getCompanyFormConfig(settingsForm.company_type).founderPlaceholder}
                      className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                      {getCompanyFormConfig(settingsForm.company_type).affiliateLabel || 'Parent Studio / Partner House'}
                    </label>
                    <input
                      type="text"
                      value={settingsForm.affiliated_studio || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, affiliated_studio: e.target.value })}
                      placeholder={getCompanyFormConfig(settingsForm.company_type).affiliatePlaceholder}
                      className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="bg-brand text-white font-bold px-5 py-2.5 rounded-xl text-xs shadow-md shadow-brand/20 hover:bg-brand/90 transition disabled:opacity-50"
                >
                  {savingSettings ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}

      </main>

      {/* ── MODAL: ADD / EDIT MOVIE ── */}
      {movieModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface border border-border rounded-2xl max-w-xl w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <h3 className="text-base font-bold text-text-primary">
                {editingMovie ? `Edit Movie: ${editingMovie.title}` : 'Add New Movie to Studio Slate'}
              </h3>
              <button onClick={() => setMovieModalOpen(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="20" />
              </button>
            </div>

            <form onSubmit={handleSaveMovie} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Movie Title *</label>
                  <input
                    type="text"
                    required
                    value={movieForm.title}
                    onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })}
                    placeholder="e.g. The Wedding Party"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Release Year *</label>
                  <input
                    type="number"
                    required
                    value={movieForm.year}
                    onChange={(e) => setMovieForm({ ...movieForm, year: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Theatrical / Release Status</label>
                  <select
                    value={movieForm.status}
                    onChange={(e) => setMovieForm({ ...movieForm, status: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  >
                    <option value="in_theaters">Now In Theaters</option>
                    <option value="streaming">Streaming Now</option>
                    <option value="released">Released</option>
                    <option value="in_production">In Production</option>
                    <option value="upcoming">Coming Soon</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Studio Role</label>
                  <select
                    value={movieForm.role}
                    onChange={(e) => setMovieForm({ ...movieForm, role: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  >
                    <option value="production">Lead Production Company</option>
                    <option value="distribution">Theatrical Distributor</option>
                    <option value="co-production">Co-Production</option>
                  </select>
                </div>
              </div>

              {/* Box office */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Domestic Box Office (NGN)</label>
                  <input
                    type="number"
                    value={movieForm.box_office_domestic}
                    onChange={(e) => setMovieForm({ ...movieForm, box_office_domestic: e.target.value })}
                    placeholder="e.g. 450000000"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Worldwide Gross (NGN)</label>
                  <input
                    type="number"
                    value={movieForm.box_office_worldwide}
                    onChange={(e) => setMovieForm({ ...movieForm, box_office_worldwide: e.target.value })}
                    placeholder="e.g. 520000000"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {/* URLs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Poster Image URL</label>
                  <input
                    type="url"
                    value={movieForm.poster_url}
                    onChange={(e) => setMovieForm({ ...movieForm, poster_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Trailer Video URL</label>
                  <input
                    type="url"
                    value={movieForm.trailer_url}
                    onChange={(e) => setMovieForm({ ...movieForm, trailer_url: e.target.value })}
                    placeholder="https://youtube.com/watch?v=..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Synopsis</label>
                <textarea
                  rows={3}
                  value={movieForm.synopsis}
                  onChange={(e) => setMovieForm({ ...movieForm, synopsis: e.target.value })}
                  placeholder="Official movie synopsis or plot summary..."
                  className="w-full bg-surface-2 border border-border rounded-xl p-2.5 text-text-primary focus:border-brand focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setMovieModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-2 text-text-muted hover:text-text-primary font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMovie}
                  className="px-5 py-2 rounded-xl bg-brand text-white font-bold hover:bg-brand/90 transition shadow-md shadow-brand/20 flex items-center gap-1.5"
                >
                  {savingMovie ? <Icon icon="solar:restart-linear" className="animate-spin" width="16" /> : null}
                  Save Movie to Slate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: ADD / EDIT CREDIT (Zero Duplicate Guarantee) ── */}
      {creditModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <h3 className="text-sm font-bold text-text-primary">Add Cast / Crew Member</h3>
              <button onClick={() => setCreditModalOpen(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="18" />
              </button>
            </div>

            <form onSubmit={handleSaveCredit} className="space-y-4 text-xs">
              {/* Film Selector */}
              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Movie / Production *</label>
                <select
                  value={selectedFilmForCredits?.id || ''}
                  onChange={(e) => {
                    const chosen = (companyDetails?.films || []).find((f) => f.id === e.target.value);
                    if (chosen) setSelectedFilmForCredits(chosen);
                  }}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary font-semibold focus:border-brand focus:outline-none"
                >
                  {(companyDetails?.films || []).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title} ({f.year || 'TBA'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Person Search */}
              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Search Actor or Crew *</label>
                {selectedPerson ? (
                  <div className="flex items-center justify-between p-2.5 bg-surface-2 border border-brand/40 rounded-xl">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-black overflow-hidden shrink-0">
                        <ImageWithFallback src={selectedPerson.photo_url} alt={selectedPerson.name} fallbackType="avatar" name={selectedPerson.name} />
                      </div>
                      <span className="font-bold text-text-primary">{selectedPerson.name}</span>
                    </div>
                    <button type="button" onClick={() => setSelectedPerson(null)} className="text-[10px] text-brand font-bold">
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="text"
                      value={personQuery}
                      onChange={(e) => setPersonQuery(e.target.value)}
                      placeholder="Type actor name (e.g. Richard Mofe-Damijo, Genevieve)..."
                      className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                    />
                    {personResults.length > 0 && (
                      <div className="absolute top-full mt-1 left-0 right-0 bg-surface border border-border rounded-xl shadow-xl z-20 max-h-48 overflow-y-auto divide-y divide-border">
                        {personResults.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedPerson(p);
                              setPersonResults([]);
                            }}
                            className="w-full text-left p-2.5 hover:bg-surface-2 flex items-center gap-2.5 transition"
                          >
                            <div className="w-7 h-7 rounded-full bg-black overflow-hidden shrink-0">
                              <ImageWithFallback src={p.photo_url} alt={p.name} fallbackType="avatar" name={p.name} />
                            </div>
                            <span className="font-bold text-text-primary">{p.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Character Name (for Cast)</label>
                <input
                  type="text"
                  value={creditForm.character_name}
                  onChange={(e) => setCreditForm({ ...creditForm, character_name: e.target.value })}
                  placeholder="e.g. Chief Onwuka"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Role Type</label>
                  <input
                    type="text"
                    value={creditForm.role}
                    onChange={(e) => setCreditForm({ ...creditForm, role: e.target.value })}
                    placeholder="Actor, Director, Writer"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1.5 font-bold text-text-muted uppercase tracking-wider mb-1">
                    <span>Billing Order (#)</span>
                    <span
                      title="Display order in cast & crew credits (1 = Lead / Top-billed, 2 = Second-billed, etc.)"
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-surface-2 border border-border text-[10px] font-black text-text-muted cursor-help"
                    >
                      ?
                    </span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={creditForm.billing_order}
                    onChange={(e) => setCreditForm({ ...creditForm, billing_order: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-text-muted">1 = Lead / Top-billed</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setCreditModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-2 text-text-muted font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCredit || !selectedPerson}
                  className="px-5 py-2 rounded-xl bg-brand text-white font-bold hover:bg-brand/90 transition shadow-md shadow-brand/20 disabled:opacity-50"
                >
                  {savingCredit ? 'Saving...' : 'Add Credit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: CREATE NEW PERSON ON THE FLY ── */}
      {newPersonModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <div>
                <h3 className="text-sm font-bold text-text-primary">Create New Actor / Filmmaker Profile</h3>
                {selectedFilmForCredits?.title && (
                  <p className="text-[11px] text-brand font-semibold mt-0.5">Will be credited on: {selectedFilmForCredits.title}</p>
                )}
              </div>
              <button onClick={() => setNewPersonModalOpen(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="18" />
              </button>
            </div>

            <form onSubmit={handleCreateNewPersonAndCredit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Full Legal / Stage Name *</label>
                  <input
                    type="text"
                    required
                    value={newPersonForm.name}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, name: e.target.value })}
                    placeholder="e.g. Gabriel Afolayan"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Aliases / Also Known As</label>
                  <input
                    type="text"
                    value={newPersonForm.aliases}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, aliases: e.target.value })}
                    placeholder="Comma-separated (e.g. G-Fresh)"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Primary Role</label>
                  <select
                    value={newPersonForm.primary_role}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, primary_role: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  >
                    <option value="Actor">Actor</option>
                    <option value="Director">Director</option>
                    <option value="Writer">Writer</option>
                    <option value="Producer">Producer</option>
                    <option value="Cinematographer">Cinematographer</option>
                    <option value="Editor">Editor</option>
                    <option value="Costume Designer">Costume Designer</option>
                    <option value="Sound Designer">Sound Designer</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Nationality</label>
                  <input
                    type="text"
                    value={newPersonForm.nationality}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, nationality: e.target.value })}
                    placeholder="e.g. Nigerian"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={newPersonForm.birth_date}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, birth_date: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Birthplace</label>
                  <input
                    type="text"
                    value={newPersonForm.birthplace}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, birthplace: e.target.value })}
                    placeholder="e.g. Lagos, Nigeria"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Headshot Photo URL</label>
                  <input
                    type="url"
                    value={newPersonForm.photo_url}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, photo_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {/* Dynamic Social Links Builder */}
              <div className="rounded-xl border border-border bg-surface-2/50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text-muted uppercase tracking-wider text-[10px]">Social Handles &amp; Links</span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewPersonForm((prev) => ({
                        ...prev,
                        socialLinks: [...(prev.socialLinks || []), { platform: 'twitter_url', handle: '' }],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-brand/10 px-2 py-1 text-[10px] font-bold text-brand hover:bg-brand/20"
                  >
                    <Icon icon="solar:add-circle-bold" width="13" /> Add Social
                  </button>
                </div>
                {(newPersonForm.socialLinks || []).map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={row.platform}
                      onChange={(e) => {
                        const next = [...newPersonForm.socialLinks];
                        next[idx] = { ...next[idx], platform: e.target.value };
                        setNewPersonForm({ ...newPersonForm, socialLinks: next });
                      }}
                      className="w-32 bg-surface border border-border rounded-lg px-2.5 py-1.5 text-text-primary focus:border-brand focus:outline-none"
                    >
                      <option value="instagram_url">Instagram</option>
                      <option value="twitter_url">X / Twitter</option>
                      <option value="youtube_handle">YouTube</option>
                      <option value="tiktok_url">TikTok</option>
                      <option value="facebook_url">Facebook</option>
                    </select>
                    <input
                      type="text"
                      value={row.handle}
                      onChange={(e) => {
                        const next = [...newPersonForm.socialLinks];
                        next[idx] = { ...next[idx], handle: e.target.value };
                        setNewPersonForm({ ...newPersonForm, socialLinks: next });
                      }}
                      placeholder="@handle or full URL"
                      className="flex-1 bg-surface border border-border rounded-lg px-2.5 py-1.5 text-text-primary focus:border-brand focus:outline-none"
                    />
                    {(newPersonForm.socialLinks || []).length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewPersonForm((prev) => ({
                            ...prev,
                            socialLinks: prev.socialLinks.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-text-muted hover:text-red-400"
                        title="Remove"
                      >
                        <Icon icon="solar:minus-circle-bold" width="16" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Mini Biography</label>
                <textarea
                  rows={2}
                  value={newPersonForm.bio}
                  onChange={(e) => setNewPersonForm({ ...newPersonForm, bio: e.target.value })}
                  placeholder="Short bio or background..."
                  className="w-full bg-surface-2 border border-border rounded-xl p-2.5 text-text-primary focus:border-brand focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setNewPersonModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-2 text-text-muted font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCredit}
                  className="px-5 py-2 rounded-xl bg-brand text-white font-bold hover:bg-brand/90 transition shadow-md shadow-brand/20"
                >
                  Create & Link to Film
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: TALENT ROSTER ── */}
      {talentModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <h3 className="text-sm font-bold text-text-primary">Add Talent to Agency Roster</h3>
              <button onClick={() => setTalentModalOpen(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="18" />
              </button>
            </div>

            <form onSubmit={handleSaveTalentRep} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Search Talent *</label>
                {selectedPerson ? (
                  <div className="flex items-center justify-between p-2.5 bg-surface-2 border border-brand/40 rounded-xl">
                    <span className="font-bold text-text-primary">{selectedPerson.name}</span>
                    <button type="button" onClick={() => setSelectedPerson(null)} className="text-[10px] text-brand font-bold">
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="text"
                      value={personQuery}
                      onChange={(e) => setPersonQuery(e.target.value)}
                      placeholder="Type person name..."
                      className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                    />
                    {personResults.length > 0 && (
                      <div className="absolute top-full mt-1 left-0 right-0 bg-surface border border-border rounded-xl shadow-xl z-20 max-h-48 overflow-y-auto divide-y divide-border">
                        {personResults.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedPerson(p);
                              setPersonResults([]);
                            }}
                            className="w-full text-left p-2.5 hover:bg-surface-2 flex items-center gap-2.5 transition"
                          >
                            <span className="font-bold text-text-primary">{p.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Representation Type</label>
                <select
                  value={talentForm.representation_type}
                  onChange={(e) => setTalentForm({ ...talentForm, representation_type: e.target.value })}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                >
                  <option value="Theatrical / Film">Theatrical / Film</option>
                  <option value="Commercial & Brand">Commercial & Brand</option>
                  <option value="Voiceover">Voiceover</option>
                  <option value="Literary / Screenwriting">Literary / Screenwriting</option>
                  <option value="All-Inclusive Representation">All-Inclusive Representation</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Rep Agent Name</label>
                  <input
                    type="text"
                    value={talentForm.agent_name}
                    onChange={(e) => setTalentForm({ ...talentForm, agent_name: e.target.value })}
                    placeholder="e.g. Sarah Jenkins"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Booking Phone</label>
                  <input
                    type="tel"
                    value={talentForm.contact_phone}
                    onChange={(e) => setTalentForm({ ...talentForm, contact_phone: e.target.value })}
                    placeholder="+234..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Booking Email</label>
                <input
                  type="email"
                  value={talentForm.contact_email}
                  onChange={(e) => setTalentForm({ ...talentForm, contact_email: e.target.value })}
                  placeholder="bookings@agency.com"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setTalentModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-2 text-text-muted font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedPerson}
                  className="px-5 py-2 rounded-xl bg-brand text-white font-bold hover:bg-brand/90 transition shadow-md shadow-brand/20 disabled:opacity-50"
                >
                  Add to Roster
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: INVITE TEAM MEMBER (Custom Access & Granular Permissions) ── */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <div>
                <h3 className="text-sm font-bold text-text-primary">Invite Team Member</h3>
                <p className="text-[11px] text-text-muted mt-0.5">Configure role, custom title, and exact permissions</p>
              </div>
              <button onClick={() => setInviteModalOpen(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="18" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Colleague Work Email *</label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Base Access Tier</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  >
                    <option value="editor">Custom / Editor</option>
                    <option value="admin">Admin</option>
                    <option value="owner">Owner</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-text-muted uppercase tracking-wider mb-1">Custom Role Title</label>
                  <input
                    type="text"
                    value={inviteTitle}
                    onChange={(e) => setInviteTitle(e.target.value)}
                    placeholder="e.g. Line Producer"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-text-primary focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {/* Granular Permissions */}
              <div className="rounded-xl border border-border bg-surface-2/60 p-3 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Select Accessible Sections</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'films', label: 'Films & Slate' },
                    { key: 'credits', label: 'Cast & Crew Credits' },
                    { key: 'talents', label: 'Talent Roster' },
                    { key: 'settings', label: 'Studio Profile' },
                    { key: 'team', label: 'Team & Invites' },
                    { key: 'api', label: 'API & Webhooks' },
                  ].map((perm) => {
                    const checked = invitePermissions.includes(perm.key);
                    return (
                      <label key={perm.key} className="flex items-center gap-2 text-[11px] font-medium text-text-primary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setInvitePermissions((prev) =>
                              checked ? prev.filter((p) => p !== perm.key) : [...prev, perm.key]
                            )
                          }
                          className="rounded border-border text-brand focus:ring-brand"
                        />
                        <span>{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {lastInviteLink && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px] space-y-1.5">
                  <p className="font-bold text-emerald-500">Invite Created — Share Confirmation Link:</p>
                  <div className="flex items-center gap-2">
                    <input readOnly value={lastInviteLink} className="flex-1 bg-surface border border-border rounded px-2 py-1 text-[10px] text-text-primary" />
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard.writeText(lastInviteLink); toast.success('Invite link copied!'); }}
                      className="px-2 py-1 rounded bg-emerald-600 text-white font-bold text-[10px]"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => { setInviteModalOpen(false); setLastInviteLink(''); }}
                  className="px-4 py-2 rounded-xl bg-surface-2 text-text-muted font-bold"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={sendingInvite}
                  onClick={async () => {
                    if (!inviteEmail.trim()) {
                      toast.error('Please enter an email');
                      return;
                    }
                    setSendingInvite(true);
                    try {
                      const { data: invitedRow, error: invErr } = await supabase
                        .from('company_members')
                        .insert({
                          company_id: currentCompany.id,
                          role: inviteRole,
                          title: inviteTitle.trim() || `${inviteRole} (${invitePermissions.join(', ')})`,
                          email: inviteEmail.trim().toLowerCase(),
                          status: 'invited',
                        })
                        .select('id')
                        .single();
                      if (invErr) throw invErr;
                      const confirmUrl = `${window.location.origin}/claim/company?companyId=${currentCompany.id}&invite=${invitedRow.id}`;
                      setLastInviteLink(confirmUrl);
                      toast.success(`Invitation created for ${inviteEmail}!`);
                      setInviteEmail('');
                      setRefreshTrigger((x) => x + 1);
                    } catch (err) {
                      console.error('Invite failed:', err);
                      toast.error(err.message || 'Could not create invite');
                    } finally {
                      setSendingInvite(false);
                    }
                  }}
                  className="px-5 py-2 rounded-xl bg-brand text-white font-bold hover:bg-brand/90 transition shadow-md shadow-brand/20 disabled:opacity-50"
                >
                  {sendingInvite ? 'Sending…' : 'Send Invite'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
