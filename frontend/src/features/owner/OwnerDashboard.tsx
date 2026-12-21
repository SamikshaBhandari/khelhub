import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, assetUrl, authHeaders, formatTime } from '../../api';
import type { Ground, OwnerBooking } from '../../api';
import { fallbackGroundImage } from '../../shared/groundArtwork';

type OwnerDashboardProps = {
  token: string;
};

type GroundForm = {
  name: string;
  location: string;
  mapUrl: string;
  pricePerHour: string;
  openingTime: string;
  closingTime: string;
  facilities: string;
  rules: string;
  description: string;
  images: string;
  isAvailable: boolean;
};

const emptyForm: GroundForm = {
  name: '',
  location: '',
  mapUrl: '',
  pricePerHour: '',
  openingTime: '08:00',
  closingTime: '22:00',
  facilities: '',
  rules: '',
  description: '',
  images: '',
  isAvailable: true,
};

function splitLines(value: string) {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function toForm(ground: Ground): GroundForm {
  return {
    name: ground.name,
    location: ground.location,
    mapUrl: ground.map_url ?? '',
    pricePerHour: String(ground.price_per_hour),
    openingTime: formatTime(ground.opening_time),
    closingTime: formatTime(ground.closing_time),
    facilities: (ground.facilities ?? []).join('\n'),
    rules: ground.rules ?? '',
    description: ground.description ?? '',
    images: (ground.images ?? []).join('\n'),
    isAvailable: ground.is_available,
  };
}

export function OwnerDashboard({ token }: OwnerDashboardProps) {
  const [grounds, setGrounds] = useState<Ground[] | null>(null);
  const [bookings, setBookings] = useState<OwnerBooking[] | null>(null);
  const [form, setForm] = useState<GroundForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyGroundId, setBusyGroundId] = useState<number | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<number | null>(null);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loading = grounds === null || bookings === null;
  const visibleGrounds = grounds ?? [];
  const visibleBookings = bookings ?? [];

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const [groundResult, bookingResult] = await Promise.all([
        apiRequest<{ grounds: Ground[] }>('/owner/grounds', { headers: authHeaders(token) }),
        apiRequest<{ bookings: OwnerBooking[] }>('/owner/bookings', { headers: authHeaders(token) }),
      ]);
      setGrounds(groundResult.grounds);
      setBookings(bookingResult.bookings);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not load your owner dashboard.');
      setGrounds((current) => current ?? []);
      setBookings((current) => current ?? []);
    }
  }, [token]);

  useEffect(() => {

    void loadDashboard();
  }, [loadDashboard]);

  const updateForm = <K extends keyof GroundForm>(key: K, value: GroundForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const uploadImages = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    if (files.length > 5) {
      setError('Choose no more than 5 images at a time.');
      return;
    }

    setUploadingImages(true);
    setError('');
    setNotice('');
    const body = new FormData();
    files.forEach((file) => body.append('images', file));
    try {
      const result = await apiRequest<{ images: string[] }>('/owner/grounds/images', {
        method: 'POST',
        headers: authHeaders(token),
        body,
      });
      setForm((current) => ({
        ...current,
        images: [...splitLines(current.images), ...result.images].join('\n'),
      }));
      setNotice(`${result.images.length} image${result.images.length === 1 ? '' : 's'} uploaded. Save the ground to apply them.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not upload these images.');
    } finally {
      setUploadingImages(false);
    }
  };

  const saveGround = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const body = {
      name: form.name,
      location: form.location,
      mapUrl: form.mapUrl || null,
      pricePerHour: Number(form.pricePerHour),
      openingTime: form.openingTime,
      closingTime: form.closingTime,
      facilities: splitLines(form.facilities),
      rules: form.rules || null,
      description: form.description || null,
      images: splitLines(form.images),
      isAvailable: form.isAvailable,
    };
    try {
      if (editingId === null) {
        await apiRequest('/owner/grounds', {
          method: 'POST',
          headers: authHeaders(token),
          body: JSON.stringify(body),
        });
        setNotice('Your ground has been added.');
      } else {
        await apiRequest(`/owner/grounds/${editingId}`, {
          method: 'PATCH',
          headers: authHeaders(token),
          body: JSON.stringify(body),
        });
        setNotice('Your ground details have been updated.');
      }
      resetForm();
      await loadDashboard();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not save this ground.');
    } finally {
      setBusy(false);
    }
  };

  const editGround = (ground: Ground) => {
    setForm(toForm(ground));
    setEditingId(ground.id);
    document.getElementById('ground-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const toggleGroundVisibility = async (ground: Ground) => {
    setBusyGroundId(ground.id);
    setError('');
    setNotice('');
    try {
      await apiRequest<{ message: string }>(`/owner/grounds/${ground.id}`, {
        method: 'PATCH',
        headers: authHeaders(token),
        body: JSON.stringify({ isAvailable: !ground.is_available }),
      });
      setNotice(ground.is_available
        ? 'Ground hidden from public search. Existing booking history is preserved.'
        : 'Ground is listed in public search again.');
      await loadDashboard();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not update this ground.');
    } finally {
      setBusyGroundId(null);
    }
  };

  const updateBooking = async (bookingId: number, action: 'confirm' | 'cancel' | 'paid') => {
    setBusyBookingId(bookingId);
    setError('');
    setNotice('');
    try {
      const endpoint = action === 'confirm'
        ? `/owner/bookings/${bookingId}/confirm`
        : action === 'cancel'
          ? `/owner/bookings/${bookingId}/cancel`
          : `/owner/bookings/${bookingId}/payment`;
      const result = await apiRequest<{ message: string }>(endpoint, {
        method: 'PATCH',
        headers: authHeaders(token),
      });
      setNotice(result.message);
      await loadDashboard();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not update this booking.');
    } finally {
      setBusyBookingId(null);
    }
  };

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero owner-hero">
        <div>
          <p className="eyebrow">VENUE MANAGEMENT</p>
          <h1>Venue Owner Dashboard</h1>
          <p>Efficiently manage your futsal venues, availability, and incoming booking requests.</p>
        </div>
        <div className="dashboard-stat"><b>{visibleGrounds.length}</b><span>Active Venues</span></div>
        <div className="dashboard-stat"><b>{visibleBookings.filter((booking) => booking.booking_status !== 'cancelled').length}</b><span>Pending Requests</span></div>
      </section>

      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <div className="loading-state"><span className="spinner" /> Loading your dashboard…</div>
      ) : (
        <>
          <section className="dashboard-panel" aria-labelledby="grounds-title">
            <div className="panel-heading">
              <div><p className="eyebrow">YOUR VENUES</p><h2 id="grounds-title">Registered Venues</h2></div>
              <span className="panel-count">{visibleGrounds.length} venues listed</span>
            </div>
            {visibleGrounds.length ? (
              <div className="owner-ground-grid">
                {visibleGrounds.map((ground) => (
                  <article className="owner-ground-card" key={ground.id}>
                    <div className={`owner-ground-art photo-${ground.id % 4}`}>
                      <img
                        src={ground.images?.[0] ? assetUrl(ground.images[0]) : fallbackGroundImage(ground.id)}
                        alt=""
                        loading="lazy"
                        onError={(event) => {
                          const fallbackImage = fallbackGroundImage(ground.id);
                          if (event.currentTarget.getAttribute('src') !== fallbackImage) {
                            event.currentTarget.src = fallbackImage;
                          }
                        }}
                      />
                      <span className="sport-badge">{ground.sport_type || 'Futsal'}</span>
                      <span className={`availability-pill ${ground.is_available ? 'is-open' : 'is-closed'}`}>
                        {ground.is_available ? 'Listed' : 'Hidden'}
                      </span>
                    </div>
                    <div className="owner-ground-body">
                      <h3>{ground.name}</h3>
                      <p>{ground.location}</p>
                      <div className="owner-ground-meta">
                        <span>Rs. {Number(ground.price_per_hour).toLocaleString()} / hour</span>
                        <span>{formatTime(ground.opening_time)}–{formatTime(ground.closing_time)}</span>
                      </div>
                      <div className="owner-ground-actions">
                        <button className="button button-outline button-small" onClick={() => editGround(ground)}>Edit ground</button>
                        <button
                          className="text-button"
                          disabled={busyGroundId === ground.id}
                          aria-label={`${ground.is_available ? 'Archive' : 'Restore'} ${ground.name} listing`}
                          onClick={() => void toggleGroundVisibility(ground)}
                        >
                          {busyGroundId === ground.id ? 'Updating…' : ground.is_available ? 'Archive listing' : 'Restore listing'}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state compact-empty"><h3>No venues registered</h3><p>Get started by listing your first futsal venue using the form below.</p></div>
            )}
          </section>

          <section className="dashboard-panel owner-ground-form-panel" id="ground-form" aria-labelledby="ground-form-title">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">{editingId === null ? 'ADD A VENUE' : `EDITING VENUE #${editingId}`}</p>
                <h2 id="ground-form-title">{editingId === null ? 'Register New Venue' : 'Update Venue Details'}</h2>
              </div>
              {editingId !== null && <button className="text-button" onClick={resetForm}>Cancel editing</button>}
            </div>
            <form className="ground-form owner-ground-form" onSubmit={(event) => void saveGround(event)}>
              <label>Venue Name<input required value={form.name} onChange={(event) => updateForm('name', event.target.value)} /></label>
              <label>Location<input required value={form.location} onChange={(event) => updateForm('location', event.target.value)} /></label>
              <label>Price per hour (Rs.)<input type="number" min="0" step="0.01" required value={form.pricePerHour} onChange={(event) => updateForm('pricePerHour', event.target.value)} /></label>
              <label>Opening Time<input type="time" step="3600" required value={form.openingTime} onChange={(event) => updateForm('openingTime', event.target.value)} /></label>
              <label>Closing Time<input type="time" step="3600" required value={form.closingTime} onChange={(event) => updateForm('closingTime', event.target.value)} /></label>
              <label>Map URL <span className="optional-label">Optional</span><input type="url" value={form.mapUrl} onChange={(event) => updateForm('mapUrl', event.target.value)} /></label>
              <label>Facilities <span className="optional-label">One per line</span><textarea rows={2} value={form.facilities} onChange={(event) => updateForm('facilities', event.target.value)} /></label>
              <label>Venue Rules <span className="optional-label">Optional</span><textarea rows={2} value={form.rules} onChange={(event) => updateForm('rules', event.target.value)} /></label>
              <label>Description <span className="optional-label">Optional</span><textarea rows={2} value={form.description} onChange={(event) => updateForm('description', event.target.value)} /></label>
              <label className="wide-field">
                Venue Photos <span className="optional-label">Upload up to 5 JPEG, PNG, or WebP images (5 MB each)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={uploadingImages}
                  onChange={(event) => void uploadImages(event)}
                />
                {uploadingImages && <span className="field-hint">Uploading images…</span>}
                <span className="field-hint">You can also paste existing image URLs below, one per line.</span>
                <textarea rows={2} aria-label="Venue image URLs" value={form.images} onChange={(event) => updateForm('images', event.target.value)} />
              </label>
              <label className="checkbox-field">
                <input type="checkbox" checked={form.isAvailable} onChange={(event) => updateForm('isAvailable', event.target.checked)} />
                List this venue in public search
              </label>
              <div className="wide-field form-actions">
                <button className="button button-primary" disabled={busy || uploadingImages}>{busy ? 'Saving…' : editingId === null ? 'Register Venue' : 'Save Changes'}</button>
              </div>
            </form>
          </section>

          <section className="dashboard-panel" aria-labelledby="owner-bookings-title">
            <div className="panel-heading">
              <div><p className="eyebrow">RESERVATIONS AT YOUR VENUES</p><h2 id="owner-bookings-title">Bookings</h2></div>
              <span className="panel-count">{visibleBookings.length} total</span>
            </div>
            {visibleBookings.length === 0 ? (
              <div className="empty-state compact-empty"><h3>No bookings yet</h3><p>Bookings for your grounds will appear here.</p></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Ground / player</th><th>Date and time</th><th>Booking</th><th>Payment</th><th>Actions</th></tr></thead>
                  <tbody>
                    {visibleBookings.map((booking) => (
                      <tr key={booking.id}>
                        <td><b>{booking.ground_name}</b><small>{booking.player_name}{booking.player_phone ? ` · ${booking.player_phone}` : ''}</small></td>
                        <td>{booking.booking_date}<small>{formatTime(booking.start_time)}–{formatTime(booking.end_time)}</small></td>
                        <td><span className={`status-tag status-${booking.booking_status}`}>{booking.booking_status}</span></td>
                        <td><span className="status-tag status-payment">{booking.payment_method} · {booking.payment_status}</span><small>Rs. {Number(booking.price_at_booking).toLocaleString()}</small></td>
                        <td>
                          <div className="table-actions">
                            {booking.can_confirm && (
                              <button
                                className="text-button"
                                disabled={busyBookingId === booking.id}
                                onClick={() => void updateBooking(booking.id, 'confirm')}
                              >
                                {busyBookingId === booking.id ? 'Updating…' : 'Confirm booking'}
                              </button>
                            )}
                            {booking.booking_status === 'confirmed' && booking.payment_method === 'on_site' && booking.payment_status !== 'paid' && (
                              <button
                                className="button button-small button-outline"
                                disabled={busyBookingId === booking.id}
                                onClick={() => void updateBooking(booking.id, 'paid')}
                              >
                                {busyBookingId === booking.id ? 'Updating...' : 'Mark as paid'}
                              </button>
                            )}
                            {booking.booking_status !== 'cancelled' && booking.payment_status !== 'paid' && (
                              <button
                                className="text-button text-button-danger"
                                disabled={busyBookingId === booking.id}
                                onClick={() => void updateBooking(booking.id, 'cancel')}
                              >
                                {busyBookingId === booking.id ? 'Updating...' : (booking.booking_status === 'pending' ? 'Reject request' : 'Cancel')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
