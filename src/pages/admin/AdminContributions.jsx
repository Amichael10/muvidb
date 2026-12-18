import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { Icon } from '@iconify/react';
import {
  CONTRIBUTION_LABELS,
  PERSON_EDIT_FIELDS,
  FILM_EDIT_FIELDS,
  PLAY_EDIT_FIELDS,
  SUBMIT_KINDS,
  GENDER_OPTIONS,
  NFVCB_RATING_OPTIONS,
  RELEASE_TYPE_OPTIONS,
  CONTENT_TYPE_OPTIONS,
} from '../../lib/contributions';
import { signedContributionUrl, publishContributionImage, deleteContributionImage } from '../../lib/imageUpload';
import { fetchChannelData } from '../../lib/youtube';
import { authHeaders } from '../../lib/apiAuth';
import PendingMediaReview from '../../components/admin/PendingMediaReview';
import AdminActorCredits from './AdminActorCredits';
import AdminPersonFilmMatcher from '../../components/admin/AdminPersonFilmMatcher';
import { defaultCreditRole, parseFilmTitleList } from '../../lib/filmContributionMatch';

// Map a single submitted social URL to the right people.* column.
function socialField(url = '') {
  const s = url.toLowerCase();
  if (/instagram/.test(s)) return 'instagram_url';
  if (/twitter|x\.com/.test(s)) return 'twitter_url';
  if (/facebook|fb\.com/.test(s)) return 'facebook_url';
  if (/tiktok/.test(s)) return 'tiktok_url';
  return 'instagram_url';
}

const TYPE_STYLE = {
  new_person: { icon: 'solar:user-plus-bold', color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  new_film: { icon: 'solar:clapperboard-play-bold', color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  new_channel: { icon: 'solar:videocamera-record-bold', color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  new_company: { icon: 'solar:buildings-2-bold', color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  edit_person: { icon: 'solar:pen-2-bold', color: 'text-blue-500', bg: 'bg-blue-500/10' },
  edit_film: { icon: 'solar:pen-2-bold', color: 'text-blue-500', bg: 'bg-blue-500/10' },
  edit_play: { icon: 'solar:masks-line-bold', color: 'text-purple-500', bg: 'bg-purple-500/10' },
  edit_credit: { icon: 'solar:clapperboard-edit-bold', color: 'text-amber-500', bg: 'bg-amber-500/10' },
  stage_credit: { icon: 'solar:masks-bold', color: 'text-purple-500', bg: 'bg-purple-500/10' },
  report_link: { icon: 'solar:flag-bold', color: 'text-red-500', bg: 'bg-red-500/10' },
  report_channel: { icon: 'solar:flag-bold', color: 'text-red-500', bg: 'bg-red-500/10' },
  report_play: { icon: 'solar:flag-bold', color: 'text-red-500', bg: 'bg-red-500/10' },
};

/** Types whose payload is a flat map that creates a brand-new record. */
const CREATE_TYPES = new Set(['new_person', 'new_film', 'new_channel']);
/** Types whose payload nests the proposal under `fields`. */
const EDIT_TYPES = new Set(['edit_person', 'edit_film', 'edit_play']);

// The field definitions behind each contribution type. These are the very same
// arrays the public forms are rendered from, so a review row gets the real
// label, control kind and option list for free and can never drift from the
// form. Nothing here restates a field list.
const SCHEMA_FIELDS = {
  new_film: SUBMIT_KINDS.film.fields,
  new_person: SUBMIT_KINDS.person.fields,
  new_channel: SUBMIT_KINDS.channel.fields,
  edit_person: PERSON_EDIT_FIELDS,
  edit_film: FILM_EDIT_FIELDS,
  edit_play: PLAY_EDIT_FIELDS,
};

// Keys the older single-screen "suggest a person" modal still sends. They are
// deliberately not in PERSON_SUBMIT_FIELDS, so they need their own definitions.
const LEGACY_FIELD_DEFS = {
  social_link: { key: 'social_link', label: 'Social link', kind: 'url' },
  sex: { key: 'sex', label: 'Gender', kind: 'select', options: GENDER_OPTIONS },
};

const FIELD_INDEX = Object.fromEntries(
  Object.entries(SCHEMA_FIELDS).map(([type, fields]) => [
    type,
    Object.fromEntries(fields.map((f) => [f.key, f])),
  ])
);

function fieldDef(type, key) {
  return (
    FIELD_INDEX[type]?.[key] ||
    LEGACY_FIELD_DEFS[key] || { key, label: key.replace(/_/g, ' '), kind: 'text' }
  );
}

function imageLabel(type) {
  if (type === 'new_film' || type === 'edit_film' || type === 'edit_play') return 'Poster';
  if (type === 'new_channel') return 'Channel avatar';
  return 'Photo';
}

/** Does this value carry anything worth writing? */
function hasValue(v) {
  if (v == null) return false;
  if (Array.isArray(v)) return v.length > 0;
  return String(v).trim() !== '';
}

/** Normalise a submitted list — an array or a comma/newline string — to names. */
function toStringArray(v) {
  const list = Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]/);
  const out = [];
  for (const raw of list) {
    const s = String(raw ?? '').trim();
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out;
}

function sameValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    const x = toStringArray(a);
    const y = toStringArray(b);
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  return String(a ?? '').trim() === String(b ?? '').trim();
}

function displayValue(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (Array.isArray(v)) {
      return v.map((item) => (typeof item === 'object' ? JSON.stringify(item) : item)).join(', ');
    }
    return JSON.stringify(v);
  }
  return String(v ?? '');
}

/** Proposed structured fields + whether an image was attached. */
function proposedParts(item) {
  const p = item.payload || {};
  const fields = { ...(p.fields || {}) };
  // Legacy free-text only
  const legacyNote = p.changes || p.note || item.note || null;
  const hasImage = !!item.image_path;
  return { fields, legacyNote, hasImage, isStructured: Object.keys(fields).length > 0 || hasImage };
}

/**
 * The proposed values for a contribution, as [key, value] pairs in the order
 * the public form declares them (unrecognised keys keep their payload order and
 * go last). Create types put every value at the top level of the payload; edit
 * types nest them under `fields`.
 */
function proposedEntries(item) {
  const source = CREATE_TYPES.has(item.type) ? item.payload || {} : proposedParts(item).fields;
  const order = (SCHEMA_FIELDS[item.type] || []).map((f) => f.key);
  return Object.keys(source)
    .filter((k) => k !== 'linked_films' && hasValue(source[k]))
    .sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib);
    })
    .map((k) => [k, source[k]]);
}

function defaultSelection(item) {
  const sel = {};
  for (const [k] of proposedEntries(item)) sel[k] = true;
  if (item.image_path) sel.__image = true;
  return sel;
}

/** The value to apply for one key: whatever the admin typed, else what was sent. */
function currentValue(editRow, key, original) {
  return editRow && Object.prototype.hasOwnProperty.call(editRow, key) ? editRow[key] : original;
}

/**
 * The ticked fields, with any admin edit swapped in, plus the keys that were
 * actually changed (so the approval note can name them).
 */
function pickValues(item, sel, editRow) {
  const picked = {};
  const edited = [];
  for (const [k, original] of proposedEntries(item)) {
    if (!sel[k]) continue;
    const v = currentValue(editRow, k, original);
    if (!hasValue(v)) continue;
    picked[k] = v;
    if (!sameValue(v, original)) edited.push(k);
  }
  return { picked, edited };
}

// Which payload keys are real columns on the target table. Both are derived
// from the same schemas the forms render, so adding a field to a form is enough
// — but a key that is not a column is reported rather than sent, because
// PostgREST would reject the whole insert.
const FILM_COLUMN_KEYS = new Set(
  [...SUBMIT_KINDS.film.fields, ...FILM_EDIT_FIELDS]
    .filter((f) => f.kind !== 'image')
    .map((f) => f.key)
);
// `bio` and `films` are excluded: the person branch merges them into one bio.
const PERSON_COLUMN_KEYS = new Set(
  [...SUBMIT_KINDS.person.fields, ...PERSON_EDIT_FIELDS]
    .filter((f) => f.kind !== 'image' && f.key !== 'bio' && f.key !== 'films')
    .map((f) => f.key)
);

const FILM_INT_FIELDS = new Set(['year', 'runtime_minutes']);
const FILM_ARRAY_FIELDS = new Set(['countries', 'languages', 'genres']);
// Columns the database constrains to a fixed vocabulary. Anything outside these
// sets is dropped rather than written — the insert would be rejected otherwise.
const FILM_ENUM_FIELDS = {
  nfvcb_rating: NFVCB_RATING_OPTIONS,
  release_type: RELEASE_TYPE_OPTIONS,
  content_type: CONTENT_TYPE_OPTIONS,
};

/**
 * Coerce proposed film values into what the `films` columns expect.
 * Returns the usable subset plus the keys that had to be dropped, so the
 * approval can say what it could not apply instead of silently losing it.
 */
function coerceFilmUpdate(fields) {
  const update = {};
  const skipped = [];
  for (const [k, v] of Object.entries(fields)) {
    if (FILM_INT_FIELDS.has(k)) {
      const n = Number(v);
      if (!Number.isFinite(n)) { skipped.push(k); continue; }
      update[k] = Math.round(n);
    } else if (FILM_ARRAY_FIELDS.has(k)) {
      const arr = toStringArray(v);
      if (!arr.length) { skipped.push(k); continue; }
      update[k] = arr;
    } else if (FILM_ENUM_FIELDS[k]) {
      const allowed = FILM_ENUM_FIELDS[k].map((o) => o.value);
      const match = allowed.find((o) => o.toLowerCase() === String(v).trim().toLowerCase());
      if (!match) { skipped.push(k); continue; }
      update[k] = match;
    } else if (typeof v === 'string') {
      const t = v.trim();
      if (!t) { skipped.push(k); continue; }
      update[k] = t;
    } else {
      update[k] = v;
    }
  }
  return { update, skipped };
}

/**
 * Resolve submitted genre names against the `genres` table, case-insensitively,
 * so approving never mints a duplicate genre row. Names with no match are
 * returned as `unmatched` and simply left out — a genre we do not recognise is
 * not worth failing an otherwise good film on.
 */
async function resolveGenres(names) {
  const wanted = toStringArray(names);
  if (!wanted.length) return { ids: [], matched: [], unmatched: [] };

  const { data, error } = await supabase.from('genres').select('id, name');
  if (error || !data) return { ids: [], matched: [], unmatched: wanted };

  const byName = new Map(data.map((g) => [String(g.name).trim().toLowerCase(), g]));
  const ids = [];
  const matched = [];
  const unmatched = [];
  for (const name of wanted) {
    const hit = byName.get(name.toLowerCase());
    if (!hit) { unmatched.push(name); continue; }
    if (ids.includes(hit.id)) continue;
    ids.push(hit.id);
    matched.push(hit.name); // the canonical spelling, not the submitted one
  }
  return { ids, matched, unmatched };
}

const CHANNEL_INSERT_KEYS = [
  'name', 'channel_id', 'channel_handle', 'channel_url', 'description',
  'category', 'country', 'owner_name',
];

/**
 * Pull the UC… id and @handle out of a YouTube channel URL. The public form
 * asks for neither, but the sync job keys off `channel_id`, so it is worth
 * recovering when the submitted URL happens to contain it.
 */
function youtubeChannelParts(url = '') {
  const s = String(url || '').trim();
  const id = s.match(/youtube\.com\/channel\/(UC[\w-]{20,})/i);
  const handle = s.match(/youtube\.com\/@([\w.-]+)/i);
  return { channel_id: id ? id[1] : null, channel_handle: handle ? `@${handle[1]}` : null };
}

// --- Inline editing -------------------------------------------------------

const inputCls =
  'w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:border-brand outline-none transition-colors';

/**
 * The declared options for a field, plus the current value if it is not among
 * them — a submitted value must never disappear just because the vocabulary
 * has moved on since.
 */
function optionList(def, value) {
  const opts = def.options || [];
  const extras = toStringArray(value)
    .filter((v) => !opts.some((o) => String(o.value).toLowerCase() === v.toLowerCase()))
    .map((v) => ({ value: v, label: `${v} (as submitted)` }));
  return [...opts, ...extras];
}

/** The right control for a field's `kind`, bound to the admin's working value. */
function FieldEditor({ def, value, onChange }) {
  const kind = def.kind || 'text';

  if (kind === 'textarea') {
    const str = String(value ?? '');
    const estLines = str.split('\n').reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / 72)), 0);
    const compactRows = Math.min(def.rows || 5, Math.max(1, estLines));
    return (
      <textarea
        rows={compactRows}
        value={str}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} resize-y leading-relaxed`}
      />
    );
  }

  if (kind === 'select') {
    return (
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={inputCls}>
        <option value="">— not set —</option>
        {optionList(def, value).map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    );
  }

  if (kind === 'multiselect') {
    const selected = toStringArray(value);
    const isOn = (v) => selected.some((s) => s.toLowerCase() === String(v).toLowerCase());
    return (
      <div className="flex flex-wrap gap-1.5">
        {optionList(def, value).map((o) => {
          const on = isOn(o.value);
          return (
            <button
              key={o.value}
              type="button"
              onClick={() =>
                onChange(
                  on
                    ? selected.filter((s) => s.toLowerCase() !== String(o.value).toLowerCase())
                    : [...selected, o.value]
                )
              }
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors ${
                on
                  ? 'bg-brand/15 border-brand/40 text-brand'
                  : 'bg-surface border-border text-text-muted hover:text-text-primary'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (kind === 'number') {
    return (
      <input
        type="number"
        value={value ?? ''}
        min={def.min}
        max={def.max}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
      />
    );
  }

  if (kind === 'date') {
    return (
      <input
        type="date"
        value={String(value ?? '').slice(0, 10)}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
      />
    );
  }

  if (kind === 'json' || (typeof value === 'object' && value !== null)) {
    const formatted = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value ?? '');
    return (
      <textarea
        rows={4}
        value={formatted}
        onChange={(e) => {
          try {
            onChange(JSON.parse(e.target.value));
          } catch {
            onChange(e.target.value);
          }
        }}
        className={`${inputCls} font-mono text-[11px]`}
      />
    );
  }

  return (
    <input
      type="text"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      className={inputCls}
      spellCheck={kind !== 'url'}
    />
  );
}

function parseYoutubeId(val) {
  if (!val || typeof val !== 'string') return null;
  const s = val.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  return m ? m[1] : null;
}

/** One review row: tick it to apply, and correct it in place before you do. */
function ReviewField({ def, original, value, selected, onToggle, onChange, onRevert, currentDbValue, extraWide = false, children }) {
  const edited = !sameValue(value, original);
  const wide = extraWide || def.kind === 'textarea' || def.kind === 'multiselect' || def.kind === 'film_picker';
  const [showPlayer, setShowPlayer] = useState(false);
  const ytId = (def?.key === 'trailer_youtube_id' || def?.label?.toLowerCase().includes('trailer') || def?.label?.toLowerCase().includes('youtube')) ? parseYoutubeId(value) : null;
  const looksInvalidUrl =
    def.kind === 'url' &&
    typeof value === 'string' &&
    value.trim() !== '' &&
    !/^(https?:\/\/|@)/i.test(value.trim()) &&
    !/\.(com|ng|tv|org|io|net|co)\//i.test(value.trim());

  return (
    <div
      className={`rounded-xl p-3 border transition-colors ${wide ? 'sm:col-span-2' : ''} ${
        edited ? 'bg-surface-2 border-brand/40' : 'bg-surface-2 border-border/40'
      } ${selected ? '' : 'opacity-50'}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label className="flex items-center gap-2 cursor-pointer min-w-0">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            className="accent-[var(--color-brand,#e11d48)]"
          />
          <span className="text-text-muted text-[10px] font-bold uppercase tracking-wide truncate">
            {def.label}
          </span>
        </label>
        {edited && (
          <button
            type="button"
            onClick={onRevert}
            title={`Submitted: ${displayValue(original)}`}
            className="shrink-0 inline-flex items-center gap-1 text-brand text-[9px] font-bold uppercase tracking-wide hover:underline"
          >
            <Icon icon="solar:pen-2-bold" width="10" />
            Edited · revert
          </button>
        )}
      </div>
      <FieldEditor def={def} value={value} onChange={onChange} />
      
      {/* YouTube Video Preview if value contains a video ID */}
      {ytId && (
        <div className="mt-2.5 p-2 rounded-lg bg-black/60 border border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Icon icon="logos:youtube-icon" className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="text-[10px] font-bold text-white/90 truncate">Trailer Video ({ytId})</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setShowPlayer(p => !p)}
                className="text-[10px] font-bold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon icon={showPlayer ? 'solar:eye-closed-bold' : 'solar:play-circle-bold'} className="w-3.5 h-3.5" />
                {showPlayer ? 'Hide Player' : 'Play Preview'}
              </button>
              <a
                href={`https://www.youtube.com/watch?v=${ytId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] text-text-muted hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open YouTube</span>
                <Icon icon="solar:arrow-right-up-linear" className="w-3 h-3" />
              </a>
            </div>
          </div>
          {showPlayer ? (
            <div className="aspect-video w-full rounded-md overflow-hidden bg-black border border-white/10">
              <iframe
                src={`https://www.youtube.com/embed/${ytId}?autoplay=1`}
                title="YouTube Video Preview"
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div
              className="relative aspect-video w-full rounded-md overflow-hidden bg-black/40 group cursor-pointer border border-white/5"
              onClick={() => setShowPlayer(true)}
              title="Click to preview trailer"
            >
              <img
                src={`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`}
                alt="Trailer thumbnail"
                className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/10 transition-colors">
                <div className="w-9 h-9 rounded-full bg-brand/90 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                  <Icon icon="solar:play-bold" className="w-4 h-4 ml-0.5" />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {currentDbValue != null && String(currentDbValue).trim() !== '' && (
        <p className="text-[10px] text-text-muted/80 mt-1 truncate" title={displayValue(currentDbValue)}>
          <span className="font-semibold text-text-secondary">Current in DB: </span>
          {displayValue(currentDbValue)}
        </p>
      )}
      {looksInvalidUrl && (
        <p className="text-amber-400 text-[10px] font-semibold mt-1.5 flex items-center gap-1">
          <Icon icon="solar:danger-triangle-bold" width="12" />
          Not a link — edit to a valid URL or untick before approving
        </p>
      )}
      {edited && (
        <p className="text-amber-400/90 text-[10px] mt-1 truncate" title={displayValue(original)}>
          <span className="font-bold">Original: </span>
          {displayValue(original) || '—'}
        </p>
      )}
      {children}
    </div>
  );
}

export default function AdminContributions() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [signedUrls, setSignedUrls] = useState({}); // contribution id -> preview URL
  const [targets, setTargets] = useState({ films: {}, people: {}, channels: {} });
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [selection, setSelection] = useState({}); // id -> { fieldKey: bool }
  // Admin corrections, keyed contribution id -> payload key. A key is only
  // present once it has been touched; everything else falls back to the payload.
  const [edits, setEdits] = useState({});
  // Selected catalogue film credits to link when approving `new_person`
  const [selectedFilmCredits, setSelectedFilmCredits] = useState({});

  useEffect(() => { fetchItems(); }, []);

  const fetchItems = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('contributions')
        .select('*, users:submitted_by (name, email)')
        .in('status', ['pending', 'auto_published'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      setItems(data || []);

      const sel = {};
      for (const d of data || []) sel[d.id] = defaultSelection(d);
      setSelection(sel);
      setEdits({});

      const withImg = (data || []).filter((d) => d.image_path);
      const entries = await Promise.all(
        withImg.map(async (d) => [d.id, await signedContributionUrl(d.image_path)])
      );
      setSignedUrls(Object.fromEntries(entries.filter(([, url]) => url)));

      // Fetch target entities (films, people, channels, plays)
      const filmIds = [...new Set((data || []).filter(d => (d.target_table === 'films' || d.target_table === 'film') && d.target_id).map(d => d.target_id))];
      const peopleIds = [...new Set((data || []).filter(d => (d.target_table === 'people' || d.target_table === 'person') && d.target_id).map(d => d.target_id))];
      const channelIds = [...new Set((data || []).filter(d => (d.target_table === 'channels' || d.target_table === 'youtube_channels') && d.target_id).map(d => d.target_id))];
      const playIds = [...new Set((data || []).filter(d => (d.target_table === 'plays' || d.target_table === 'play') && d.target_id).map(d => d.target_id))];

      const targetMap = { films: {}, people: {}, channels: {}, plays: {} };
      if (filmIds.length > 0) {
        const { data: films } = await supabase.from('films').select('id, title, year, poster_url, trailer_youtube_id, synopsis').in('id', filmIds);
        (films || []).forEach(f => { targetMap.films[f.id] = f; targetMap[f.id] = f; });
      }
      if (peopleIds.length > 0) {
        const { data: people } = await supabase.from('people').select('id, name, photo_url, known_for_department, bio').in('id', peopleIds);
        (people || []).forEach(p => { targetMap.people[p.id] = p; targetMap[p.id] = p; });
      }
      if (channelIds.length > 0) {
        const { data: channels } = await supabase.from('youtube_channels').select('id, title, channel_name, thumbnail_url').in('id', channelIds);
        (channels || []).forEach(c => { targetMap.channels[c.id] = c; targetMap[c.id] = c; });
      }
      if (playIds.length > 0) {
        const { data: plays } = await supabase.from('plays').select('id, title, year, poster_url, venue, city').in('id', playIds);
        (plays || []).forEach(pl => { targetMap.plays[pl.id] = pl; targetMap[pl.id] = pl; });
      }
      setTargets(targetMap);
    } catch (e) {
      console.error('Error fetching contributions:', e);
      toast.error('Failed to load the queue');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmAudit = async (item) => {
    setBusyId(item.id);
    try {
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: 'confirm-contribution-audit', id: item.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to confirm live edit');
      toast.success('Live edit confirmed.');
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (e) {
      toast.error(e.message || 'Confirm failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevertAudit = async (item) => {
    const reason = rejectReason.trim();
    if (!reason) {
      toast.error('Please provide a reason — this will be emailed to the professional.');
      return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: 'reject-and-revert-contribution', id: item.id, note: reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to revert live edit');
      toast.success(data.emailSent ? 'Reverted & emailed professional.' : 'Reverted to previous snapshot.');
      setRejectingId(null);
      setRejectReason('');
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (e) {
      toast.error(e.message || 'Revert failed');
    } finally {
      setBusyId(null);
    }
  };

  const notifyContributionReviewed = async (contributionId) => {
    try {
      const res = await fetch('/api/contribution-notifications', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          action: 'on-contribution-reviewed',
          contributionId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status === 'sent') {
        toast.success(
          `Thank-you email sent to contributor (${data.itemCount} contribution${data.itemCount > 1 ? 's' : ''})!`,
          { icon: '✉️' }
        );
      } else if (data.status === 'held') {
        toast(
          `Approved! Notification held (${data.remainingPending} other pending submissions from this user in queue).`,
          { icon: '⏳' }
        );
      }
    } catch (notifyErr) {
      console.warn('Failed to dispatch contribution notification:', notifyErr);
    }
  };

  const markReviewed = async (item, status, extraNote) => {
    const note =
      status === 'rejected'
        ? (rejectReason || item.note)
        : (extraNote || item.note);
    const { error } = await supabase
      .from('contributions')
      .update({
        status,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        note,
      })
      .eq('id', item.id);
    if (error) throw error;

    // Check submitter's pending queue and dispatch consolidated thank-you email if queue is cleared
    await notifyContributionReviewed(item.id);
  };

  const toggleField = (itemId, key) => {
    setSelection((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], [key]: !prev[itemId]?.[key] },
    }));
  };

  const setAllFields = (itemId, value, keys) => {
    setSelection((prev) => {
      const next = { ...prev[itemId] };
      for (const k of keys) next[k] = value;
      return { ...prev, [itemId]: next };
    });
  };

  const setFieldValue = (itemId, key, value) => {
    setEdits((prev) => ({ ...prev, [itemId]: { ...prev[itemId], [key]: value } }));
  };

  const revertField = (itemId, key) => {
    setEdits((prev) => {
      const row = { ...(prev[itemId] || {}) };
      delete row[key];
      return { ...prev, [itemId]: row };
    });
  };

  const handleApprove = async (item) => {
    setBusyId(item.id);
    try {
      const sel = selection[item.id] || {};
      const editRow = edits[item.id];
      let appliedSummary = '';
      let editedKeys = [];
      const notes = [];
      let approvedYoutube = null;

      const kind = item.payload?.kind;
      if (item.type === 'new_company' || kind === 'new_company') {
        const p = item.payload || {};
        if (!p.name) throw new Error('Company name is required.');
        const baseSlug = String(p.name).toLowerCase().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '') || 'studio';
        const { error: compErr } = await supabase.from('companies').insert({
          name: p.name,
          slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}`,
          company_type: p.company_type || 'Production Company',
          headquarters: p.headquarters || null,
          website: p.website || null,
          description: p.description || null,
        });
        if (compErr) throw compErr;
        appliedSummary = `Created company "${p.name}"`;
      } else if (item.type === 'edit_credit' || kind === 'edit_credit') {
        const p = item.payload || {};
        if (!p.credit_id || !p.fields) throw new Error('Invalid credit edit payload.');
        const creditPatch = {};
        if (p.fields.role) creditPatch.role = p.fields.role;
        if ('character_name' in p.fields) creditPatch.character_name = p.fields.character_name || null;
        if ('billing_order' in p.fields) creditPatch.billing_order = p.fields.billing_order ?? null;
        const { error: credErr } = await supabase.from('credits').update(creditPatch).eq('id', p.credit_id);
        if (credErr) throw credErr;
        appliedSummary = `Updated credit on "${p.film_title || 'Film'}" (${Object.keys(creditPatch).join(', ')})`;
      } else if (item.type === 'stage_credit' || kind === 'stage_credit') {
        const p = item.payload || {};
        if (p.action === 'remove') {
          if (!p.stage_credit_id) throw new Error('Missing stage_credit_id.');
          const { error: delErr } = await supabase.from('stage_credits').delete().eq('id', p.stage_credit_id);
          if (delErr) throw delErr;
          appliedSummary = `Removed stage credit on "${p.play_title || 'Play'}"`;
        } else {
          let playId = p.play_id;
          if (!playId && p.proposed_play?.title) {
            const { data: newPlay, error: playErr } = await supabase
              .from('plays')
              .insert({
                title: p.proposed_play.title,
                year: p.proposed_play.year || new Date().getFullYear(),
                venue: p.proposed_play.venue || null,
              })
              .select('id')
              .single();
            if (playErr) throw playErr;
            playId = newPlay.id;
          }
          if (!playId) throw new Error('Missing play_id for stage credit.');
          const { error: scErr } = await supabase.from('stage_credits').insert({
            play_id: playId,
            person_id: item.target_id,
            role: p.role || 'Actor',
            character_name: p.character_name || null,
          });
          if (scErr) throw scErr;
          appliedSummary = `Added stage credit (${p.role || 'Actor'}) on "${p.play_title || 'Play'}"`;
        }
      } else if (item.type === 'new_person') {
        const { picked, edited } = pickValues(item, sel, editRow);
        editedKeys = edited;
        if (!hasValue(picked.name)) throw new Error('Name must be selected to create a person.');

        const insert = { source: 'community', needs_review: true };
        const unusable = [];
        for (const [k, v] of Object.entries(picked)) {
          const value = typeof v === 'string' ? v.trim() : v;
          if (PERSON_COLUMN_KEYS.has(k)) insert[k] = value;
          else if (k === 'sex') insert.gender = value;              // legacy modal key
          else if (k === 'social_link') insert[socialField(String(value))] = value;
          else if (k === 'bio' || k === 'films') continue;          // folded into bio below
          else unusable.push(k);
        }

        // `films` can be linked directly to catalogue `credits` rows via the
        // disambiguator above; only unlinked titles stay in bio as a note.
        const linkedSelection = selectedFilmCredits[item.id] || [];
        const linkedTitleKeys = linkedSelection.map((c) => String(c.title || '').trim().toLowerCase()).filter(Boolean);
        const rawSubmittedTitles = hasValue(picked.films) ? parseFilmTitleList(picked.films) : [];
        const unmatchedTitles = rawSubmittedTitles.filter(
          (t) => !linkedTitleKeys.some((lt) => lt.includes(t.toLowerCase()) || t.toLowerCase().includes(lt))
        );

        const bioBits = [];
        if (hasValue(picked.bio)) bioBits.push(String(picked.bio).trim());
        if (unmatchedTitles.length) bioBits.push(`Filmography (community-submitted): ${unmatchedTitles.join(', ')}`);
        if (bioBits.length) insert.bio = bioBits.join('\n\n');

        if (sel.__image && item.image_path) {
          const url = await publishContributionImage(item.image_path, 'people');
          if (!url) throw new Error('Could not publish the uploaded image.');
          insert.photo_url = url;
        }

        const { data: createdPerson, error: insErr } = await supabase
          .from('people')
          .insert(insert)
          .select('id, slug, name')
          .single();
        if (insErr) throw insErr;

        // Zero-duplicate credit insertion for every matched film picked on review
        const linkedNames = [];
        for (const credit of linkedSelection) {
          if (!credit?.filmId || !createdPerson?.id) continue;
          const creditRole = credit.role || defaultCreditRole(insert.known_for_department);
          const { data: existingCredit } = await supabase
            .from('credits')
            .select('id')
            .eq('film_id', credit.filmId)
            .eq('person_id', createdPerson.id)
            .eq('role', creditRole)
            .maybeSingle();

          if (!existingCredit) {
            const { error: credErr } = await supabase.from('credits').insert({
              film_id: credit.filmId,
              person_id: createdPerson.id,
              role: creditRole,
              character_name: credit.character_name?.trim() || null,
              billing_order: 99,
            });
            if (credErr) {
              console.warn('Credit insert warning on new_person:', credErr);
              notes.push(`credit link skipped on "${credit.title}"`);
              continue;
            }
          }
          linkedNames.push(`${credit.title}${credit.year ? ` (${credit.year})` : ''}`);
        }

        appliedSummary = `Created person with: ${Object.keys(insert).join(', ')}`;
        if (linkedNames.length) notes.push(`credits linked: ${linkedNames.join(', ')}`);
        if (unusable.length) notes.push(`no column for: ${unusable.join(', ')}`);
      } else if (item.type === 'new_film') {
        const { picked, edited } = pickValues(item, sel, editRow);
        editedKeys = edited;
        if (!hasValue(picked.title)) throw new Error('Title must be selected to create a film.');

        const unusable = [];
        const usable = {};
        for (const [k, v] of Object.entries(picked)) {
          if (FILM_COLUMN_KEYS.has(k)) usable[k] = v;
          else unusable.push(k);
        }

        const { update, skipped } = coerceFilmUpdate(usable);

        // Genres go in twice: the normalised join rows, and the legacy
        // films.genres array that parts of the UI still fall back to.
        const { ids: genreIds, matched, unmatched } = await resolveGenres(update.genres);
        delete update.genres;
        if (matched.length) update.genres = matched;

        const insert = { ...update, source: 'community', needs_review: true };
        if (sel.__image && item.image_path) {
          const url = await publishContributionImage(item.image_path, 'posters');
          if (!url) throw new Error('Could not publish the uploaded image.');
          insert.poster_url = url;
        }

        const { data: created, error: insErr } = await supabase
          .from('films')
          .insert(insert)
          .select('id')
          .single();
        if (insErr) throw insErr;

        if (genreIds.length) {
          const { error: gErr } = await supabase
            .from('film_genres')
            .insert(genreIds.map((genre_id) => ({ film_id: created.id, genre_id })));
          // The film exists by now; a failed join write is worth flagging but
          // not worth rolling the whole approval back over.
          if (gErr) {
            console.error('film_genres insert failed:', gErr);
            notes.push('genre links failed — set them in Admin › Films');
          }
        }

        appliedSummary = `Created film with: ${Object.keys(insert).join(', ')}`;
        if (unmatched.length) notes.push(`unknown genres skipped: ${unmatched.join(', ')}`);
        if (skipped.length) notes.push(`not applied (bad value): ${skipped.join(', ')}`);
        if (unusable.length) notes.push(`no column for: ${unusable.join(', ')}`);
      } else if (item.type === 'new_channel') {
        const { picked, edited } = pickValues(item, sel, editRow);
        editedKeys = edited;
        if (!hasValue(picked.name)) throw new Error('Name must be selected to create a channel.');

        const insert = {};
        const unusable = [];
        for (const [k, v] of Object.entries(picked)) {
          if (!CHANNEL_INSERT_KEYS.includes(k)) { unusable.push(k); continue; }
          insert[k] = typeof v === 'string' ? v.trim() : v;
        }

        // The form asks for a URL, not an id — recover the id/handle from it so
        // the channel is syncable without a second pass through Admin › Channels.
        const derived = youtubeChannelParts(insert.channel_url);
        if (!insert.channel_id && derived.channel_id) insert.channel_id = derived.channel_id;
        if (!insert.channel_handle && derived.channel_handle) insert.channel_handle = derived.channel_handle;

        if (sel.__image && item.image_path) {
          const url = await publishContributionImage(item.image_path, 'channels');
          if (!url) throw new Error('Could not publish the uploaded image.');
          insert.thumbnail_url = url;
        }

        const { error: insErr } = await supabase.from('channels').insert(insert);
        if (insErr) throw insErr;
        appliedSummary = `Created channel with: ${Object.keys(insert).join(', ')}`;
        if (unusable.length) notes.push(`no column for: ${unusable.join(', ')}`);
      } else if (item.type === 'edit_person' || item.type === 'edit_film' || item.type === 'edit_play') {
        const { hasImage, legacyNote, isStructured } = proposedParts(item);

        if (!isStructured && legacyNote) {
          // Legacy free-text: acknowledge only — nothing safe to auto-apply.
          await markReviewed(item, 'approved', `Legacy free-text (manual apply): ${legacyNote}`);
          if (item.image_path) await deleteContributionImage(item.image_path);
          toast.success('Approved (apply free-text manually via View record)');
          setItems((prev) => prev.filter((x) => x.id !== item.id));
          return;
        }

        if (!item.target_id) throw new Error('Missing target record.');

        const { picked, edited } = pickValues(item, sel, editRow);
        editedKeys = edited;
        const wantImage = !!(sel.__image && hasImage);

        if (!Object.keys(picked).length && !wantImage) {
          toast.error('Select at least one field (or the image) to apply.');
          return;
        }

        let update;
        if (item.type === 'edit_film') {
          const coerced = coerceFilmUpdate(picked);
          update = coerced.update;
          if (coerced.skipped.length) notes.push(`not applied (bad value): ${coerced.skipped.join(', ')}`);
        } else if (item.type === 'edit_play') {
          update = { ...picked };
          if (update.box_office_domestic != null) {
            update.box_office_domestic = Number(String(update.box_office_domestic).replace(/[^0-9.]/g, '')) || null;
          }
          if (update.box_office_tickets_sold != null) {
            update.box_office_tickets_sold = Number(String(update.box_office_tickets_sold).replace(/[^0-9]/g, '')) || null;
          }
        } else {
          update = { ...picked };
          if (update.youtube_channel_id) {
            const channel = await fetchChannelData({ type: 'id', value: update.youtube_channel_id });
            const { data: currentPerson } = await supabase.from('people').select('youtube_stats').eq('id', item.target_id).single();
            update.youtube_channel_id = channel.channelId;
            update.youtube_handle = channel.handle || update.youtube_handle || null;
            update.youtube_stats = {
              ...(currentPerson?.youtube_stats || {}),
              title: channel.title,
              subscribers: channel.subscribers,
              views: channel.views,
              videos: channel.videos,
              thumbnail: channel.thumbnail,
              banner: channel.banner,
              last_updated: channel.lastUpdated,
            };
            approvedYoutube = channel;
          }
          if (update.representation) {
            try {
              const repObj = typeof update.representation === 'string' ? JSON.parse(update.representation) : update.representation;
              const { data: currentPerson } = await supabase.from('people').select('youtube_stats').eq('id', item.target_id).single();
              const currentStats = currentPerson?.youtube_stats || {};
              update.youtube_stats = {
                ...(update.youtube_stats || currentStats),
                representation: {
                  ...(currentStats.representation || {}),
                  ...repObj,
                },
              };
            } catch (err) {
              console.warn('Could not parse representation object:', err);
            }
            delete update.representation;
          }
          if (update.awards && typeof update.awards === 'string') {
            try {
              update.awards = JSON.parse(update.awards);
            } catch {
              // keep as-is
            }
          }
        }

        if (wantImage) {
          const folder = item.type === 'edit_film' || item.type === 'edit_play' ? 'posters' : 'people';
          const url = await publishContributionImage(item.image_path, folder);
          if (!url) throw new Error('Could not publish the uploaded image.');
          if (item.type === 'edit_film' || item.type === 'edit_play') update.poster_url = url;
          else update.photo_url = url;
        }

        if (!Object.keys(update).length) throw new Error('Nothing left to apply after validation.');

        const table = item.type === 'edit_film' ? 'films' : item.type === 'edit_play' ? 'plays' : 'people';
        const { error: upErr } = await supabase.from(table).update(update).eq('id', item.target_id);
        if (upErr) throw upErr;

        if (item.type === 'edit_person' && approvedYoutube) {
          const channelUpdate = {
            name: approvedYoutube.title,
            channel_id: approvedYoutube.channelId,
            channel_handle: approvedYoutube.handle || null,
            channel_url: `https://www.youtube.com/channel/${approvedYoutube.channelId}`,
            subscriber_count: Number(approvedYoutube.subscribers) || 0,
            thumbnail_url: approvedYoutube.thumbnail || null,
            banner_url: approvedYoutube.banner || null,
            owner_person_id: item.target_id,
            owner_name: update.name || approvedYoutube.title,
            category: 'Celebrity',
            sync_enabled: true,
          };
          const { data: existingChannel } = await supabase.from('channels').select('id').eq('channel_id', approvedYoutube.channelId).limit(1).maybeSingle();
          const channelWrite = existingChannel?.id
            ? supabase.from('channels').update(channelUpdate).eq('id', existingChannel.id)
            : supabase.from('channels').insert(channelUpdate);
          const { error: channelError } = await channelWrite;
          if (channelError) throw channelError;
          notes.push('YouTube channel connected and queued for ongoing sync');
        }

        appliedSummary = `Applied: ${Object.keys(update).join(', ')}`;
      } else {
        // Reports — acknowledgement only
        appliedSummary = 'Report acknowledged';
      }

      if (editedKeys.length) {
        notes.unshift(`admin corrected: ${editedKeys.map((k) => fieldDef(item.type, k).label).join(', ')}`);
      }
      const fullNote = [appliedSummary, ...notes].filter(Boolean).join(' · ');

      await markReviewed(item, 'approved', fullNote || item.note);
      // Delete quarantine image only if we published it OR admin didn't keep it
      // (always clean up after review).
      if (item.image_path) await deleteContributionImage(item.image_path);
      toast.success(
        CREATE_TYPES.has(item.type)
          ? `${CONTRIBUTION_LABELS[item.type] || 'Record'} created ✓`
          : EDIT_TYPES.has(item.type)
            ? 'Selected fields applied ✓'
            : 'Approved'
      );
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (e) {
      console.error('Approve failed:', e);
      toast.error(e.message || 'Could not approve');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item) => {
    setBusyId(item.id);
    try {
      await markReviewed(item, 'rejected');
      if (item.image_path) await deleteContributionImage(item.image_path);
      toast.success('Rejected');
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setRejectingId(null);
      setRejectReason('');
    } catch (e) {
      console.error('Reject failed:', e);
      toast.error('Could not reject');
    } finally {
      setBusyId(null);
    }
  };

  const recordLink = (item) => {
    // New-record submissions carry a target_table but no row to point at yet.
    if (!item.target_id) return null;
    if (item.target_table === 'films') return `/films/${item.target_id}`;
    if (item.target_table === 'people') return `/people/${item.target_id}`;
    if (item.target_table === 'channels' || item.target_table === 'youtube_channels') {
      return `/channels/${item.target_id}`;
    }
    if (item.target_table === 'plays' || item.target_table === 'play') {
      const slug = targets.plays?.[item.target_id]?.slug || item.target_id;
      return `/plays/${slug}`;
    }
    return null;
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 bg-surface-2 animate-pulse rounded-lg" />
        {[1, 2, 3].map((i) => <div key={i} className="h-40 bg-surface-2 animate-pulse rounded-lg" />)}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <header className="flex items-end justify-between gap-6">
        <div>
          <p className="text-brand text-xs font-bold mb-1">Review Queue</p>
          <div className="flex items-center gap-4">
            <h1 className="text-3xl font-bold text-text-primary tracking-tight">Community Contributions</h1>
            <span className="bg-brand/10 text-brand px-3 py-1 rounded-xl text-xs font-bold border border-brand/20">
              {items.length} pending
            </span>
          </div>
        </div>
      </header>

      <PendingMediaReview />
      <AdminActorCredits embedded />

      {items.length === 0 ? (
        <div className="card-cal flex flex-col items-center justify-center py-24 text-center border border-border rounded-2xl">
          <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center text-green-500 mb-6">
            <Icon icon="solar:check-circle-bold" width="32" />
          </div>
          <h3 className="text-xl font-bold text-text-primary mb-2">Queue empty</h3>
          <p className="text-text-muted text-sm max-w-xs">No community submissions are waiting for review.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const style = TYPE_STYLE[item.type] || TYPE_STYLE.edit_film;
            const link = recordLink(item);
            const { legacyNote, hasImage, isStructured } = proposedParts(item);
            const sel = selection[item.id] || {};
            const editRow = edits[item.id];
            const isEdit = EDIT_TYPES.has(item.type);
            const isNew = CREATE_TYPES.has(item.type);
            const entries = proposedEntries(item);
            const selectableKeys = [...entries.map(([k]) => k), ...(hasImage ? ['__image'] : [])];
            const editedCount = entries.filter(
              ([k, original]) => !sameValue(currentValue(editRow, k, original), original)
            ).length;

            return (
              <div key={item.id} className="border border-border rounded-2xl p-6 bg-surface space-y-4">
                {/* Target Entity Banner & Header */}
                {(() => {
                  const targetEntity = item.target_id ? (targets[item.target_table]?.[item.target_id] || targets[item.target_id]) : null;
                  const targetTitle = targetEntity?.title || targetEntity?.name || targetEntity?.channel_name;
                  const targetPoster = targetEntity?.poster_url || targetEntity?.photo_url || targetEntity?.thumbnail_url;
                  const targetSub = targetEntity?.year ? `${targetEntity.year}` : (targetEntity?.known_for_department || null);
                  return (
                    <div className="flex items-start justify-between gap-4 flex-wrap bg-surface-2/60 border border-border/60 rounded-xl p-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {targetPoster ? (
                          <img
                            src={targetPoster}
                            alt=""
                            className="w-12 h-16 object-cover rounded-lg border border-border flex-shrink-0 shadow-sm"
                          />
                        ) : (
                          <span className={`w-12 h-16 rounded-lg flex items-center justify-center ${style.bg} ${style.color} border border-border flex-shrink-0`}>
                            <Icon icon={style.icon} width="24" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-text-primary font-extrabold text-base tracking-tight truncate">
                              {targetTitle || CONTRIBUTION_LABELS[item.type] || item.type}
                            </h3>
                            {targetSub && (
                              <span className="text-xs font-semibold text-text-muted">({targetSub})</span>
                            )}
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${style.bg} ${style.color}`}>
                              {CONTRIBUTION_LABELS[item.type] || item.type}
                            </span>
                          </div>
                          {targetEntity?.synopsis && (
                            <p className="text-text-muted text-[11px] line-clamp-1 mt-0.5 italic">
                              "{targetEntity.synopsis}"
                            </p>
                          )}
                          <p className="text-text-muted text-xs mt-1">
                            Submitted by <span className="font-bold text-text-primary">{item.users?.name || item.users?.email || 'Community Member'}</span> · {new Date(item.created_at).toLocaleDateString()}
                          {(() => {
                            const sameUserPending = items.filter((x) => x.submitted_by && x.submitted_by === item.submitted_by).length;
                            if (sameUserPending > 1) {
                              return (
                                <span className="inline-flex items-center gap-1 ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                  <Icon icon="solar:layers-bold" className="w-3 h-3" />
                                  {sameUserPending} pending by this user (email batching active)
                                </span>
                              );
                            }
                            return null;
                          })()}
                          </p>
                        </div>
                      </div>
                      {link && (
                        <Link
                          to={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-border text-brand text-xs font-bold hover:bg-surface-2 transition-colors flex-shrink-0 shadow-sm"
                        >
                          <span>Open Live Page</span>
                          <Icon icon="solar:arrow-right-up-linear" className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  );
                })()}

                {/* Structured field picker — tick what to apply, fix it in place */}
                {(isEdit || isNew) && (isStructured || isNew) ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <p className="text-text-muted text-[11px] font-bold uppercase tracking-wide">
                        Tick what to apply · edit any value before approving
                        {editedCount > 0 && (
                          <span className="text-brand ml-2">{editedCount} edited</span>
                        )}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setAllFields(item.id, true, selectableKeys)}
                          className="text-[10px] font-bold text-brand hover:underline"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllFields(item.id, false, selectableKeys)}
                          className="text-[10px] font-bold text-text-muted hover:underline"
                        >
                          Select none
                        </button>
                      </div>
                    </div>

                    {/* Interactive YouTube Trailer Preview (if trailer_youtube_id is in entries) */}
                    {(() => {
                      const ytEntry = entries.find(([k]) => k === 'trailer_youtube_id');
                      if (!ytEntry) return null;
                      const ytId = currentValue(editRow, 'trailer_youtube_id', ytEntry[1]);
                      if (!ytId || typeof ytId !== 'string' || ytId.trim().length < 5) return null;
                      const cleanId = ytId.trim();
                      return (
                        <div className="p-3.5 rounded-xl bg-black/60 border border-amber-500/30 space-y-2">
                          <div className="flex items-center justify-between text-xs font-bold text-amber-400">
                            <span className="flex items-center gap-2">
                              <Icon icon="solar:videocamera-record-bold" className="text-base" />
                              Interactive Trailer Player Preview
                            </span>
                            <span className="font-mono text-text-muted text-[11px]">YouTube ID: {cleanId}</span>
                          </div>
                          <div className="aspect-video w-full max-w-xl mx-auto rounded-lg overflow-hidden bg-black border border-white/10 shadow-lg">
                            <iframe
                              src={`https://www.youtube-nocookie.com/embed/${cleanId}?rel=0`}
                              title="Trailer Preview"
                              className="w-full h-full border-0"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        </div>
                      );
                    })()}

                    {/* Side-by-side Artwork Comparison */}
                    {hasImage && (() => {
                      const targetEntity = item.target_id ? targets[item.target_table]?.[item.target_id] : null;
                      const currentArt = targetEntity?.poster_url || targetEntity?.photo_url || targetEntity?.thumbnail_url;
                      return (
                        <div
                          className={`flex flex-col sm:flex-row items-center justify-between gap-4 bg-surface-2/80 rounded-xl p-4 border border-border/80 ${
                            sel.__image ? '' : 'opacity-50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!!sel.__image}
                                onChange={() => toggleField(item.id, '__image')}
                                className="accent-[var(--color-brand,#e11d48)]"
                              />
                              <span className="text-text-muted text-xs font-bold uppercase tracking-wide">
                                Apply Proposed {imageLabel(item.type)}
                              </span>
                            </label>
                          </div>
                          <div className="flex items-center gap-6">
                            {currentArt && (
                              <div className="text-center">
                                <span className="block text-[10px] uppercase font-bold text-text-muted mb-1">Current in DB</span>
                                <img src={currentArt} alt="Current" className="w-20 h-28 object-cover rounded-lg border border-border shadow-sm" />
                              </div>
                            )}
                            {signedUrls[item.id] && (
                              <div className="text-center">
                                <span className="block text-[10px] uppercase font-bold text-amber-400 mb-1">Proposed Upload</span>
                                <a href={signedUrls[item.id]} target="_blank" rel="noopener noreferrer">
                                  <img src={signedUrls[item.id]} alt="Proposed" className="w-20 h-28 object-cover rounded-lg border border-amber-500/50 shadow-md ring-2 ring-amber-500/20" />
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid gap-2 sm:grid-cols-2">
                      {entries.map(([k, original]) => {
                        const targetEntity = item.target_id ? targets[item.target_table]?.[item.target_id] : null;
                        const currentDbVal = targetEntity ? targetEntity[k] : null;
                        const val = currentValue(editRow, k, original);
                        const deptVal = currentValue(editRow, 'known_for_department', item.payload?.known_for_department);
                        return (
                          <ReviewField
                            key={k}
                            def={fieldDef(item.type, k)}
                            original={original}
                            value={val}
                            selected={!!sel[k]}
                            onToggle={() => toggleField(item.id, k)}
                            onChange={(v) => setFieldValue(item.id, k, v)}
                            onRevert={() => revertField(item.id, k)}
                            currentDbValue={currentDbVal}
                            extraWide={item.type === 'new_person' && k === 'films'}
                          >
                            {item.type === 'new_person' && k === 'films' && (
                              <AdminPersonFilmMatcher
                                rawFilmsText={String(val ?? '')}
                                prelinkedFilms={item.payload?.linked_films || []}
                                defaultRole={defaultCreditRole(deptVal)}
                                selectedCredits={selectedFilmCredits[item.id] || []}
                                onSelectedCreditsChange={(next) =>
                                  setSelectedFilmCredits((prev) => ({ ...prev, [item.id]: next }))
                                }
                              />
                            )}
                          </ReviewField>
                        );
                      })}
                    </div>

                    {item.type === 'new_person' && !entries.some(([k]) => k === 'films') && (
                      <div className="rounded-xl p-3 border border-border/40 bg-surface-2">
                        <AdminPersonFilmMatcher
                          rawFilmsText=""
                          prelinkedFilms={item.payload?.linked_films || []}
                          defaultRole={defaultCreditRole(currentValue(editRow, 'known_for_department', item.payload?.known_for_department))}
                          selectedCredits={selectedFilmCredits[item.id] || []}
                          onSelectedCreditsChange={(next) =>
                            setSelectedFilmCredits((prev) => ({ ...prev, [item.id]: next }))
                          }
                        />
                      </div>
                    )}

                    {legacyNote && isEdit && (
                      <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-xs text-amber-200">
                        <span className="font-bold">Note (not auto-applied): </span>
                        {legacyNote}
                      </div>
                    )}
                  </div>
                ) : (
                  /* Legacy free-text or reports */
                  <div className="grid md:grid-cols-[1fr_auto] gap-4 items-start">
                    <div className="bg-surface-2 rounded-xl p-4 text-sm space-y-1.5">
                      {Object.entries(item.payload || {}).map(([k, v]) =>
                        v ? (
                          <div key={k} className="flex gap-2">
                            <span className="text-text-muted font-bold capitalize min-w-[90px]">{k.replace(/_/g, ' ')}:</span>
                            <span className="text-text-primary whitespace-pre-wrap">{String(v)}</span>
                          </div>
                        ) : null
                      )}
                      {item.note && (
                        <div className="flex gap-2 pt-1 border-t border-border mt-2">
                          <span className="text-text-muted font-bold min-w-[90px]">Note:</span>
                          <span className="text-text-primary italic">{item.note}</span>
                        </div>
                      )}
                      {isEdit && !isStructured && (
                        <p className="text-amber-500 text-[11px] font-bold pt-2">
                          Legacy free-text submission — approve acknowledges only; apply manually via View record.
                        </p>
                      )}
                    </div>
                    {signedUrls[item.id] && (
                      <a href={signedUrls[item.id]} target="_blank" rel="noopener noreferrer" className="shrink-0">
                        <img src={signedUrls[item.id]} alt="" className="w-28 h-28 object-cover rounded-xl border border-border" />
                      </a>
                    )}
                  </div>
                )}

                {/* Actions */}
                {item.status === 'auto_published' && (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      Live Self-Edit · Published immediately
                      {item.review_deadline_at ? ` · 24h revert window until ${new Date(item.review_deadline_at).toLocaleString()}` : ''}
                    </span>
                    {item.previous_snapshot && (
                      <span className="text-[11px] text-emerald-200/80">
                        Previous snapshot saved for one-click revert
                      </span>
                    )}
                  </div>
                )}
                {rejectingId === item.id ? (
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={item.status === 'auto_published' ? 'Reason for rejecting & reverting (emailed to talent)' : 'Reason (optional)'}
                      className="flex-1 bg-surface-2 border border-border rounded-lg px-4 py-2.5 text-sm focus:border-red-500 outline-none"
                    />
                    <button
                      onClick={() => (item.status === 'auto_published' ? handleRevertAudit(item) : handleReject(item))}
                      disabled={busyId === item.id}
                      className="bg-red-500 text-white font-bold px-5 py-2.5 rounded-lg text-xs hover:bg-red-600 disabled:opacity-50"
                    >
                      {item.status === 'auto_published' ? 'Confirm reject & revert' : 'Confirm reject'}
                    </button>
                    <button onClick={() => { setRejectingId(null); setRejectReason(''); }}
                      className="text-text-muted font-bold px-3 text-xs">Cancel</button>
                  </div>
                ) : item.status === 'auto_published' ? (
                  <div className="flex gap-3">
                    <button onClick={() => handleConfirmAudit(item)} disabled={busyId === item.id}
                      className="bg-brand text-white font-bold px-6 py-2.5 rounded-lg text-xs hover:opacity-90 disabled:opacity-50">
                      Confirm & lock
                    </button>
                    <button onClick={() => setRejectingId(item.id)} disabled={busyId === item.id}
                      className="border border-border bg-surface-2 text-text-muted font-bold px-6 py-2.5 rounded-lg text-xs hover:text-red-500 hover:border-red-500/30 disabled:opacity-50">
                      Reject & revert
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-3">
                    <button onClick={() => handleApprove(item)} disabled={busyId === item.id}
                      className="bg-brand text-white font-bold px-6 py-2.5 rounded-lg text-xs hover:opacity-90 disabled:opacity-50">
                      {isNew
                        ? 'Approve & create'
                        : isEdit && isStructured
                          ? 'Apply selected'
                          : 'Approve'}
                    </button>
                    <button onClick={() => setRejectingId(item.id)} disabled={busyId === item.id}
                      className="border border-border bg-surface-2 text-text-muted font-bold px-6 py-2.5 rounded-lg text-xs hover:text-red-500 hover:border-red-500/30 disabled:opacity-50">
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
