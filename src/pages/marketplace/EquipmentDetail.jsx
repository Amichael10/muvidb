import { useEffect, useRef, useState } from 'react';
import { Link, useLoaderData, useParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';

export default function EquipmentDetail() {
  const { slug } = useParams();
  const { user } = useAuth();
  const loaderData = useLoaderData();
  const seededItem =
    loaderData?.equipment &&
    (String(loaderData.equipment.slug) === String(slug) || String(loaderData.equipment.id) === String(slug))
      ? loaderData.equipment
      : null;
  const seeded = Boolean(seededItem && loaderData?.seeded);

  const [item, setItem] = useState(seededItem);
  const [loading, setLoading] = useState(!seeded);
  const hydratedSlugRef = useRef(seeded ? slug : null);
  const [activePhoto, setActivePhoto] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [enquiry, setEnquiry] = useState({
    start_date: '',
    end_date: '',
    quantity: 1,
    needs_operator: false,
    needs_delivery: false,
    project_note: '',
  });

  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [postingReview, setPostingReview] = useState(false);

  async function loadDetail() {
    setLoading(true);
    try {
      const res = await fetch(`/api/marketplace?resource=equipment_detail&slug=${encodeURIComponent(slug || '')}`);
      const data = await res.json();
      setItem(data.equipment || null);
    } catch {
      setItem(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (seededItem) {
      setItem(seededItem);
      setLoading(false);
    }
    if (hydratedSlugRef.current === slug && seeded) {
      hydratedSlugRef.current = null;
      return;
    }
    loadDetail();
  }, [slug]);

  async function handleEnquiry(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to request a quote.');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=equipment_enquiry', {
        method: 'POST',
        headers,
        body: JSON.stringify({ equipment_id: item.id, ...enquiry }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send enquiry');
      toast.success('Rental enquiry sent to vendor!');
      setEnquiry({ start_date: '', end_date: '', quantity: 1, needs_operator: false, needs_delivery: false, project_note: '' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Sign in to post a review.');
      return;
    }
    setPostingReview(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=equipment_review', {
        method: 'POST',
        headers,
        body: JSON.stringify({ equipment_id: item.id, ...reviewForm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add review');
      toast.success('Review added!');
      setReviewForm({ rating: 5, comment: '' });
      loadDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPostingReview(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg p-8">
        <div className="mx-auto max-w-6xl h-72 rounded-2xl bg-surface animate-pulse" />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen bg-bg p-12 text-center text-text-primary">
        <p className="font-bold">Equipment listing not found</p>
        <Link to="/marketplace/equipment" className="mt-3 inline-block text-sm text-brand hover:underline">
          ← Back to Equipment
        </Link>
      </div>
    );
  }

  const photos = Array.isArray(item.photos) ? item.photos : [];
  const specs = item.specs && typeof item.specs === 'object' ? item.specs : {};
  const reviews = Array.isArray(specs.reviews) ? specs.reviews : [];
  const specEntries = Object.entries(specs).filter(
    ([k, v]) =>
      v &&
      !['reviews', 'hourly_rate_minor', 'security_deposit_minor', 'owner_person_id', 'owner_person_name', 'rental_requirements', 'cancellation_policy'].includes(k)
  );

  return (
    <div className="min-h-screen bg-bg text-text-primary px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <Link to="/marketplace/equipment" className="text-xs font-bold text-brand hover:underline">
          ← All Equipment &amp; Studios
        </Link>

        <div className="grid gap-8 lg:grid-cols-12 items-start">
          {/* Left: Gallery + Specs + Reviews */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
              {photos.length > 0 ? (
                <>
                  <img
                    src={photos[activePhoto] || photos[0]}
                    alt={item.title}
                    className="h-80 w-full rounded-xl object-cover border border-border"
                  />
                  {photos.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto">
                      {photos.map((url, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActivePhoto(idx)}
                          className={`h-16 w-20 shrink-0 rounded-lg overflow-hidden border ${
                            activePhoto === idx ? 'border-brand' : 'border-border opacity-70'
                          }`}
                        >
                          <img src={url} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex h-64 items-center justify-center rounded-xl bg-surface-2 text-sm text-text-muted">
                  No photos uploaded yet
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase text-sky-400">
                <span>{item.category.replace('_', ' ')}</span>
                {specs.condition && <span className="rounded bg-surface-2 px-2 py-0.5 text-text-secondary">{specs.condition}</span>}
                {item.is_verified && <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300">Verified</span>}
              </div>

              <h1 className="font-heading text-2xl sm:text-3xl font-black text-text-primary">{item.title}</h1>
              <div className="flex flex-wrap gap-4 text-xs text-text-muted">
                {item.company ? (
                  <Link to={`/companies/${item.company.id}`} className="text-brand font-bold hover:underline">
                    🏢 {item.company.name} ↗
                  </Link>
                ) : (
                  <span>🏢 {item.vendor_name}</span>
                )}
                {item.owner_person && (
                  <Link to={`/people/${item.owner_person.slug}`} className="text-sky-400 font-bold hover:underline">
                    👤 {item.owner_person.name} ↗
                  </Link>
                )}
                <span>📍 {[item.city, item.country].filter(Boolean).join(', ')}</span>
                <span>📦 {item.quantity} unit(s)</span>
              </div>

              <p className="text-sm leading-relaxed text-text-secondary whitespace-pre-wrap">{item.description}</p>

              {specEntries.length > 0 && (
                <div className="border-t border-border pt-4">
                  <h2 className="text-xs font-black uppercase tracking-wider text-brand mb-3">Technical Specifications</h2>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {specEntries.map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
                        <span className="text-text-muted capitalize">{k.replace(/_/g, ' ')}: </span>
                        <span className="font-semibold text-text-primary">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {item.included_accessories?.length > 0 && (
                <div className="border-t border-border pt-4">
                  <h2 className="text-xs font-black uppercase tracking-wider text-brand mb-2">Included Accessories</h2>
                  <div className="flex flex-wrap gap-2">
                    {item.included_accessories.map((acc) => (
                      <span key={acc} className="rounded-lg bg-surface-2 px-2.5 py-1 text-xs text-text-secondary">
                        {acc}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {(specs.rental_requirements || specs.cancellation_policy) && (
                <div className="border-t border-border pt-4 space-y-1 text-xs text-text-muted">
                  {specs.rental_requirements && <p><strong className="text-text-primary">Requirements:</strong> {specs.rental_requirements}</p>}
                  {specs.cancellation_policy && <p><strong className="text-text-primary">Cancellation:</strong> {specs.cancellation_policy}</p>}
                </div>
              )}
            </div>

            {/* Reviews */}
            <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
              <h2 className="font-heading text-lg font-black text-text-primary">Renter Reviews ({reviews.length})</h2>
              {reviews.length === 0 ? (
                <p className="text-xs text-text-muted">No reviews yet. Be the first to review this gear/studio.</p>
              ) : (
                <div className="space-y-3">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="rounded-xl bg-surface-2 p-3.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-text-primary">
                        <span>{rev.reviewer_name}</span>
                        <span className="text-amber-400">{'★'.repeat(rev.rating)}</span>
                      </div>
                      <p className="mt-1 text-text-secondary">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleReviewSubmit} className="border-t border-border pt-4 space-y-2.5">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-text-secondary">Leave a Review:</label>
                  <select
                    value={reviewForm.rating}
                    onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}
                    className="rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-text-primary"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} Stars</option>
                    ))}
                  </select>
                </div>
                <textarea
                  required
                  rows={2}
                  value={reviewForm.comment}
                  onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                  placeholder="Share condition, reliability, and vendor communication..."
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                />
                <button
                  type="submit"
                  disabled={postingReview}
                  className="rounded-xl bg-surface-2 px-4 py-2 text-xs font-bold text-text-primary hover:bg-white/20"
                >
                  {postingReview ? 'Posting...' : 'Post Review'}
                </button>
              </form>
            </div>
          </div>

          {/* Right: Rates & Request Quote */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {specs.hourly_rate_minor ? (
                  <div className="rounded-xl bg-surface-2 p-3">
                    <div className="text-[10px] uppercase text-text-muted">Hourly</div>
                    <div className="text-base font-black text-text-primary">
                      {item.currency} {(Number(specs.hourly_rate_minor) / 100).toLocaleString()}
                    </div>
                  </div>
                ) : null}
                <div className="rounded-xl bg-surface-2 p-3">
                  <div className="text-[10px] uppercase text-text-muted">Daily Rate</div>
                  <div className="text-lg font-black text-brand">
                    {item.currency} {(Number(item.daily_rate_minor || 0) / 100).toLocaleString()}
                  </div>
                </div>
                {item.weekly_rate_minor ? (
                  <div className="rounded-xl bg-surface-2 p-3">
                    <div className="text-[10px] uppercase text-text-muted">Weekly Rate</div>
                    <div className="text-base font-black text-text-primary">
                      {item.currency} {(Number(item.weekly_rate_minor) / 100).toLocaleString()}
                    </div>
                  </div>
                ) : null}
                {specs.security_deposit_minor ? (
                  <div className="rounded-xl bg-surface-2 p-3">
                    <div className="text-[10px] uppercase text-text-muted">Deposit</div>
                    <div className="text-base font-black text-text-primary">
                      {item.currency} {(Number(specs.security_deposit_minor) / 100).toLocaleString()}
                    </div>
                  </div>
                ) : null}
              </div>

              <form onSubmit={handleEnquiry} className="space-y-3 border-t border-border pt-4">
                <h3 className="font-heading text-base font-black text-text-primary">Request Booking / Quote</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-text-secondary mb-1">Start Date</label>
                    <input
                      required
                      type="date"
                      value={enquiry.start_date}
                      onChange={(e) => setEnquiry({ ...enquiry, start_date: e.target.value })}
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-text-secondary mb-1">End Date</label>
                    <input
                      required
                      type="date"
                      value={enquiry.end_date}
                      onChange={(e) => setEnquiry({ ...enquiry, end_date: e.target.value })}
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-text-secondary">
                  {item.operator_available && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enquiry.needs_operator}
                        onChange={(e) => setEnquiry({ ...enquiry, needs_operator: e.target.checked })}
                        className="accent-brand"
                      />
                      Need Operator
                    </label>
                  )}
                  {item.delivery_available && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enquiry.needs_delivery}
                        onChange={(e) => setEnquiry({ ...enquiry, needs_delivery: e.target.checked })}
                        className="accent-brand"
                      />
                      Need Delivery
                    </label>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={enquiry.project_note}
                  onChange={(e) => setEnquiry({ ...enquiry, project_note: e.target.value })}
                  placeholder="Shoot location, pickup time, production name..."
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-brand py-2.5 text-xs font-black text-black"
                >
                  {submitting ? 'Sending...' : 'Send Rental Enquiry'}
                </button>
              </form>

              <div className="rounded-xl border border-border bg-surface-2 p-3 text-[11px] text-text-muted leading-relaxed">
                <strong className="text-text-primary">Disclaimer:</strong> MuviDB only lists production gear &amp; studios.
                MuviDB does not own, inspect, insure, or guarantee equipment, and is not a party to any rental contract or payment.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
