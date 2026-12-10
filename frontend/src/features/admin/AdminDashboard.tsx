import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  apiRequest,
  authHeaders,
  formatTime,
} from '../../api';
import type {
  AdminBooking,
  AdminGround,
  AdminReview,
  AdminUser,
  OwnerRequest,
} from '../../api';
import { RatingStars } from '../reviews/RatingStars';

type AdminDashboardProps = {
  token: string;
};

type AdminTab = 'requests' | 'users' | 'grounds' | 'bookings' | 'reviews';

const tabs: Array<{ id: AdminTab; label: string }> = [
  { id: 'requests', label: 'Owner requests' },
  { id: 'users', label: 'Users' },
  { id: 'grounds', label: 'Grounds' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'reviews', label: 'Reviews' },
];

export function AdminDashboard({ token }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('requests');
  const [requests, setRequests] = useState<OwnerRequest[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [grounds, setGrounds] = useState<AdminGround[]>([]);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [userForm, setUserForm] = useState({ name: '', phone: '', address: '' });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      if (tab === 'requests') {
        const result = await apiRequest<{ requests: OwnerRequest[] }>('/admin/owner-requests', {
          headers: authHeaders(token),
        });
        setRequests(result.requests);
      } else if (tab === 'users') {
        const result = await apiRequest<{ users: AdminUser[] }>('/admin/users', {
          headers: authHeaders(token),
        });
        setUsers(result.users);
      } else if (tab === 'grounds') {
        const result = await apiRequest<{ grounds: AdminGround[] }>('/admin/grounds', {
          headers: authHeaders(token),
        });
        setGrounds(result.grounds);
      } else if (tab === 'bookings') {
        const result = await apiRequest<{ bookings: AdminBooking[] }>('/admin/bookings', {
          headers: authHeaders(token),
        });
        setBookings(result.bookings);
      } else {
        const result = await apiRequest<{ reviews: AdminReview[] }>('/admin/reviews', {
          headers: authHeaders(token),
        });
        setReviews(result.reviews);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not load this section.');
    } finally {
      setLoading(false);
    }
  }, [tab, token]);

  useEffect(() => {
    // Load the selected management section.
    // oxlint-disable-next-line react/set-state-in-effect
    void loadData();
  }, [loadData]);

  const updateRecord = async (id: number, path: string, body?: object) => {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<{ message: string }>(path, {
        method: 'PATCH',
        headers: authHeaders(token),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setNotice(result.message);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not update this record.');
    } finally {
      setBusyId(null);
    }
  };

  const reviewRequest = (id: number, decision: 'approve' | 'reject') =>
    updateRecord(id, `/admin/owner-requests/${id}`, { decision });

  const updateGroundVisibility = (ground: AdminGround) =>
    updateRecord(ground.id, `/admin/grounds/${ground.id}/availability`, {
      isAvailable: !ground.is_available,
    });

  const cancelBooking = (booking: AdminBooking) =>
    updateRecord(booking.id, `/admin/bookings/${booking.id}/cancel`);

  const updateReviewVisibility = (review: AdminReview) =>
    updateRecord(review.id, `/admin/reviews/${review.id}/visibility`, {
      isHidden: !review.is_hidden,
    });

  const editUser = (user: AdminUser) => {
    setEditingUser(user);
    setUserForm({
      name: user.name,
      phone: user.phone ?? '',
      address: user.address ?? '',
    });
    setError('');
    setNotice('');
  };

  const saveUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingUser) return;
    setBusyId(editingUser.id);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<{ message: string }>(`/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: authHeaders(token),
        body: JSON.stringify({
          name: userForm.name,
          phone: userForm.phone || null,
          address: userForm.address || null,
        }),
      });
      setNotice(result.message);
      setEditingUser(null);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not update this user.');
    } finally {
      setBusyId(null);
    }
  };

  const removeUser = async (user: AdminUser) => {
    if (user.role === 'admin' || !window.confirm(
      `Delete ${user.name}'s account? Accounts with ground or booking history cannot be deleted.`,
    )) return;

    setBusyId(user.id);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<{ message: string }>(`/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: authHeaders(token),
      });
      setNotice(result.message);
      if (editingUser?.id === user.id) setEditingUser(null);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not delete this account.');
    } finally {
      setBusyId(null);
    }
  };

  const visibleRequests = requests;

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero admin-hero">
        <div>
          <p className="eyebrow">PLATFORM MANAGEMENT</p>
          <h1>Admin dashboard</h1>
          <p>Review applications and safely manage KhelHub records.</p>
        </div>
        <div className="dashboard-stat"><b>{visibleRequests.length}</b><span>Pending requests</span></div>
      </section>

      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="dashboard-panel" aria-label="Admin management">
        <div className="admin-tabs" role="tablist" aria-label="Management sections">
          {tabs.map((item) => (
            <button
              key={item.id}
              id={`admin-tab-${item.id}`}
              className={`admin-tab ${tab === item.id ? 'is-selected' : ''}`}
              role="tab"
              aria-selected={tab === item.id}
              aria-controls={`admin-panel-${item.id}`}
              onClick={() => {
                setNotice('');
                setTab(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
          <button className="button button-outline button-small admin-refresh" disabled={loading} onClick={() => void loadData()}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="loading-state"><span className="spinner" /> Loading {tab}…</div>
        ) : tab === 'requests' ? (
          <section id="admin-panel-requests" role="tabpanel" aria-labelledby="admin-tab-requests">
            <div className="panel-heading">
              <div><p className="eyebrow">REVIEW QUEUE</p><h2 id="requests-title">Owner applications</h2></div>
              <span className="panel-count">{visibleRequests.length} pending</span>
            </div>
            {error ? null : visibleRequests.length === 0 ? (
              <div className="empty-state compact-empty"><h3>No pending applications</h3><p>New owner requests will appear here.</p></div>
            ) : (
              <div className="request-grid">
                {visibleRequests.map((request) => (
                  <article className="request-card" key={request.id}>
                    <div className="request-avatar" aria-hidden="true">{request.name.slice(0, 1).toUpperCase()}</div>
                    <div className="request-info">
                      <h3>{request.name}</h3>
                      <p>{request.email}</p>
                      {request.phone && <p>{request.phone}</p>}
                      {request.address && <p>{request.address}</p>}
                      <small>Requested {new Date(request.created_at).toLocaleDateString()}</small>
                    </div>
                    <div className="request-actions">
                      <button className="button button-primary button-small" disabled={busyId === request.id} onClick={() => void reviewRequest(request.id, 'approve')}>Approve</button>
                      <button className="button button-outline button-small reject-button" disabled={busyId === request.id} onClick={() => void reviewRequest(request.id, 'reject')}>Reject</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : tab === 'users' ? (
          <section id="admin-panel-users" role="tabpanel" aria-labelledby="admin-tab-users">
            <div className="panel-heading">
              <div><p className="eyebrow">ACCOUNT MANAGEMENT</p><h2 id="users-title">Users</h2></div>
              <span className="panel-count">{users.length} total</span>
            </div>
            {error ? null : users.length === 0 ? (
              <div className="empty-state compact-empty"><h3>No users found</h3></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>User</th><th>Role</th><th>Verified</th><th>Joined</th><th>Actions</th></tr></thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.id}>
                        <td><b>{user.name}</b><small>{user.email}</small></td>
                        <td><span className="status-tag">
                          {user.role === 'admin'
                            ? 'Administrator'
                            : user.role === 'owner'
                              ? 'Venue owner'
                              : user.role === 'owner_pending'
                                ? 'Owner pending'
                                : 'Player'}
                        </span></td>
                        <td>{user.is_verified ? 'Yes' : 'No'}</td>
                        <td>{new Date(user.created_at).toLocaleDateString()}</td>
                        <td>
                          <div className="table-actions">
                            <button className="text-button" disabled={busyId === user.id || user.role === 'admin'} onClick={() => editUser(user)}>
                              Edit
                            </button>
                            <button className="cancel-link" disabled={busyId === user.id || user.role === 'admin'} onClick={() => void removeUser(user)}>
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {editingUser && (
              <form className="ground-form admin-user-editor" onSubmit={(event) => void saveUser(event)}>
                <div className="panel-heading wide-field">
                  <div><p className="eyebrow">EDIT ACCOUNT</p><h3>{editingUser.email}</h3></div>
                  <button type="button" className="text-button" onClick={() => setEditingUser(null)}>Cancel</button>
                </div>
                <label>Name<input required value={userForm.name} onChange={(event) => setUserForm((current) => ({ ...current, name: event.target.value }))} /></label>
                <label>Phone<input value={userForm.phone} onChange={(event) => setUserForm((current) => ({ ...current, phone: event.target.value }))} /></label>
                <label className="wide-field">Address<textarea rows={2} value={userForm.address} onChange={(event) => setUserForm((current) => ({ ...current, address: event.target.value }))} /></label>
                <div className="wide-field form-actions">
                  <button className="button button-primary" disabled={busyId === editingUser.id}>
                    {busyId === editingUser.id ? 'Saving…' : 'Save user'}
                  </button>
                </div>
              </form>
            )}
          </section>
        ) : tab === 'grounds' ? (
          <section id="admin-panel-grounds" role="tabpanel" aria-labelledby="admin-tab-grounds">
            <div className="panel-heading">
              <div><p className="eyebrow">VENUE MODERATION</p><h2 id="grounds-title">Grounds</h2></div>
              <span className="panel-count">{grounds.length} total</span>
            </div>
            {error ? null : grounds.length === 0 ? (
              <div className="empty-state compact-empty"><h3>No grounds found</h3></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Ground</th><th>Owner</th><th>Location</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {grounds.map((ground) => (
                      <tr key={ground.id}>
                        <td><b>{ground.name}</b><small>Rs. {Number(ground.price_per_hour).toLocaleString()} / hour</small></td>
                        <td><b>{ground.owner_name}</b><small>{ground.owner_email}</small></td>
                        <td>{ground.location}</td>
                        <td><span className={`availability-pill ${ground.is_available ? 'is-open' : 'is-closed'}`}>{ground.is_available ? 'Listed' : 'Hidden'}</span></td>
                        <td>
                          <button className="text-button" disabled={busyId === ground.id} onClick={() => void updateGroundVisibility(ground)}>
                            {ground.is_available ? 'Hide ground' : 'Publish ground'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : tab === 'reviews' ? (
          <section id="admin-panel-reviews" role="tabpanel" aria-labelledby="admin-tab-reviews">
            <div className="panel-heading">
              <div><p className="eyebrow">PLAYER FEEDBACK</p><h2 id="reviews-title">Reviews</h2></div>
              <span className="panel-count">{reviews.length} total</span>
            </div>
            {error ? null : reviews.length === 0 ? (
              <div className="empty-state compact-empty"><h3>No reviews yet</h3></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Ground / player</th><th>Rating</th><th>Review</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {reviews.map((review) => (
                      <tr key={review.id}>
                        <td><b>{review.ground_name}</b><small>{review.player_name} · {review.booking_date}</small></td>
                        <td><RatingStars rating={review.rating} /></td>
                        <td>{review.comment || 'Rating only'}</td>
                        <td><span className={`availability-pill ${review.is_hidden ? 'is-closed' : 'is-open'}`}>{review.is_hidden ? 'Hidden' : 'Public'}</span></td>
                        <td>
                          <button
                            className="text-button"
                            disabled={busyId === review.id}
                            onClick={() => void updateReviewVisibility(review)}
                          >
                            {review.is_hidden ? 'Show review' : 'Hide review'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <section id="admin-panel-bookings" role="tabpanel" aria-labelledby="admin-tab-bookings">
            <div className="panel-heading">
              <div><p className="eyebrow">RESERVATION MANAGEMENT</p><h2 id="bookings-title">Bookings</h2></div>
              <span className="panel-count">{bookings.length} total</span>
            </div>
            {error ? null : bookings.length === 0 ? (
              <div className="empty-state compact-empty"><h3>No bookings found</h3></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Ground / owner</th><th>Player</th><th>Date and time</th><th>Status</th><th>Payment</th><th>Action</th></tr></thead>
                  <tbody>
                    {bookings.map((booking) => (
                      <tr key={booking.id}>
                        <td><b>{booking.ground_name}</b><small>Owner: {booking.owner_name}</small></td>
                        <td><b>{booking.player_name}</b><small>{booking.player_email}</small></td>
                        <td>{booking.booking_date}<small>{formatTime(booking.start_time)}–{formatTime(booking.end_time)}</small></td>
                        <td><span className={`status-tag status-${booking.booking_status}`}>{booking.booking_status}</span></td>
                        <td><span className="status-tag status-payment">{booking.payment_method} · {booking.payment_status}</span></td>
                        <td>
                          {booking.can_cancel ? (
                            <button className="cancel-link" disabled={busyId === booking.id} onClick={() => void cancelBooking(booking)}>Cancel booking</button>
                          ) : <span className="optional-label">No action</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </section>
    </main>
  );
}
