import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import EntitySearchSelect from '../../components/marketplace/EntitySearchSelect';

const EQUIPMENT_CATEGORIES = [
  { value: 'camera', label: 'Cinema & Photo Cameras' },
  { value: 'lens', label: 'Cinema & Photo Lenses' },
  { value: 'lighting', label: 'Lighting & Grip / Grip Truck' },
  { value: 'audio_sound', label: 'Audio & Sound Recording' },
  { value: 'drone', label: 'Drones & Aerial' },
  { value: 'gimbal_grip', label: 'Gimbals, Dollies & Stabilizers' },
  { value: 'studio_location', label: 'Studios, Soundstages & Locations' },
  { value: 'editing_workstation', label: 'Editing & Color Suites' },
  { value: 'power_generator', label: 'Power, V-Mount & Generators' },
  { value: 'vehicle', label: 'Production Vehicles & Trucks' },
  { value: 'props_costume', label: 'Props, Set & Costumes' },
];

const CATEGORY_SPEC_FIELDS = {
  camera: [
    ['sensor_format', 'Sensor Format (e.g. Full Frame, Super35)'],
    ['lens_mount', 'Lens Mount (e.g. PL, Sony E, RF, EF)'],
    ['max_resolution', 'Max Resolution (e.g. 8K RAW, 6K, 4K 120fps)'],
    ['recording_media', 'Media / Cards Included (e.g. 2x CFexpress 512GB)'],
  ],
  lens: [
    ['focal_length', 'Focal Length(s) (e.g. 24mm, 35mm, 50mm, 85mm Set)'],
    ['aperture', 'Max Aperture / T-Stop (e.g. T1.5, f/1.4)'],
    ['lens_mount', 'Mount (e.g. PL, EF, E)'],
    ['coverage', 'Image Circle (e.g. Full Frame / VistaVision)'],
  ],
  lighting: [
    ['output_power', 'Output / Wattage (e.g. 600W LED, 18K HMI)'],
    ['color_temp', 'Color Temp (e.g. Bi-Color 2700-6500K / RGBWW)'],
    ['power_source', 'Power Draw / Battery (e.g. AC + V-Mount)'],
    ['modifiers', 'Stands & Modifiers Included (e.g. C-Stand, Softbox)'],
  ],
  audio_sound: [
    ['channels', 'Channels / Tracks (e.g. 8-Channel / 32-bit Float)'],
    ['timecode', 'Timecode Sync (e.g. Tentacle Sync / BNC)'],
    ['mics_included', 'Mics / Lavaliers Included (e.g. MKH 416 + 2x Wireless)'],
    ['power_supply', 'Power / Batteries Included'],
  ],
  studio_location: [
    ['dimensions', 'Size / Dimensions (e.g. 2,500 sq ft / Cyclorama)'],
    ['ceiling_height', 'Ceiling / Grid Height (e.g. 18 ft)'],
    ['soundproofing', 'Acoustic Treatment (e.g. Soundproofed Stage)'],
    ['power_backup', 'Power & AC (e.g. Silent 60kVA Generator + AC)'],
  ],
  drone: [
    ['camera_payload', 'Camera / Payload (e.g. Zenmuse X9 8K / Inspire 3)'],
    ['flight_time', 'Flight Time & Batteries (e.g. 6x TB51 Batteries)'],
    ['pilot_license', 'Pilot / NCAA Clearance Included?'],
  ],
};

export default function PostEquipmentPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoUrlInput, setPhotoUrlInput] = useState('');

  const [form, setForm] = useState({
    title: '',
    category: 'camera',
    company_id: null,
    vendor_name: '',
    owner_person_id: null,
    owner_person_name: '',
    brand: '',
    model: '',
    condition: 'Mint / Well Maintained',
    quantity: 1,
    currency: 'NGN',
    hourly_rate: '',
    daily_rate: '',
    weekly_rate: '',
    security_deposit: '',
    country: 'Nigeria',
    city: 'Lagos',
    pickup_available: true,
    delivery_available: false,
    operator_available: false,
    operator_daily_rate: '',
    contact_whatsapp: '',
    accessories_text: '',
    rental_requirements: 'Valid Government ID, signed rental agreement, and refundable security deposit.',
    cancellation_policy: 'Free cancellation up to 48 hours before pickup.',
    description: '',
    photos: [],
    specValues: {},
    customSpecs: [{ label: '', value: '' }],
  });

  const dynamicSpecs = CATEGORY_SPEC_FIELDS[form.category] || [
    ['key_specs', 'Key Technical Specifications'],
    ['power_requirements', 'Power / Setup Requirements'],
  ];

  async function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (!user) {
      toast.error('Please sign in to upload photos.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const uploadedUrls = [];
      for (const file of files.slice(0, 6)) {
        const signRes = await fetch('/api/marketplace?resource=equipment_upload_url', {
          method: 'POST',
          headers,
          body: JSON.stringify({ fileName: file.name, mimeType: file.type || 'image/jpeg' }),
        });
        const signData = await signRes.json();
        if (!signRes.ok) throw new Error(signData.error || 'Could not get upload URL');
        const putRes = await fetch(signData.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'image/jpeg' },
          body: file,
        });
        if (!putRes.ok) throw new Error('Photo upload failed');
        if (signData.publicUrl) uploadedUrls.push(signData.publicUrl);
      }
      setForm((prev) => ({ ...prev, photos: [...prev.photos, ...uploadedUrls].slice(0, 8) }));
      toast.success(`Uploaded ${uploadedUrls.length} photo(s)`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploadingPhoto(false);
    }
  }

  function addPhotoUrl() {
    const u = photoUrlInput.trim();
    if (!u) return;
    setForm((prev) => ({ ...prev, photos: [...prev.photos, u].slice(0, 8) }));
    setPhotoUrlInput('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to list equipment.');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const customSpecMap = {};
      for (const row of form.customSpecs || []) {
        const k = String(row.label || '').trim();
        const v = String(row.value || '').trim();
        if (k && v) customSpecMap[k] = v;
      }

      const payload = {
        title: form.title,
        category: form.category,
        company_id: form.company_id,
        vendor_name: form.vendor_name || form.owner_person_name || 'MuviDB Vendor',
        brand: form.brand || null,
        model: form.model || null,
        description: form.description,
        included_accessories: form.accessories_text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        quantity: Number(form.quantity) || 1,
        daily_rate_minor: Math.round((Number(form.daily_rate) || 0) * 100),
        weekly_rate_minor: form.weekly_rate ? Math.round(Number(form.weekly_rate) * 100) : null,
        currency: form.currency,
        country: form.country,
        city: form.city,
        pickup_available: form.pickup_available,
        delivery_available: form.delivery_available,
        operator_available: form.operator_available,
        operator_daily_rate_minor: form.operator_daily_rate
          ? Math.round(Number(form.operator_daily_rate) * 100)
          : null,
        photos: form.photos,
        contact_whatsapp: form.contact_whatsapp || null,
        specs: {
          ...form.specValues,
          ...customSpecMap,
          condition: form.condition,
          hourly_rate_minor: form.hourly_rate ? Math.round(Number(form.hourly_rate) * 100) : null,
          security_deposit_minor: form.security_deposit ? Math.round(Number(form.security_deposit) * 100) : null,
          rental_requirements: form.rental_requirements,
          cancellation_policy: form.cancellation_policy,
          owner_person_id: form.owner_person_id,
          owner_person_name: form.owner_person_name,
        },
      };

      const res = await fetch('/api/marketplace?resource=equipment', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not publish equipment');
      toast.success('Equipment listed!');
      navigate(`/marketplace/equipment/${data.equipment.slug}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <Link to="/pro-dashboard?tab=rentals" className="text-xs font-bold text-brand hover:underline">
              ← Back to Dashboard
            </Link>
            <h1 className="mt-1 font-heading text-2xl sm:text-3xl font-black text-text-primary">
              List Production Equipment or Studio
            </h1>
            <p className="text-xs text-text-muted">
              Add full technical specs, hourly/daily/weekly rates, photos, and link your Rental House or Filmmaker profile.
            </p>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-12 items-start">
          {/* LEFT: Full-page Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
            <div className="space-y-4">
              <h2 className="text-xs font-black uppercase tracking-wider text-brand">1. Gear / Studio Identity</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">Category *</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value, specValues: {} })}
                    className="w-full rounded-xl border border-brand/40 bg-surface-2 px-3.5 py-2.5 text-sm font-semibold text-text-primary"
                  >
                    {EQUIPMENT_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">Condition</label>
                  <select
                    value={form.condition}
                    onChange={(e) => setForm({ ...form, condition: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                  >
                    <option value="Brand New">Brand New</option>
                    <option value="Mint / Well Maintained">Mint / Well Maintained</option>
                    <option value="Good (Field Tested)">Good (Field Tested)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1.5">Listing Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. ARRI Alexa Mini LF Production Package (with Cookes)"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  placeholder="Brand (e.g. Sony, ARRI)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  placeholder="Model (e.g. FX6, Aputure 600d)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  type="number"
                  min="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                  placeholder="Units Available"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <EntitySearchSelect
                  type="company"
                  label="Rental House / Studio / Production Co."
                  textValue={form.vendor_name}
                  selectedId={form.company_id}
                  onChange={({ id, name }) => setForm({ ...form, company_id: id, vendor_name: name })}
                  placeholder="Search rental house or create new..."
                />
                <EntitySearchSelect
                  type="person"
                  label="Owner / DP / Sound Engineer (Optional)"
                  textValue={form.owner_person_name}
                  selectedId={form.owner_person_id}
                  onChange={({ id, name }) => setForm({ ...form, owner_person_id: id, owner_person_name: name })}
                  placeholder="Link filmmaker or actor profile..."
                />
              </div>
            </div>

            {/* Category-Dynamic Technical Specs */}
            <div className="space-y-3 border-t border-border pt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-brand">2. Technical Specifications</h2>
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, customSpecs: [...(form.customSpecs || []), { label: '', value: '' }] })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-brand/15 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand/25"
                >
                  <span>+ Add Spec</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {dynamicSpecs.map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-bold text-text-secondary mb-1">{label}</label>
                    <input
                      value={form.specValues[key] || ''}
                      onChange={(e) =>
                        setForm({ ...form, specValues: { ...form.specValues, [key]: e.target.value } })
                      }
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-2 pt-1">
                <div className="text-[11px] font-bold text-text-secondary">Custom Specifications</div>
                {(form.customSpecs || []).map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={row.label}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          customSpecs: form.customSpecs.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r)),
                        })
                      }
                      placeholder="Spec title (e.g. Dynamic Range)"
                      className="col-span-5 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                    />
                    <input
                      value={row.value}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          customSpecs: form.customSpecs.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                        })
                      }
                      placeholder="Spec value (e.g. 15+ Stops)"
                      className="col-span-6 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          customSpecs: form.customSpecs.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-1 text-center text-sm font-bold text-red-400 hover:text-red-300"
                      title="Remove spec"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">
                  Included Accessories (comma-separated)
                </label>
                <input
                  value={form.accessories_text}
                  onChange={(e) => setForm({ ...form, accessories_text: e.target.value })}
                  placeholder="e.g. 4x V-Mount Batteries, Dual Charger, Pelican Case, Shoulder Rig"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>
            </div>

            {/* Pricing: Hourly / Daily / Weekly / Deposit / Operator */}
            <div className="space-y-4 border-t border-border pt-5">
              <h2 className="text-xs font-black uppercase tracking-wider text-brand">3. Rates, Operator &amp; Location</h2>
              <div className="grid gap-3 sm:grid-cols-5">
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                >
                  <option value="NGN">NGN</option>
                  <option value="USD">USD</option>
                  <option value="GHS">GHS</option>
                  <option value="KES">KES</option>
                  <option value="ZAR">ZAR</option>
                  <option value="GBP">GBP</option>
                </select>
                <input
                  type="number"
                  min="0"
                  value={form.hourly_rate}
                  onChange={(e) => setForm({ ...form, hourly_rate: e.target.value })}
                  placeholder="Hourly rate (opt)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  required
                  type="number"
                  min="0"
                  value={form.daily_rate}
                  onChange={(e) => setForm({ ...form, daily_rate: e.target.value })}
                  placeholder="Daily rate *"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  type="number"
                  min="0"
                  value={form.weekly_rate}
                  onChange={(e) => setForm({ ...form, weekly_rate: e.target.value })}
                  placeholder="Weekly rate"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  type="number"
                  min="0"
                  value={form.security_deposit}
                  onChange={(e) => setForm({ ...form, security_deposit: e.target.value })}
                  placeholder="Deposit (opt)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                  placeholder="Country"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="City (e.g. Lekki, Lagos)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  value={form.contact_whatsapp}
                  onChange={(e) => setForm({ ...form, contact_whatsapp: e.target.value })}
                  placeholder="WhatsApp / Dispatch Phone"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <div className="flex flex-wrap gap-5 text-xs font-semibold text-text-secondary">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.pickup_available}
                    onChange={(e) => setForm({ ...form, pickup_available: e.target.checked })}
                    className="accent-brand"
                  />
                  Studio Pickup Available
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.delivery_available}
                    onChange={(e) => setForm({ ...form, delivery_available: e.target.checked })}
                    className="accent-brand"
                  />
                  Delivery to Set Available
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.operator_available}
                    onChange={(e) => setForm({ ...form, operator_available: e.target.checked })}
                    className="accent-brand"
                  />
                  Operator / Tech Available
                </label>
              </div>
              {form.operator_available && (
                <input
                  type="number"
                  min="0"
                  value={form.operator_daily_rate}
                  onChange={(e) => setForm({ ...form, operator_daily_rate: e.target.value })}
                  placeholder={`Operator Daily Rate (${form.currency})`}
                  className="w-full sm:w-64 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              )}
            </div>

            {/* Multiple Photos */}
            <div className="space-y-3 border-t border-border pt-5">
              <h2 className="text-xs font-black uppercase tracking-wider text-brand">4. Equipment Photos (Up to 8)</h2>
              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer rounded-xl border border-dashed border-brand/50 bg-brand/10 px-4 py-2 text-xs font-bold text-brand hover:bg-brand/20">
                  {uploadingPhoto ? 'Uploading...' : 'Upload Photos'}
                  <input type="file" accept="image/*" multiple onChange={handleFileUpload} className="hidden" />
                </label>
                <div className="flex flex-1 gap-2 min-w-[220px]">
                  <input
                    value={photoUrlInput}
                    onChange={(e) => setPhotoUrlInput(e.target.value)}
                    placeholder="Or paste image URL..."
                    className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                  />
                  <button
                    type="button"
                    onClick={addPhotoUrl}
                    className="rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary"
                  >
                    Add
                  </button>
                </div>
              </div>
              {form.photos.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {form.photos.map((url, idx) => (
                    <div key={idx} className="relative rounded-xl overflow-hidden border border-border h-20">
                      <img src={url} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, photos: form.photos.filter((_, i) => i !== idx) })}
                        className="absolute top-1 right-1 rounded-full bg-black/80 px-1.5 text-[10px] font-bold text-white"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Description & Policies */}
            <div className="space-y-3 border-t border-border pt-5">
              <label className="block text-xs font-bold text-text-secondary">Description &amp; Kit Notes *</label>
              <textarea
                required
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Full kit breakdown, readiness notes, firmware, or studio rules..."
                className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={form.rental_requirements}
                  onChange={(e) => setForm({ ...form, rental_requirements: e.target.value })}
                  placeholder="Rental requirements (ID, deposit, insurance)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                />
                <input
                  value={form.cancellation_policy}
                  onChange={(e) => setForm({ ...form, cancellation_policy: e.target.value })}
                  placeholder="Cancellation policy"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-200">
              <strong>Listing Disclaimer:</strong> MuviDB lists equipment and studio availability for discovery only.
              Vendors and renters are solely responsible for inspection, insurance, agreements, and payments.
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Link to="/marketplace/equipment" className="rounded-xl border border-border px-5 py-2.5 text-xs font-bold text-text-muted">
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-brand px-6 py-2.5 text-xs font-black text-black disabled:opacity-50"
              >
                {submitting ? 'Publishing...' : 'Publish Equipment'}
              </button>
            </div>
          </form>

          {/* RIGHT: Sticky Live Preview */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 rounded-2xl border border-border bg-surface p-6 space-y-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Live Listing Preview</div>
            {form.photos[0] ? (
              <img src={form.photos[0]} alt="" className="h-52 w-full rounded-xl object-cover border border-border" />
            ) : (
              <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border bg-surface-2 text-xs text-text-muted">
                Equipment photo preview
              </div>
            )}
            <div className="text-[11px] font-bold uppercase text-sky-400">
              {form.category.replace('_', ' ')} · {form.condition}
            </div>
            <h3 className="font-heading text-xl font-black text-text-primary">
              {form.title || 'Equipment / Studio Title'}
            </h3>
            <div className="text-xs text-text-muted">
              {form.vendor_name || 'Vendor Name'} · {[form.city, form.country].filter(Boolean).join(', ')}
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-bold text-text-primary">
              {form.hourly_rate && <span>{form.currency} {Number(form.hourly_rate).toLocaleString()}/hr</span>}
              <span className="text-brand">{form.currency} {Number(form.daily_rate || 0).toLocaleString()}/day</span>
              {form.weekly_rate && <span>{form.currency} {Number(form.weekly_rate).toLocaleString()}/wk</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
