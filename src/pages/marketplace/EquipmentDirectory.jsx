import { useEffect, useRef, useState } from 'react';
import { Link, useLoaderData, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import EntitySearchSelect from '../../components/marketplace/EntitySearchSelect';

const CATEGORIES = [
  ['all', 'All Categories'],
  ['camera', 'Cinema & Photo Cameras'],
  ['lens', 'Lenses'],
  ['lighting', 'Lighting'],
  ['audio_sound', 'Audio & Sound Gear'],
  ['drone', 'Drones'],
  ['gimbal_grip', 'Gimbals & Grip'],
  ['power_generator', 'Power & Generators'],
  ['editing_workstation', 'Editing Workstations'],
  ['studio_location', 'Studios & Locations'],
  ['vehicle', 'Production Vehicles'],
];

export default function EquipmentDirectory() {
  const { user } = useAuth();
  const loaderData = useLoaderData();
  const seeded = !!loaderData?.seeded;
  const [searchParams, setSearchParams] = useSearchParams();
  const [equipment, setEquipment] = useState(loaderData?.equipment ?? []);
  const [loading, setLoading] = useState(!seeded);
  const skipInitialFetch = useRef(seeded);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [city, setCity] = useState('');

  const [showListModal, setShowListModal] = useState(searchParams.get('list') === '1');
  const [enquiryItem, setEnquiryItem] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [listForm, setListForm] = useState({
    title: '',
    category: 'camera',
    company_id: null,
    vendor_name: '',
    brand: '',
    model: '',
    city: 'Lagos',
    country: 'Nigeria',
    daily_rate_naira: '',
    quantity: 1,
    operator_available: false,
    delivery_available: false,
    description: '',
  });

  const [enquiryForm, setEnquiryForm] = useState({
    start_date: '',
    end_date: '',
    quantity: 1,
    needs_operator: false,
    needs_delivery: false,
    project_note: '',
  });

  async function loadEquipment() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category !== 'all') params.set('category', category);
      if (city.trim()) params.set('city', city.trim());
      const res = await fetch(`/api/marketplace?resource=equipment&${params.toString()}`);
      const data = await res.json();
      setEquipment(data.equipment || []);
    } catch {
      toast.error('Failed to load equipment');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    loadEquipment();
  }, [category]);

  async function handleListEquipment(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Sign in to list equipment.');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=equipment', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...listForm,
          daily_rate_minor: Math.round((Number(listForm.daily_rate_naira) || 0) * 100),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to list equipment');
      toast.success('Equipment listed!');
      setShowListModal(false);
      setSearchParams({});
      loadEquipment();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitEnquiry(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Sign in to request a booking quote.');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=equipment_enquiry', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          equipment_id: enquiryItem.id,
          ...enquiryForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send enquiry');
      toast.success('Rental enquiry sent to vendor!');
      setEnquiryItem(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Clean Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-5">
          <div>
            <Link to="/marketplace" className="text-xs font-semibold text-brand hover:underline">
              ← Marketplace
            </Link>
            <h1 className="mt-1 font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
              Equipment &amp; Studio Rentals
            </h1>
            <p className="mt-1 text-xs text-text-muted">
              Rent cameras, lenses, lighting, audio kits &amp; studios from verified production houses.
            </p>
          </div>
          <Link
            to="/marketplace/equipment/new"
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-black hover:brightness-110 transition"
          >
            <Icon icon="solar:add-circle-bold" width="16" />
            <span>List Equipment</span>
          </Link>
        </div>

        {/* 1st-Reference 2-Column Split: Visual Equipment Grid (Left) + Guidelines & Quick Rail (Right) */}
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left Main Panel: Filter Pills + Visual Grid */}
          <div className="lg:col-span-8 space-y-5 rounded-2xl border border-border bg-surface p-5">
            {/* Category Pill Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.slice(0, 7).map(([val, label]) => {
                  const active = category === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCategory(val)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? 'bg-white text-black'
                          : 'bg-surface-2 text-text-muted hover:text-text-primary border border-hairline'
                      }`}
                    >
                      {val === 'all' ? `All (${equipment.length})` : label.split(' ')[0]}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadEquipment()}
                  placeholder="Search gear..."
                  className="w-40 sm:w-48 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted"
                />
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadEquipment()}
                  placeholder="City"
                  className="w-24 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted"
                />
                <button
                  type="button"
                  onClick={loadEquipment}
                  className="rounded-xl bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-white/15"
                >
                  Go
                </button>
              </div>
            </div>

            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-56 rounded-2xl border border-hairline bg-surface-2 animate-pulse" />
                ))}
              </div>
            ) : equipment.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface-2/40 p-10 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-brand border border-border">
                  <Icon icon="solar:camera-linear" width="24" />
                </div>
                <h3 className="text-sm font-bold text-text-primary">No equipment found</h3>
                <p className="mx-auto mt-1 max-w-sm text-xs text-text-muted">
                  No equipment listings match your filters yet. Try clearing filters or list your gear.
                </p>
                <Link
                  to="/marketplace/equipment/new"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110 transition"
                >
                  <Icon icon="solar:add-circle-bold" width="15" />
                  <span>List Equipment</span>
                </Link>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {equipment.map((item) => {
                  const dailyRate = Number(item.daily_rate_minor || 0) / 100;
                  return (
                    <Link
                      key={item.id}
                      to={`/marketplace/equipment/${item.slug}`}
                      className="group flex flex-col justify-between rounded-2xl border border-border bg-surface-2 p-4 hover:border-brand/40 transition-all"
                    >
                      {/* Top Header Row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-bold text-text-primary group-hover:text-brand transition">
                            {item.title}
                          </h2>
                          <p className="truncate text-[11px] text-text-muted">
                            {item.brand || item.category.replace(/_/g, ' ')}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-surface-2 p-1 text-text-muted group-hover:text-text-primary">
                          <Icon icon="solar:arrow-right-up-linear" width="14" />
                        </span>
                      </div>

                      {/* Center Visual with Rate Pill */}
                      <div className="relative my-3 h-36 w-full overflow-hidden rounded-xl border border-hairline bg-bg">
                        {item.photos?.[0] ? (
                          <img
                            src={item.photos[0]}
                            alt={item.title}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-600">
                            <Icon icon="solar:camera-linear" width="32" />
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent" />
                        <span className="absolute bottom-2 left-2 rounded-full bg-black/80 border border-border px-2.5 py-0.5 text-[11px] font-bold text-text-primary backdrop-blur-sm">
                          {dailyRate > 0 ? `${item.currency} ${dailyRate.toLocaleString()}/day` : 'Quote on request'}
                        </span>
                      </div>

                      {/* Bottom Metadata */}
                      <div className="flex items-center justify-between text-[11px] text-text-muted">
                        <span className="truncate font-medium text-text-secondary">{item.vendor_name || 'Verified Studio'}</span>
                        <span className="shrink-0 flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          {item.city || 'Lagos'}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Rail: Guidelines + Quick Categories */}
          <aside className="lg:col-span-4 space-y-5">
            {/* Top Card: Suggestions / Marketplace Disclaimer */}
            <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-text-primary">
                  <Icon icon="solar:shield-check-bold" width="16" className="text-brand" />
                  <span>Listing &amp; Rental Notice</span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-text-muted">
                MuviDB only lists production gear and connects filmmakers with studios and gear owners. Inspect equipment, verify insurance, and agree on terms directly before payment.
              </p>
              <Link
                to="/marketplace/equipment/new"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                <span>Post equipment with specs</span>
                <Icon icon="solar:arrow-right-linear" width="14" />
              </Link>
            </div>

            {/* Bottom Card: Category Quick Checklist */}
            <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-text-primary">Browse by Gear Type</h3>
                <button
                  type="button"
                  onClick={() => setCategory('all')}
                  className="text-xs font-semibold text-text-muted hover:text-text-primary"
                >
                  Reset
                </button>
              </div>
              <div className="space-y-1.5">
                {CATEGORIES.slice(1).map(([val, label]) => {
                  const active = category === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCategory(val)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs transition ${
                        active
                          ? 'bg-brand/15 text-brand border border-brand/30 font-semibold'
                          : 'bg-surface-2/60 text-text-secondary border border-hairline hover:border-border hover:text-text-primary'
                      }`}
                    >
                      <span>{label}</span>
                      <Icon icon="solar:alt-arrow-right-linear" width="14" className="text-text-muted" />
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* List Equipment Modal */}
      {showListModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-surface p-6 my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-xl font-black text-text-primary">List Production Equipment</h2>
              <button type="button" onClick={() => setShowListModal(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="22" />
              </button>
            </div>
            <form onSubmit={handleListEquipment} className="space-y-3">
              <input
                required
                value={listForm.title}
                onChange={(e) => setListForm({ ...listForm, title: e.target.value })}
                placeholder="Listing title (e.g. Sony FX6 Cinema Camera Kit)"
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={listForm.category}
                  onChange={(e) => setListForm({ ...listForm, category: e.target.value })}
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                >
                  {CATEGORIES.filter(([v]) => v !== 'all').map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
                <EntitySearchSelect
                  type="company"
                  textValue={listForm.vendor_name}
                  selectedId={listForm.company_id}
                  onChange={({ id, name }) => setListForm({ ...listForm, company_id: id, vendor_name: name })}
                  placeholder="Rental House / Studio / Owner Name"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  type="number"
                  min="0"
                  value={listForm.daily_rate_naira}
                  onChange={(e) => setListForm({ ...listForm, daily_rate_naira: e.target.value })}
                  placeholder="Daily rate (NGN)"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  type="number"
                  min="1"
                  value={listForm.quantity}
                  onChange={(e) => setListForm({ ...listForm, quantity: Number(e.target.value) })}
                  placeholder="Quantity"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
                <input
                  value={listForm.city}
                  onChange={(e) => setListForm({ ...listForm, city: e.target.value })}
                  placeholder="City"
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <textarea
                rows={3}
                value={listForm.description}
                onChange={(e) => setListForm({ ...listForm, description: e.target.value })}
                placeholder="Specs, included accessories, pickup/delivery notes..."
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowListModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-black"
                >
                  {submitting ? 'Saving...' : 'Publish Gear'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Request Booking / Quote Modal */}
      {enquiryItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-heading text-lg font-black text-text-primary">Request Quote: {enquiryItem.title}</h3>
              <button type="button" onClick={() => setEnquiryItem(null)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="22" />
              </button>
            </div>
            <form onSubmit={handleSubmitEnquiry} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Start Date</label>
                  <input
                    required
                    type="date"
                    value={enquiryForm.start_date}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, start_date: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">End Date</label>
                  <input
                    required
                    type="date"
                    value={enquiryForm.end_date}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, end_date: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>
              <textarea
                rows={3}
                value={enquiryForm.project_note}
                onChange={(e) => setEnquiryForm({ ...enquiryForm, project_note: e.target.value })}
                placeholder="Shoot location, pickup time, operator requirements..."
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEnquiryItem(null)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-black"
                >
                  {submitting ? 'Sending...' : 'Send Enquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
