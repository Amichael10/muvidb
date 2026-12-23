import { searchPeopleByName } from '../../lib/peopleSearch';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { authHeaders } from '../../lib/apiAuth';
import { uploadAdminSocialMedia } from '../../lib/imageUpload';
import SocialCanvasViewport from './SocialCanvasViewport';
import SocialVideoClipModal from './SocialVideoClipModal';

export const EDITORIAL_THEMES = [
  {
    id: 'actor_spotlight',
    seriesSlug: 'filmography',
    name: 'Actor Spotlight & Filmography',
    category: 'Talent & Stars',
    badge: 'Monday Theme · 6-Slide 4:5 Carousel',
    icon: 'solar:user-star-linear',
    entity: 'person',
    postFormat: 'carousel',
    slides: 6,
    aspectRatio: '4:5',
    description: 'Multi-slide 4:5 carousel (6 slides): Cover portrait, Creative Mind bio, 4-poster Filmography grid, Cinematic Journey, New Vanguard, and Celebration closing slide.',
    placeholder: 'Search actor by name (e.g. Lateef Adedimeji, Akinfolarin, Odunlade Adekola, Bimbo Ademoye)…',
    templateSlug: 'filmography-simple-v1',
    contentType: 'actor_spotlight',
    suggestions: ['Odunlade Adekola', 'Bimbo Ademoye', 'Lateef Adedimeji', 'Funke Akindele', 'Kunle Remi', 'Ibrahim Chatta'],
  },
  {
    id: 'critics_say',
    seriesSlug: 'critics_say',
    name: 'What The Critics Say',
    category: 'Reviews & Ratings',
    badge: 'Tuesday Theme',
    icon: 'solar:chat-round-line-linear',
    entity: 'film',
    description: 'Critical consensus, top reviewer takes, star ratings, and "Do you agree?" debate prompts.',
    placeholder: 'Search reviewed movie (e.g. Jagun Jagun, Lisabi, Breaded Life, Breath of Life)…',
    templateSlug: 'critics-say-v1',
    contentType: 'critics_say',
    suggestions: ['Jagun Jagun', 'Lisabi', 'Breaded Life', 'Breath of Life', 'Afamefuna'],
  },
  {
    id: 'where_to_watch',
    seriesSlug: 'where_to_watch',
    name: 'Streaming Alert (Movie Poster)',
    category: 'Streaming & VOD',
    badge: 'Wednesday Theme',
    icon: 'solar:tv-linear',
    entity: 'film',
    description: 'Publish the current portrait movie poster with synopsis, cast and crew. Instagram: @muvi_database.',
    placeholder: 'Search streaming film (e.g. A Tribe Called Judah, Anikulapo, The Black Book)…',
    templateSlug: 'now-showing-cinemas-v1',
    contentType: 'where_to_watch',
    suggestions: ['A Tribe Called Judah', 'Anikulapo', 'The Black Book', 'House of Ga\'a', 'Momiwa'],
  },
  {
    id: 'behind_the_camera',
    seriesSlug: 'behind_the_camera',
    name: 'Behind The Camera (Crew & Directors)',
    category: 'Filmmaking & Craft',
    badge: 'Thursday Theme · 6-Slide 4:5 Carousel',
    icon: 'solar:clapperboard-edit-linear',
    entity: 'person',
    postFormat: 'carousel',
    slides: 6,
    aspectRatio: '4:5',
    description: 'Multi-slide 4:5 carousel (6 slides) highlighting visionary directors, editors, producers, cinematographers, and their notable projects.',
    placeholder: 'Search director or crew (e.g. Akinfolarin, Kunle Afolayan, Kemi Adetiba, CJ Obasi, Jade Osiberu)…',
    templateSlug: 'behind-camera-simple-v1',
    contentType: 'actor_spotlight',
    suggestions: ['Kunle Afolayan', 'Kemi Adetiba', 'Jade Osiberu', 'CJ Obasi', 'Toka McBaror'],
  },
  {
    id: 'weekend_watchlist',
    seriesSlug: 'weekend_watchlist',
    name: 'Weekend Watchlist & Cinema Releases',
    category: 'Cinemas & Watchlist',
    badge: 'Friday Theme',
    icon: 'solar:film-strip-linear',
    entity: 'film',
    description: 'Curated 4:5 carousel of 2 to 8 African films across cinemas and streaming platforms.',
    placeholder: 'Search cinema movie (e.g. Alahun, Everybody Loves Jenifa, Farmer\'s Bride)…',
    templateSlug: 'weekend-watchlist-simple-v1',
    contentType: 'weekend_watchlist',
    suggestions: ['Alahun', 'Everybody Loves Jenifa', 'Farmer\'s Bride', 'Ajosepo'],
  },
  {
    id: 'whats_on_stage',
    seriesSlug: 'whats_on_stage',
    name: "What's On Stage & Theatre",
    category: 'Live Theatre & Plays',
    badge: 'Saturday Theme',
    icon: 'solar:masks-linear',
    entity: 'play',
    description: 'Live theatre productions, stage performers, venue callouts, and play appreciation. Uses verified portrait poster alone and curated copy.',
    placeholder: 'Search stage play or theatre production (e.g. Dear Kaffy London, Obey, Zik of Africa)…',
    templateSlug: 'poster-only',
    contentType: 'whats_on_stage',
    suggestions: ['Dear Kaffy London', 'Obey the Musical', 'Zik of Africa', 'London Life Lagos Living'],
  },
  {
    id: 'film_conversation',
    seriesSlug: 'film_conversation',
    name: 'Nollywood Debate & Conversation',
    category: 'Community & Debates',
    badge: 'Sunday Theme',
    icon: 'solar:dialog-linear',
    entity: 'film',
    description: 'Engaging Nollywood film discussion questions, character debates, and comment provocations.',
    placeholder: 'Search film for debate (e.g. The Wedding Party, King of Boys, Battle on Buka Street)…',
    templateSlug: 'nollywood-debate-v1',
    contentType: 'film_conversation',
    suggestions: ['King of Boys', 'The Wedding Party', 'Battle on Buka Street', 'Blood Sisters'],
  },
  {
    id: 'birthday_spotlight',
    seriesSlug: 'birthday_spotlight',
    name: 'Birthday Spotlight',
    category: 'Celebrations',
    badge: 'Special Feature',
    icon: 'solar:cake-linear',
    entity: 'person',
    description: 'Birthday wishes, star career homage, and fan congratulation prompts.',
    placeholder: 'Search celebrity celebrant by name…',
    templateSlug: 'birthday-spotlight-v1',
    contentType: 'birthday_spotlight',
    suggestions: ['Richard Mofe-Damijo', 'Genevieve Nnaji', 'Mercy Johnson', 'Ramsey Nouah'],
  },
];

const PLATFORMS = [
  { value: 'instagram', label: 'Instagram', icon: 'mdi:instagram', accent: 'from-fuchsia-500 via-red-500 to-amber-400' },
  { value: 'threads', label: 'Threads', icon: 'simple-icons:threads', accent: 'from-neutral-700 to-black' },
  { value: 'facebook', label: 'Facebook', icon: 'mdi:facebook', accent: 'from-blue-600 to-blue-800' },
  { value: 'linkedin', label: 'LinkedIn', icon: 'mdi:linkedin', accent: 'from-sky-600 to-blue-900' },
  { value: 'tiktok', label: 'TikTok', icon: 'simple-icons:tiktok', accent: 'from-cyan-400 via-black to-pink-500' },
];

export const PLATFORM_SPECS = {
  instagram: {
    label: 'Instagram',
    optimalRatio: '4:5 (Feed) or 9:16 (Reels)',
    carouselSupport: 'Up to 10 items (Mixed images & videos)',
    videoSupport: 'Reels (9:16) up to 90s, Feed video up to 15 min',
    tips: 'Use 4:5 for standard feed posts, 9:16 for Reels.',
    icon: 'mdi:instagram',
  },
  threads: {
    label: 'Threads',
    optimalRatio: '1:1, 4:5, 9:16 (Any ratio)',
    carouselSupport: 'Up to 20 items (Mixed images & videos)',
    videoSupport: 'MP4 / WebM / MOV up to 5 min',
    tips: 'Supports up to 20 items in a single swipeable carousel.',
    icon: 'simple-icons:threads',
  },
  facebook: {
    label: 'Facebook',
    optimalRatio: '1:1 (Square) or 16:9 (Landscape)',
    carouselSupport: 'Up to 10 images (Photo-only carousels)',
    videoSupport: 'Single video post (MP4/WebM)',
    tips: 'Facebook carousels support photos only. Video posts are single video.',
    icon: 'mdi:facebook',
  },
  tiktok: {
    label: 'TikTok',
    optimalRatio: '9:16 (Vertical Video recommended)',
    carouselSupport: 'Up to 35 photos (Image-only photo mode)',
    videoSupport: 'Single 9:16 vertical video up to 10 min',
    tips: '9:16 vertical video performs best. Music can be auto-added.',
    icon: 'simple-icons:tiktok',
  },
  linkedin: {
    label: 'LinkedIn',
    optimalRatio: '4:3 (1200×900) Single Image or PDF Carousel',
    carouselSupport: 'Multi-slide carousels auto-publish as swipeable PDF Documents',
    videoSupport: 'Native photo or PDF document posts',
    tips: 'Single graphics render at 1200×900 editorial layout; carousels publish as swipeable PDFs.',
    icon: 'mdi:linkedin',
  },
};

const CAPTION_LIMITS = {
  instagram: 2200,
  threads: 500,
  facebook: 2000,
  linkedin: 3000,
  tiktok: 2200,
};

const THEME_WORD_LIMITS = {
  actor_spotlight: 55,
  critics_say: 85,
  where_to_watch: 45,
  behind_the_camera: 55,
  weekend_watchlist: 250,
  whats_on_stage: 50,
  film_conversation: 65,
  birthday_spotlight: 45,
};

export const COMPOSER_COPY_ANGLES = [
  { value: 'streaming_alert', label: '🍿 Streaming Alert' },
  { value: 'editorial', label: '🎬 Editorial & Critique' },
  { value: 'high_drama', label: '🔥 High Drama' },
  { value: 'audience_debate', label: '🗣️ Audience Debate' },
  { value: 'discovery', label: '🔎 Discovery' },
  { value: 'dynamic_story', label: '⚡ Dynamic Story' },
  { value: 'fun_relatable', label: '😂 Fun & Relatable' },
];

function clampWords(text, limit) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) return String(text || '').trim();
  const clipped = words.slice(0, limit).join(' ');
  const sentenceEnd = Math.max(clipped.lastIndexOf('.'), clipped.lastIndexOf('!'), clipped.lastIndexOf('?'));
  return (sentenceEnd > Math.floor(clipped.length * 0.65) ? clipped.slice(0, sentenceEnd + 1) : `${clipped.replace(/[,:;\-]+$/, '')}…`).trim();
}

const DEFAULT_TIKTOK_SETTINGS = {
  privacy_level: 'PUBLIC_TO_EVERYONE',
  post_mode: 'DIRECT_POST',
  disable_comment: false,
  disable_duet: false,
  disable_stitch: false,
  auto_add_music: true,
  brand_content_toggle: false,
  brand_organic_toggle: false,
  is_aigc: false,
  photo_cover_index: 0,
  video_cover_timestamp_ms: 1000,
};

function carouselLimitFor(platforms) {
  if (platforms.includes('instagram') || platforms.includes('facebook')) return 10;
  if (platforms.includes('threads')) return 20;
  if (platforms.includes('tiktok')) return 35;
  return 10;
}

// These themes are authored as swipeable multi-slide stories. TikTok's
// publishing path in this studio is video/photo-single only, so fail fast in
// the composer instead of generating a draft that can never render correctly.
const CAROUSEL_THEMES = new Set(['actor_spotlight', 'behind_the_camera', 'critics_say', 'weekend_watchlist']);
function supportsThemeOnPlatform(themeId, platform) {
  return !(CAROUSEL_THEMES.has(themeId) && platform === 'tiktok');
}

function mediaTypeForFile(file) {
  return file?.type?.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file?.name || '') ? 'video' : 'image';
}

function readableNetworkError(error, action) {
  if (error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(String(error?.message || ''))) {
    return `MuviDB could not reach the server while ${action}. Check your connection, then try again. Your draft is still saved.`;
  }
  return error?.message || `Could not finish ${action}. Your draft is still saved.`;
}

function CharacterProgressRing({ current = 0, max = 2200 }) {
  const radius = 13;
  const circumference = 2 * Math.PI * radius;
  const percent = Math.min(100, Math.max(0, (current / max) * 100));
  const strokeDashoffset = circumference - (percent / 100) * circumference;
  const isOver = current > max;
  const isNear = percent >= 90;

  const strokeColor = isOver ? '#EF4444' : isNear ? '#F59E0B' : '#FF5A1F';

  return (
    <div className="flex items-center gap-2">
      <div className="relative flex h-8 w-8 items-center justify-center">
        <svg className="h-8 w-8 -rotate-90 transform" viewBox="0 0 32 32">
          <circle
            cx="16"
            cy="16"
            r={radius}
            className="stroke-white/10"
            strokeWidth="2.5"
            fill="transparent"
          />
          <circle
            cx="16"
            cy="16"
            r={radius}
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="transparent"
            className="transition-all duration-200"
          />
        </svg>
      </div>
      <div className="text-right leading-tight">
        <span className={`font-mono text-xs font-black ${isOver ? 'text-red-400' : 'text-text-primary'}`}>
          {current}
        </span>
        <span className="text-[10px] text-text-muted"> / {max}</span>
      </div>
    </div>
  );
}

function LivePhoneFeedPreview({
  platform = 'instagram',
  mediaUrl,
  mediaType = 'image',
  aspectRatio = '4:5',
  caption = '',
  hashtags = [],
  mentions = [],
  accountHandle = 'muvidb_',
  displayName = 'MuviDB Nollywood',
  carouselAssets = [],
  isCarousel = false,
}) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [expandedCaption, setExpandedCaption] = useState(false);

  const displayMediaList = isCarousel && carouselAssets.length > 0
    ? carouselAssets
    : [{ publicUrl: mediaUrl, mediaType }];

  const currentMedia = displayMediaList[activeSlide] || displayMediaList[0];

  const aspectClassMap = {
    '1:1': 'aspect-square',
    '4:5': 'aspect-[4/5]',
    '9:16': 'aspect-[9/16]',
    '16:9': 'aspect-[16/9]',
  };
  const aspectClass = aspectClassMap[aspectRatio] || 'aspect-[4/5]';

  return (
    <div className="mx-auto flex w-full max-w-[340px] flex-col overflow-hidden rounded-[36px] border-4 border-[#282828] bg-black shadow-2xl ring-1 ring-white/10">
      {/* Smartphone Top Notch Bar */}
      <div className="relative flex items-center justify-between bg-black px-6 pt-3 pb-2 text-[10px] text-white">
        <span className="font-bold">9:41</span>
        <div className="h-4 w-20 rounded-full bg-[#1A1A1A]" />
        <div className="flex items-center gap-1.5 opacity-80">
          <Icon icon="solar:signal-bold" width="12" />
          <Icon icon="solar:wifi-bold" width="12" />
          <Icon icon="solar:battery-charge-bold" width="14" />
        </div>
      </div>

      {/* Feed Post Card Header */}
      <div className="flex items-center justify-between border-b border-white/5 bg-[#0C0C0C] px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-brand via-amber-500 to-rose-500 p-[1.5px]">
            <div className="flex h-full w-full items-center justify-center rounded-full bg-black font-black text-[10px] text-brand">
              M
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="truncate text-xs font-bold text-white">@{accountHandle.replace(/^@/, '')}</span>
              <Icon icon="solar:verified-check-bold" className="shrink-0 text-sky-400" width="13" />
            </div>
            <span className="block text-[9px] text-neutral-400">Lagos, Nigeria · Nollywood</span>
          </div>
        </div>
        <button type="button" className="text-neutral-400 hover:text-white">
          <Icon icon="solar:menu-dots-bold" width="16" />
        </button>
      </div>

      {/* Media Viewport */}
      <div className={`relative w-full ${aspectClass} overflow-hidden bg-[#141414]`}>
        {currentMedia?.publicUrl ? (
          currentMedia.mediaType === 'video' ? (
            <video
              src={currentMedia.publicUrl}
              controls
              playsInline
              className="h-full w-full object-cover"
            />
          ) : (
            <img
              src={currentMedia.publicUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          )
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-neutral-500">
            <Icon icon="solar:gallery-linear" width="32" />
            <span className="text-[10px]">Media canvas preview</span>
          </div>
        )}

        {/* Carousel Slide Indicators */}
        {isCarousel && displayMediaList.length > 1 && (
          <>
            <span className="absolute top-2.5 right-2.5 rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur">
              {activeSlide + 1}/{displayMediaList.length}
            </span>
            <div className="absolute inset-x-0 bottom-2.5 flex items-center justify-center gap-1">
              {displayMediaList.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveSlide(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    activeSlide === idx ? 'w-4 bg-brand' : 'w-1.5 bg-white/50'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Action Bar (Like, Comment, Share, Bookmark) */}
      <div className="bg-[#0C0C0C] px-3.5 pt-2.5 pb-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 text-white">
            <button
              type="button"
              onClick={() => setLiked(!liked)}
              className={`transition-transform active:scale-125 ${liked ? 'text-rose-500' : 'text-white hover:text-neutral-300'}`}
            >
              <Icon icon={liked ? 'solar:heart-bold' : 'solar:heart-linear'} width="20" />
            </button>
            <button type="button" className="text-white hover:text-neutral-300">
              <Icon icon="solar:chat-round-dots-linear" width="20" />
            </button>
            <button type="button" className="text-white hover:text-neutral-300">
              <Icon icon="solar:plain-linear" width="20" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSaved(!saved)}
            className={`transition-transform active:scale-125 ${saved ? 'text-amber-400' : 'text-white hover:text-neutral-300'}`}
          >
            <Icon icon={saved ? 'solar:bookmark-bold' : 'solar:bookmark-linear'} width="20" />
          </button>
        </div>

        <p className="mt-1.5 text-[11px] font-bold text-white">
          {liked ? '1,421 likes' : '1,420 likes'}
        </p>
      </div>

      {/* Caption & Tags preview */}
      <div className="flex-1 bg-[#0C0C0C] px-3.5 pb-4 text-xs">
        <div className="leading-relaxed text-neutral-200">
          <span className="mr-1.5 font-black text-white">@{accountHandle.replace(/^@/, '')}</span>
          <span className={expandedCaption ? '' : 'line-clamp-3'}>
            {caption || 'Your generated high-impact caption will appear here.'}
          </span>
          {caption.length > 120 && (
            <button
              type="button"
              onClick={() => setExpandedCaption(!expandedCaption)}
              className="ml-1 font-bold text-neutral-400 hover:text-white"
            >
              {expandedCaption ? 'less' : 'more'}
            </button>
          )}
        </div>

        {/* Mentions & Hashtags */}
        {(hashtags.length > 0 || mentions.length > 0) && (
          <div className="mt-2 flex flex-wrap gap-1">
            {mentions.map((tag, i) => (
              <span key={`m-${i}`} className="text-[10px] font-bold text-brand hover:underline">
                {tag}
              </span>
            ))}
            {hashtags.slice(0, 4).map((tag, i) => (
              <span key={`h-${i}`} className="text-[10px] font-bold text-brand hover:underline">
                #{tag.replace(/^#/, '')}
              </span>
            ))}
          </div>
        )}

        <span className="mt-2 block text-[9px] font-semibold text-neutral-500 uppercase tracking-wider">
          Just now · via MuviDB Social Studio
        </span>
      </div>

      {/* Smartphone Home Bar */}
      <div className="flex justify-center bg-[#0C0C0C] py-2">
        <div className="h-1 w-28 rounded-full bg-white/30" />
      </div>
    </div>
  );
}

export default function SocialDraftComposer({
  disabled,
  onGenerated,
  initialDraft = null,
  onClearDraft = null,
  selectedThemeId = 'actor_spotlight',
  slotContext = null,
  onClearSlot = null,
}) {
  const [themeId, setThemeId] = useState(selectedThemeId);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState(null);
  const [selectedFilms, setSelectedFilms] = useState([]);
  const [criticReviews, setCriticReviews] = useState([]);
  const [selectedCriticReview, setSelectedCriticReview] = useState(null);
  const [loadingCritics, setLoadingCritics] = useState(false);
  const [platforms, setPlatforms] = useState(['instagram', 'threads']);
  const [destinations, setDestinations] = useState([]);
  const [destinationAccounts, setDestinationAccounts] = useState([]);
  const [availableSocialAccounts, setAvailableSocialAccounts] = useState([]);
  const [destinationId, setDestinationId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState(null);
  const [captionDrafts, setCaptionDrafts] = useState({});
  const [savingCaptionId, setSavingCaptionId] = useState(null);
  const [activePreviewPlatform, setActivePreviewPlatform] = useState('instagram');
  const [postFormat, setPostFormat] = useState('single');
  const [carouselAssets, setCarouselAssets] = useState([]);
  const [uploadingCustom, setUploadingCustom] = useState(false);
  const [uploadScope, setUploadScope] = useState('all'); // Carousels normally publish the same media to every selected channel.
  const [reorderingCarousel, setReorderingCarousel] = useState(false);
  const [replaceSlideIndex, setReplaceSlideIndex] = useState(null);
  const [scheduling, setScheduling] = useState(false);
  const [customScheduleDate, setCustomScheduleDate] = useState('');
  const [tiktokSettings, setTikTokSettings] = useState(DEFAULT_TIKTOK_SETTINGS);
  const [instagramAudioQuery, setInstagramAudioQuery] = useState('');
  const [instagramAudioType, setInstagramAudioType] = useState('music');
  const [instagramAudioResults, setInstagramAudioResults] = useState([]);
  const [instagramAudioLoading, setInstagramAudioLoading] = useState(false);
  const [instagramAudio, setInstagramAudio] = useState(null);
  const [instagramAudioGenre, setInstagramAudioGenre] = useState('all');
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const audioPreviewRef = useRef(null);
  const [step1Open, setStep1Open] = useState(true);
  const [step2Open, setStep2Open] = useState(true);
  const [step3Open, setStep3Open] = useState(true);
  const [viewLayout, setViewLayout] = useState('split'); // 'split' | 'canvas_focus' | 'caption_focus'
  const [videoStudioOpen, setVideoStudioOpen] = useState(false);
  const [canvasAspectRatio, setCanvasAspectRatio] = useState('9:16');
  const [newTagInput, setNewTagInput] = useState('');
  const fileInputRef = useRef(null);
  const searchToken = useRef(0);

  // AI Copywriting & Multi-Tone Variations State
  const [composerAiGenerating, setComposerAiGenerating] = useState(false);
  const [composerAiEngine, setComposerAiEngine] = useState('cohere'); // 'cohere' | 'gemini'
  const [composerAiAngle, setComposerAiAngle] = useState('editorial');
  const [composerAiVariations, setComposerAiVariations] = useState([]);
  const [composerSelectedVarKey, setComposerSelectedVarKey] = useState('B');

  const handleCanvasCutVideo = async (cutData) => {
    setVideoStudioOpen(true);
  };

  const generateComposerCopy = async (customAngle = null, customEngine = null) => {
    const engine = customEngine || composerAiEngine || 'cohere';
    const angle = customAngle || composerAiAngle || 'editorial';

    // Build candidate entity object
    let cand = null;
    if (selected) {
      cand = {
        id: selected.id,
        type: activeTheme.entity === 'person' ? 'person' : activeTheme.entity === 'play' ? 'play' : 'movie',
        name: selected.title || selected.name || '',
        subtext: selected.year ? String(selected.year) : (selected.known_for || ''),
        imageUrl: selected.photo_url || selected.poster_url || '',
        category: activeTheme.category,
        data: selected,
      };
    } else if (selectedFilms && selectedFilms.length > 0) {
      cand = {
        id: selectedFilms[0].id,
        type: 'movie',
        name: selectedFilms.map(f => f.title).join(', '),
        category: 'Weekend Watchlist',
        data: { films: selectedFilms },
      };
    } else if (result?.contentItem) {
      cand = {
        id: result.contentItem.id,
        type: result.contentItem.content_type || 'movie',
        name: result.contentItem.title || 'MuviDB Feature',
        data: result.contentItem,
      };
    }

    if (!cand || !cand.name) {
      toast.error('Please pick a subject or movie first to generate copy.');
      return;
    }

    setComposerAiGenerating(true);
    try {
      const res = await fetch('/api/social?task=ai_generate_copy', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidate: cand,
          series: { slug: activeTheme.seriesSlug || 'filmography', name: activeTheme.name, category: activeTheme.category },
          angle,
          preferredProvider: engine,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Copy generation failed');

      if (data.success && Array.isArray(data.variations) && data.variations.length > 0) {
        setComposerAiVariations(data.variations);
        const activeVar = data.variations.find(v => v.key === 'B') || data.variations[0];
        setComposerSelectedVarKey(activeVar.key);

        // Apply captions to current active platform variant
        const platformKey = activeVariant?.platform || 'instagram';
        const newCaption = activeVar.captions?.[platformKey] || data[platformKey] || '';
        if (newCaption && activeVariant?.id) {
          setCaptionDrafts(prev => ({
            ...prev,
            [activeVariant.id]: clampWords(newCaption, THEME_WORD_LIMITS[themeId] || 70),
          }));
        }
        toast.success(`✨ Generated 3 variations with ${data.engine?.toUpperCase() || engine.toUpperCase()}!`);
      } else if (data.instagram) {
        const platformKey = activeVariant?.platform || 'instagram';
        const newCaption = data[platformKey] || '';
        if (newCaption && activeVariant?.id) {
          setCaptionDrafts(prev => ({
            ...prev,
            [activeVariant.id]: clampWords(newCaption, THEME_WORD_LIMITS[themeId] || 70),
          }));
        }
        toast.success(`✨ Copy generated with ${data.engine?.toUpperCase() || engine.toUpperCase()}!`);
      }
    } catch (err) {
      toast.error(err.message || 'AI copy generation failed');
    } finally {
      setComposerAiGenerating(false);
    }
  };

  const handleSelectComposerVariation = (varKey) => {
    setComposerSelectedVarKey(varKey);
    const targetVar = composerAiVariations.find(v => v.key === varKey);
    if (targetVar?.captions && activeVariant?.id) {
      const platformKey = activeVariant.platform || 'instagram';
      const cap = targetVar.captions[platformKey] || targetVar.captions.instagram || '';
      setCaptionDrafts(prev => ({
        ...prev,
        [activeVariant.id]: clampWords(cap, THEME_WORD_LIMITS[themeId] || 70),
      }));
      toast.success(`Switched to Option ${varKey} (${targetVar.label})`);
    }
  };

  const handleApplyVariationToAllPlatforms = () => {
    const targetVar = composerAiVariations.find(v => v.key === composerSelectedVarKey);
    if (!targetVar?.captions || !result?.variants?.length) return;

    const updatedMap = {};
    for (const v of result.variants) {
      const platformKey = v.platform || 'instagram';
      const cap = targetVar.captions[platformKey] || targetVar.captions.instagram || '';
      if (cap) {
        updatedMap[v.id] = clampWords(cap, THEME_WORD_LIMITS[themeId] || 70);
      }
    }
    setCaptionDrafts(prev => ({ ...prev, ...updatedMap }));
    toast.success(`Applied Option ${composerSelectedVarKey} across all connected channels!`);
  };

  // Sync external theme changes (such as clicking from the 30-Day calendar)
  useEffect(() => {
    if (selectedThemeId) {
      setThemeId(selectedThemeId);
    }
  }, [selectedThemeId]);

  useEffect(() => {
    if (slotContext?.scheduledDate) {
      setCustomScheduleDate(`${slotContext.scheduledDate}T18:00`);
    }
  }, [slotContext]);

  const activeTheme = useMemo(() => EDITORIAL_THEMES.find(t => t.id === themeId) || EDITORIAL_THEMES[0], [themeId]);
  const carouselLimit = carouselLimitFor(platforms);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase.from('content_destinations').select('id,slug,name,description').eq('enabled', true).order('name'),
      supabase.from('content_destination_platforms').select('id,destination_id,platform,social_connection_id,enabled,social_connections(id,platform,username,display_name,external_account_id,status)').eq('enabled', true),
      supabase.from('social_connections').select('id,platform,username,display_name,external_account_id,status').eq('status', 'connected').order('platform'),
    ]).then(([destinationResponse, mappingResponse, connectionsResponse]) => {
        if (cancelled) return;
        const rows = destinationResponse.data || [];
        setDestinations(rows);
        setDestinationAccounts(mappingResponse.data || []);
        setAvailableSocialAccounts(connectionsResponse.data || []);
        const preferred = activeTheme.id === 'critics_say' ? 'muvidb-critics'
          : activeTheme.id === 'where_to_watch' ? 'where-to-watch'
            : activeTheme.id === 'film_conversation' ? 'nollywood-debate'
              : activeTheme.id === 'actor_spotlight' || activeTheme.id === 'behind_the_camera' ? 'muvidb-people' : 'main-muvidb';
        setDestinationId(rows.find(row => row.slug === preferred)?.id || rows[0]?.id || '');
      });
    return () => { cancelled = true; };
  }, [activeTheme.id]);

  const selectedDestinationAccounts = useMemo(() => {
    const mainId = destinations.find(row => row.slug === 'main-muvidb')?.id;
    return destinationAccounts.filter(row => row.destination_id === (activeTheme.id === 'where_to_watch' && row.platform !== 'instagram' ? mainId : destinationId));
  }, [destinationAccounts, destinationId, destinations, activeTheme.id]);
  const accountForPlatform = useMemo(() => {
    const mapped = Object.fromEntries(selectedDestinationAccounts.map(row => {
    const linked = Array.isArray(row.social_connections) ? row.social_connections[0] : row.social_connections;
    return [row.platform, linked || null];
    }));
    if (activeTheme.id === 'where_to_watch') mapped.instagram = availableSocialAccounts.find(row => row.platform === 'instagram' && String(row.username || '').replace(/^@/, '').toLowerCase() === 'muvi_database') || null;
    return mapped;
  }, [selectedDestinationAccounts, availableSocialAccounts, activeTheme.id]);
  const [posterChanged, setPosterChanged] = useState(false);
  const [refreshingPoster, setRefreshingPoster] = useState(false);
  useEffect(() => {
    let active = true;
    setPosterChanged(false);
    if (activeTheme.id !== 'where_to_watch' || !result?.contentItem?.id) return;
    const check = async () => {
      try {
        const response = await fetch('/api/social?task=streaming_poster', {
          method: 'POST', headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
          body: JSON.stringify({ contentItemId: result.contentItem.id }),
        });
        const body = await response.json();
        if (active && response.ok) setPosterChanged(body.changed);
      } catch { /* A later focus retries this read-only check. */ }
    };
    check();
    window.addEventListener('focus', check);
    return () => { active = false; window.removeEventListener('focus', check); };
  }, [activeTheme.id, result?.contentItem?.id]);
  const refreshPoster = async () => {
    setRefreshingPoster(true);
    try {
      const response = await fetch('/api/social?task=streaming_poster', {
        method: 'POST', headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentItemId: result.contentItem.id, refresh: true }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not update poster');
      setResult(current => ({ ...current, assets: body.assets, variants: current.variants.map(variant => ({
        ...variant, selected_asset_id: body.assets[0].id,
        platform_options: { ...variant.platform_options, poster_only: true, post_format: 'single', carousel_asset_urls: [] },
      })) }));
      setPosterChanged(false);
      setPostFormat('single');
      setCarouselAssets([]);
      toast.success('Updated to the current portrait poster');
    } catch (error) { toast.error(error.message); }
    finally { setRefreshingPoster(false); }
  };
  const themeWordLimit = THEME_WORD_LIMITS[activeTheme.id] || 55;

  const setDestinationAccount = async (platform, connectionId) => {
    if (!destinationId) return;
    const existing = selectedDestinationAccounts.find(row => row.platform === platform);
    const payload = { destination_id: destinationId, platform, social_connection_id: connectionId || null, enabled: Boolean(connectionId) };
    const response = existing
      ? await supabase.from('content_destination_platforms').update(payload).eq('id', existing.id).select('id,destination_id,platform,social_connection_id,enabled,social_connections(id,platform,username,display_name,external_account_id,status)').single()
      : await supabase.from('content_destination_platforms').insert(payload).select('id,destination_id,platform,social_connection_id,enabled,social_connections(id,platform,username,display_name,external_account_id,status)').single();
    if (response.error) { toast.error(response.error.message || 'Could not save channel mapping'); return; }
    setDestinationAccounts(rows => [...rows.filter(row => !(row.destination_id === destinationId && row.platform === platform)), response.data]);
    toast.success('Destination account mapping saved');
  };

  // Load draft when opened for editing from the Queue / Calendar
  useEffect(() => {
    if (!initialDraft) return;
    const variants = initialDraft.social_platform_variants || initialDraft.variants || [];
    const rawAssets = initialDraft.social_assets || initialDraft.assets || [];
    const normalizedAssets = rawAssets.map(a => ({
      id: a.id,
      publicUrl: a.public_url || a.publicUrl,
      format: a.format,
      mediaType: a.format?.includes('video') || a.media_type === 'video' ? 'video' : 'image',
      width: a.width || 1080,
      height: a.height || 1080,
    }));

    const activeVariantsList = variants.map(v => ({
      ...v,
      platform_options: v.platform_options || {},
      hashtags: v.hashtags || [],
    }));

    const composerResult = {
      contentItem: initialDraft,
      variants: activeVariantsList,
      assets: normalizedAssets,
    };

    setResult(composerResult);
    setCaptionDrafts(Object.fromEntries(activeVariantsList.map(v => [v.id, v.caption || ''])));

    const firstVariant = activeVariantsList[0];
    if (firstVariant) {
      setActivePreviewPlatform(firstVariant.platform);
      const format = firstVariant.platform_options?.post_format || 'single';
      setPostFormat(format);
      setCarouselAssets(firstVariant.platform_options?.carousel_assets || []);
    }

    setPlatforms(activeVariantsList.map(v => v.platform));
    setStep1Open(false);
    setStep2Open(false);
    setStep3Open(true);
  }, [initialDraft]);

  // Studio assets attach through the modal callback, which owns this draft.
  // Do not accept cross-window messages as authorization to attach assets.

  // 2. Persist working state into sessionStorage so returning via URL or tab refresh restores everything
  useEffect(() => {
    if (result && result.contentItem) {
      try {
        const stateToSave = {
          result,
          captionDrafts,
          platforms,
          activePreviewPlatform,
          postFormat,
          carouselAssets,
          tiktokSettings,
          customScheduleDate,
          selected,
          selectedFilms,
          selectedCriticReview,
          themeId,
        };
        sessionStorage.setItem('muvidb_social_composer_cache', JSON.stringify(stateToSave));
      } catch {
        // quota or privacy mode
      }
    }
  }, [result, captionDrafts, platforms, activePreviewPlatform, postFormat, carouselAssets, tiktokSettings, customScheduleDate, selected, selectedFilms, selectedCriticReview, themeId]);

  // 3. Restore cached working draft if available on initial mount without initialDraft prop
  useEffect(() => {
    if (!initialDraft) {
      try {
        const cached = sessionStorage.getItem('muvidb_social_composer_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.result?.contentItem) {
            setResult(parsed.result);
            if (parsed.captionDrafts) setCaptionDrafts(parsed.captionDrafts);
            if (parsed.platforms) setPlatforms(parsed.platforms);
            if (parsed.activePreviewPlatform) setActivePreviewPlatform(parsed.activePreviewPlatform);
            if (parsed.postFormat) setPostFormat(parsed.postFormat);
            if (parsed.carouselAssets) setCarouselAssets(parsed.carouselAssets);
            if (parsed.tiktokSettings) setTikTokSettings(parsed.tiktokSettings);
            if (parsed.customScheduleDate) setCustomScheduleDate(parsed.customScheduleDate);
            if (parsed.selected) setSelected(parsed.selected);
            if (Array.isArray(parsed.selectedFilms)) setSelectedFilms(parsed.selectedFilms);
            if (parsed.selectedCriticReview) setSelectedCriticReview(parsed.selectedCriticReview);
            if (parsed.themeId) setThemeId(parsed.themeId);
            setStep1Open(false);
            setStep2Open(false);
            setStep3Open(true);
          }
        }
      } catch {
        // ignore
      }
    }
  }, []);

  const handleOpenInStudio = (mediaUrl = null, customRatio = null) => {
    if (customRatio) setCanvasAspectRatio(customRatio);
    setVideoStudioOpen(true);
    toast('🎬 YouTube & Video Clip Studio ready! Set timecodes, preview loop, and import directly to canvas.', { icon: '🎬' });
  };

  const handleImportVideoToCanvas = (clipData) => {
    if (!clipData || !clipData.url) return;
    const newAsset = {
      id: `clip-${Date.now()}`,
      publicUrl: clipData.url,
      public_url: clipData.url,
      mediaType: 'video',
      format: clipData.isRenderedMp4 ? 'custom_video' : (clipData.mode === 'clip' ? 'video_clip' : 'full_video'),
      title: clipData.title || 'Video Clip',
      startTime: clipData.startTime || 0,
      endTime: clipData.endTime || clipData.duration || 0,
      duration: clipData.duration || 0,
      width: clipData.aspectRatio === '9:16' ? 1080 : 1920,
      height: clipData.aspectRatio === '9:16' ? 1920 : 1080,
    };

    setResult(curr => {
      if (!curr) {
        return {
          assets: [newAsset],
          variants: (platforms || ['tiktok', 'instagram']).map(p => ({
            platform: p,
            selected_asset_id: newAsset.id,
            selected_asset: newAsset,
            platform_options: {
              video_url: clipData.url,
              asset_url: clipData.url,
              post_format: 'single',
            },
          })),
        };
      }
      const updatedAssets = [newAsset, ...(curr.assets || []).filter(a => a.id !== newAsset.id)];
      const updatedVariants = (curr.variants || []).map(v => {
        if (!activePreviewPlatform || v.platform === activePreviewPlatform) {
          return {
            ...v,
            selected_asset_id: newAsset.id,
            selected_asset: newAsset,
            platform_options: {
              ...(v.platform_options || {}),
              video_url: clipData.url,
              asset_url: clipData.url,
              post_format: 'single',
            },
          };
        }
        return v;
      });
      return { ...curr, assets: updatedAssets, variants: updatedVariants };
    });

    if (clipData.aspectRatio) {
      setCanvasAspectRatio(clipData.aspectRatio);
    }
    setPostFormat('single');
    toast.success(`👁️ Attached preview loop (${clipData.formattedStart || '00:00'} - ${clipData.formattedEnd || ''}) to canvas. (Click "Cut, Crop & Attach MP4 Video" to render real MP4)`);
  };

  const handleAttachRenderedVideo = async (clipAsset) => {
    if (!clipAsset || !clipAsset.publicUrl) return;
    const newAsset = {
      id: `clip-${Date.now()}`,
      publicUrl: clipAsset.publicUrl,
      public_url: clipAsset.publicUrl,
      mediaType: 'video',
      format: 'custom_video',
      title: clipAsset.title || 'Rendered Video Clip',
      duration: clipAsset.duration || 0,
      width: clipAsset.aspectRatio === '9:16' ? 1080 : 1920,
      height: clipAsset.aspectRatio === '9:16' ? 1920 : 1080,
      isRenderedMp4: true,
      r2Key: clipAsset.r2Key || clipAsset.r2_key,
    };

    setResult(curr => {
      if (!curr) {
        return {
          assets: [newAsset],
          variants: (platforms || ['tiktok', 'instagram']).map(p => ({
            platform: p,
            selected_asset_id: newAsset.id,
            selected_asset: newAsset,
            platform_options: {
              video_url: clipAsset.publicUrl,
              asset_url: clipAsset.publicUrl,
              post_format: 'single',
            },
          })),
        };
      }
      const updatedAssets = [newAsset, ...(curr.assets || []).filter(a => a.id !== newAsset.id)];
      const updatedVariants = (curr.variants || []).map(v => {
        if (!activePreviewPlatform || v.platform === activePreviewPlatform) {
          return {
            ...v,
            selected_asset_id: newAsset.id,
            selected_asset: newAsset,
            platform_options: {
              ...(v.platform_options || {}),
              video_url: clipAsset.publicUrl,
              asset_url: clipAsset.publicUrl,
              post_format: 'single',
            },
          };
        }
        return v;
      });
      return { ...curr, assets: updatedAssets, variants: updatedVariants };
    });

    if (clipAsset.aspectRatio) {
      setCanvasAspectRatio(clipAsset.aspectRatio);
    }
    setPostFormat('single');

    if (result?.contentItem?.id) {
      try {
        await fetch('/api/social?task=attach_custom_asset', {
          method: 'POST',
          headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contentItemId: result.contentItem.id,
            publicUrl: clipAsset.publicUrl,
            format: 'custom_video',
            width: newAsset.width,
            height: newAsset.height,
            r2Key: clipAsset.r2Key || clipAsset.r2_key,
            aspectRatio: clipAsset.aspectRatio,
          }),
        });
      } catch (err) {
        console.warn('Could not persist asset to backend draft:', err);
      }
    }

    toast.success(`🎉 Attached rendered MP4 video clip (${clipAsset.aspectRatio || '9:16'}) to draft!`);
  };

  const handleResetComposer = () => {
    try {
      sessionStorage.removeItem('muvidb_social_composer_cache');
    } catch {}
    setResult(null);
    setSelected(null);
    setSelectedFilms([]);
    setCriticReviews([]);
    setSelectedCriticReview(null);
    setResults([]);
    setQuery('');
    setCaptionDrafts({});
    setPostFormat('single');
    setCarouselAssets([]);
    setStep1Open(true);
    setStep2Open(true);
    setStep3Open(true);
    onClearDraft?.();
    onClearSlot?.();
    toast.success('Composer reset. Ready for a new post.');
  };

  useEffect(() => {
    if (initialDraft) return; // preserve draft if editing
    setSelected(null);
    setSelectedFilms([]);
    setCriticReviews([]);
    setSelectedCriticReview(null);
    setResults([]);
    setQuery('');
    setResult(null);
    setCaptionDrafts({});
    setPostFormat('single');
    setCarouselAssets([]);
  }, [themeId]);

  useEffect(() => {
    if (result?.variants?.length && !result.variants.some(variant => variant.platform === activePreviewPlatform)) {
      setActivePreviewPlatform(result.variants[0].platform);
    }
  }, [result, activePreviewPlatform]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2 || (selected && activeTheme.id !== 'weekend_watchlist')) {
      setResults([]);
      return undefined;
    }

    const token = ++searchToken.current;
    setSearching(true);

    const timer = setTimeout(async () => {
      try {
        let data;
        let error;
        if (activeTheme.entity === 'person') {
          data = await searchPeopleByName(term, { limit: 8, select: 'id,name,photo_url' });
        } else if (activeTheme.entity === 'play') {
          ({ data, error } = await supabase
            .from('plays')
            .select('id,title,year,poster_url,backdrop_url,venue,city,country,run_start_date,run_end_date,performance_time,synopsis,status')
            .ilike('title', `%${term}%`)
            .limit(8));
        } else {
          ({ data, error } = await supabase
            .from('films')
            .select('id,title,year,release_date,poster_url,backdrop_url,trailer_youtube_id,trailer_external_url,youtube_watch_url')
            .ilike('title', `%${term}%`)
            .order('release_date', { ascending: false, nullsLast: true })
            .limit(10));
        }

        if (error) throw error;
        if (token !== searchToken.current) return;
        setResults(data || []);
      } catch (err) {
        if (token === searchToken.current) toast.error(err.message || 'Search failed');
      } finally {
        if (token === searchToken.current) setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query, activeTheme, selected]);

  useEffect(() => {
    if (activeTheme.id !== 'critics_say' || !selected?.id) {
      setCriticReviews([]);
      setSelectedCriticReview(null);
      setLoadingCritics(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingCritics(true);
    setSelectedCriticReview(null);
    supabase
      .from('critic_reviews')
      .select('id,film_id,quote,rating,critic_name,critic_title,avatar_url,is_featured,created_at')
      .eq('film_id', selected.id)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          toast.error(error.message || 'Could not load critics for this film');
          setCriticReviews([]);
          return;
        }
        setCriticReviews(data || []);
      })
      .finally(() => {
        if (!cancelled) setLoadingCritics(false);
      });

    return () => { cancelled = true; };
  }, [activeTheme.id, selected?.id]);

  useEffect(() => {
    if (!CAROUSEL_THEMES.has(activeTheme.id)) return;
    setPlatforms(current => current.filter(platform => supportsThemeOnPlatform(activeTheme.id, platform)));
  }, [activeTheme.id]);

  const togglePlatform = value => {
    if (!supportsThemeOnPlatform(activeTheme.id, value)) {
      toast.error(`${activeTheme.name} is a carousel. TikTok carousel publishing is not supported here.`);
      return;
    }
    setPlatforms(current =>
      current.includes(value) ? current.filter(entry => entry !== value) : [...current, value],
    );
  };

  const handleSuggestionClick = (name) => {
    setQuery(name);
  };

  const generate = async () => {
    const isWatchlist = activeTheme.id === 'weekend_watchlist';
    if (isWatchlist && (selectedFilms.length < 2 || selectedFilms.length > 8)) return toast.error('Weekend Watchlist requires between 2 and 8 films');
    if (!isWatchlist && !selected) return toast.error('Please pick a subject first');
    if (activeTheme.id === 'critics_say' && !selectedCriticReview) return toast.error('Select the critic review you want to feature');
    if (!platforms.length) return toast.error('Select at least one platform');
    const unsupported = platforms.find(platform => !supportsThemeOnPlatform(activeTheme.id, platform));
    if (unsupported) return toast.error(`${activeTheme.name} is a carousel and cannot be published to TikTok from this studio.`);

    setGenerating(true);
    setResult(null);
    setCarouselAssets([]);
    try {
      const res = await fetch('/api/social?task=generate_draft', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType: activeTheme.contentType,
          sourceEntityId: isWatchlist ? selectedFilms[0].id : selected.id,
          sourceEntityIds: isWatchlist ? selectedFilms.map(film => film.id) : undefined,
          criticReviewId: activeTheme.id === 'critics_say' ? selectedCriticReview.id : undefined,
          templateSlug: activeTheme.templateSlug,
          source: 'ad_hoc',
          platforms,
          destinationId: destinationId || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      const normalized = {
        ...data,
        variants: (data.variants || []).map(variant => ({
          ...variant,
          caption: (activeTheme.id === 'where_to_watch' || activeTheme.id === 'weekend_watchlist') ? variant.caption : clampWords(variant.caption, themeWordLimit),
          hashtags: Array.isArray(variant.hashtags) ? variant.hashtags.slice(0, 3) : [],
        })),
      };
      setResult(normalized);
      const primaryCarousel = normalized.variants?.find(v => Array.isArray(v.platform_options?.carousel_assets) && v.platform_options.carousel_assets.length > 1);
      if (primaryCarousel) {
        setPostFormat('carousel');
        setCarouselAssets(primaryCarousel.platform_options.carousel_assets);
        setCanvasAspectRatio('4:5');
      }
      const tiktokVariant = normalized.variants.find(variant => variant.platform === 'tiktok');
      setTikTokSettings({
        ...DEFAULT_TIKTOK_SETTINGS,
        ...(tiktokVariant?.platform_options?.tiktok || {}),
      });
      setCaptionDrafts(Object.fromEntries(normalized.variants.map(variant => [variant.id, variant.caption || ''])));
      // Persist the editorial word limit so every downstream publisher receives the same bounded copy.
      await Promise.all(normalized.variants.map(async variant => {
        if (!variant.id || variant.caption === data.variants?.find(entry => entry.id === variant.id)?.caption) return;
        await fetch('/api/social?task=update_variant_caption', {
          method: 'POST',
          headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
          body: JSON.stringify({ variantId: variant.id, caption: variant.caption }),
        });
      }));
      setActivePreviewPlatform(normalized.variants?.[0]?.platform || platforms[0] || 'instagram');
      toast.success(`Draft generated with ${normalized.variants?.length || 0} variant(s)!`);
      onGenerated?.(normalized);
    } catch (err) {
      toast.error(err.message || 'Draft generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleCustomImageUpload = async event => {
    const files = Array.from(event.target.files || []);
    if (!files.length || !result?.contentItem?.id) {
      setReplaceSlideIndex(null);
      return;
    }
    setUploadingCustom(true);
    try {
      const isCarouselMode = activeVariantPostFormat === 'carousel';
      const currentList = activeVariantCarouselAssets;
      if (isCarouselMode) {
        if (replaceSlideIndex !== null && files.length !== 1) {
          throw new Error('Choose one file to replace this carousel item');
        }
        const projectedCount = replaceSlideIndex === null
          ? currentList.length + files.length
          : currentList.length;
        if (projectedCount > carouselLimit) {
          throw new Error(`Platform limit reached (max ${carouselLimit} items)`);
        }

        const uploadedAssets = [];
        for (const file of files) {
          const uploadRes = await uploadAdminSocialMedia(file, 'social-published-assets');
          if (uploadRes.error) throw new Error(`${file.name}: ${uploadRes.error}`);
          uploadedAssets.push({
            id: uploadRes.url,
            publicUrl: uploadRes.url,
            mediaType: uploadRes.mediaType || mediaTypeForFile(file),
            altText: '',
          });
        }

        const nextAssets = replaceSlideIndex === null
          ? [...currentList, ...uploadedAssets]
          : currentList.map((asset, index) => index === replaceSlideIndex ? uploadedAssets[0] : asset);

        const targetVariantId = uploadScope === 'active' ? activeVariant?.id : undefined;
        const res = await fetch('/api/social?task=attach_carousel_assets', {
          method: 'POST',
          headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contentItemId: result.contentItem.id,
            variantId: targetVariantId,
            assets: nextAssets.map(asset => ({
              url: asset.publicUrl,
              mediaType: asset.mediaType,
              altText: asset.altText || '',
            })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

        const attached = (data.assets || []).map((asset, index) => ({
          id: asset.id,
          publicUrl: asset.publicUrl || asset.public_url,
          mediaType: asset.mediaType || 'image',
          altText: asset.altText || '',
          format: asset.mediaType === 'video' ? 'carousel_video' : 'carousel_image',
          width: asset.width || 1080,
          height: asset.height || 1080,
          position: index,
        }));
        setCarouselAssets(attached);

        const newMediaAssets = uploadedAssets.map(u => ({
          id: u.publicUrl,
          publicUrl: u.publicUrl,
          mediaType: u.mediaType,
          format: u.mediaType === 'video' ? 'custom_video' : 'custom_design',
        }));

        setResult(curr => ({
          ...curr,
          assets: [...newMediaAssets, ...(curr?.assets || [])],
          variants: (curr?.variants || []).map(variant => (
            (!targetVariantId || variant.id === targetVariantId)
              ? {
                  ...variant,
                  platform_options: {
                    ...(variant.platform_options || {}),
                    post_format: 'carousel',
                    carousel_assets: attached,
                    carousel_asset_urls: attached.map(a => a.publicUrl),
                  },
                }
              : variant
          )),
        }));

        toast.success(replaceSlideIndex === null
          ? `${attached.length}-item carousel updated for ${targetVariantId ? activePlatform.label : 'all channels'}`
          : `Carousel item ${replaceSlideIndex + 1} replaced`);
        setReplaceSlideIndex(null);
        return;
      }

      const uploadRes = await uploadAdminSocialMedia(files[0], 'social-published-assets');
      if (uploadRes.error) throw new Error(uploadRes.error);
      const url = uploadRes.url;

      const targetVariantId = uploadScope === 'active' ? activeVariant?.id : undefined;
      const res = await fetch('/api/social?task=attach_custom_asset', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentItemId: result.contentItem.id,
          variantId: targetVariantId,
          publicUrl: url,
          format: uploadRes.mediaType === 'video' ? 'video_vertical_9_16' : 'square_1_1',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      toast.success(`${uploadRes.mediaType === 'video' ? 'Video' : 'Custom artwork'} uploaded for ${targetVariantId ? activePlatform.label : 'all channels'}!`);
      const newCustomAsset = { id: data.id, publicUrl: url, mediaType: uploadRes.mediaType || 'image', format: uploadRes.mediaType === 'video' ? 'custom_video' : 'custom_design', width: data.width || 1080, height: data.height || 1080 };
      setResult(curr => ({
        ...curr,
        assets: [
          newCustomAsset,
          ...(curr?.assets || []),
        ],
        variants: (curr?.variants || []).map(variant => (
          (!targetVariantId || variant.id === targetVariantId)
            ? {
                ...variant,
                selected_asset_id: data.id,
                platform_options: {
                  ...(variant.platform_options || {}),
                  post_format: 'single',
                  carousel_assets: [],
                  carousel_asset_urls: [],
                },
              }
            : variant
        )),
      }));
      onGenerated?.({ ...result, assets: [newCustomAsset, ...(result.assets || [])] });
    } catch (err) {
      toast.error(err.message || 'Failed to upload custom media');
    } finally {
      setUploadingCustom(false);
      setReplaceSlideIndex(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const persistCaption = async (variant, caption, { notify = true } = {}) => {
    if (!variant?.id) return;
    const cleanCaption = String(caption || '').trim();
    if (!cleanCaption) throw new Error('Caption cannot be empty');

    const limit = CAPTION_LIMITS[variant.platform] || 2200;
    if (cleanCaption.length > limit) {
      throw new Error(`${variant.platform} captions cannot exceed ${limit} characters`);
    }

    setSavingCaptionId(variant.id);
    try {
      const res = await fetch('/api/social?task=update_variant_caption', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId: variant.id, caption: cleanCaption }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      setResult(current => ({
        ...current,
        variants: (current?.variants || []).map(entry => (
          entry.id === variant.id ? { ...entry, caption: cleanCaption } : entry
        )),
      }));
      setCaptionDrafts(current => ({ ...current, [variant.id]: cleanCaption }));
      if (notify) toast.success(`${variant.platform} caption saved`);
    } finally {
      setSavingCaptionId(null);
    }
  };

  const savePendingCaptions = async () => {
    const changed = (result?.variants || []).filter(variant => (
      (captionDrafts[variant.id] ?? variant.caption ?? '').trim() !== String(variant.caption || '').trim()
    ));
    for (const variant of changed) {
      await persistCaption(variant, captionDrafts[variant.id], { notify: false });
    }
  };

  const persistTikTokSettings = async () => {
    const variant = result?.variants?.find(entry => entry.platform === 'tiktok');
    if (!variant) return;
    const res = await fetch('/api/social?task=update_variant_options', {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ variantId: variant.id, options: { tiktok: tiktokSettings } }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `TikTok settings could not be saved (HTTP ${res.status})`);
    setResult(current => ({
      ...current,
      variants: (current?.variants || []).map(entry => entry.id === variant.id
        ? { ...entry, platform_options: data.platformOptions }
        : entry),
    }));
  };

  const persistInstagramAudio = async () => {
    const variant = result?.variants?.find(entry => entry.platform === 'instagram');
    if (!variant) return;
    const nextOptions = { ...(variant.platform_options || {}) };
    if (instagramAudio?.audio_id) nextOptions.instagram_audio = instagramAudio;
    else nextOptions.instagram_audio = null;
    const res = await fetch('/api/social?task=update_variant_options', {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ variantId: variant.id, options: nextOptions }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Instagram audio could not be saved (HTTP ${res.status})`);
    setResult(current => ({
      ...current,
      variants: (current?.variants || []).map(entry => entry.id === variant.id
        ? { ...entry, platform_options: data.platformOptions }
        : entry),
    }));
  };

  const togglePlayAudioPreview = (track) => {
    if (!track?.previewUrl || track.previewUrl.includes('instagram.com/reels/audio')) {
      toast('Direct browser preview is unavailable for this track, but Instagram will attach it on publish.');
      return;
    }
    if (playingAudioId === track.audioId && audioPreviewRef.current) {
      audioPreviewRef.current.pause();
      setPlayingAudioId(null);
      return;
    }
    if (audioPreviewRef.current) {
      audioPreviewRef.current.pause();
    }
    const audio = new Audio(track.previewUrl);
    audio.volume = 0.85;
    audio.onended = () => setPlayingAudioId(null);
    audio.play().then(() => {
      audioPreviewRef.current = audio;
      setPlayingAudioId(track.audioId);
    }).catch(() => {
      toast.error('Could not stream audio preview');
    });
  };

  const autoRecommendInstagramAudio = async () => {
    setInstagramAudioLoading(true);
    try {
      const snap = result?.contentItem?.snapshot || {};
      const params = new URLSearchParams({
        title: snap.title || selected?.name || result?.contentItem?.title || '',
        genres: Array.isArray(snap.genres) ? snap.genres.join(', ') : (selected?.data?.genres || []).join(', '),
        synopsis: snap.synopsis || selected?.subtext || '',
        theme: themeId || '',
        contentType: result?.contentItem?.content_type || '',
        shuffle: 'true',
      });
      const res = await fetch(`/api/social?task=instagram_audio_recommend&${params}`, {
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not auto-pick Instagram music');
      const allTracks = [data.recommended, ...(data.alternatives || [])].filter(Boolean);
      setInstagramAudioResults(allTracks);
      if (data.recommended) {
        setInstagramAudio({
          audio_id: data.recommended.audioId,
          audio_type: data.recommended.audioType,
          title: data.recommended.title,
          artist: data.recommended.artist,
          artwork_url: data.recommended.artworkUrl,
          audio_volume: 85,
          video_volume: 15,
          match_reason: data.recommended.matchReason,
        });
        toast.success(`Auto-picked "${data.recommended.title}" (${String(data.mood || '').replace('_', ' ')})`);
      }
    } catch (err) {
      toast.error(err.message || 'Could not auto-pick Instagram music');
    } finally {
      setInstagramAudioLoading(false);
    }
  };

  const searchInstagramAudio = async (overrideGenre = null, shuffle = false) => {
    setInstagramAudioLoading(true);
    try {
      const activeGenre = overrideGenre !== null ? overrideGenre : instagramAudioGenre;
      const params = new URLSearchParams({ audioType: instagramAudioType });
      if (instagramAudioQuery.trim()) params.set('q', instagramAudioQuery.trim());
      if (activeGenre && activeGenre !== 'all') params.set('genre', activeGenre);
      if (shuffle) params.set('shuffle', 'true');
      const res = await fetch(`/api/social?task=instagram_audio_search&${params}`, {
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Instagram music search failed');
      setInstagramAudioResults(Array.isArray(data.tracks) ? data.tracks : []);
      if (!data.tracks?.length) toast('No authorized Instagram audio matched this search.');
    } catch (err) {
      toast.error(err.message || 'Instagram music search failed');
    } finally {
      setInstagramAudioLoading(false);
    }
  };

  const handleSchedule = async (preset, customValue) => {
    if (!result?.contentItem?.id) return;
    const invalidCarousels = (result.variants || []).filter(variant => {
      const options = variant.platform_options || {};
      return options.post_format === 'carousel'
        && (!Array.isArray(options.carousel_asset_urls) || options.carousel_asset_urls.length < 2);
    });
    if (invalidCarousels.length) {
      return toast.error(`Add at least 2 saved items to: ${invalidCarousels.map(variant => variant.platform).join(', ')}`);
    }
    const hasUnrenderedEmbed = (result.assets || []).some(a => 
      (a.format === 'video_clip' || a.format === 'full_video') && 
      !a.isRenderedMp4 && 
      (a.publicUrl?.includes('youtube.com') || a.publicUrl?.includes('youtu.be'))
    );
    if (hasUnrenderedEmbed) {
      return toast.error('Cannot schedule unrendered YouTube embed. Open "YouTube / Video Clip Studio" and click "Start Clipping (Render MP4)" to export the video file first.');
    }
    let targetDate = new Date();
    if (preset === 'today_6pm') {
      targetDate.setHours(18, 0, 0, 0);
      if (targetDate.getTime() < Date.now()) {
        targetDate.setDate(targetDate.getDate() + 1);
      }
    } else if (preset === 'tomorrow_10am') {
      targetDate.setDate(targetDate.getDate() + 1);
      targetDate.setHours(10, 0, 0, 0);
    } else if (preset === 'tomorrow_6pm') {
      targetDate.setDate(targetDate.getDate() + 1);
      targetDate.setHours(18, 0, 0, 0);
    } else if (preset === 'custom' || preset === 'slot') {
      if (!customValue) return toast.error('Pick a date and time first');
      targetDate = new Date(customValue);
    }

    setScheduling(true);
    try {
      await savePendingCaptions();
      await persistTikTokSettings();
      await persistInstagramAudio();
      const res = await fetch('/api/social?task=schedule', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentItemId: result.contentItem.id,
          scheduledFor: targetDate.toISOString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      toast.success(`Post scheduled for ${targetDate.toLocaleString()}!`);
      onGenerated?.(result, { action: 'scheduled' });
    } catch (err) {
      toast.error(readableNetworkError(err, 'scheduling this post'), { duration: 7000 });
    } finally {
      setScheduling(false);
    }
  };

  const persistCarouselAssets = async (next, successMessage) => {
    const targetVariantId = uploadScope === 'active' ? activeVariant?.id : undefined;
    const res = await fetch('/api/social?task=attach_carousel_assets', {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentItemId: result.contentItem.id,
        variantId: targetVariantId,
        assets: next.map(asset => ({
          url: asset.publicUrl,
          mediaType: asset.mediaType,
          altText: asset.altText || '',
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const normalized = next.map((asset, index) => ({ ...asset, position: index }));
    setCarouselAssets(normalized);

    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(variant => (
        (!targetVariantId || variant.id === targetVariantId)
          ? {
              ...variant,
              platform_options: {
                ...(variant.platform_options || {}),
                post_format: 'carousel',
                carousel_assets: normalized,
                carousel_asset_urls: normalized.map(a => a.publicUrl),
              },
            }
          : variant
      )),
    }));

    if (successMessage) toast.success(successMessage);
  };

  const moveCarouselSlide = async (fromIndex, direction) => {
    const list = activeVariantCarouselAssets.length > 0 ? activeVariantCarouselAssets : carouselAssets;
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= list.length || reorderingCarousel) return;
    const previous = list;
    const next = [...list];
    [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
    setCarouselAssets(next);
    setReorderingCarousel(true);
    try {
      await persistCarouselAssets(next);
    } catch (err) {
      setCarouselAssets(previous);
      toast.error(err.message || 'Could not change the slide order');
    } finally {
      setReorderingCarousel(false);
    }
  };

  const removeCarouselSlide = async index => {
    const list = activeVariantCarouselAssets.length > 0 ? activeVariantCarouselAssets : carouselAssets;
    if (list.length <= 2) {
      toast.error('A carousel must keep at least 2 items. Switch to Single post or add another item first.');
      return;
    }
    const removed = list[index];
    const next = list.filter((_, itemIndex) => itemIndex !== index);
    setReorderingCarousel(true);
    try {
      await persistCarouselAssets(next, `${removed.mediaType === 'video' ? 'Video' : 'Image'} removed from carousel`);
    } catch (err) {
      toast.error(err.message || 'Could not remove this carousel item');
    } finally {
      setReorderingCarousel(false);
    }
  };

  const saveCarouselAltText = async (index, altText) => {
    const list = activeVariantCarouselAssets.length > 0 ? activeVariantCarouselAssets : carouselAssets;
    const next = list.map((asset, itemIndex) => itemIndex === index ? { ...asset, altText } : asset);
    setCarouselAssets(next);
    try {
      await persistCarouselAssets(next);
    } catch (err) {
      toast.error(err.message || 'Could not save the media description');
    }
  };

  const label = entry => {
    if (!entry) return '';
    if (activeTheme.entity === 'person') return entry.name || '';
    const yearStr = entry.year || (entry.release_date ? new Date(entry.release_date).getFullYear() || entry.release_date.slice(0, 4) : null);
    return `${entry.title}${yearStr ? ` (${yearStr})` : ''}`;
  };
  const entityLabel = activeTheme.entity === 'person' ? 'Actor / Talent' : activeTheme.entity === 'play' ? 'Theatre Play' : 'Movie / Film';
  const isWeekendWatchlist = activeTheme.id === 'weekend_watchlist';
  const canGenerate = isWeekendWatchlist ? (selectedFilms.length >= 2 && selectedFilms.length <= 8) : Boolean(selected);
  const activeVariant = result?.variants?.find(variant => variant.platform === activePreviewPlatform) || result?.variants?.[0];
  const activePlatform = PLATFORMS.find(platform => platform.value === activeVariant?.platform) || PLATFORMS[0];
  const activeSpec = PLATFORM_SPECS[activeVariant?.platform] || PLATFORM_SPECS.instagram;
  const activeCaption = activeVariant
    ? (captionDrafts[activeVariant.id] ?? activeVariant.caption ?? '')
    : '';
  const captionIsDirty = Boolean(activeVariant)
    && activeCaption.trim() !== String(activeVariant.caption || '').trim();
  const activeCaptionLimit = CAPTION_LIMITS[activeVariant?.platform] || 2200;
  const selectedSingleAsset = result?.assets?.find(asset => asset.id === activeVariant?.selected_asset_id)
    || result?.assets?.find(asset => asset.format === 'custom_design')
    || result?.assets?.[0];
  const selectedSingleAssetUrl = selectedSingleAsset?.publicUrl || selectedSingleAsset?.public_url || '';
  const activeAssetIsReel = /\.(mp4|mov|webm)(?:$|\?)/i.test(selectedSingleAssetUrl)
    || String(selectedSingleAsset?.mime_type || selectedSingleAsset?.mimeType || '').startsWith('video/')
    || String(selectedSingleAsset?.format || '').includes('video');

  const activeVariantPostFormat = activeVariant?.platform_options?.post_format
    || (Array.isArray(activeVariant?.platform_options?.carousel_assets) && activeVariant.platform_options.carousel_assets.length > 1 ? 'carousel' : postFormat);

  const activeVariantCarouselAssets = Array.isArray(activeVariant?.platform_options?.carousel_assets) && activeVariant.platform_options.carousel_assets.length > 0
    ? activeVariant.platform_options.carousel_assets
    : (activeVariantPostFormat === 'carousel' ? carouselAssets : []);

  const activeVisualAssets = activeVariantPostFormat === 'carousel' && activeVariantCarouselAssets.length > 0
    ? activeVariantCarouselAssets
    : selectedSingleAsset ? [selectedSingleAsset] : [];

  // Automatically sync post format and aspect ratio with active platform variant's settings
  useEffect(() => {
    if (!activeVariant) return;
    const vFormat = activeVariant?.platform_options?.post_format
      || (Array.isArray(activeVariant?.platform_options?.carousel_assets) && activeVariant.platform_options.carousel_assets.length > 1 ? 'carousel' : 'single');
    setPostFormat(vFormat);
    if (Array.isArray(activeVariant?.platform_options?.carousel_assets) && activeVariant.platform_options.carousel_assets.length > 0) {
      setCarouselAssets(activeVariant.platform_options.carousel_assets);
    }

    const currentAsset = result?.assets?.find(a => a.id === activeVariant.selected_asset_id);
    const format = activeVariant.platform_options?.asset_format || currentAsset?.format;
    if (format === 'portrait_4_5') {
      setCanvasAspectRatio('4:5');
    } else if (format === 'vertical_9_16' || format === 'video_vertical_9_16' || format === 'custom_video') {
      setCanvasAspectRatio('9:16');
    } else if (format === 'landscape_16_9') {
      setCanvasAspectRatio('16:9');
    } else if (format === 'square_1_1') {
      setCanvasAspectRatio('1:1');
    } else {
      if (activeVariant.platform === 'tiktok') setCanvasAspectRatio('9:16');
      else if (activeVariant.platform === 'instagram') setCanvasAspectRatio('4:5');
      else setCanvasAspectRatio('1:1');
    }
  }, [activeVariant?.id, activeVariant?.platform, activeVariant?.selected_asset_id, activeVariant?.platform_options?.post_format]);

  useEffect(() => {
    if (activeVariant?.platform !== 'instagram') return;
    setInstagramAudio(activeVariant?.platform_options?.instagram_audio || null);
  }, [activeVariant?.id, activeVariant?.platform, activeVariant?.platform_options?.instagram_audio?.audio_id]);

  const handleSetPostFormat = async (targetFormat) => {
    if (targetFormat === 'carousel' && !supportsThemeOnPlatform(activeTheme.id, activeVariant?.platform)) {
      toast.error(`${activeTheme.name} is a carousel, but TikTok carousel publishing is not supported here.`);
      return;
    }
    setPostFormat(targetFormat);
    if (!activeVariant?.id) return;
    const targetVariantId = uploadScope === 'active' ? activeVariant.id : undefined;

    let initialCarousel = activeVariantCarouselAssets;
    let selectedAssetId = activeVariant.selected_asset_id;

    if (targetFormat === 'carousel') {
      if (initialCarousel.length < 2) {
        const available = result?.assets || [];
        if (available.length >= 2) {
          initialCarousel = available.slice(0, 2).map((a, i) => ({
            id: a.id || a.publicUrl,
            publicUrl: a.publicUrl,
            mediaType: a.mediaType || (a.format === 'custom_video' || a.format === 'video_vertical_9_16' ? 'video' : 'image'),
            altText: '',
            position: i,
          }));
        } else if (available.length === 1) {
          initialCarousel = [{
            id: available[0].id || available[0].publicUrl,
            publicUrl: available[0].publicUrl,
            mediaType: available[0].mediaType || (available[0].format === 'custom_video' || available[0].format === 'video_vertical_9_16' ? 'video' : 'image'),
            altText: '',
            position: 0,
          }];
        }
      }
      setCarouselAssets(initialCarousel);
    } else {
      // Switching to single: pick first slide as the single asset
      const firstSlide = activeVariantCarouselAssets[0];
      const match = (result?.assets || []).find(a => a.publicUrl === firstSlide?.publicUrl || a.id === firstSlide?.id) || result?.assets?.[0];
      if (match) selectedAssetId = match.id;
    }

    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(v => (!targetVariantId || v.id === targetVariantId)
        ? {
            ...v,
            selected_asset_id: selectedAssetId,
            platform_options: {
              ...(v.platform_options || {}),
              post_format: targetFormat,
              ...(targetFormat === 'carousel'
                ? {
                    carousel_assets: initialCarousel,
                    carousel_asset_urls: initialCarousel.map(a => a.publicUrl),
                  }
                : {}),
            },
          }
        : v),
    }));

    try {
      await fetch('/api/social?task=update_variant_options', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: activeVariant.id,
          options: {
            ...(activeVariant.platform_options || {}),
            post_format: targetFormat,
            ...(targetFormat === 'carousel'
              ? {
                  carousel_assets: initialCarousel,
                  carousel_asset_urls: initialCarousel.map(a => a.publicUrl),
                }
              : {}),
          },
        }),
      });

      if (targetFormat === 'carousel' && initialCarousel.length >= 2) {
        await persistCarouselAssets(initialCarousel);
      } else if (targetFormat === 'single') {
        await fetch('/api/social?task=update_variant_asset', {
          method: 'POST',
          headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            variantId: activeVariant.id,
            selectedAssetId,
          }),
        });
      }

      toast.success(`${uploadScope === 'active' ? activePlatform.label : 'All channels'} format set to ${targetFormat === 'carousel' ? 'Carousel' : 'Single post'}`);
    } catch (err) {
      console.warn('Failed to update variant post format:', err.message);
    }
  };

  const handleAspectRatioSelect = async (ratioId) => {
    setCanvasAspectRatio(ratioId);
    if (!activeVariant?.id) return;

    const formatMap = {
      '1:1': 'square_1_1',
      '4:5': 'portrait_4_5',
      '9:16': 'vertical_9_16',
      '16:9': 'landscape_16_9',
    };
    const targetFormat = formatMap[ratioId];

    // Check if the current variant or draft is using a custom uploaded video or image
    const currentAsset = (result?.assets || []).find(a => a.id === activeVariant.selected_asset_id);
    const isCustomUpload = currentAsset?.format === 'custom_video'
      || currentAsset?.format === 'custom_design'
      || currentAsset?.format === 'video_vertical_9_16'
      || currentAsset?.mediaType === 'video';

    // If custom media, preserve the uploaded asset; otherwise use matching template format
    let selectedAssetId = activeVariant.selected_asset_id;
    if (!isCustomUpload) {
      const matchingAsset = (result?.assets || []).find(a => a.format === targetFormat);
      if (matchingAsset) selectedAssetId = matchingAsset.id;
    }

    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(v => v.id === activeVariant.id
        ? {
            ...v,
            selected_asset_id: selectedAssetId,
            platform_options: {
              ...(v.platform_options || {}),
              asset_format: targetFormat,
              canvas_ratio: ratioId,
            },
          }
        : v),
    }));

    try {
      await fetch('/api/social?task=update_variant_asset', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: activeVariant.id,
          selectedAssetId,
          format: targetFormat,
        }),
      });
      toast.success(`${activePlatform.label} format set to ${ratioId}`);
    } catch (err) {
      console.warn('Failed to update aspect ratio on variant:', err.message);
    }
  };

  const handleSelectAssetForActivePlatform = async (asset) => {
    if (!activeVariant?.id) return;
    const targetVariantId = uploadScope === 'active' ? activeVariant.id : undefined;

    if (activeVariantPostFormat === 'carousel') {
      const currentList = activeVariantCarouselAssets;
      const existingIndex = currentList.findIndex(a => a.id === asset.id || a.publicUrl === asset.publicUrl);
      if (existingIndex >= 0) {
        if (currentList.length <= 2) {
          toast.error('A carousel needs at least 2 items. Switch to Single post or add another item first.');
          return;
        }
        await removeCarouselSlide(existingIndex);
      } else {
        if (currentList.length >= carouselLimit) {
          toast.error(`Platform limit reached (max ${carouselLimit} items)`);
          return;
        }
        const newSlide = {
          id: asset.id || asset.publicUrl,
          publicUrl: asset.publicUrl,
          mediaType: asset.mediaType || (asset.format === 'custom_video' || asset.format === 'video_vertical_9_16' ? 'video' : 'image'),
          altText: '',
          position: currentList.length,
        };
        const nextList = [...currentList, newSlide];
        await persistCarouselAssets(nextList, `Added to ${activePlatform.label} carousel (Slide ${nextList.length})`);
      }
      return;
    }

    // Single post mode:
    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(v => (!targetVariantId || v.id === targetVariantId)
        ? {
            ...v,
            selected_asset_id: asset.id,
            platform_options: {
              ...(v.platform_options || {}),
              asset_format: asset.format || 'square_1_1',
              post_format: 'single',
            },
          }
        : v),
    }));

    try {
      await fetch('/api/social?task=update_variant_asset', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: activeVariant.id,
          selectedAssetId: asset.id,
          format: asset.format || 'square_1_1',
        }),
      });
      toast.success(`Assigned ${asset.mediaType === 'video' ? 'video' : 'artwork'} to ${uploadScope === 'active' ? activePlatform.label : 'all channels'}`);
    } catch (err) {
      console.warn('Failed to assign asset:', err.message);
    }
  };

  const activeMentions = activeVariant?.mentions || activeVariant?.platform_options?.mentions || [];

  const handleAddTag = async (tagText) => {
    let clean = String(tagText || newTagInput || '').trim();
    if (!clean) return;
    if (!clean.startsWith('@')) clean = '@' + clean;
    clean = clean.replace(/[^a-zA-Z0-9_@.]/g, '');
    if (!clean || clean === '@') return;
    if (activeMentions.includes(clean)) {
      setNewTagInput('');
      return;
    }
    const nextMentions = [...activeMentions, clean];
    setNewTagInput('');

    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(v => v.id === activeVariant.id
        ? {
            ...v,
            mentions: nextMentions,
            platform_options: { ...(v.platform_options || {}), mentions: nextMentions },
          }
        : v),
    }));

    try {
      await fetch('/api/social?task=update_variant_options', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: activeVariant.id,
          options: { ...(activeVariant.platform_options || {}), mentions: nextMentions },
        }),
      });
      toast.success(`Tagged ${clean}`);
    } catch (err) {
      console.warn('Could not save tags:', err.message);
    }
  };

  const handleRemoveTag = async (tagToRemove) => {
    const nextMentions = activeMentions.filter(t => t !== tagToRemove);
    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(v => v.id === activeVariant.id
        ? {
            ...v,
            mentions: nextMentions,
            platform_options: { ...(v.platform_options || {}), mentions: nextMentions },
          }
        : v),
    }));

    try {
      await fetch('/api/social?task=update_variant_options', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: activeVariant.id,
          options: { ...(activeVariant.platform_options || {}), mentions: nextMentions },
        }),
      });
    } catch (err) {
      console.warn('Could not remove tag:', err.message);
    }
  };

  const handleInsertTagToCaption = (tag) => {
    const current = activeCaption;
    const updated = current.includes(tag) ? current : `${current} ${tag}`.trim();
    setCaptionDrafts(curr => ({ ...curr, [activeVariant.id]: updated }));
    toast.success(`Added ${tag} to caption`);
  };

  const toggleVariantStatus = async (variantToToggle) => {
    if (!variantToToggle?.id) return;
    const isCurrentlyCancelled = variantToToggle.status === 'cancelled';
    const nextStatus = isCurrentlyCancelled ? 'draft' : 'cancelled';

    setResult(curr => ({
      ...curr,
      variants: (curr?.variants || []).map(v => v.id === variantToToggle.id ? { ...v, status: nextStatus } : v),
    }));

    try {
      await fetch('/api/social?task=update_variant_options', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: variantToToggle.id,
          status: nextStatus,
          options: variantToToggle.platform_options || {},
        }),
      });
      toast.success(`${variantToToggle.platform} ${isCurrentlyCancelled ? 're-included in post' : 'excluded from post'}`);
    } catch (err) {
      toast.error(`Failed to update ${variantToToggle.platform}: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Active 30-Day Plan Slot Banner */}
      {slotContext && (
        <div className="flex items-center justify-between rounded-lg border border-brand/40 bg-brand/10 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
              <Icon icon="solar:calendar-date-bold" width="22" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-brand px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                  30-Day Plan Slot
                </span>
                <span className="text-xs font-mono font-bold text-text-primary">
                  {slotContext.scheduledDate} ({slotContext.dayName})
                </span>
              </div>
              <p className="mt-0.5 text-xs text-text-muted">
                Generating post for <span className="font-bold text-text-primary">{slotContext.seriesName}</span>
              </p>
            </div>
          </div>
          {onClearSlot && (
            <button
              type="button"
              onClick={onClearSlot}
              className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-bold text-text-muted hover:text-text-primary"
            >
              Clear Slot Mode
            </button>
          )}
        </div>
      )}

      {/* Main Composer Box */}
      <div className="rounded-lg border border-border bg-surface p-6">
        {/* Step 1: Select Content Theme (Collapsible) */}
        <div>
          <button
            type="button"
            onClick={() => setStep1Open(prev => !prev)}
            className="flex w-full items-center justify-between text-left group"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand/10 text-xs font-black text-brand">
                1
              </span>
              <h2 className="text-sm font-black uppercase tracking-widest text-text-primary group-hover:text-brand transition-colors">
                Select Content Theme
              </h2>
              {!step1Open && (
                <span className="ml-2 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-brand">
                  {activeTheme.name}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-text-muted">7-Day Rolling Strategy</span>
              <Icon
                icon={step1Open ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
                className="text-text-muted group-hover:text-text-primary transition-transform"
                width="16"
              />
            </div>
          </button>

          {step1Open && (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {EDITORIAL_THEMES.map(t => {
                const isSelected = themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`flex flex-col justify-between rounded-lg border p-4 text-left transition-all ${
                      isSelected
                        ? 'border-brand bg-brand/10 shadow-sm ring-1 ring-brand'
                        : 'border-border bg-surface-2 hover:border-brand/40 hover:bg-surface-2/80'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${isSelected ? 'bg-brand text-white' : 'bg-surface text-brand'}`}>
                          <Icon icon={t.icon} width="18" />
                        </div>
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${isSelected ? 'bg-brand text-white' : 'bg-surface text-text-muted'}`}>
                          {t.badge}
                        </span>
                      </div>

                      <h3 className="mt-3 text-xs font-black text-text-primary">
                        {t.name}
                      </h3>
                      <p className="mt-1 text-[10px] text-text-muted line-clamp-2">
                        {t.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Step 2: Choose Entity / Subject (Collapsible) */}
        <div className="mt-6 border-t border-border pt-6">
          <button
            type="button"
            onClick={() => setStep2Open(prev => !prev)}
            className="flex w-full items-center justify-between text-left group"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand/10 text-xs font-black text-brand">
                2
              </span>
              <h2 className="text-sm font-black uppercase tracking-widest text-text-primary group-hover:text-brand transition-colors">
                Choose Subject ({entityLabel})
              </h2>
              {!step2Open && (isWeekendWatchlist ? selectedFilms.length > 0 : selected) && (
                <span className="ml-2 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-brand">
                  {isWeekendWatchlist ? `${selectedFilms.length}/3 films` : label(selected)}
                </span>
              )}
            </div>
            <Icon
              icon={step2Open ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
              className="text-text-muted group-hover:text-text-primary transition-transform"
              width="16"
            />
          </button>

          {step2Open && (
            <>
              {isWeekendWatchlist ? (
                <div className="mt-3 space-y-3">
                  <div className="rounded-lg border border-brand/30 bg-brand/5 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-black text-text-primary">Build the Weekend Watchlist (up to 8 films)</p>
                        <p className="mt-0.5 text-[11px] text-text-muted">Choose between 2 and 8 films. Each film fills its own numbered Watchlist card.</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-brand px-2.5 py-1 text-[11px] font-black text-white">{selectedFilms.length}/8</span>
                    </div>
                    {selectedFilms.length > 0 && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                        {selectedFilms.map((film, index) => (
                          <div key={film.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border bg-surface p-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-brand/10 text-[10px] font-black text-brand">{index + 1}</span>
                            <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-text-primary">{label(film)}</span>
                            <button type="button" onClick={() => setSelectedFilms(current => current.filter(item => item.id !== film.id))} className="text-text-muted hover:text-red-400" aria-label={`Remove ${film.title}`}>
                              <Icon icon="solar:close-circle-linear" width="16" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {selectedFilms.length < 8 && (
                    <div className="relative">
                      <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder={activeTheme.placeholder}
                        className="h-11 w-full rounded-lg border border-border bg-surface-2 pl-4 pr-10 text-sm text-text-primary outline-none focus:border-brand"
                      />
                      {searching && <Icon icon="solar:spinner-linear" className="absolute right-3.5 top-3.5 animate-spin text-text-muted" width="18" />}
                      {results.length > 0 && (
                        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-xl">
                          {results.map(entry => {
                            const alreadyAdded = selectedFilms.some(film => film.id === entry.id);
                            return (
                              <button key={entry.id} type="button" disabled={alreadyAdded} onClick={() => {
                                setSelectedFilms(current => [...current, entry]);
                                setQuery('');
                                setResults([]);
                              }} className="flex w-full items-center gap-3 border-b border-border/50 px-4 py-2.5 text-left text-sm text-text-primary last:border-0 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40">
                                <img src={entry.poster_url || ''} alt="" className="h-9 w-9 shrink-0 rounded object-cover border border-border bg-surface-2" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
                                <span className="min-w-0 flex-1 truncate font-bold">{label(entry)}</span>
                                {alreadyAdded && <span className="text-[10px] font-bold text-brand">Added</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : selected ? (
                <div className="mt-3 flex items-center justify-between gap-4 rounded-lg border border-brand/40 bg-brand/5 p-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-surface-2 border border-border overflow-hidden">
                      <Icon
                        icon={activeTheme.entity === 'person' ? 'solar:user-linear' : activeTheme.entity === 'play' ? 'solar:masks-linear' : 'solar:clapperboard-linear'}
                        className="text-text-muted"
                        width="22"
                      />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-text-primary">{label(selected)}</h4>
                      <p className="font-mono text-[10px] text-text-muted">{selected.id}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-muted hover:text-text-primary"
                  >
                    Change Subject
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  <div className="relative">
                    <input
                      value={query}
                      onChange={e => setQuery(e.target.value)}
                      placeholder={activeTheme.placeholder}
                      className="h-11 w-full rounded-lg border border-border bg-surface-2 pl-4 pr-10 text-sm text-text-primary outline-none focus:border-brand"
                    />
                    {searching && (
                      <Icon
                        icon="solar:spinner-linear"
                        className="absolute right-3.5 top-3.5 animate-spin text-text-muted"
                        width="18"
                      />
                    )}
                    {results.length > 0 && (
                      <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-xl">
                        {results.map(entry => {
                          const hasYt = !!(entry?.trailer_youtube_id || entry?.youtube_watch_url || (entry?.trailer_external_url && entry.trailer_external_url.includes('youtu')));
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => {
                                setSelected(entry);
                                setResults([]);
                              }}
                              className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm text-text-primary hover:bg-surface-2 border-b border-border/50 last:border-0"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <img
                                  src={entry.photo_url || entry.poster_url || ''}
                                  alt=""
                                  className="h-9 w-9 shrink-0 rounded object-cover border border-border bg-surface-2"
                                  onError={e => {
                                    e.currentTarget.style.visibility = 'hidden';
                                  }}
                                />
                                <div className="min-w-0 flex-1">
                                  <span className="font-bold truncate block">{label(entry)}</span>
                                  {hasYt && (
                                    <span className="inline-flex items-center gap-0.5 mt-0.5 px-1.5 py-0.2 rounded text-[8px] font-black uppercase bg-red-500/20 text-red-400 border border-red-500/30">
                                      <Icon icon="mdi:youtube" width="10" /> YouTube Ready
                                    </span>
                                  )}
                                </div>
                              </div>
                              <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted shrink-0" width="14" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick Suggestion Pills */}
                  {activeTheme.suggestions?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                        Quick Suggestions:
                      </span>
                      {activeTheme.suggestions.map(s => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleSuggestionClick(s)}
                          className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-text-muted hover:border-brand hover:text-brand transition-colors"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {activeTheme.id === 'critics_say' && selected && (
                <div className="mt-3 rounded-lg border border-border bg-surface-2 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-black text-text-primary">Choose the critic to feature</p>
                      <p className="mt-0.5 text-[11px] text-text-muted">The selected quote, rating, and critic credit will appear on the artwork.</p>
                    </div>
                    {loadingCritics && <Icon icon="solar:spinner-linear" className="animate-spin text-text-muted" width="17" />}
                  </div>
                  {!loadingCritics && criticReviews.length === 0 && (
                    <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs font-semibold text-amber-600">No critic reviews have been added for this film yet. Choose another film or add a review first.</p>
                  )}
                  {criticReviews.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {criticReviews.map(review => {
                        const active = selectedCriticReview?.id === review.id;
                        return (
                          <button key={review.id} type="button" onClick={() => setSelectedCriticReview(review)} className={`w-full rounded-md border p-3 text-left transition-colors ${active ? 'border-brand bg-brand/10 ring-1 ring-brand' : 'border-border bg-surface hover:border-brand/50'}`}>
                            <div className="flex items-start gap-2.5">
                              {review.avatar_url ? <img src={review.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-brand"><Icon icon="solar:star-linear" width="15" /></span>}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2"><span className="truncate text-xs font-black text-text-primary">{review.critic_name || 'MuviDB Critics'}</span>{review.rating != null && <span className="shrink-0 text-[11px] font-black text-brand">{review.rating}/5</span>}</div>
                                {review.critic_title && <p className="text-[10px] font-semibold text-text-muted">{review.critic_title}</p>}
                                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-text-muted">“{review.quote}”</p>
                              </div>
                              {active && <Icon icon="solar:check-circle-bold" className="shrink-0 text-brand" width="17" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Step 3: Platform Selection (Collapsible) */}
        <div className="mt-6 border-t border-border pt-6">
          <button
            type="button"
            onClick={() => setStep3Open(prev => !prev)}
            className="flex w-full items-center justify-between text-left group"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand/10 text-xs font-black text-brand">
                3
              </span>
              <h2 className="text-sm font-black uppercase tracking-widest text-text-primary group-hover:text-brand transition-colors">
                Target Publishing Platforms
              </h2>
              {!step3Open && (
                <span className="ml-2 text-xs font-bold text-text-muted">
                  {platforms.join(', ').toUpperCase()}
                </span>
              )}
            </div>
            <Icon
              icon={step3Open ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
              className="text-text-muted group-hover:text-text-primary transition-transform"
              width="16"
            />
          </button>

          {activeTheme.id === 'where_to_watch' && (
            <div className="mt-3 rounded-xl border border-brand/30 bg-brand/5 p-3 text-sm text-text-primary">
              <p>Uses the film’s current portrait poster. Instagram: <strong>@muvi_database</strong>.</p>
              {!accountForPlatform.instagram && <p className="mt-1 text-amber-400">Connect @muvi_database in Connections before publishing to Instagram.</p>}
              {result?.contentItem?.id && <button type="button" disabled={refreshingPoster} onClick={refreshPoster} className="mt-2 font-bold text-brand disabled:opacity-50">
                {refreshingPoster ? 'Updating poster…' : posterChanged ? 'Poster changed — update draft' : 'Use latest film poster'}
              </button>}
              <p className="mt-1 text-xs text-text-muted">Scheduled posts keep their reviewed poster. Reopen the post to change it.</p>
            </div>
          )}
          {step3Open && (
            <div className="mt-3 space-y-3">
              {destinations.length > 0 && (
                <label className="block max-w-xl rounded-lg border border-border bg-surface-2 px-3 py-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">Destination channel</span>
                  <select value={destinationId} onChange={event => setDestinationId(event.target.value)} className="mt-1 w-full bg-transparent text-sm font-bold text-text-primary outline-none">
                    {destinations.map(destination => <option key={destination.id} value={destination.id}>{destination.name}</option>)}
                  </select>
                  <span className="text-[10px] text-text-muted">This draft will only route to this channel’s connected social accounts.</span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PLATFORMS.map(platform => {
                      const account = accountForPlatform[platform.value];
                      const label = account?.username ? `@${account.username}` : account?.display_name || 'No account linked';
                      const choices = availableSocialAccounts.filter(connection => connection.platform === platform.value);
                      return <label key={platform.value} className={`rounded-lg border px-2 py-1 text-[9px] font-bold ${account?.status === 'connected' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400' : 'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>
                        <span className="mr-1">{platform.label}:</span>
                        <select disabled={activeTheme.id === 'where_to_watch'} value={account?.id || ''} onChange={event => setDestinationAccount(platform.value, event.target.value)} className="max-w-[150px] bg-transparent outline-none">
                          <option value="">No account linked</option>
                          {choices.map(connection => <option key={connection.id} value={connection.id}>{connection.username ? `@${connection.username}` : connection.display_name || connection.external_account_id}</option>)}
                        </select>
                      </label>;
                    })}
                  </div>
                </label>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PLATFORMS.map(platform => {
                const isSelected = platforms.includes(platform.value);
                const isSupported = supportsThemeOnPlatform(activeTheme.id, platform.value);
                const account = accountForPlatform[platform.value];
                const handle = account?.username ? `@${account.username}` : 'Unmapped';
                const isConnected = account?.status === 'connected';

                return (
                  <button
                    key={platform.value}
                    type="button"
                    onClick={() => togglePlatform(platform.value)}
                    disabled={!isSupported}
                    title={!isSupported
                      ? `${activeTheme.name} requires a carousel, which TikTok cannot publish from this studio`
                      : undefined}
                    className={`group relative flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                      !isSupported
                        ? 'cursor-not-allowed border-white/5 bg-surface-2/40 opacity-40'
                        : isSelected
                        ? 'border-brand bg-brand/10 shadow-sm ring-1 ring-brand'
                        : 'border-white/10 bg-surface-2 hover:border-brand/40 hover:bg-surface-2/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="relative">
                        <span className={`flex h-10 w-10 items-center justify-center rounded-full text-white transition-all ${
                          isSelected
                            ? 'bg-gradient-to-tr ' + platform.accent + ' ring-2 ring-brand ring-offset-2 ring-offset-surface shadow-md'
                            : 'bg-white/10 text-text-muted group-hover:bg-white/20'
                        }`}>
                          <Icon icon={platform.icon} width="20" />
                        </span>
                        {isConnected && (
                          <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-[8px] text-black">
                            ✓
                          </span>
                        )}
                      </div>

                      <div className={`flex h-5 w-5 items-center justify-center rounded-full border transition-all ${
                        isSelected ? 'border-brand bg-brand text-white' : 'border-white/20 bg-transparent text-transparent'
                      }`}>
                        <Icon icon="solar:check-read-bold" width="12" />
                      </div>
                    </div>

                    <div className="mt-3">
                      <p className="text-xs font-black text-text-primary">{platform.label}</p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-text-muted">
                        {handle}
                      </p>
                    </div>
                  </button>
                );
              })}
              </div>
            </div>
          )}
        </div>

        {/* Generate Action Button */}
        <div className="mt-6 border-t border-border pt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={generate}
            disabled={disabled || generating || !canGenerate || !platforms.length || (activeTheme.id === 'critics_say' && !selectedCriticReview)}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-6 text-xs font-black uppercase tracking-wider text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 shadow-md"
          >
            <Icon
              icon={generating ? 'solar:spinner-linear' : 'solar:magic-stick-3-linear'}
              className={generating ? 'animate-spin' : ''}
              width="18"
            />
            {generating ? 'Generating High-Impact Copy & Assets…' : 'Generate Social Draft'}
          </button>

          {/* YouTube / Video Clip Studio Direct Launcher */}
          <button
            type="button"
            onClick={() => setVideoStudioOpen(true)}
            disabled={!result}
            title={!result ? 'Generate the social draft first so the rendered clip has somewhere to attach' : 'Open the YouTube and video clip studio'}
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-red-500/30 bg-red-600/10 px-5 text-xs font-black uppercase tracking-wider text-red-500 hover:bg-red-600/20 transition-all disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon icon="solar:clapperboard-play-bold" width="18" />
            <span>YouTube / Video Clip Studio</span>
          </button>
        </div>

        {/* GENERATED DRAFT WORKSPACE */}
        {result && (
          <div className="mt-8 rounded-lg border border-brand/30 bg-surface-2 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-4">
              <div className="flex items-center gap-2.5">
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${initialDraft ? 'bg-amber-500/10 text-amber-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                  <Icon icon={initialDraft ? 'solar:pen-new-square-bold' : 'solar:check-circle-bold'} width="18" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black uppercase tracking-widest text-text-primary">
                      {initialDraft ? 'Editing Scheduled Post' : 'Draft Created'}: {result.contentItem?.title}
                    </h3>
                    <span className={`rounded px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                      initialDraft ? 'bg-amber-500/15 text-amber-400' : 'bg-brand/15 text-brand'
                    }`}>
                      {initialDraft ? (result.contentItem?.status || 'Draft') : 'Ready for Scheduling'}
                    </span>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    {initialDraft
                      ? 'Full Studio editing mode: change visuals, format ratios, video clips, and copy.'
                      : 'Polish your visual canvas and edit platform copy before scheduling.'}
                  </p>
                </div>
              </div>

              {/* Action buttons: Reset or Return to Queue */}
              <div className="flex items-center gap-2">
                {initialDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearDraft?.();
                      onGenerated?.(result, { action: 'scheduled' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-muted hover:text-text-primary hover:border-brand transition-all"
                  >
                    <Icon icon="solar:arrow-left-linear" width="14" />
                    <span>Back to Queue</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetComposer}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-muted hover:text-brand hover:border-brand/50 transition-all shadow-2xs"
                  title="Clear composer and start a fresh post"
                >
                  <Icon icon="solar:restart-linear" width="14" />
                  <span>+ Create Fresh Post</span>
                </button>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              <div className="grid gap-3 rounded-xl border border-border bg-surface p-4 md:grid-cols-[minmax(260px,360px)_1fr] md:items-center">
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-1.5">
                  {[
                    { value: 'single', label: 'Single post (image / video)', icon: 'solar:gallery-linear' },
                    { value: 'carousel', label: 'Carousel (images + videos)', icon: 'solar:gallery-wide-linear' },
                  ].map(option => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        handleSetPostFormat(option.value);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2.5 text-xs font-bold transition-colors ${
                        activeVariantPostFormat === option.value ? 'bg-brand text-white shadow-sm' : 'text-text-muted hover:bg-surface hover:text-text-primary'
                      }`}
                    >
                      <Icon icon={option.icon} width="16" /> {option.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-text-primary">
                      {activeVariantPostFormat === 'carousel' ? 'Build a carousel of images, video + images, or multiple videos' : 'Use an image or video (MP4/WebM) as the complete post'}
                    </p>
                    <p className="mt-1 text-[10px] text-text-muted">
                      {activeVariantPostFormat === 'carousel'
                        ? `Add up to ${carouselLimit} items (mix videos and images freely). Instagram supports 10 items; Threads supports 20 items.`
                        : 'Your upload replaces the entire generated graphic. MP4 and WebM videos are supported up to 50 MB.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">Target:</span>
                      <select
                        value={uploadScope}
                        onChange={e => setUploadScope(e.target.value)}
                        className="bg-transparent text-xs font-bold text-text-primary outline-none cursor-pointer"
                      >
                        <option value="active">Only {activePlatform.label}</option>
                        <option value="all">All Selected Channels</option>
                      </select>
                    </div>
                    {activeVariantPostFormat === 'carousel' && (
                      <div className="flex flex-wrap gap-1">
                        {(result?.variants || []).map(variant => {
                          const count = Array.isArray(variant.platform_options?.carousel_asset_urls)
                            ? variant.platform_options.carousel_asset_urls.length
                            : 0;
                          return (
                            <span key={variant.id} className={`rounded-full border px-2 py-1 text-[9px] font-black uppercase ${count >= 2 ? 'border-emerald-500/30 text-emerald-400' : 'border-amber-500/30 text-amber-300'}`}>
                              {variant.platform}: {count} item{count === 1 ? '' : 's'}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                      multiple={activeVariantPostFormat === 'carousel' && replaceSlideIndex === null}
                      ref={fileInputRef}
                      onChange={handleCustomImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceSlideIndex(null);
                        setTimeout(() => fileInputRef.current?.click(), 0);
                      }}
                      disabled={uploadingCustom}
                      className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-black text-white hover:bg-brand-hover disabled:opacity-50 shadow-sm"
                    >
                      <Icon
                        icon={uploadingCustom ? 'solar:spinner-linear' : 'solar:upload-track-2-linear'}
                        className={uploadingCustom ? 'animate-spin' : ''}
                        width="16"
                      />
                      {uploadingCustom
                        ? activeVariantPostFormat === 'carousel' ? 'Updating carousel…' : 'Uploading media…'
                        : activeVariantPostFormat === 'carousel'
                          ? activeVariantCarouselAssets.length ? 'Add media' : 'Choose 2 or more items'
                          : 'Upload image or video'}
                    </button>
                  </div>
                </div>
              </div>

              {activeVariantPostFormat === 'carousel' && activeVariantCarouselAssets.length > 0 && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs font-bold text-emerald-400">
                  <Icon icon="solar:check-circle-bold" className="mr-1.5 inline" width="15" />
                  {activeVariantCarouselAssets.length}/{carouselLimit} items attached for {activePlatform.label} as a swipeable post.
                  {' '}Mix videos and images freely. Caption applies to the full post.
                </div>
              )}

              {/* Viewport Layout Mode Switcher & Channel Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-text-muted">
                    Active Publishing Channel & Format
                  </p>
                  <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
                    {result.variants?.map(variant => {
                      const platform = PLATFORMS.find(entry => entry.value === variant.platform) || PLATFORMS[0];
                      const isActive = variant.platform === activeVariant?.platform;
                      const isCancelled = variant.status === 'cancelled';
                      const account = accountForPlatform[variant.platform];
                      const handle = account?.username ? `@${account.username}` : null;
                      return (
                        <div key={variant.id} className="inline-flex items-center">
                          <button
                            type="button"
                            onClick={() => setActivePreviewPlatform(variant.platform)}
                            className={`inline-flex min-w-fit items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-black transition-all ${
                              isCancelled
                                ? 'border-dashed border-rose-500/30 bg-rose-500/5 text-rose-300 opacity-60'
                                : isActive
                                  ? 'border-brand bg-brand/10 text-brand ring-2 ring-brand/40 shadow-sm'
                                  : 'border-white/10 bg-surface text-text-muted hover:border-white/20 hover:text-text-primary'
                            }`}
                          >
                            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-white ${
                              isCancelled ? 'bg-rose-500/20 text-rose-400' : isActive ? 'bg-gradient-to-tr ' + platform.accent : 'bg-white/10 text-text-muted'
                            }`}>
                              <Icon icon={platform.icon} width={12} />
                            </span>
                            <span className={isCancelled ? 'line-through text-rose-300/80' : ''}>{platform.label}</span>
                            {isCancelled ? (
                              <span className="rounded bg-rose-500/20 px-1 py-0.2 text-[8px] font-mono font-bold text-rose-400 uppercase">OFF</span>
                            ) : handle ? (
                              <span className="font-mono text-[9px] font-normal opacity-70">
                                {handle}
                              </span>
                            ) : null}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* View Space Layout Switcher (CapCut-Style + Live Phone Preview Mode) */}
                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-surface p-1">
                  {[
                    { id: 'split', label: 'Split View', icon: 'solar:sidebar-minimalistic-linear' },
                    { id: 'canvas_focus', label: 'Canvas Focus', icon: 'solar:maximize-square-2-linear' },
                    { id: 'caption_focus', label: 'Caption Focus', icon: 'solar:document-text-linear' },
                    { id: 'phone_preview', label: 'Live Phone Feed', icon: 'solar:smartphone-linear' },
                  ].map(mode => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setViewLayout(mode.id)}
                      title={mode.label}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all ${
                        viewLayout === mode.id
                          ? 'bg-brand text-white shadow-sm'
                          : 'text-text-muted hover:bg-surface-2 hover:text-text-primary'
                      }`}
                    >
                      <Icon icon={mode.icon} width="14" />
                      <span className="hidden sm:inline">{mode.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Excluded Channel Warning Banner */}
              {activeVariant?.status === 'cancelled' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                  <div className="flex items-center gap-2.5">
                    <Icon icon="solar:close-circle-bold" className="text-lg text-rose-400 shrink-0" />
                    <div>
                      <p className="font-bold text-rose-100">{activePlatform.label} is excluded from this draft</p>
                      <p className="text-[11px] text-rose-200/80">This channel will be skipped when scheduling or publishing.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleVariantStatus(activeVariant)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 shadow-sm transition-all"
                  >
                    <Icon icon="solar:check-circle-bold" width="14" />
                    <span>Re-Include {activePlatform.label}</span>
                  </button>
                </div>
              )}

              {/* Platform Guidelines & Aspect Ratio Assistant */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-brand">
                    <Icon icon={activeSpec.icon} width="22" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-text-primary">{activeSpec.label} Specifics</span>
                      <span className="rounded bg-brand/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-brand">
                        Optimal: {activeSpec.optimalRatio}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      {postFormat === 'carousel' ? activeSpec.carouselSupport : activeSpec.videoSupport} · <span className="text-text-secondary">{activeSpec.tips}</span>
                    </p>
                  </div>
                </div>

                {/* Per-Platform Aspect Ratio Selector & Platform Toggle */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-text-muted mr-1">Aspect Ratio:</span>
                  {[
                    { id: '1:1', label: '1:1', desc: 'Square' },
                    { id: '4:5', label: '4:5', desc: 'Portrait' },
                    { id: '9:16', label: '9:16', desc: 'Vertical' },
                    { id: '16:9', label: '16:9', desc: 'Landscape' },
                  ].map(ratio => (
                    <button
                      key={ratio.id}
                      type="button"
                      onClick={() => handleAspectRatioSelect(ratio.id)}
                      title={ratio.desc}
                      className={`rounded-md px-2.5 py-1 text-xs font-black transition-all ${
                        canvasAspectRatio === ratio.id
                          ? 'bg-brand text-white shadow-sm ring-1 ring-brand'
                          : 'border border-border bg-surface-2 text-text-muted hover:border-brand/40 hover:text-text-primary'
                      }`}
                    >
                      {ratio.label}
                    </button>
                  ))}

                  <span className="h-4 w-px bg-border mx-1 hidden sm:block" />

                  {/* Exclude / Include Channel Toggle Button */}
                  <button
                    type="button"
                    onClick={() => toggleVariantStatus(activeVariant)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-all border ${
                      activeVariant?.status === 'cancelled'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                    }`}
                    title={activeVariant?.status === 'cancelled' ? `Re-include ${activePlatform.label}` : `Unselect / exclude ${activePlatform.label} from this post`}
                  >
                    <Icon icon={activeVariant?.status === 'cancelled' ? 'solar:check-circle-bold' : 'solar:close-circle-bold'} width="13" />
                    <span>{activeVariant?.status === 'cancelled' ? 'Include Channel' : 'Exclude Channel'}</span>
                  </button>

                  {/* 1-Click Round-Trip Open in Studio Button */}
                  <button
                    type="button"
                    onClick={() => handleOpenInStudio()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-xs font-black text-white shadow-xs transition-all active:scale-95"
                    title="Open in OpenCut Studio to crop, resize, and add watermark with instant round-trip save"
                  >
                    <Icon icon="solar:magic-stick-3-bold" width="14" />
                    <span>🎨 Open in Studio</span>
                  </button>
                </div>
              </div>

              {/* Instagram Carousel Aspect Ratio Compatibility Helper Banner */}
              {activePlatform.id === 'instagram' && activeVariantPostFormat === 'carousel' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base">⚠️</span>
                    <div>
                      <p className="font-bold text-amber-100">Instagram Carousel Aspect Ratio Rule</p>
                      <p className="text-[11px] text-amber-200/80">
                        Instagram requires all carousel items to share identical aspect ratios (e.g. 1:1 Square or 4:5 Portrait). Mixed landscape + portrait files will be rejected by Meta.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenInStudio(null, '1:1')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1 text-xs font-black text-black shadow-xs hover:bg-amber-400 transition"
                  >
                    <Icon icon="solar:crop-minimalistic-bold" width="14" />
                    <span>Crop to 1:1 in Studio</span>
                  </button>
                </div>
              )}

              {/* Dynamic Viewport Grid */}
              <div className={`grid min-w-0 items-start gap-6 ${
                viewLayout === 'canvas_focus'
                  ? 'grid-cols-1'
                  : viewLayout === 'caption_focus'
                    ? 'grid-cols-1'
                    : viewLayout === 'phone_preview'
                      ? 'grid-cols-1 lg:grid-cols-12'
                      : 'lg:grid-cols-12'
              }`}>
                {/* Visual Canvas Column */}
                {viewLayout !== 'caption_focus' && viewLayout !== 'phone_preview' && (
                  <section className={`min-w-0 space-y-3 ${viewLayout === 'canvas_focus' ? 'w-full' : 'lg:col-span-6'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black uppercase tracking-wider text-text-primary">{activePlatform.label} Visual Canvas</p>
                        <p className="text-[10px] text-text-muted">Framed in {canvasAspectRatio} ratio for {activePlatform.label}.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {activeVisualAssets[0]?.publicUrl && (
                          <a
                            href={activeVisualAssets[0].publicUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            download
                            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-surface px-2.5 py-1 text-[10px] font-bold text-white hover:border-brand hover:text-brand transition-colors shadow-2xs"
                            title="Download current media file"
                          >
                            <Icon icon="solar:download-minimalistic-bold" width="12" />
                            <span>Download Media</span>
                          </a>
                        )}
                        <span className="rounded-full border border-border px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-text-muted">
                          {postFormat === 'carousel' ? `${activeVisualAssets.length} slides` : activeVariant?.platform_options?.poster_only || selectedSingleAsset?.format === 'custom_design' ? 'Movie poster' : 'MuviDB graphic'}
                        </span>
                      </div>
                    </div>

                    {/* Media Library Selector Strip for Active Platform */}
                    {result.assets?.length > 1 && (
                      <div className="rounded-xl border border-border bg-surface p-3 space-y-2 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5">
                            <Icon icon="solar:gallery-favourite-bold" className="text-brand" width="16" />
                            <span className="text-[11px] font-black uppercase tracking-wider text-text-primary">
                              Available Media for this Draft ({result.assets.length} items)
                            </span>
                          </div>
                          <span className="text-[10px] text-text-muted">
                            {activeVariantPostFormat === 'carousel'
                              ? <span>Click items to <strong className="text-brand">add/remove slides</strong> for {activePlatform.label}</span>
                              : <span>Click an item to <strong className="text-brand">use as active post</strong> for {activePlatform.label}</span>}
                          </span>
                        </div>

                        <div className="flex gap-2 overflow-x-auto pb-1 pt-1">
                          {result.assets.map((asset, idx) => {
                            const isSingleSelected = activeVariant?.selected_asset_id === asset.id || (!activeVariant?.selected_asset_id && idx === 0);
                            const carouselIndex = activeVariantCarouselAssets.findIndex(
                              a => a.id === asset.id || a.publicUrl === asset.publicUrl
                            );
                            const isInCarousel = carouselIndex >= 0;
                            const isVid = asset.mediaType === 'video' || asset.format === 'custom_video' || asset.format === 'video_vertical_9_16';

                            const isHighlighted = activeVariantPostFormat === 'carousel' ? isInCarousel : isSingleSelected;

                            return (
                              <div
                                key={asset.id || idx}
                                className={`relative group shrink-0 rounded-lg overflow-hidden border-2 transition-all ${
                                  isHighlighted
                                    ? 'border-brand ring-2 ring-brand/30 shadow-md scale-[1.02]'
                                    : 'border-border bg-black hover:border-brand/50 opacity-60 hover:opacity-100'
                                }`}
                                style={{ width: '88px', height: '88px' }}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectAssetForActivePlatform(asset)}
                                  title={activeVariantPostFormat === 'carousel'
                                    ? (isInCarousel ? `Remove Slide ${carouselIndex + 1} from ${activePlatform.label} carousel` : `Add to ${activePlatform.label} carousel`)
                                    : `Use this ${isVid ? 'video' : 'image'} for ${activePlatform.label}`}
                                  className="h-full w-full block text-left"
                                >
                                  {isVid ? (
                                    <video src={asset.publicUrl} muted className="h-full w-full object-cover" />
                                  ) : (
                                    <img src={asset.publicUrl} alt="Asset thumbnail" className="h-full w-full object-cover" />
                                  )}
                                </button>

                                {/* Asset Format Badge */}
                                <span className="absolute top-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-white pointer-events-none">
                                  {isVid ? 'Video' : asset.format?.replace(/_/g, ' ') || 'Image'}
                                </span>

                                {/* Quick Download Icon Button */}
                                <a
                                  href={asset.publicUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download
                                  onClick={e => e.stopPropagation()}
                                  className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded bg-black/80 text-white opacity-0 group-hover:opacity-100 hover:bg-brand transition-all"
                                  title="Download this file"
                                >
                                  <Icon icon="solar:download-minimalistic-bold" width="10" />
                                </a>

                                {/* Selection Badge */}
                                {activeVariantPostFormat === 'carousel' ? (
                                  isInCarousel ? (
                                    <div className="absolute inset-x-0 bottom-0 bg-brand text-white text-[8px] font-black text-center py-0.5 flex items-center justify-center gap-0.5 pointer-events-none">
                                      <Icon icon="solar:check-circle-bold" width="10" />
                                      <span>Slide {carouselIndex + 1}</span>
                                    </div>
                                  ) : (
                                    <div className="absolute inset-x-0 bottom-0 bg-black/80 text-text-muted group-hover:text-white group-hover:bg-brand/90 text-[8px] font-black text-center py-0.5 flex items-center justify-center gap-0.5 transition-colors pointer-events-none">
                                      <Icon icon="solar:add-circle-linear" width="10" />
                                      <span>+ Add Slide</span>
                                    </div>
                                  )
                                ) : (
                                  isSingleSelected && (
                                    <div className="absolute inset-x-0 bottom-0 bg-brand text-white text-[8px] font-black text-center py-0.5 flex items-center justify-center gap-0.5 pointer-events-none">
                                      <Icon icon="solar:check-circle-bold" width="10" />
                                      <span>Active</span>
                                    </div>
                                  )
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* CapCut-Style Social Canvas Viewport */}
                    <SocialCanvasViewport
                      mediaUrl={activeVisualAssets[0]?.publicUrl}
                      mediaType={activeVisualAssets[0]?.mediaType || (activeVisualAssets[0]?.format === 'custom_video' ? 'video' : 'image')}
                      aspectRatio={canvasAspectRatio}
                      onAspectRatioChange={handleAspectRatioSelect}
                      platformLabel={activePlatform.label}
                      platformIcon={activePlatform.icon}
                      platformAccent={activePlatform.accent}
                      allowVideoCut={true}
                      onCutVideo={handleCanvasCutVideo}
                      onOpenVideoStudio={() => setVideoStudioOpen(true)}
                    >
                      {activeVisualAssets[0] ? (
                        activeVisualAssets[0].mediaType === 'video' ? (
                          activeVisualAssets[0].publicUrl?.includes('youtube.com') || activeVisualAssets[0].publicUrl?.includes('youtu.be') ? (
                            <iframe
                              key={activeVisualAssets[0].publicUrl}
                              src={
                                activeVisualAssets[0].publicUrl.includes('youtube.com/embed/')
                                  ? activeVisualAssets[0].publicUrl
                                  : (() => {
                                      try {
                                        const parsed = new URL(activeVisualAssets[0].publicUrl);
                                        let vid = '';
                                        if (activeVisualAssets[0].publicUrl.includes('youtu.be/')) {
                                          vid = parsed.pathname.slice(1).split('?')[0];
                                        } else if (activeVisualAssets[0].publicUrl.includes('shorts/')) {
                                          vid = parsed.pathname.split('shorts/')[1]?.split('?')[0];
                                        } else {
                                          vid = parsed.searchParams.get('v') || '';
                                        }
                                        if (vid) {
                                          const start = parsed.searchParams.get('start');
                                          const end = parsed.searchParams.get('end');
                                          let embed = `https://www.youtube.com/embed/${vid}?autoplay=1&enablejsapi=1`;
                                          if (start) embed += `&start=${start}`;
                                          if (end) embed += `&end=${end}`;
                                          return embed;
                                        }
                                      } catch {}
                                      return activeVisualAssets[0].publicUrl;
                                    })()
                              }
                              title="Video Canvas Preview"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              className="h-full w-full border-0 object-cover"
                            />
                          ) : (
                            <video
                              key={activeVisualAssets[0].publicUrl}
                              src={activeVisualAssets[0].publicUrl}
                              controls
                              playsInline
                              preload="auto"
                              className="h-full w-full object-contain"
                            />
                          )
                        ) : (
                          <img
                            src={activeVisualAssets[0].publicUrl}
                            alt={`${activePlatform.label} post preview`}
                            className="h-full w-full object-contain"
                          />
                        )
                      ) : (
                        <div className="flex flex-col items-center gap-2 py-20 text-text-muted">
                          <Icon icon="solar:gallery-remove-linear" width="42" />
                          <span className="text-xs">Upload artwork or fetch YouTube video to preview</span>
                        </div>
                      )}
                    </SocialCanvasViewport>

                    {activeVariantPostFormat === 'carousel' && activeVariantCarouselAssets.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-2">
                        {activeVariantCarouselAssets.map((asset, index) => (
                          <div key={asset.id} className="overflow-hidden rounded-lg border border-border bg-surface">
                            <div className="relative bg-black">
                              {asset.mediaType === 'video' ? (
                                <video src={asset.publicUrl} muted playsInline className="aspect-square w-full object-cover" />
                              ) : (
                                <img src={asset.publicUrl} alt={asset.altText || `Carousel item ${index + 1}`} className="aspect-square w-full object-cover" />
                              )}
                              <span className="absolute bottom-1.5 left-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[8px] font-black uppercase text-white">
                                {asset.mediaType || 'image'}
                              </span>
                            <div className="absolute inset-x-1.5 top-1.5 flex items-center justify-between">
                              <span className="rounded-full bg-black/80 px-2 py-1 text-[9px] font-black text-white">{index + 1}</span>
                              <div className="flex gap-1">
                                <button type="button" aria-label={`Move slide ${index + 1} left`} onClick={() => moveCarouselSlide(index, -1)} disabled={index === 0 || reorderingCarousel} className="rounded-full bg-black/80 p-1 text-white disabled:opacity-30">
                                  <Icon icon="solar:arrow-left-linear" width="12" />
                                </button>
                                <button type="button" aria-label={`Move slide ${index + 1} right`} onClick={() => moveCarouselSlide(index, 1)} disabled={index === activeVariantCarouselAssets.length - 1 || reorderingCarousel} className="rounded-full bg-black/80 p-1 text-white disabled:opacity-30">
                                  <Icon icon="solar:arrow-right-linear" width="12" />
                                </button>
                                <button type="button" aria-label={`Replace carousel item ${index + 1}`} onClick={() => { setReplaceSlideIndex(index); setTimeout(() => fileInputRef.current?.click(), 0); }} disabled={uploadingCustom || reorderingCarousel} className="rounded-full bg-black/80 p-1 text-white disabled:opacity-30">
                                  <Icon icon="solar:refresh-linear" width="12" />
                                </button>
                                <button type="button" aria-label={`Remove carousel item ${index + 1}`} onClick={() => removeCarouselSlide(index)} disabled={activeVariantCarouselAssets.length <= 2 || uploadingCustom || reorderingCarousel} className="rounded-full bg-red-600/90 p-1 text-white disabled:opacity-30">
                                  <Icon icon="solar:trash-bin-trash-linear" width="12" />
                                </button>
                              </div>
                            </div>
                            </div>
                            <div className="p-2">
                              <label className="text-[9px] font-black uppercase tracking-wider text-text-muted">Media description</label>
                              <textarea
                                value={asset.altText || ''}
                                onChange={event => {
                                  const text = event.target.value;
                                  setCarouselAssets(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, altText: text } : entry));
                                }}
                                onBlur={event => saveCarouselAltText(index, event.target.value)}
                                maxLength={1000}
                                rows={2}
                                placeholder="Describe this item for accessibility"
                                className="mt-1 w-full resize-y rounded border border-border bg-surface-2 px-2 py-1.5 text-[10px] text-text-primary outline-none focus:border-brand"
                              />
                            </div>
                          </div>
                        ))}

                        {/* Prominent "+" Add More Media Card */}
                        {activeVariantCarouselAssets.length < carouselLimit && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceSlideIndex(null);
                              setTimeout(() => fileInputRef.current?.click(), 0);
                            }}
                            disabled={uploadingCustom || reorderingCarousel}
                            className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-surface-2/70 p-4 text-text-muted hover:border-brand hover:bg-brand/5 hover:text-brand transition-all aspect-square min-h-[160px] group shadow-xs"
                          >
                            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface group-hover:bg-brand group-hover:text-white border border-border transition-all shadow-sm">
                              <Icon icon={uploadingCustom ? 'solar:spinner-linear' : 'solar:add-circle-bold'} className={uploadingCustom ? 'animate-spin' : ''} width="24" />
                            </div>
                            <span className="text-[11px] font-black uppercase tracking-wider">
                              {uploadingCustom ? 'Adding…' : 'Add Media'}
                            </span>
                            <span className="text-[9px] text-text-muted">
                              Image or Video ({activeVariantCarouselAssets.length}/{carouselLimit})
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* Live Phone Feed Preview Mode (Pastis-Style) */}
                {viewLayout === 'phone_preview' && (
                  <section className="lg:col-span-5 flex flex-col items-center justify-center space-y-3 py-2">
                    <div className="flex items-center justify-between w-full max-w-[340px] px-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                        Live {activePlatform.label} Simulator
                      </span>
                      <span className="text-[10px] font-bold text-emerald-400">
                        ● Live Render
                      </span>
                    </div>
                    <LivePhoneFeedPreview
                      platform={activeVariant?.platform}
                      mediaUrl={activeVisualAssets[0]?.publicUrl}
                      mediaType={activeVisualAssets[0]?.mediaType || (activeVisualAssets[0]?.format === 'custom_video' ? 'video' : 'image')}
                      aspectRatio={canvasAspectRatio}
                      caption={activeCaption}
                      hashtags={activeVariant?.hashtags || []}
                      mentions={activeMentions}
                      accountHandle={accountForPlatform[activeVariant?.platform]?.username || 'muvidb_'}
                      carouselAssets={activeVariantCarouselAssets}
                      isCarousel={activeVariantPostFormat === 'carousel'}
                    />
                  </section>
                )}

                {/* Caption & Settings Column */}
                {viewLayout !== 'canvas_focus' && (
                  <section className={`min-w-0 space-y-4 ${
                    viewLayout === 'caption_focus'
                      ? 'w-full'
                      : viewLayout === 'phone_preview'
                        ? 'lg:col-span-7'
                        : 'lg:col-span-6'
                  }`}>
                  {/* Caption Editor Card with Rich Pastis Toolbar */}
                  <div className="rounded-2xl border border-white/10 bg-surface p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                      <div className="flex items-center gap-3">
                        <span className={`flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-tr ${activePlatform.accent} text-white shadow-sm`}>
                          <Icon icon={activePlatform.icon} width="20" />
                        </span>
                        <div>
                          <p className="text-xs font-black text-text-primary">MuviDB Caption on {activePlatform.label}</p>
                          <p className="text-[10px] text-text-muted">Tailor the copy for this specific audience.</p>
                        </div>
                      </div>

                      {/* Circular Character Counter Ring & Actions */}
                      <div className="flex items-center gap-3">
                        <CharacterProgressRing
                          current={activeCaption.length}
                          max={activeCaptionLimit}
                        />

                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await persistCaption(activeVariant, activeCaption);
                            } catch (err) {
                              toast.error(err.message || 'Could not save caption');
                            }
                          }}
                          disabled={!captionIsDirty || savingCaptionId === activeVariant?.id}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-black text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40 transition-all shadow-sm"
                        >
                          <Icon icon={savingCaptionId === activeVariant?.id ? 'solar:spinner-linear' : 'solar:diskette-bold'} className={savingCaptionId === activeVariant?.id ? 'animate-spin' : ''} width="15" />
                          {savingCaptionId === activeVariant?.id ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </div>

                    {/* AI Copywriting Assistant Toolbar */}
                    <div className="rounded-xl border border-brand/30 bg-gradient-to-r from-brand/10 via-surface-2 to-surface-2 p-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-brand">
                            ✨ AI Copy Assistant
                          </span>

                          {/* Engine Toggle */}
                          <div className="inline-flex rounded-lg border border-white/10 bg-surface p-0.5 text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => {
                                setComposerAiEngine('cohere');
                                generateComposerCopy(composerAiAngle, 'cohere');
                              }}
                              className={`rounded px-2 py-0.5 transition-all ${
                                composerAiEngine === 'cohere' ? 'bg-brand text-white shadow-xs' : 'text-text-muted hover:text-white'
                              }`}
                            >
                              🪄 Cohere
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setComposerAiEngine('gemini');
                                generateComposerCopy(composerAiAngle, 'gemini');
                              }}
                              className={`rounded px-2 py-0.5 transition-all ${
                                composerAiEngine === 'gemini' ? 'bg-violet-600 text-white shadow-xs' : 'text-text-muted hover:text-white'
                              }`}
                            >
                              ⚡ Gemini
                            </button>
                          </div>

                          {/* Tone / Angle Selector */}
                          <select
                            value={composerAiAngle}
                            onChange={e => {
                              setComposerAiAngle(e.target.value);
                              generateComposerCopy(e.target.value, composerAiEngine);
                            }}
                            className="h-7 rounded-lg border border-white/10 bg-surface px-2 text-[11px] font-bold text-text-primary outline-none focus:border-brand"
                          >
                            {COMPOSER_COPY_ANGLES.map(a => (
                              <option key={a.value} value={a.value}>
                                {a.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={() => generateComposerCopy(composerAiAngle, composerAiEngine)}
                          disabled={composerAiGenerating || (!selected && !selectedFilms.length && !result?.contentItem)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1 text-xs font-bold text-white hover:bg-brand-hover transition-all disabled:opacity-50 shadow-xs"
                        >
                          <Icon
                            icon={composerAiGenerating ? 'solar:spinner-linear' : 'solar:magic-stick-3-bold'}
                            className={composerAiGenerating ? 'animate-spin' : ''}
                            width="14"
                          />
                          <span>{composerAiGenerating ? 'Writing…' : `Generate 3 Variations (${composerAiEngine.toUpperCase()})`}</span>
                        </button>
                      </div>

                      {/* 3 Variations Selector */}
                      {composerAiVariations.length > 0 && (
                        <div className="space-y-2 pt-1 border-t border-white/10">
                          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-text-muted">
                            <span>Select Copywriting Variation</span>
                            <div className="flex items-center gap-2">
                              <span className="text-brand font-mono text-[9px]">Engine: {composerAiEngine} · Tone: {composerAiAngle}</span>
                              <button
                                type="button"
                                onClick={handleApplyVariationToAllPlatforms}
                                className="text-[10px] font-bold text-brand hover:underline"
                                title="Apply this variation to all connected channels"
                              >
                                🔗 Sync to all channels
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {composerAiVariations.map(v => {
                              const platformKey = activeVariant?.platform || 'instagram';
                              const captionPreview = v.captions?.[platformKey] || v.captions?.instagram || '';
                              const isSelected = composerSelectedVarKey === v.key;
                              return (
                                <button
                                  key={v.key}
                                  type="button"
                                  onClick={() => handleSelectComposerVariation(v.key)}
                                  className={`rounded-lg border p-2 text-left transition-all ${
                                    isSelected
                                      ? 'border-brand bg-brand/15 text-white ring-1 ring-brand shadow-xs'
                                      : 'border-white/10 bg-surface text-text-muted hover:border-white/20 hover:text-white'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-xs font-black">
                                    <span>Option {v.key} ({v.label})</span>
                                    {isSelected && <Icon icon="solar:check-circle-bold" className="text-brand" width="14" />}
                                  </div>
                                  <p className="mt-1 text-[10px] line-clamp-2 leading-relaxed opacity-90">{captionPreview}</p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Rich Formatting & Tag Helpers Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-surface-2/80 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            const updated = `${activeCaption} **highlight**`;
                            setCaptionDrafts(curr => ({ ...curr, [activeVariant.id]: updated }));
                          }}
                          title="Bold text"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/5 bg-surface text-text-secondary hover:border-brand/40 hover:text-brand transition-all font-serif font-black"
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = `${activeCaption} *italic*`;
                            setCaptionDrafts(curr => ({ ...curr, [activeVariant.id]: updated }));
                          }}
                          title="Italic text"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/5 bg-surface text-text-secondary hover:border-brand/40 hover:text-brand transition-all italic font-serif"
                        >
                          I
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = `${activeCaption}\n• `;
                            setCaptionDrafts(curr => ({ ...curr, [activeVariant.id]: updated }));
                          }}
                          title="Bullet point"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/5 bg-surface text-text-secondary hover:border-brand/40 hover:text-brand transition-all"
                        >
                          •
                        </button>
                        <span className="h-4 w-px bg-white/10 mx-1" />

                        {/* Quick Nollywood Hashtag Insert Pills */}
                        {['#Nollywood', '#NollywoodCinema', '#MuviDB', '#NigerianMovies'].map(tag => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              const updated = activeCaption.includes(tag) ? activeCaption : `${activeCaption} ${tag}`.trim();
                              setCaptionDrafts(curr => ({ ...curr, [activeVariant.id]: updated }));
                              toast.success(`Added ${tag}`);
                            }}
                            className="rounded-md border border-white/5 bg-surface px-2 py-0.5 text-[10px] font-mono font-bold text-text-muted hover:border-brand/40 hover:text-brand transition-all"
                          >
                            {tag}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const full = `${activeCaption}\n\n${(activeVariant?.hashtags || []).slice(0, 3).map(tag => `#${tag}`).join(' ')}`;
                            navigator.clipboard.writeText(full.trim());
                            toast.success(`${activePlatform.label} caption copied`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-surface px-2.5 py-1 text-[11px] font-bold text-text-muted hover:border-brand hover:text-brand transition-all"
                        >
                          <Icon icon="solar:copy-linear" width="13" />
                          <span>Copy</span>
                        </button>
                      </div>
                    </div>

                    <textarea
                      value={activeCaption}
                      onChange={event => setCaptionDrafts(current => ({
                        ...current,
                        [activeVariant.id]: event.target.value,
                      }))}
                      maxLength={activeCaptionLimit}
                      rows={14}
                      aria-label={`Edit ${activePlatform.label} caption`}
                      className="min-h-[280px] w-full resize-y rounded-xl border border-white/10 bg-surface-2 p-4 text-sm leading-relaxed text-text-primary outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand font-sans"
                      placeholder="Write the caption for this platform…"
                    />

                    {activeVariant?.hashtags?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-text-muted self-center mr-1">
                          Generated Hashtags:
                        </span>
                        {activeVariant.hashtags.map(tag => (
                          <span
                            key={tag}
                            className="rounded-md border border-brand/20 bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand"
                          >
                            #{tag.replace(/^#/, '')}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Tagged Accounts & Collaborators (@mentions) */}
                  <div className="rounded-2xl border border-white/10 bg-surface p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand/10 text-brand">
                          <Icon icon="solar:user-speak-bold" width="16" />
                        </div>
                        <div>
                          <p className="text-xs font-black uppercase tracking-wider text-text-primary">
                            Tagged Accounts & Collaborators
                          </p>
                          <p className="text-[10px] text-text-muted">
                            Tag profiles, actors, or brand partners on {activePlatform.label}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-mono font-bold text-text-muted">
                        {activeMentions.length} tagged
                      </span>
                    </div>

                    {/* Tag Pills */}
                    {activeMentions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeMentions.map(tag => (
                          <div
                            key={tag}
                            className="group flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/10 pl-2.5 pr-1 py-1 text-xs font-bold text-brand shadow-xs"
                          >
                            <span>{tag}</span>
                            <button
                              type="button"
                              onClick={() => handleInsertTagToCaption(tag)}
                              title="Add to caption"
                              className="rounded-full p-0.5 hover:bg-brand/20 text-brand text-[10px]"
                            >
                              <Icon icon="solar:add-circle-linear" width="13" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(tag)}
                              title="Remove tag"
                              className="rounded-full p-0.5 hover:bg-red-500/20 text-text-muted hover:text-red-400"
                            >
                              <Icon icon="solar:close-circle-bold" width="13" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Add Tag Input */}
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={newTagInput}
                          onChange={e => setNewTagInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTag();
                            }
                          }}
                          placeholder={`Add account handle, e.g. @frameshot, @muvidb_`}
                          className="h-9 w-full rounded-lg border border-border bg-surface-2 pl-3 pr-8 text-xs text-text-primary outline-none focus:border-brand focus:ring-1 focus:ring-brand"
                        />
                        {newTagInput && (
                          <button
                            type="button"
                            onClick={() => setNewTagInput('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                          >
                            <Icon icon="solar:close-circle-bold" width="14" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddTag()}
                        disabled={!newTagInput.trim()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-bold text-text-primary hover:bg-brand hover:text-white border border-border hover:border-brand transition-all disabled:opacity-40 disabled:pointer-events-none"
                      >
                        <Icon icon="solar:add-square-linear" width="15" />
                        <span>Tag</span>
                      </button>
                    </div>

                    {/* Quick Suggestion Pills */}
                    <div className="flex items-center gap-1.5 pt-0.5 overflow-x-auto text-[10px] text-text-muted">
                      <span className="shrink-0 font-semibold">Quick tag:</span>
                      {['@muvidb_', '@frameshot', selected?.name ? `@${selected.name.toLowerCase().replace(/[^a-z0-9]/g, '')}` : null].filter(Boolean).map(sug => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => handleAddTag(sug)}
                          className="shrink-0 rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-text-primary hover:border-brand hover:text-brand transition-colors"
                        >
                          +{sug}
                        </button>
                      ))}
                    </div>
                  </div>

                  {activeVariant?.platform === 'instagram' && (
                    <div className="overflow-hidden rounded-2xl border border-fuchsia-400/25 bg-[radial-gradient(circle_at_top_right,rgba(236,72,153,0.16),transparent_42%),linear-gradient(135deg,rgba(24,24,27,0.98),rgba(9,9,11,0.98))]">
                      <div className="flex items-start justify-between gap-4 border-b border-white/10 p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-rose-500 to-amber-400 text-white shadow-lg shadow-fuchsia-950/40">
                            <Icon icon="solar:music-note-3-bold" width="21" />
                          </div>
                          <div>
                            <p className="text-xs font-black uppercase tracking-[0.16em] text-white">Instagram Reel Soundtrack</p>
                            <p className="mt-1 max-w-lg text-[10px] leading-relaxed text-zinc-400">
                              Search Instagram’s authorized music catalogue and attach the track when this Reel publishes.
                            </p>
                          </div>
                        </div>
                        <span className={`rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wider ${activeAssetIsReel ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-300'}`}>
                          {activeAssetIsReel ? 'Reel ready' : 'Needs video'}
                        </span>
                      </div>

                      <div className="space-y-3 p-4">
                        {!activeAssetIsReel && (
                          <div className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-[10px] leading-relaxed text-amber-100">
                            <Icon icon="solar:videocamera-record-bold" width="16" className="mt-0.5 shrink-0 text-amber-300" />
                            <span>Instagram music can only attach to a Reel. Upload or render a 9:16 MP4 first; the existing post artwork can be used as its branded cover.</span>
                          </div>
                        )}

                        {/* Category & Genre Filter Chips */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            <span>Browse Music Library (135+ Nollywood & African Tracks)</span>
                            <span className="text-fuchsia-300">Anti-repeat rotation active</span>
                          </div>
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                            {[
                              { id: 'all', label: 'All Catalog', icon: 'solar:music-library-2-bold' },
                              { id: 'trending', label: 'Trending on IG', icon: 'solar:fire-bold' },
                              { id: 'afrobeats_hits', label: 'Afrobeats Hits', icon: 'solar:star-fall-2-bold' },
                              { id: 'romance_drama', label: 'Romance & Drama', icon: 'solar:heart-bold' },
                              { id: 'nollywood_soundtrack', label: 'Nollywood OST', icon: 'solar:clapperboard-play-bold' },
                              { id: 'cultural_highlife', label: 'Highlife & Cultural', icon: 'solar:record-bold' },
                              { id: 'amapiano_energy', label: 'Amapiano & Street', icon: 'solar:bolt-bold' },
                              { id: 'faith_inspirational', label: 'Faith & Gospel', icon: 'solar:sun-2-bold' },
                              { id: 'cinematic_thriller', label: 'Thriller & Tension', icon: 'solar:shield-warning-bold' },
                            ].map(chip => (
                              <button
                                key={chip.id}
                                type="button"
                                onClick={() => {
                                  setInstagramAudioGenre(chip.id);
                                  searchInstagramAudio(chip.id, false);
                                }}
                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                  instagramAudioGenre === chip.id
                                    ? 'bg-fuchsia-500 text-white shadow-sm'
                                    : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                <Icon icon={chip.icon} width="12" />
                                <span>{chip.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row">
                          <select
                            value={instagramAudioType}
                            onChange={event => setInstagramAudioType(event.target.value)}
                            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-xs font-bold text-white outline-none focus:border-fuchsia-400"
                          >
                            <option value="music">Music</option>
                            <option value="original_sound">Original sounds</option>
                          </select>
                          <div className="relative flex-1">
                            <Icon icon="solar:magnifer-linear" width="16" className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                            <input
                              value={instagramAudioQuery}
                              onChange={event => setInstagramAudioQuery(event.target.value)}
                              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); searchInstagramAudio(); } }}
                              placeholder="Search 135+ tracks by song, artist, mood, or genre..."
                              className="h-10 w-full rounded-xl border border-white/10 bg-black/30 pl-9 pr-3 text-xs text-white outline-none placeholder:text-zinc-600 focus:border-fuchsia-400"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => searchInstagramAudio()}
                            disabled={instagramAudioLoading}
                            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-black transition hover:bg-fuchsia-100 disabled:opacity-50"
                          >
                            <Icon icon={instagramAudioLoading ? 'solar:spinner-linear' : 'solar:magnifer-linear'} width="16" className={instagramAudioLoading ? 'animate-spin' : ''} />
                            {instagramAudioLoading ? 'Searching' : instagramAudioQuery.trim() ? 'Search' : 'Browse'}
                          </button>
                          <button
                            type="button"
                            onClick={() => searchInstagramAudio(instagramAudioGenre, true)}
                            disabled={instagramAudioLoading}
                            title="Shuffle and get fresh randomized tracks from this category"
                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-bold text-white transition hover:bg-white/10 disabled:opacity-50"
                          >
                            <Icon icon="solar:shuffle-bold" width="14" />
                            Shuffle
                          </button>
                          <button
                            type="button"
                            onClick={autoRecommendInstagramAudio}
                            disabled={instagramAudioLoading}
                            title="Automatically match the best soundtrack to this film's genre & mood (with guaranteed anti-repeat rotation)"
                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/15 px-3.5 text-xs font-black text-fuchsia-200 transition hover:bg-fuchsia-500/25 disabled:opacity-50"
                          >
                            <Icon icon="solar:magic-stick-3-bold" width="15" />
                            Auto-Match Mood
                          </button>
                        </div>

                        {instagramAudioResults.length > 0 && (
                          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                            {instagramAudioResults.map(track => {
                              const selectedTrack = instagramAudio?.audio_id === track.audioId;
                              const isPlaying = playingAudioId === track.audioId;
                              return (
                                <div
                                  key={track.audioId}
                                  className={`flex w-full items-center justify-between gap-3 rounded-xl border p-2.5 text-left transition ${selectedTrack ? 'border-fuchsia-400/60 bg-fuchsia-400/10' : 'border-white/5 bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]'}`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setInstagramAudio({
                                      audio_id: track.audioId,
                                      audio_type: track.audioType,
                                      title: track.title,
                                      artist: track.artist,
                                      artwork_url: track.artworkUrl,
                                      audio_volume: 85,
                                      video_volume: 15,
                                    })}
                                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                                  >
                                    {track.artworkUrl ? (
                                      <img src={track.artworkUrl} alt="" className="h-10 w-10 rounded-lg object-cover shrink-0" />
                                    ) : (
                                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-fuchsia-400/10 text-fuchsia-300 shrink-0">
                                        <Icon icon="solar:music-note-bold" width="18" />
                                      </span>
                                    )}
                                    <span className="min-w-0 flex-1">
                                      <span className="flex items-center gap-2">
                                        <span className="block truncate text-xs font-black text-white">{track.title}</span>
                                        {track.isRecentlyUsed ? (
                                          <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">Used recently</span>
                                        ) : (
                                          <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">Fresh</span>
                                        )}
                                      </span>
                                      <span className="mt-0.5 block truncate text-[10px] text-zinc-500">
                                        {track.artist || (track.audioType === 'music' ? 'Instagram Music' : 'Original sound')}
                                        {track.durationMs ? ` · ${Math.round(track.durationMs / 1000)}s` : ''}
                                        {track.matchReason ? ` · ${track.matchReason}` : ''}
                                      </span>
                                    </span>
                                  </button>

                                  <div className="flex items-center gap-2 shrink-0">
                                    {track.previewUrl && (
                                      <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); togglePlayAudioPreview(track); }}
                                        className="rounded-lg bg-white/10 p-2 text-white hover:bg-white/20 transition"
                                        title={isPlaying ? 'Pause preview' : 'Play audio preview'}
                                      >
                                        <Icon icon={isPlaying ? 'solar:pause-bold' : 'solar:play-bold'} width="14" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setInstagramAudio({
                                        audio_id: track.audioId,
                                        audio_type: track.audioType,
                                        title: track.title,
                                        artist: track.artist,
                                        artwork_url: track.artworkUrl,
                                        audio_volume: 85,
                                        video_volume: 15,
                                      })}
                                      className={`rounded-lg p-2 transition ${selectedTrack ? 'bg-fuchsia-500 text-white' : 'bg-white/5 text-zinc-400 hover:bg-white/15 hover:text-white'}`}
                                    >
                                      <Icon icon={selectedTrack ? 'solar:check-circle-bold' : 'solar:add-circle-linear'} width="17" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {instagramAudio?.audio_id && (
                          <div className="rounded-xl border border-fuchsia-400/25 bg-black/25 p-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-black text-fuchsia-100">{instagramAudio.title || 'Selected Instagram audio'}</p>
                                <p className="truncate text-[10px] text-zinc-500">{instagramAudio.artist || 'Instagram audio'} · attached when published</p>
                              </div>
                              <button type="button" onClick={() => setInstagramAudio(null)} className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-rose-300" aria-label="Remove selected audio">
                                <Icon icon="solar:trash-bin-trash-linear" width="16" />
                              </button>
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <label className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                                Music volume · {instagramAudio.audio_volume ?? 85}%
                                <input type="range" min="0" max="100" value={instagramAudio.audio_volume ?? 85} onChange={event => setInstagramAudio(current => ({ ...current, audio_volume: Number(event.target.value) }))} className="mt-2 w-full accent-fuchsia-400" />
                              </label>
                              <label className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                                Original video · {instagramAudio.video_volume ?? 15}%
                                <input type="range" min="0" max="100" value={instagramAudio.video_volume ?? 15} onChange={event => setInstagramAudio(current => ({ ...current, video_volume: Number(event.target.value) }))} className="mt-2 w-full accent-amber-400" />
                              </label>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await persistInstagramAudio();
                                  toast.success('Instagram soundtrack saved');
                                } catch (err) {
                                  toast.error(err.message || 'Could not save Instagram soundtrack');
                                }
                              }}
                              disabled={!activeAssetIsReel}
                              className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#E1306C] hover:bg-[#d42d64] text-[10px] font-black uppercase tracking-wider text-white shadow-md transition active:scale-95 disabled:cursor-not-allowed disabled:grayscale disabled:opacity-40"
                            >
                              <Icon icon="solar:diskette-bold" width="15" />
                              Save Reel Soundtrack
                            </button>
                          </div>
                        )}

                        <p className="text-[9px] leading-relaxed text-zinc-600">Instagram does not provide a combined preview through its API. Catalogue availability can vary by account and region.</p>
                      </div>
                    </div>
                  )}

                  {activeVariant?.platform === 'tiktok' && (
                    <div className="rounded-2xl border border-cyan-400/25 bg-cyan-400/5 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-black uppercase tracking-wider text-text-primary">TikTok publishing controls</p>
                          <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
                            TikTok validates these against the connected creator’s current permissions when publishing.
                          </p>
                        </div>
                        <Icon icon="simple-icons:tiktok" className="text-cyan-300" width="18" />
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                          Delivery mode
                          <select value={tiktokSettings.post_mode} onChange={event => setTikTokSettings(current => ({ ...current, post_mode: event.target.value }))} className="mt-1 h-9 w-full rounded border border-border bg-surface px-2 text-xs text-text-primary outline-none focus:border-brand">
                            <option value="DIRECT_POST">Post directly (with full caption & tags)</option>
                            <option value="MEDIA_UPLOAD">Send to TikTok inbox as draft (video only, no caption)</option>
                          </select>
                        </label>
                        <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                          Privacy
                          <select value={tiktokSettings.privacy_level} onChange={event => setTikTokSettings(current => ({ ...current, privacy_level: event.target.value }))} disabled={tiktokSettings.post_mode === 'MEDIA_UPLOAD'} className="mt-1 h-9 w-full rounded border border-border bg-surface px-2 text-xs text-text-primary outline-none focus:border-brand disabled:opacity-50">
                            <option value="PUBLIC_TO_EVERYONE">Public (Visible to everyone)</option>
                            <option value="SELF_ONLY">Only me (Private on profile with full caption)</option>
                            <option value="MUTUAL_FOLLOW_FRIENDS">Mutual followers</option>
                            <option value="FOLLOWER_OF_CREATOR">Creator’s followers</option>
                          </select>
                        </label>
                      </div>
                      {tiktokSettings.post_mode === 'MEDIA_UPLOAD' && (
                        <p className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/10 p-2.5 text-[10px] text-amber-200">
                          ⚠️ <span className="font-bold text-amber-300">TikTok Inbox Limitation:</span> TikTok’s Inbox API only transfers raw video files without captions. To have your full caption and tags automatically attached, select <strong>Post directly</strong> (select <em>Only me</em> if you wish to review before making it public).
                        </p>
                      )}

                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {[
                          ['disable_comment', 'Disable comments'],
                          ['disable_duet', 'Disable Duet'],
                          ['disable_stitch', 'Disable Stitch'],
                          ['auto_add_music', 'Auto-add trending music'],
                          ['brand_content_toggle', 'Paid partnership'],
                          ['brand_organic_toggle', 'Promotes our own brand'],
                          ['is_aigc', 'AI-generated content'],
                        ].map(([key, label]) => (
                          <label key={key} className="flex items-center gap-2 rounded border border-border bg-surface px-2.5 py-2 text-[11px] font-bold text-text-primary">
                            <input type="checkbox" checked={Boolean(tiktokSettings[key])} onChange={event => setTikTokSettings(current => ({ ...current, [key]: event.target.checked }))} className="accent-brand" />
                            {label}
                          </label>
                        ))}
                      </div>

                      <div className="mt-2.5 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-2.5 text-[10px] text-cyan-200">
                        <span className="font-black uppercase tracking-wider text-cyan-300 mr-1">🎵 Auto-Add Music Note:</span>
                        When enabled, TikTok automatically selects and overlays a copyright-cleared trending commercial sound suited for your post category. (The official TikTok API does not provide third-party apps with a song search picker due to music licensing).
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                          Photo cover item
                          <input type="number" min="1" max={Math.max(1, carouselAssets.length || 1)} value={Number(tiktokSettings.photo_cover_index || 0) + 1} onChange={event => setTikTokSettings(current => ({ ...current, photo_cover_index: Math.max(0, Number(event.target.value || 1) - 1) }))} className="mt-1 h-9 w-full rounded border border-border bg-surface px-2 text-xs text-text-primary outline-none focus:border-brand" />
                        </label>
                        <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                          Video cover time (ms)
                          <input type="number" min="0" step="100" value={tiktokSettings.video_cover_timestamp_ms} onChange={event => setTikTokSettings(current => ({ ...current, video_cover_timestamp_ms: Math.max(0, Number(event.target.value || 0)) }))} className="mt-1 h-9 w-full rounded border border-border bg-surface px-2 text-xs text-text-primary outline-none focus:border-brand" />
                        </label>
                      </div>

                      <p className="mt-3 text-[10px] leading-relaxed text-amber-300">
                        Direct public posting requires TikTok approval/audit and a verified media URL domain. Until TikTok approves the app, it may restrict posts to private visibility.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-white/10 bg-surface p-3">
                      <p className="text-[9px] font-black uppercase tracking-wider text-text-muted">Format</p>
                      <p className="mt-1 text-xs font-bold text-text-primary">{postFormat === 'carousel' ? 'Carousel' : 'Single image'}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-surface p-3">
                      <p className="text-[9px] font-black uppercase tracking-wider text-text-muted">Visual</p>
                      <p className="mt-1 text-xs font-bold text-text-primary">{activeVariant?.platform_options?.poster_only ? 'Movie poster' : selectedSingleAsset?.format === 'custom_design' ? 'Custom poster' : 'Generated'}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-surface p-3">
                      <p className="text-[9px] font-black uppercase tracking-wider text-text-muted">Channel</p>
                      <p className="mt-1 text-xs font-bold text-text-primary">{activePlatform.label}</p>
                    </div>
                  </div>
                </section>
              )}
              </div>
            </div>

            {/* Unrendered YouTube Embed Warning Banner */}
            {(result?.assets || []).some(a => (a.format === 'video_clip' || a.format === 'full_video') && !a.isRenderedMp4 && (a.publicUrl?.includes('youtube.com') || a.publicUrl?.includes('youtu.be'))) && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300 flex flex-wrap items-center justify-between gap-3 shadow-md">
                <div className="flex items-center gap-2.5">
                  <Icon icon="solar:danger-triangle-bold" width="20" className="shrink-0 text-amber-400" />
                  <p className="leading-relaxed">
                    <strong>⚠️ YouTube Preview Embed Attached:</strong> This video clip has not been sliced into an MP4 file yet. Social publishing platforms (TikTok, Instagram Reels) require real MP4 videos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoStudioOpen(true)}
                  className="rounded-lg bg-brand hover:bg-brand/90 px-4 py-2 text-xs font-black uppercase tracking-wider text-white transition-all shadow-sm active:scale-95"
                >
                  🚀 Open Clip Studio & Click &ldquo;Start Clipping (Render MP4)&rdquo;
                </button>
              </div>
            )}

            {/* Quick Scheduling Controls */}
            <div className="mt-6 rounded-lg border border-border bg-surface p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon icon="solar:calendar-mark-linear" className="text-brand" width="18" />
                  <h4 className="text-xs font-black uppercase tracking-widest text-text-primary">
                    1-Click Auto-Schedule
                  </h4>
                </div>
                {slotContext && (
                  <span className="text-xs font-bold text-emerald-400">
                    Target Date: {slotContext.scheduledDate}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {slotContext?.scheduledDate && (
                  <button
                    type="button"
                    onClick={() => handleSchedule('slot', `${slotContext.scheduledDate}T18:00`)}
                    disabled={scheduling}
                    className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    📅 Schedule for Slot Date ({slotContext.scheduledDate})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSchedule('today_6pm')}
                  disabled={scheduling}
                  className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand hover:text-brand disabled:opacity-50"
                >
                  🕒 Today 6:00 PM
                </button>
                <button
                  type="button"
                  onClick={() => handleSchedule('tomorrow_10am')}
                  disabled={scheduling}
                  className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand hover:text-brand disabled:opacity-50"
                >
                  🕒 Tomorrow 10:00 AM
                </button>
                <button
                  type="button"
                  onClick={() => handleSchedule('tomorrow_6pm')}
                  disabled={scheduling}
                  className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand hover:text-brand disabled:opacity-50"
                >
                  🕒 Tomorrow 6:00 PM
                </button>

                <div className="flex items-center gap-2 ml-auto">
                  <input
                    type="datetime-local"
                    value={customScheduleDate}
                    onChange={e => setCustomScheduleDate(e.target.value)}
                    className="h-8 rounded-md border border-border bg-surface-2 px-2 text-xs text-text-primary outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() => handleSchedule('custom', customScheduleDate)}
                    disabled={scheduling || !customScheduleDate}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Icon icon={scheduling ? 'solar:spinner-linear' : 'solar:calendar-add-linear'} className={scheduling ? 'animate-spin' : ''} width="14" />
                    Schedule Date
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* YouTube / Video Clip Studio Modal */}
      <SocialVideoClipModal
        isOpen={videoStudioOpen}
        onClose={() => setVideoStudioOpen(false)}
        initialVideoUrl={activeVisualAssets[0]?.publicUrl || (selected?.trailer_youtube_id ? `https://www.youtube.com/watch?v=${selected.trailer_youtube_id}` : (selected?.trailer_external_url || ''))}
        initialTitle={selected?.title || selected?.name || ''}
        onImportToCanvas={handleImportVideoToCanvas}
        onAttachRenderedVideo={handleAttachRenderedVideo}
      />
    </div>
  );
}
