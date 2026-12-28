import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { detectPlatform, platformFor, resolveSocialUrl, GENERIC_LINK, SOCIAL_PLATFORMS } from '../../lib/socialPlatforms';
import { fetchPortfolioByHandle, savePortfolio, sanitizeHandle, formatVideoEmbed, isDirectVideoUrl } from '../../lib/portfolioClient';
import { uploadMediaFileToCloudflare } from '../../lib/cloudflareMediaUpload';
import MediaUploadField from '../ui/MediaUploadField';
import BioLinkImportModal from '../shared/BioLinkImportModal';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { supabase } from '../../lib/supabase';
import { authHeaders } from '../../lib/apiAuth';

const THEME_OPTIONS = [
  {
    id: 'heritage',
    name: 'Nollywood Heritage',
    tag: 'African Geometric & Vintage Camera',
    bg: '#0a0604',
    cardBg: '#120a06',
    glowColor: 'rgba(255, 90, 31, 0.45)',
    accent: '#FF5A1F',
    ring: 'ring-brand',
    border: 'border-brand/50',
    textAccent: 'text-amber-400',
    buttonBg: '#FF5A1F',
    buttonText: '#000000',
    previewTop: '/skins/heritage-hero.png',
  },
  {
    id: 'noir',
    name: 'Muvi Noir',
    tag: '35mm Celluloid & Amber Glow',
    bg: '#08090b',
    cardBg: '#101319',
    glowColor: 'rgba(255, 90, 31, 0.4)',
    accent: '#FF5A1F',
    ring: 'ring-brand',
    border: 'border-brand/50',
    textAccent: 'text-brand',
    buttonBg: '#FF5A1F',
    buttonText: '#ffffff',
    previewTop: '/skins/noir-hero.png',
  },
  {
    id: 'cyan',
    name: 'Cyber Neon',
    tag: 'Electric Cyan & Lagos Nightlife',
    bg: '#040a12',
    cardBg: '#08121f',
    glowColor: 'rgba(0, 229, 255, 0.4)',
    accent: '#00E5FF',
    ring: 'ring-cyan-400',
    border: 'border-cyan-400/50',
    textAccent: 'text-cyan-400',
    buttonBg: '#00E5FF',
    buttonText: '#040a12',
    previewTop: '/skins/cyan-hero.png',
  },
  {
    id: 'velvet',
    name: 'Red Carpet Velvet',
    tag: 'Crimson Premiere & Gold',
    bg: '#0d0508',
    cardBg: '#18080f',
    glowColor: 'rgba(225, 29, 72, 0.4)',
    accent: '#E11D48',
    ring: 'ring-rose-500',
    border: 'border-rose-500/50',
    textAccent: 'text-rose-400',
    buttonBg: '#E11D48',
    buttonText: '#ffffff',
    previewTop: '/skins/velvet-hero.png',
  },
  {
    id: 'amethyst',
    name: 'Imperial Amethyst',
    tag: 'African Royalty & Deep Purple',
    bg: '#0c0512',
    cardBg: '#150821',
    glowColor: 'rgba(168, 85, 247, 0.4)',
    accent: '#A855F7',
    ring: 'ring-purple-500',
    border: 'border-purple-500/50',
    textAccent: 'text-purple-400',
    buttonBg: '#A855F7',
    buttonText: '#ffffff',
    previewTop: '/skins/amethyst-hero.png',
  },
  {
    id: 'emerald',
    name: 'Nollywood Emerald',
    tag: 'Verdant Forest & African Gold',
    bg: '#040f09',
    cardBg: '#081810',
    glowColor: 'rgba(16, 185, 129, 0.4)',
    accent: '#10B981',
    ring: 'ring-emerald-500',
    border: 'border-emerald-500/50',
    textAccent: 'text-emerald-400',
    buttonBg: '#10B981',
    buttonText: '#000000',
    previewTop: '/skins/emerald-hero.png',
  },
  {
    id: 'sapphire',
    name: 'Midnight Sapphire',
    tag: 'Deep Cinema Blue & 35mm',
    bg: '#030714',
    cardBg: '#070f24',
    glowColor: 'rgba(59, 130, 246, 0.4)',
    accent: '#3B82F6',
    ring: 'ring-blue-500',
    border: 'border-blue-500/50',
    textAccent: 'text-blue-400',
    buttonBg: '#3B82F6',
    buttonText: '#ffffff',
    previewTop: '/skins/sapphire-hero.png',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Cinema',
    tag: 'Minimal Slate & Gunmetal',
    bg: '#090a0d',
    cardBg: '#111318',
    glowColor: 'rgba(255, 255, 255, 0.25)',
    accent: '#94A3B8',
    ring: 'ring-slate-400',
    border: 'border-slate-400/50',
    textAccent: 'text-slate-300',
    buttonBg: '#ffffff',
    buttonText: '#000000',
    previewTop: '/skins/obsidian-hero.png',
  },
  {
    id: 'ivory',
    name: 'Studio Ivory',
    tag: 'Clean Light & Editorial',
    isLight: true,
    bg: '#FAF9F6',
    cardBg: '#FFFFFF',
    glowColor: 'rgba(255, 90, 31, 0.14)',
    accent: '#FF5A1F',
    ring: 'ring-brand',
    border: 'border-brand/50',
    textAccent: 'text-brand',
    buttonBg: '#FF5A1F',
    buttonText: '#FFFFFF',
    previewTop: null,
  },
  {
    id: 'paper',
    name: 'Minimal Paper',
    tag: 'Crisp White & Monochrome',
    isLight: true,
    bg: '#FFFFFF',
    cardBg: '#F4F4F5',
    glowColor: 'rgba(17, 24, 39, 0.08)',
    accent: '#111827',
    ring: 'ring-zinc-900',
    border: 'border-zinc-900/40',
    textAccent: 'text-zinc-900',
    buttonBg: '#111827',
    buttonText: '#FFFFFF',
    previewTop: null,
  },
];

const LAYOUT_OPTIONS = [
  { id: 'classic', label: 'Classic', desc: 'Centered circular portrait' },
  { id: 'hero', label: 'Hero', desc: 'Full-bleed cinematic portrait' },
  { id: 'banner', label: 'Banner', desc: 'Cover banner with avatar' },
  { id: 'cutout', label: 'Cutout', desc: 'Modern badge framing' },
  { id: 'shape', label: 'Shape', desc: 'Geometric squircle frame' },
];

/**
 * Icon for a saved link. Delegates to the shared registry so the editor
 * preview and the public portfolio page can never disagree.
 *
 * The previous implementation substring-matched `url + title`, so an article
 * titled "my instagram tips" was given the Instagram mark. Detection is now on
 * the URL host only.
 */
export default function PortfolioEditorModal({ isOpen = true, onClose, person, onSaved, isInline = false }) {
  useBodyScrollLock(isOpen && !isInline);
  const scrollBodyRef = useRef(null);
  const [activeTab, setActiveTab] = useState('header'); // 'header' | 'themes' | 'content' | 'contact'
  const [themeSubTab, setThemeSubTab] = useState('curated'); // 'curated' | 'custom'
  const [mobilePane, setMobilePane] = useState('editor'); // 'editor' | 'preview'
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Featured films search & filter
  const [filmSearch, setFilmSearch] = useState('');
  const [filmFilter, setFilmFilter] = useState('all'); // 'all' | 'selected' | 'recent'

  // Core portfolio state
  const [portfolio, setPortfolio] = useState({
    handle: '',
    tagline: '',
    bio_statement: '',
    featured_reel_url: '',
    featured_film_ids: [],
    custom_links: [],
    inquiry_email: '',
    inquiry_phone: '',
    epk_pdf_url: '',
    theme_preset: 'muvi',
    accent_color: '#FF5A1F',
    header_layout: 'hero',
    avatar_override: '',
    is_published: true,
    show_metrics: true,
    show_box_office: true,
    show_youtube_views: true,
    filmography_order: [],
  });

  const handleShuffleTheme = () => {
    const otherThemes = THEME_OPTIONS.filter((t) => t.id !== portfolio.theme_preset);
    const randomTheme = otherThemes[Math.floor(Math.random() * otherThemes.length)] || THEME_OPTIONS[0];
    setPortfolio((prev) => ({
      ...prev,
      theme_preset: randomTheme.id,
      accent_color: randomTheme.accent,
    }));
    toast.success(`Theme switched to ${randomTheme.name}!`);
  };

  const [availableFilms, setAvailableFilms] = useState([]);
  const [newLink, setNewLink] = useState({ title: '', url: '' });
  const [showBioImport, setShowBioImport] = useState(false);

  const handleApplyBioImport = (imported) => {
    setPortfolio((prev) => {
      const existingLinks = Array.isArray(prev.custom_links) ? prev.custom_links : [];
      const seen = new Set(existingLinks.map((l) => String(l.url || '').trim().toLowerCase().replace(/\/+$/, '')));
      const additions = [];
      for (const s of imported.socials || []) {
        const key = String(s.url || '').trim().toLowerCase().replace(/\/+$/, '');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        additions.push({
          id: `${Date.now()}_${additions.length}_s`,
          title: s.label || 'Social',
          url: s.url,
          platform: s.platform || detectPlatform(s.url)?.key || null,
        });
      }
      for (const l of imported.links || []) {
        const key = String(l.url || '').trim().toLowerCase().replace(/\/+$/, '');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        additions.push({
          id: `${Date.now()}_${additions.length}_l`,
          title: l.title || 'Link',
          url: l.url,
          platform: l.platform || detectPlatform(l.url)?.key || null,
        });
      }

      return {
        ...prev,
        bio_statement: imported.profile?.bio
          ? String(imported.profile.bio).slice(0, 160)
          : prev.bio_statement,
        tagline: !prev.tagline && imported.profile?.bio
          ? String(imported.profile.bio).split('.')[0].slice(0, 50)
          : prev.tagline,
        avatar_override: imported.profile?.avatarUrl || prev.avatar_override,
        featured_reel_url: imported.reel?.url || prev.featured_reel_url,
        inquiry_email: imported.contact?.email || prev.inquiry_email,
        inquiry_phone: imported.contact?.phone || prev.inquiry_phone,
        custom_links: [...existingLinks, ...additions],
      };
    });
  };

  // Photo gallery picker state
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [uploadingNewPhoto, setUploadingNewPhoto] = useState(false);

  // Escape key handler
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Load portfolio data
  useEffect(() => {
    if (!isOpen || !person?.slug) return;
    setLoading(true);

    fetchPortfolioByHandle(person.slug)
      .then((res) => {
        if (res) {
          const links = res.portfolio.custom_links || [];
          // Extract layout and customization preferences if stored in metadata
          const metaLink = links.find((l) => l._meta === 'layout');
          const headerLayout = metaLink?.layout || 'hero';
          const avatarOverride = metaLink?.avatar || '';
          const showMetrics = metaLink?.show_metrics !== false;
          const showBoxOffice = metaLink?.show_box_office !== false;
          const showYoutubeViews = metaLink?.show_youtube_views !== false;
          const filmographyOrder = Array.isArray(metaLink?.filmography_order) && metaLink.filmography_order.length > 0
            ? metaLink.filmography_order
            : (res.allFilms || []).slice(0, 5).map((f) => f.id);

          setPortfolio({
            handle: res.portfolio.handle || person.slug,
            tagline: res.portfolio.tagline || person.bio?.split('.')[0] || '',
            bio_statement: res.portfolio.bio_statement || person.bio || '',
            featured_reel_url: res.portfolio.featured_reel_url || '',
            featured_film_ids: (res.portfolio.featured_film_ids || []).slice(0, 3),
            custom_links: links.filter((l) => !l._meta),
            inquiry_email: res.portfolio.inquiry_email || person.booking_email || '',
            inquiry_phone: res.portfolio.inquiry_phone || person.booking_phone || '',
            epk_pdf_url: res.portfolio.epk_pdf_url || '',
            theme_preset: res.portfolio.theme_preset || 'muvi',
            accent_color: res.portfolio.accent_color || '#FF5A1F',
            header_layout: headerLayout,
            avatar_override: avatarOverride,
            is_published: res.portfolio.is_published ?? true,
            show_metrics: showMetrics,
            show_box_office: showBoxOffice,
            show_youtube_views: showYoutubeViews,
            filmography_order: filmographyOrder,
          });
          setAvailableFilms(res.allFilms || []);
        }
      })
      .catch((err) => {
        console.error('Failed to load portfolio:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isOpen, person]);

  // Fetch actor gallery photos when picker is opened
  const handleOpenPhotoPicker = async () => {
    setShowPhotoPicker(true);
    setLoadingGallery(true);
    try {
      const photos = [];

      // 1. Fetch from person_media
      if (person?.id) {
        const { data: mediaData } = await supabase
          .from('person_media')
          .select('*')
          .eq('person_id', person.id)
          .eq('media_type', 'photo')
          .order('created_at', { ascending: false });

        if (mediaData && mediaData.length > 0) {
          mediaData.forEach((m) => {
            if (m.url && !photos.some((p) => p.url === m.url)) {
              photos.push({
                id: m.id,
                url: m.url,
                thumbnail: m.thumbnail_url || m.url,
                title: m.title || 'Portfolio Photo',
                is_primary: m.is_primary,
              });
            }
          });
        }
      }

      // 2. Fetch from person highlights
      const highlights = person?.youtube_stats?.instagram_highlights || [];
      if (Array.isArray(highlights)) {
        highlights.forEach((h, idx) => {
          const imgUrl = h.url || h.thumbnail;
          if (imgUrl && !photos.some((p) => p.url === imgUrl)) {
            photos.push({
              id: `hl_${idx}`,
              url: imgUrl,
              thumbnail: imgUrl,
              title: h.title || 'Highlight Photo',
              is_primary: !!h.is_primary,
            });
          }
        });
      }

      // 3. Fallback to existing photo_url
      if (person?.photo_url && !photos.some((p) => p.url === person.photo_url)) {
        photos.unshift({
          id: 'primary_current',
          url: person.photo_url,
          thumbnail: person.photo_url,
          title: 'Current Headshot',
          is_primary: true,
        });
      }

      setGalleryPhotos(photos);
    } catch (err) {
      console.error('Error fetching gallery:', err);
    } finally {
      setLoadingGallery(false);
    }
  };

  // Select an existing photo from the gallery
  const handleSelectGalleryPhoto = (photoUrl) => {
    setPortfolio((prev) => ({ ...prev, avatar_override: photoUrl }));
    setShowPhotoPicker(false);
    toast.success('Profile image updated in live preview!');
  };

  // Upload a brand new photo
  const handleUploadNewPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file (JPEG, PNG, WebP)');
      return;
    }

    setUploadingNewPhoto(true);
    try {
      const { url: uploadedUrl } = await uploadMediaFileToCloudflare(file, {
        scope: 'portfolio-avatar',
        accept: 'image',
      });
      setPortfolio((prev) => ({ ...prev, avatar_override: uploadedUrl }));

      // Also persist to person_media
      try {
        await supabase.from('person_media').insert({
          person_id: person.id,
          media_type: 'photo',
          category: 'headshot',
          title: file.name.replace(/\.[^/.]+$/, ''),
          url: uploadedUrl,
          thumbnail_url: uploadedUrl,
          status: 'pending',
        });
      } catch (err) {
        console.warn('Note on person_media insert:', err);
      }

      setShowPhotoPicker(false);
      toast.success('Photo uploaded to Cloudflare and set as portfolio image!');
    } catch (err) {
      console.error('Upload failed:', err);
      toast.error(err.message || 'Photo upload failed');
    } finally {
      setUploadingNewPhoto(false);
    }
  };

  if (!isOpen) return null;

  const currentTheme = THEME_OPTIONS.find((t) => t.id === portfolio.theme_preset) || THEME_OPTIONS[0];
  const activeAvatar = portfolio.avatar_override || person.photo_url || '/images/person-placeholder.png';
  const liveUrl = `${window.location.origin}/@${sanitizeHandle(portfolio.handle || person.slug)}`;
  const videoPreview = formatVideoEmbed(portfolio.featured_reel_url);

  const validFeaturedIds = useMemo(
    () => (portfolio.featured_film_ids || []).filter((id) => availableFilms.some((f) => f.id === id)).slice(0, 3),
    [portfolio.featured_film_ids, availableFilms]
  );

  const handleToggleFilm = (filmId) => {
    const current = validFeaturedIds;
    if (current.includes(filmId)) {
      setPortfolio({ ...portfolio, featured_film_ids: current.filter((id) => id !== filmId) });
    } else {
      if (current.length >= 3) {
        toast.error('You can select up to 3 showcase films for the straight line row.');
        return;
      }
      setPortfolio({ ...portfolio, featured_film_ids: [...current, filmId] });
    }
  };

  const handleMoveFilmOrder = (filmId, direction) => {
    const current = [...validFeaturedIds];
    const idx = current.indexOf(filmId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= current.length) return;
    const temp = current[idx];
    current[idx] = current[targetIdx];
    current[targetIdx] = temp;
    setPortfolio({ ...portfolio, featured_film_ids: current });
  };

  const handleMoveFilmographyOrder = (filmId, direction) => {
    const current = [...(portfolio.filmography_order || [])];
    const idx = current.indexOf(filmId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= current.length) return;
    const temp = current[idx];
    current[idx] = current[targetIdx];
    current[targetIdx] = temp;
    setPortfolio({ ...portfolio, filmography_order: current });
  };

  const handleToggleFilmographyOrder = (filmId) => {
    const current = portfolio.filmography_order || [];
    if (current.includes(filmId)) {
      if (current.length <= 1) {
        toast.error('Keep at least 1 film in your filmography showcase.');
        return;
      }
      setPortfolio({ ...portfolio, filmography_order: current.filter((id) => id !== filmId) });
    } else {
      if (current.length >= 5) {
        toast.error('Top filmography display holds 5 titles.');
        return;
      }
      setPortfolio({ ...portfolio, filmography_order: [...current, filmId] });
    }
  };

  const filteredFilms = useMemo(() => {
    return (availableFilms || []).filter((film) => {
      const q = filmSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (film.title && film.title.toLowerCase().includes(q)) ||
        (film.roles && film.roles.some((r) => r.toLowerCase().includes(q))) ||
        (film.year && film.year.toString().includes(q));

      if (!matchesSearch) return false;

      if (filmFilter === 'selected') {
        return validFeaturedIds.includes(film.id);
      }
      if (filmFilter === 'recent') {
        return film.year && Number(film.year) >= 2022;
      }
      return true;
    });
  }, [availableFilms, filmSearch, filmFilter, portfolio.featured_film_ids]);

  const handleAddLink = (preset) => {
    const rawUrl = (preset?.url ?? newLink.url).trim();
    if (!rawUrl) {
      toast.error('Paste a link or handle first.');
      return;
    }
    const targetPlatformKey = preset?.platformKey || newLink.platformKey;
    const presetPlatform = targetPlatformKey
      ? platformFor(targetPlatformKey)
      : platformFor(newLink.title) || platformFor(preset?.title);

    const detected = detectPlatform(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    const matched = presetPlatform || detected;

    let cleanUrl = rawUrl;
    if (matched) {
      cleanUrl = resolveSocialUrl(matched.key, rawUrl) || (rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    } else {
      cleanUrl = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
    }

    const title = (preset?.title ?? newLink.title).trim() || matched?.label || 'Link';
    const updated = [
      ...(portfolio.custom_links || []),
      {
        id: Date.now().toString(),
        title,
        url: cleanUrl,
        platform: matched?.key || null,
      },
    ];
    setPortfolio({ ...portfolio, custom_links: updated });
    setNewLink({ title: '', url: '', platformKey: null });
  };

  const handleRemoveLink = (id) => {
    const updated = (portfolio.custom_links || []).filter((l) => l.id !== id);
    setPortfolio({ ...portfolio, custom_links: updated });
  };

  const handleSave = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setSaving(true);

    // Embed header layout and customization preferences in custom_links metadata
    const cleanLinks = (portfolio.custom_links || []).filter((l) => !l._meta);
    const linksWithMeta = [
      ...cleanLinks,
      {
        _meta: 'layout',
        layout: portfolio.header_layout || 'hero',
        avatar: portfolio.avatar_override || '',
        show_metrics: portfolio.show_metrics !== false,
        show_box_office: portfolio.show_box_office !== false,
        show_youtube_views: portfolio.show_youtube_views !== false,
        filmography_order: portfolio.filmography_order || [],
      },
    ];

    const res = await savePortfolio({
      ...portfolio,
      featured_film_ids: (portfolio.featured_film_ids || []).slice(0, 3),
      custom_links: linksWithMeta,
      person_id: person.id,
      handle: sanitizeHandle(portfolio.handle || person.slug),
    });

    setSaving(false);
    if (!res.success) {
      toast.error(res.error || 'Failed to save portfolio settings.');
    } else {
      toast.success('Portfolio updated and published!');
      if (onSaved) onSaved(res.data);
      if (onClose) onClose();
    }
  };

  const handleWheelCapture = (e) => {
    if (scrollBodyRef.current && !scrollBodyRef.current.contains(e.target)) {
      scrollBodyRef.current.scrollTop += e.deltaY;
      e.preventDefault();
    }
  };

  const studioCard = (
    <div
      data-lenis-prevent="true"
      style={{ overscrollBehavior: 'contain' }}
      className={`w-full flex flex-col rounded-3xl border border-border bg-surface shadow-2xl relative ${
        isInline ? 'overflow-visible' : 'max-w-6xl max-h-[94vh] overflow-hidden overscroll-contain'
      }`}
    >
      {/* Top Studio Bar */}
      <div className="px-5 py-3.5 border-b border-border bg-surface flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand/10 text-brand shrink-0">
            <Icon icon="solar:link-circle-bold" width="18" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-text-primary tracking-tight truncate">
                Creator Link Studio
              </h2>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[9px] font-mono font-bold text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Sync
              </span>
            </div>
            <p className="text-[10px] text-text-muted truncate font-mono">
              {liveUrl}
            </p>
          </div>
        </div>

        {/* Right Actions: Mobile toggle + Share + Top Save + Close */}
        <div className="flex items-center gap-2">
          {/* Mobile View Toggle */}
          <div className="flex lg:hidden bg-surface-2 rounded-xl p-0.5 border border-border text-xs font-bold">
            <button
              type="button"
              onClick={() => setMobilePane('editor')}
              className={`px-2.5 py-1 rounded-lg transition ${
                mobilePane === 'editor' ? 'bg-brand text-white' : 'text-text-muted'
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 ${
                mobilePane === 'preview' ? 'bg-brand text-white' : 'text-text-muted'
              }`}
            >
              <Icon icon="solar:smartphone-bold" width="12" />
              Preview
            </button>
          </div>

          <a
            href={liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-surface-2 hover:bg-surface-2 text-text-secondary hover:text-text-primary text-xs font-semibold transition"
          >
            <span>View Public</span>
            <Icon icon="solar:arrow-right-up-linear" width="13" />
          </a>

          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) {
                navigator.clipboard.writeText(liveUrl);
                toast.success('Portfolio link copied to clipboard!');
              }
            }}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-surface-2 hover:bg-surface-2 text-text-secondary hover:text-text-primary text-xs font-semibold transition"
            title="Share portfolio"
          >
            <Icon icon="solar:share-bold" width="13" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold shadow-lg shadow-brand/20 transition disabled:opacity-50"
          >
            <Icon icon="solar:diskette-bold" width="15" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>

          {!isInline && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-xl bg-surface-2 hover:bg-surface-2 text-text-muted hover:text-text-primary transition"
              title="Close modal"
            >
              <Icon icon="solar:close-circle-bold" width="18" />
            </button>
          )}
        </div>
      </div>

        {/* Studio Body: Split View (Editor on Left, Live Phone Mockup on Right) */}
        <div className={isInline ? "w-full" : "flex-1 flex overflow-hidden min-h-0"}>
          <div className={isInline ? "grid grid-cols-1 lg:grid-cols-12 gap-8 items-start p-4 sm:p-6" : "flex-1 flex overflow-hidden min-h-0 w-full"}>
            {/* LEFT: Editor Panel */}
            <div
              ref={isInline ? undefined : scrollBodyRef}
              data-lenis-prevent="true"
              className={
                isInline
                  ? `lg:col-span-7 xl:col-span-8 space-y-6 ${mobilePane === 'preview' ? 'hidden lg:block' : 'block'}`
                  : `flex-1 flex flex-col overflow-y-auto overscroll-contain custom-scrollbar ${mobilePane === 'preview' ? 'hidden lg:flex' : 'flex'}`
              }
            >
              {/* Linktree-Style Tab Navigation */}
              <div className={`pb-2 border-b border-hairline flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 ${isInline ? 'px-1' : 'px-6 pt-4'}`}>
              <button
                type="button"
                onClick={() => setShowBioImport(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap border border-brand/35 bg-brand/10 text-brand hover:bg-brand/15 transition cursor-pointer shrink-0 mr-1"
              >
                <Icon icon="solar:import-bold" width="14" />
                <span>Import Linktree</span>
              </button>
              {[
                { id: 'header', label: 'Header & Bio', icon: 'solar:user-bold' },
                { id: 'showcase', label: 'Showcase & Metrics', icon: 'solar:clapperboard-play-bold' },
                { id: 'themes', label: 'Themes & Skin', icon: 'solar:palette-bold' },
                { id: 'content', label: 'Links & Reels', icon: 'solar:link-round-bold' },
                { id: 'contact', label: 'Booking & EPK', icon: 'solar:mailbox-bold' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-brand/10 text-brand border border-brand/30 shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-surface-2 border border-transparent'
                  }`}
                >
                  <Icon icon={tab.icon} width="14" />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {loading ? (
              <div className="py-24 text-center text-xs font-mono text-text-muted uppercase tracking-widest">
                Loading portfolio settings...
              </div>
            ) : (
              <div className="p-6 space-y-6 flex-1">
                {/* TAB 1: HEADER & BIO */}
                {activeTab === 'header' && (
                  <div className="space-y-6 animate-fade-in">
                    {/* Profile Image & Gallery Picker */}
                    <div className="p-4 rounded-2xl border border-border bg-surface-2/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <img
                            src={activeAvatar}
                            alt="Avatar"
                            className="w-16 h-16 rounded-2xl border-2 border-border object-cover shadow-lg"
                          />
                          <button
                            type="button"
                            onClick={handleOpenPhotoPicker}
                            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-brand text-white flex items-center justify-center shadow hover:bg-brand-hover transition"
                            title="Choose from Photos"
                          >
                            <Icon icon="solar:pen-bold" width="12" />
                          </button>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-text-primary">Profile Portrait</p>
                          <p className="text-[11px] text-text-muted mt-0.5">
                            Select from your uploaded portfolio photos or add a new shot.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleOpenPhotoPicker}
                          className="px-3.5 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-text-primary text-xs font-bold transition flex items-center gap-1.5"
                        >
                          <Icon icon="solar:gallery-bold" width="14" className="text-brand" />
                          <span>Choose from Photos</span>
                        </button>
                        <label className="px-3.5 py-2 rounded-xl border border-border bg-surface-2 hover:bg-surface-2 text-text-secondary hover:text-text-primary text-xs font-bold transition cursor-pointer flex items-center gap-1.5">
                          <Icon icon="solar:upload-track-2-bold" width="14" />
                          <span>Upload New</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleUploadNewPhoto}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Photo Picker Modal Sheet */}
                    {showPhotoPicker && (
                      <div className="p-4 rounded-2xl border border-brand/30 bg-surface space-y-3 animate-fade-in">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Icon icon="solar:gallery-bold" className="text-brand" width="16" />
                            <h4 className="text-xs font-bold text-text-primary">Your Photo Gallery</h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowPhotoPicker(false)}
                            className="text-xs text-text-muted hover:text-text-primary"
                          >
                            Close
                          </button>
                        </div>

                        {loadingGallery ? (
                          <p className="text-xs text-text-muted font-mono py-4 text-center">Loading gallery...</p>
                        ) : galleryPhotos.length === 0 ? (
                          <div className="text-center py-4">
                            <p className="text-xs text-text-muted">No photos found in your gallery.</p>
                            <label className="inline-block mt-2 px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-bold cursor-pointer hover:bg-brand-hover transition">
                              Upload First Photo
                              <input type="file" accept="image/*" onChange={handleUploadNewPhoto} className="hidden" />
                            </label>
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto custom-scrollbar p-1">
                            {galleryPhotos.map((p) => {
                              const isCurrent = activeAvatar === p.url;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => handleSelectGalleryPhoto(p.url)}
                                  className={`relative group aspect-square rounded-xl overflow-hidden border transition ${
                                    isCurrent ? 'border-brand ring-2 ring-brand' : 'border-border hover:border-brand/40'
                                  }`}
                                >
                                  <img src={p.thumbnail || p.url} alt="" className="w-full h-full object-cover" />
                                  {isCurrent && (
                                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-brand text-white flex items-center justify-center font-bold text-[9px]">
                                      ✓
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Vanity Handle */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider">
                          Vanity Handle * (@username)
                        </label>
                        <span className="text-[10px] font-mono text-text-muted">
                          muvidb.com/@{portfolio.handle || 'username'}
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-2.5 text-xs text-text-muted font-mono">@</span>
                        <input
                          type="text"
                          required
                          value={portfolio.handle}
                          onChange={(e) => setPortfolio({ ...portfolio, handle: sanitizeHandle(e.target.value) })}
                          placeholder="username"
                          className="w-full rounded-xl border border-border bg-surface-2 pl-8 pr-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none font-mono"
                        />
                      </div>
                    </div>

                    {/* Tagline / Title */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider">
                          Title / Tagline
                        </label>
                        <span className="text-[10px] font-mono text-text-muted">
                          {(portfolio.tagline || '').length}/50
                        </span>
                      </div>
                      <input
                        type="text"
                        maxLength={50}
                        value={portfolio.tagline || ''}
                        onChange={(e) => setPortfolio({ ...portfolio, tagline: e.target.value })}
                        placeholder="e.g. Award-winning Director & Visual Storyteller"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                      />
                    </div>

                    {/* Bio Statement */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider">
                          Bio Statement
                        </label>
                        <span className="text-[10px] font-mono text-text-muted">
                          {(portfolio.bio_statement || '').length}/160
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        maxLength={160}
                        value={portfolio.bio_statement || ''}
                        onChange={(e) => setPortfolio({ ...portfolio, bio_statement: e.target.value })}
                        placeholder="Creative Product Designer voyaging around emerging technologies e.g AI, Web3."
                        className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                )}

                {/* TAB: SHOWCASE & METRICS */}
                {activeTab === 'showcase' && (
                  <div className="space-y-6 animate-fade-in">
                    {/* Featured Reel (Upload to Cloudflare OR Paste YouTube / Vimeo Link) */}
                    <div className="rounded-2xl border border-border bg-surface-2/60 p-4 sm:p-5">
                      <MediaUploadField
                        label="Featured Showreel or Teaser"
                        value={portfolio.featured_reel_url || ''}
                        onChange={(nextUrl) => setPortfolio({ ...portfolio, featured_reel_url: nextUrl })}
                        accept="video"
                        scope="showreels"
                        previewVariant="video"
                        placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
                        hint="Upload an MP4/MOV/WebM showreel directly to Cloudflare R2 (up to 150 MB), or paste a YouTube / Vimeo link."
                      />
                    </div>

                    {/* SECTION 1: METRICS VISIBILITY & TOGGLES */}
                    <div className="rounded-2xl border border-border bg-surface-2/60 p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-bold text-text-primary flex items-center gap-2">
                            <Icon icon="solar:chart-square-bold" width="16" className="text-brand" />
                            <span>Performance Metrics Visibility</span>
                          </h4>
                          <p className="text-[11px] text-text-muted mt-0.5">
                            Decide whether performance metrics appear on your Creator Link. You can turn everything off, or choose individual figures.
                          </p>
                        </div>
                        {/* Master Metrics Toggle */}
                        <button
                          type="button"
                          onClick={() => setPortfolio({ ...portfolio, show_metrics: !portfolio.show_metrics })}
                          className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                            portfolio.show_metrics ? 'bg-brand' : 'bg-surface-2'
                          }`}
                          title="Toggle all metrics"
                        >
                          <div
                            className={`w-5 h-5 rounded-full bg-white transition-transform ${
                              portfolio.show_metrics ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Sub-toggles: Cinema Box Office & YouTube Views */}
                      {portfolio.show_metrics && (
                        <div className="pt-3 border-t border-hairline space-y-2.5">
                          {/* Box Office Toggle */}
                          <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2/60 border border-hairline">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
                                <Icon icon="solar:ticket-bold" width="14" />
                              </span>
                              <div>
                                <p className="text-xs font-bold text-text-primary">Cinema Box Office Figures</p>
                                <p className="text-[10px] text-text-muted">Show documented theatrical box office milestones (e.g. ₦420M)</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPortfolio({ ...portfolio, show_box_office: !portfolio.show_box_office })}
                              className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                                portfolio.show_box_office ? 'bg-amber-500' : 'bg-surface-2'
                              }`}
                            >
                              <div
                                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                                  portfolio.show_box_office ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {/* YouTube Views Toggle */}
                          <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2/60 border border-hairline">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center">
                                <Icon icon="simple-icons:youtube" width="14" />
                              </span>
                              <div>
                                <p className="text-xs font-bold text-text-primary">YouTube View Counts</p>
                                <p className="text-[10px] text-text-muted">Show verified digital view totals across your films (e.g. 86M views)</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPortfolio({ ...portfolio, show_youtube_views: !portfolio.show_youtube_views })}
                              className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                                portfolio.show_youtube_views ? 'bg-red-500' : 'bg-surface-2'
                              }`}
                            >
                              <div
                                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                                  portfolio.show_youtube_views ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* SECTION 2: FEATURED SHOWCASE (3 FILMS ON A STRAIGHT LINE) */}
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <label className="text-xs font-bold text-text-primary flex items-center gap-2">
                            <Icon icon="solar:stars-bold" width="15" className="text-brand" />
                            <span>Featured Showcase (3 Titles on a Straight Line)</span>
                          </label>
                          <p className="text-[10px] text-text-muted mt-0.5">
                            Select up to 3 lead works to display side-by-side in a straight row at the top of your Creator Link.
                          </p>
                        </div>
                        <span className="text-xs font-mono text-brand font-black px-2.5 py-1 rounded-full bg-brand/10 border border-brand/20 self-start sm:self-auto shrink-0">
                          {validFeaturedIds.length} / 3 Selected
                        </span>
                      </div>

                      {/* Selected Showcase Row Preview / Order Controls */}
                      {validFeaturedIds.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-2xl bg-brand/[0.04] border border-brand/20">
                          {validFeaturedIds.map((filmId, idx) => {
                            const film = availableFilms.find((f) => f.id === filmId);
                            if (!film) return null;
                            return (
                              <div
                                key={film.id}
                                className="relative rounded-xl border border-border bg-surface-2 p-2.5 flex flex-col justify-between overflow-hidden shadow-sm"
                              >
                                <div className="flex items-center gap-2 mb-2">
                                  <div className="w-10 h-14 rounded-lg overflow-hidden bg-black shrink-0 border border-border">
                                    {film.poster_url ? (
                                      <img src={film.poster_url} alt="" className="w-full h-full object-cover" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-[8px] text-zinc-600 font-bold">
                                        Poster
                                      </div>
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <span className="text-[9px] font-mono font-bold text-brand block">
                                      Slot #{idx + 1}
                                    </span>
                                    <p className="text-xs font-bold text-text-primary truncate">{film.title}</p>
                                    <p className="text-[10px] text-text-muted truncate">{film.year || 'Film'}</p>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between pt-1.5 border-t border-hairline">
                                  <div className="flex items-center gap-1">
                                    {idx > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveFilmOrder(film.id, -1)}
                                        className="p-1 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary transition"
                                        title="Move Left / Earlier"
                                      >
                                        <Icon icon="solar:arrow-left-linear" width="12" />
                                      </button>
                                    )}
                                    {idx < validFeaturedIds.length - 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveFilmOrder(film.id, 1)}
                                        className="p-1 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary transition"
                                        title="Move Right / Later"
                                      >
                                        <Icon icon="solar:arrow-right-linear" width="12" />
                                      </button>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFilm(film.id)}
                                    className="text-[10px] text-red-400 hover:text-red-300 font-semibold px-1.5 py-0.5 rounded hover:bg-red-500/10 transition"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Film Search & Selection for Showcase */}
                      <div className="space-y-2 pt-1">
                        <div className="relative">
                          <Icon icon="solar:magnifer-linear" className="absolute left-3 top-2.5 text-text-muted" width="15" />
                          <input
                            type="text"
                            value={filmSearch}
                            onChange={(e) => setFilmSearch(e.target.value)}
                            placeholder="Search catalogue to add showcase titles..."
                            className="w-full rounded-xl border border-border bg-surface-2 pl-9 pr-8 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                          />
                          {filmSearch && (
                            <button
                              type="button"
                              onClick={() => setFilmSearch('')}
                              className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-primary"
                            >
                              <Icon icon="solar:close-circle-bold" width="14" />
                            </button>
                          )}
                        </div>

                        <div className="max-h-56 overflow-y-auto rounded-2xl border border-border bg-surface-2/60 p-2 space-y-1.5 custom-scrollbar">
                          {filteredFilms.length === 0 ? (
                            <div className="py-6 text-center text-xs text-text-muted font-medium">
                              No matching titles found.
                            </div>
                          ) : (
                            filteredFilms.map((film) => {
                              const isChecked = validFeaturedIds.includes(film.id);
                              const idx = validFeaturedIds.indexOf(film.id);
                              return (
                                <div
                                  key={film.id}
                                  onClick={() => handleToggleFilm(film.id)}
                                  className={`group p-2 rounded-xl cursor-pointer flex items-center justify-between gap-3 transition border ${
                                    isChecked
                                      ? 'bg-brand/10 border-brand/40 shadow-sm'
                                      : 'bg-surface-2/60 border-hairline hover:bg-surface-2'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span
                                      className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 text-[9px] font-black ${
                                        isChecked ? 'bg-brand text-white' : 'border border-border text-transparent'
                                      }`}
                                    >
                                      ✓
                                    </span>
                                    <div className="w-8 h-11 rounded overflow-hidden bg-surface-2 shrink-0 border border-border">
                                      {film.poster_url && (
                                        <img src={film.poster_url} alt="" className="w-full h-full object-cover" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-text-primary truncate">{film.title}</p>
                                      <p className="text-[10px] text-text-muted truncate">{film.year} · {film.roles?.join(', ')}</p>
                                    </div>
                                  </div>
                                  {isChecked ? (
                                    <span className="text-[10px] font-mono font-bold text-brand bg-brand/10 border border-brand/20 px-2 py-0.5 rounded-full">
                                      Slot #{idx + 1}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-text-muted group-hover:text-brand font-medium">
                                      Select
                                    </span>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* SECTION 3: COMPLETE FILMOGRAPHY TOP 5 ORDER */}
                    <div className="space-y-3 pt-3 border-t border-border">
                      <div>
                        <label className="text-xs font-bold text-text-primary flex items-center gap-2">
                          <Icon icon="solar:clapperboard-bold" width="15" className="text-brand" />
                          <span>Top 5 Filmography Order</span>
                        </label>
                        <p className="text-[10px] text-text-muted mt-0.5">
                          Arrange which 5 films appear first on your public filmography timeline. Visitors can click "View All" to expand the rest.
                        </p>
                      </div>

                      <div className="space-y-1.5 p-3 rounded-2xl bg-surface-2/60 border border-border">
                        {(portfolio.filmography_order || []).slice(0, 5).map((filmId, idx) => {
                          const film = availableFilms.find((f) => f.id === filmId);
                          if (!film) return null;
                          return (
                            <div
                              key={film.id}
                              className="p-2 rounded-xl bg-surface-2 border border-border flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-6 h-6 rounded-full bg-surface-2 text-text-primary font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="w-7 h-10 rounded overflow-hidden bg-black shrink-0 border border-border">
                                  {film.poster_url && <img src={film.poster_url} alt="" className="w-full h-full object-cover" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-text-primary truncate">{film.title}</p>
                                  <p className="text-[10px] text-text-muted truncate">{film.year} · {film.roles?.join(', ')}</p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleMoveFilmographyOrder(film.id, -1)}
                                    className="p-1 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary transition"
                                    title="Move up in order"
                                  >
                                    <Icon icon="solar:arrow-up-linear" width="13" />
                                  </button>
                                )}
                                {idx < Math.min((portfolio.filmography_order || []).length, 5) - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleMoveFilmographyOrder(film.id, 1)}
                                    className="p-1 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary transition"
                                    title="Move down in order"
                                  >
                                    <Icon icon="solar:arrow-down-linear" width="13" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: THEMES & SKINS */}
                {activeTab === 'themes' && (
                  <div className="space-y-6 animate-fade-in">
                    <div className="flex items-center justify-between pb-3 border-b border-hairline">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('header')}
                          className="p-1 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary transition"
                        >
                          <Icon icon="solar:alt-arrow-left-linear" width="16" />
                        </button>
                        <h3 className="text-sm font-black text-text-primary">Theme</h3>
                      </div>
                      <button
                        type="button"
                        onClick={handleShuffleTheme}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-surface-2 hover:bg-surface-2 text-xs font-bold text-text-primary transition shadow-sm"
                      >
                        <Icon icon="solar:dice-bold" width="14" className="text-brand" />
                        <span>Shuffle</span>
                      </button>
                    </div>

                    {/* Curated vs Customizable tabs */}
                    <div className="flex items-center gap-4 border-b border-border pb-2">
                      <button
                        type="button"
                        onClick={() => setThemeSubTab('curated')}
                        className={`text-xs font-bold transition relative pb-1 ${
                          themeSubTab === 'curated' ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
                        }`}
                      >
                        Curated
                        {themeSubTab === 'curated' && (
                          <span className="absolute bottom-0 inset-x-0 h-0.5 bg-brand rounded-full" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setThemeSubTab('custom')}
                        className={`text-xs font-bold transition relative pb-1 ${
                          themeSubTab === 'custom' ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
                        }`}
                      >
                        Customizable
                        {themeSubTab === 'custom' && (
                          <span className="absolute bottom-0 inset-x-0 h-0.5 bg-brand rounded-full" />
                        )}
                      </button>
                    </div>

                    <div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {THEME_OPTIONS.map((t) => {
                          const isSelected = portfolio.theme_preset === t.id;
                          return (
                            <div
                              key={t.id}
                              onClick={() =>
                                setPortfolio({
                                  ...portfolio,
                                  theme_preset: t.id,
                                  accent_color: t.accent,
                                })
                              }
                              className={`group relative cursor-pointer rounded-2xl border p-2 transition-all ${
                                isSelected
                                  ? 'border-brand bg-surface-2 shadow-lg shadow-brand/15 ring-2 ring-brand'
                                  : 'border-border bg-surface-2/60 hover:border-white/30 hover:bg-surface-2'
                              }`}
                            >
                              <div
                                className="w-full aspect-square rounded-xl relative overflow-hidden border border-border p-2.5 flex flex-col justify-between shadow-inner"
                                style={{ backgroundColor: t.bg }}
                              >
                                {t.previewTop && (
                                  <img
                                    src={t.previewTop}
                                    alt=""
                                    className="absolute inset-0 w-full h-full object-cover object-top opacity-50 mix-blend-screen pointer-events-none"
                                  />
                                )}
                                <div
                                  className="absolute inset-x-0 top-0 h-16 pointer-events-none opacity-90"
                                  style={{
                                    background: `radial-gradient(ellipse at 50% 0%, ${t.glowColor}, transparent 80%)`,
                                  }}
                                />
                                <div className="relative z-1 flex items-center justify-between">
                                  <span className="text-[10px] font-bold text-text-primary/90 truncate">{t.name}</span>
                                  {isSelected && (
                                    <Icon icon="solar:check-circle-bold" className="text-brand" width="12" />
                                  )}
                                </div>
                                <div className="relative z-1 space-y-1">
                                  <div
                                    className="h-1.5 w-full rounded"
                                    style={{ backgroundColor: t.cardBg }}
                                  />
                                  <div
                                    className="h-1 w-1/2 rounded"
                                    style={{ backgroundColor: t.accent }}
                                  />
                                </div>
                              </div>
                              <div className="mt-2 px-1">
                                <p className="text-[11px] font-bold text-text-primary truncate">{t.name}</p>
                                <p className="text-[9px] text-text-muted truncate">{t.tag}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Accent Color Preset Swatches */}
                    <div>
                      <label className="block text-[11px] font-mono text-text-muted uppercase tracking-wider mb-2">
                        Accent Highlight Color
                      </label>
                      <div className="flex items-center gap-2">
                        {['#FF5A1F', '#E64A19', '#06b6d4', '#ec4899', '#10b981', '#ffffff'].map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setPortfolio({ ...portfolio, accent_color: color })}
                            className={`w-7 h-7 rounded-full border-2 transition ${
                              portfolio.accent_color === color ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: LINKS & SOCIALS */}
                {activeTab === 'content' && (
                  <div className="space-y-6 animate-fade-in">
                    {/* Custom Links Manager */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider">
                          Custom Links (Press, Socials, Podcasts)
                        </label>
                        <span className="text-[10px] font-mono text-text-muted">
                          {portfolio.custom_links?.length || 0} links
                        </span>
                      </div>

                      {/* Pick a platform to pre-fill it, or just paste any link below. */}
                      <div className="flex flex-wrap gap-1.5 mb-2.5">
                        {SOCIAL_PLATFORMS.slice(0, 8).map((sp) => {
                          const active = newLink.platformKey === sp.key;
                          return (
                            <button
                              key={sp.key}
                              type="button"
                              onClick={() => setNewLink({
                                ...newLink,
                                platformKey: active ? null : sp.key,
                                title: active ? newLink.title : sp.label,
                              })}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                                active
                                  ? 'border-brand bg-brand/15 text-white'
                                  : 'border-border bg-surface-2 text-text-secondary hover:border-brand/40 hover:text-text-primary'
                              }`}
                            >
                              <Icon icon={sp.icon} width="13" />
                              {sp.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Add New Link Inputs */}
                      <div className="flex flex-col sm:flex-row gap-2 mb-3">
                        <input
                          type="text"
                          value={newLink.title}
                          onChange={(e) => setNewLink({ ...newLink, title: e.target.value })}
                          placeholder="Title (optional)"
                          className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                        />
                        <div className="flex-1 relative">
                          <input
                            type="text"
                            value={newLink.url}
                            onChange={(e) => setNewLink({ ...newLink, url: e.target.value })}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddLink(); } }}
                            placeholder={
                              !newLink.platformKey
                                ? 'https://...'
                                : newLink.platformKey === 'linkedin'
                                ? 'Profile URL or username (e.g. linkedin.com/in/...)'
                                : newLink.platformKey === 'whatsapp'
                                ? 'Phone number e.g. +234...'
                                : newLink.platformKey === 'youtube'
                                ? '@channel or youtube.com/...'
                                : '@handle or full link'
                            }
                            className="w-full rounded-xl border border-border bg-surface-2 pl-3 pr-9 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                          />
                          {/* Live proof the icon was recognised, before saving. */}
                          {(() => {
                            const live = platformFor(newLink.platformKey) || detectPlatform(newLink.url);
                            if (!live) return null;
                            return (
                              <span className={`absolute right-2.5 top-1/2 -translate-y-1/2 ${live.fg}`} title={`Detected: ${live.label}`}>
                                <Icon icon={live.icon} width="15" />
                              </span>
                            );
                          })()}
                        </div>
                        <button
                          type="button"
                          onClick={handleAddLink}
                          className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shrink-0 hover:bg-brand-hover shadow-sm"
                        >
                          <Icon icon="solar:add-circle-bold" width="14" />
                          <span>Add</span>
                        </button>
                      </div>

                      {/* Existing Links List */}
                      <div className="space-y-2">
                        {(portfolio.custom_links || []).map((link) => (
                          <div
                            key={link.id}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-border bg-surface-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                icon={(platformFor(link.platform) || platformFor(link.title) || detectPlatform(link.url) || GENERIC_LINK).icon}
                                className={`shrink-0 ${(platformFor(link.platform) || platformFor(link.title) || detectPlatform(link.url) || GENERIC_LINK).fg}`}
                                width="16"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-text-primary truncate">{link.title}</p>
                                <p className="text-[10px] text-text-muted truncate">{link.url}</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveLink(link.id)}
                              className="p-1.5 text-text-muted hover:text-red-400 transition"
                            >
                              <Icon icon="solar:trash-bin-trash-bold" width="14" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: CONTACT & BOOKING */}
                {activeTab === 'contact' && (
                  <div className="space-y-4 animate-fade-in">
                    <div>
                      <label className="block text-[11px] font-mono text-text-muted uppercase tracking-wider mb-1">
                        Work & Booking Inquiry Email
                      </label>
                      <input
                        type="email"
                        value={portfolio.inquiry_email || ''}
                        onChange={(e) => setPortfolio({ ...portfolio, inquiry_email: e.target.value })}
                        placeholder="agent@production.com"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-text-muted uppercase tracking-wider mb-1">
                        Inquiry Phone / WhatsApp (Optional)
                      </label>
                      <input
                        type="text"
                        value={portfolio.inquiry_phone || ''}
                        onChange={(e) => setPortfolio({ ...portfolio, inquiry_phone: e.target.value })}
                        placeholder="+234 800 000 0000"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-text-muted uppercase tracking-wider mb-1">
                        EPK / Lookbook Document Link (PDF)
                      </label>
                      <input
                        type="url"
                        value={portfolio.epk_pdf_url || ''}
                        onChange={(e) => setPortfolio({ ...portfolio, epk_pdf_url: e.target.value })}
                        placeholder="https://..."
                        className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Live Interactive Phone Mockup Preview */}
          <div
            className={
              isInline
                ? `lg:col-span-5 xl:col-span-4 sticky top-28 self-start flex flex-col items-center justify-center ${mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'}`
                : `w-full lg:w-[350px] xl:w-[380px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-black/40 flex-col items-center justify-center p-4 lg:p-6 overflow-hidden ${mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'}`
            }
          >
            {/* Phone Bezel Frame */}
            <div
              className="w-full max-w-[260px] h-[510px] rounded-[28px] border-[3.5px] border-zinc-800 shadow-2xl relative overflow-hidden flex flex-col"
              style={{ backgroundColor: currentTheme.bg }}
            >
              {/* Dynamic Island / Notch */}
              <div className="absolute top-1.5 inset-x-0 z-30 flex justify-center pointer-events-none">
                <div className="w-16 h-3.5 bg-black rounded-full flex items-center justify-end px-1.5">
                  <span className="w-1 h-1 rounded-full bg-zinc-700" />
                </div>
              </div>

              {/* Skin Top Graphic Preview inside Phone */}
              {currentTheme.previewTop && (
                <div className="absolute top-0 inset-x-0 h-40 pointer-events-none overflow-hidden z-0">
                  <img
                    src={currentTheme.previewTop}
                    alt=""
                    className="w-full h-full object-cover object-top opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/90" />
                </div>
              )}

              {/* Scrollable Phone Content Screen (no visible scrollbar) */}
              <div
                className="relative z-10 flex-1 overflow-y-auto pt-6 pb-4 px-3 space-y-2.5 text-center no-scrollbar scrollbar-none"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                {/* Header Section (reflecting selected layout: hero vs classic vs banner) */}
                {portfolio.header_layout === 'hero' ? (
                  <div className="relative -mx-3 -mt-6 mb-2 h-36 overflow-hidden rounded-b-2xl">
                    <img src={activeAvatar} alt="" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent flex flex-col justify-end p-2.5 text-left">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-black text-white">{person.name}</span>
                        <Icon icon="solar:verified-check-bold" className="text-brand" width="12" />
                      </div>
                      <p className="text-[9px] font-mono text-zinc-300">@{portfolio.handle || person.slug}</p>
                    </div>
                  </div>
                ) : portfolio.header_layout === 'banner' ? (
                  <div className="space-y-2">
                    <div className="relative -mx-3 -mt-6 h-14 bg-gradient-to-r from-brand/20 to-brand/40 overflow-hidden" />
                    <div className="-mt-8 flex flex-col items-center">
                      <img src={activeAvatar} alt="" className={`w-12 h-12 rounded-full border-2 object-cover shadow-lg ${currentTheme.isLight ? 'border-zinc-200' : 'border-white/20'}`} />
                      <div className="flex items-center gap-1 mt-1">
                        <span className={`text-xs font-black ${currentTheme.isLight ? 'text-zinc-900' : 'text-white'}`}>{person.name}</span>
                        <Icon icon="solar:verified-check-bold" className="text-brand" width="12" />
                      </div>
                      <p className={`text-[9px] font-mono ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>@{portfolio.handle || person.slug}</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center pt-2">
                    <img src={activeAvatar} alt="" className={`w-14 h-14 rounded-full border-2 object-cover shadow-lg ${currentTheme.isLight ? 'border-zinc-200' : 'border-white/20'}`} />
                    <div className="flex items-center gap-1 mt-1.5">
                      <span className={`text-xs font-black ${currentTheme.isLight ? 'text-zinc-900' : 'text-white'}`}>{person.name}</span>
                      <Icon icon="solar:verified-check-bold" className="text-brand" width="12" />
                    </div>
                    <p className={`text-[9px] font-mono ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>@{portfolio.handle || person.slug}</p>
                  </div>
                )}

                {/* Tagline */}
                {portfolio.tagline && (
                  <p className={`text-[10px] font-medium px-1 leading-tight ${currentTheme.isLight ? 'text-zinc-600' : 'text-zinc-300'}`}>
                    {portfolio.tagline}
                  </p>
                )}

                {/* Social icons row */}
                <div className={`flex items-center justify-center gap-1.5 py-0.5 ${currentTheme.isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                  <span className={`p-1 rounded-full ${currentTheme.isLight ? 'bg-zinc-200/70' : 'bg-white/10'}`}><Icon icon="simple-icons:x" width="11" /></span>
                  <span className={`p-1 rounded-full ${currentTheme.isLight ? 'bg-zinc-200/70' : 'bg-white/10'}`}><Icon icon="simple-icons:instagram" width="11" /></span>
                  <span className={`p-1 rounded-full ${currentTheme.isLight ? 'bg-zinc-200/70' : 'bg-white/10'}`}><Icon icon="simple-icons:youtube" width="11" /></span>
                  <span className={`p-1 rounded-full ${currentTheme.isLight ? 'bg-zinc-200/70' : 'bg-white/10'}`}><Icon icon="simple-icons:imdb" width="11" /></span>
                  <span className={`p-1 rounded-full ${currentTheme.isLight ? 'bg-zinc-200/70' : 'bg-white/10'}`}><Icon icon="simple-icons:linkedin" width="11" /></span>
                  {portfolio.inquiry_email && (
                    <span className={`p-1 rounded-full ${currentTheme.isLight ? 'bg-zinc-200/70' : 'bg-white/10'}`}><Icon icon="solar:letter-bold" width="11" /></span>
                  )}
                </div>

                {/* Metrics Chip Preview inside Phone */}
                {portfolio.show_metrics && (
                  <div className={`rounded-xl border p-1.5 text-left space-y-0.5 ${currentTheme.isLight ? 'border-zinc-200 bg-white' : 'border-white/10 bg-white/[0.05]'}`}>
                    <div className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand animate-pulse" />
                      <span className={`text-[7px] font-mono uppercase font-bold ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>Screens &amp; Reach</span>
                    </div>
                    <div className={`flex items-center gap-1.5 text-[8px] font-bold flex-wrap ${currentTheme.isLight ? 'text-zinc-900' : 'text-white'}`}>
                      {portfolio.show_box_office && <span>Box Office ✓</span>}
                      {portfolio.show_youtube_views && <span>YouTube Views ✓</span>}
                      {!portfolio.show_box_office && !portfolio.show_youtube_views && <span>Across Screens</span>}
                    </div>
                  </div>
                )}

                {/* Showreel Preview inside Phone */}
                {videoPreview && (
                  <div className={`aspect-video w-full rounded-xl overflow-hidden bg-black shadow-md border ${currentTheme.isLight ? 'border-zinc-200' : 'border-white/10'}`}>
                    {isDirectVideoUrl(portfolio.featured_reel_url) ? (
                      <video src={portfolio.featured_reel_url} controls muted playsInline className="w-full h-full object-contain bg-black" />
                    ) : (
                      <iframe src={videoPreview} title="Reel" className="w-full h-full border-0 pointer-events-none" />
                    )}
                  </div>
                )}

                {/* Links inside Phone */}
                <div className="space-y-1.5">
                  {(portfolio.custom_links || []).map((link) => (
                    <div
                      key={link.id}
                      className={`w-full rounded-xl px-2.5 py-1.5 flex items-center justify-between border shadow-sm transition hover:scale-[1.01] ${currentTheme.isLight ? 'border-zinc-200' : 'border-white/10'}`}
                      style={{ backgroundColor: currentTheme.cardBg }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon
                          icon={(platformFor(link.platform) || platformFor(link.title) || detectPlatform(link.url) || GENERIC_LINK).icon}
                          className={`shrink-0 ${(platformFor(link.platform) || platformFor(link.title) || detectPlatform(link.url) || GENERIC_LINK).fg}`}
                          width="13"
                        />
                        <span className={`text-[10px] font-bold truncate ${currentTheme.isLight ? 'text-zinc-900' : 'text-white'}`}>{link.title}</span>
                      </div>
                      <Icon icon="solar:arrow-right-linear" width="10" className={currentTheme.isLight ? 'text-zinc-400' : 'text-zinc-400'} />
                    </div>
                  ))}
                </div>

                {/* Featured Films Row inside Phone */}
                {availableFilms.filter((f) => validFeaturedIds.includes(f.id)).length > 0 && (
                  <div className="pt-1.5 text-left">
                    <p className={`text-[8px] font-mono uppercase tracking-wider mb-1 ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                      Featured Work
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {availableFilms
                        .filter((f) => validFeaturedIds.includes(f.id))
                        .slice(0, 3)
                        .map((f) => (
                          <div key={f.id} className={`aspect-[2/3] rounded-lg overflow-hidden border ${currentTheme.isLight ? 'border-zinc-200 bg-zinc-100' : 'border-white/10 bg-zinc-900'}`}>
                            {f.poster_url ? (
                              <img src={f.poster_url} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className={`w-full h-full flex items-center justify-center text-[7px] p-1 text-center font-bold ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {f.title}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Top 5 Filmography Preview inside Phone */}
                {availableFilms.length > 0 && (
                  <div className="pt-1.5 text-left">
                    <p className={`text-[8px] font-mono uppercase tracking-wider mb-1 ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                      Filmography (Top 5)
                    </p>
                    <div className="space-y-1">
                      {(portfolio.filmography_order && portfolio.filmography_order.length > 0
                        ? portfolio.filmography_order.slice(0, 5).map((id) => availableFilms.find((f) => f.id === id)).filter(Boolean)
                        : availableFilms.slice(0, 5)
                      ).map((f, idx) => (
                        <div
                          key={f.id || idx}
                          className={`flex items-center gap-1.5 p-1 rounded-lg border ${
                            currentTheme.isLight
                              ? 'bg-white border-zinc-200'
                              : 'bg-white/[0.06] border-white/[0.08]'
                          }`}
                        >
                          <div className={`w-3.5 h-5 rounded overflow-hidden shrink-0 ${currentTheme.isLight ? 'bg-zinc-200' : 'bg-zinc-800'}`}>
                            {f.poster_url && <img src={f.poster_url} alt="" className="w-full h-full object-cover" />}
                          </div>
                          <p className={`text-[8px] font-bold truncate flex-1 ${currentTheme.isLight ? 'text-zinc-900' : 'text-white'}`}>{f.title}</p>
                          <span className={`text-[7px] font-mono ${currentTheme.isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>{f.year}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Simulated Linktree-style MuviDB Footer */}
                <div className={`pt-2 pb-1 border-t text-center ${currentTheme.isLight ? 'border-zinc-200' : 'border-white/10'}`}>
                  <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[8px] font-bold ${currentTheme.isLight ? 'bg-zinc-100 text-zinc-700' : 'bg-white/10 text-zinc-200'}`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-brand" />
                    <span>See full profile on MuviDB</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Floating action buttons below phone frame on a straight horizontal line */}
            <div className="flex flex-row items-center justify-center gap-2 mt-3">
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-xl bg-surface-2 hover:bg-surface-2 border border-border flex items-center justify-center text-text-secondary hover:text-text-primary transition shadow-sm hover:border-brand/40"
                title="Open live link"
              >
                <Icon icon="solar:arrow-right-up-linear" width="14" />
              </a>
              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(liveUrl);
                    toast.success('Link copied to clipboard!');
                  }
                }}
                className="w-8 h-8 rounded-xl bg-surface-2 hover:bg-surface-2 border border-border flex items-center justify-center text-text-secondary hover:text-text-primary transition shadow-sm hover:border-brand/40"
                title="Copy link"
              >
                <Icon icon="solar:link-linear" width="14" />
              </button>
              <button
                type="button"
                onClick={() => {
                  toast.success('AI bio recommendation: "Award-winning creator shaping contemporary African cinema."');
                }}
                className="w-8 h-8 rounded-xl bg-brand/10 hover:bg-brand/20 border border-brand/30 flex items-center justify-center text-brand transition shadow-sm hover:border-brand/60"
                title="AI Bio Enhancer"
              >
                <Icon icon="solar:magic-stick-3-bold" width="14" />
              </button>
            </div>
          </div>
        </div>
      </div>

        {/* Sticky Footer: Only shown in Modal Mode (Eliminates redundant second save in Inline Studio) */}
        {!isInline && (
          <div className="px-5 py-3 border-t border-border bg-surface flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-text-muted hover:text-text-primary transition rounded-xl hover:bg-surface-2"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className="rounded-xl bg-brand text-white px-5 py-2 text-xs font-bold hover:bg-brand-hover transition flex items-center gap-2 shadow-lg shadow-brand/20 disabled:opacity-50"
            >
              <Icon icon="solar:diskette-bold" width="15" />
              <span>{saving ? 'Saving...' : 'Save & Publish Portfolio'}</span>
            </button>
          </div>
        )}
      </div>
  );

  const bioImportModalEl = (
    <BioLinkImportModal
      isOpen={showBioImport}
      onClose={() => setShowBioImport(false)}
      onApply={handleApplyBioImport}
      mode="pro"
      existing={{
        bio: portfolio.bio_statement,
        avatar: portfolio.avatar_override,
        featured_reel_url: portfolio.featured_reel_url,
        email: portfolio.inquiry_email,
        phone: portfolio.inquiry_phone,
        urls: (portfolio.custom_links || []).map((l) => l.url).filter(Boolean),
      }}
    />
  );

  if (isInline) {
    return (
      <>
        {studioCard}
        {bioImportModalEl}
      </>
    );
  }

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        data-lenis-prevent="true"
        style={{ overscrollBehavior: 'contain' }}
        onWheel={handleWheelCapture}
        className="fixed inset-0 z-[99999] flex items-center justify-center p-2 sm:p-4 bg-black/90 backdrop-blur-md animate-fade-in overscroll-contain"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
      >
        {studioCard}
      </div>
      {bioImportModalEl}
    </>
  );
}