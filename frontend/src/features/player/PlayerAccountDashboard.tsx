import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, authHeaders, formatTime, localDateString } from '../../api';
import type { Booking, User } from '../../api';
import { RatingStars } from '../reviews/RatingStars';

type PlayerAccountDashboardProps = {
  token: string;
  user: User;
};

const today = localDateString(new Date());

export function PlayerAccountDashboard({
  token,
  user,
}: PlayerAccountDashboardProps) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<'bookings' | 'reviews'>('bookings');
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBookings = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const result = await apiRequest<{ bookings: Booking[] }>('/bookings', {
        headers: authHeaders(token),
      });
      setBookings(result.bookings);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not load your bookings.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {

    void loadBookings();
  }, [loadBookings]);

  const cancelBooking = async (bookingId: number) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<{ message: string }>(`/bookings/${bookingId}/cancel`, {
        method: 'PATCH',
        headers: authHeaders(token),
      });
      setNotice(result.message);
      await loadBookings();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not cancel this booking.');
    } finally {
      setBusy(false);
    }
  };

  const openReviewEditor = (booking: Booking) => {
    setSection('bookings');
    setReviewBooking(booking);
    setReviewRating(booking.review_rating ?? 5);
    setReviewComment(booking.review_comment ?? '');
    setError('');
    setNotice('');
  };

  const saveReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reviewBooking) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<{ message: string }>(`/bookings/${reviewBooking.id}/review`, {
        method: 'PUT',
        headers: authHeaders(token),
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setNotice(result.message);
      setReviewBooking(null);
      await loadBookings();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not save your review.');
    } finally {
      setBusy(false);
    }
  };

  const upcomingCount = bookings.filter(
    (booking) => booking.booking_status === 'confirmed' && booking.booking_date >= today,
  ).length;
  const reviewCount = bookings.filter((booking) => booking.review_id).length;
  const reviewedBookings = bookings.filter((booking) => booking.review_id);
  const reviewableBookings = bookings.filter((booking) => booking.can_review && !booking.review_id);

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero player-hero">
        <div>
          <p className="eyebrow">YOUR KHELHUB ACCOUNT</p>
          <h1>Player dashboard</h1>
          <p>Hi {user.name}, keep track of your games and share your ground experiences.</p>
        </div>
        <div className="dashboard-stat"><b>{upcomingCount}</b><span>Upcoming bookings</span></div>
        <div className="dashboard-stat"><b>{reviewCount}</b><span>Reviews shared</span></div>
      </section>

      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {user.role === 'user' && (
        <section className="owner-callout">
          <div>
            <p className="eyebrow">VENUE OWNERS HAVE SEPARATE ACCOUNTS</p>
            <h2>Manage a futsal venue?</h2>
            <p>Player accounts cannot be changed into owner accounts. Sign out and create a separate Venue Owner account; admin approval is required.</p>
          </div>
        </section>
      )}

      <div className="dashboard-tabs" role="tablist" aria-label="Player account sections">
        <button
          className={`dashboard-tab ${section === 'bookings' ? 'is-selected' : ''}`}
          role="tab"
          aria-selected={section === 'bookings'}
          onClick={() => setSection('bookings')}
        >
          My bookings
        </button>
        <button
          className={`dashboard-tab ${section === 'reviews' ? 'is-selected' : ''}`}
          role="tab"
          aria-selected={section === 'reviews'}
          onClick={() => setSection('reviews')}
        >
          My reviews <span>{reviewCount}</span>
        </button>
      </div>

      {section === 'bookings' ? (
        <section className="dashboard-panel" id="player-bookings" aria-labelledby="player-bookings-title">
          <div className="panel-heading">
            <div><p className="eyebrow">YOUR GAME SCHEDULE</p><h2 id="player-bookings-title">My bookings</h2></div>
            <button className="button button-outline button-small" disabled={loading} onClick={() => void loadBookings()}>
              Refresh
            </button>
          </div>
          {loading ? (
            <div className="loading-state"><span className="spinner" /> Loading bookings…</div>
          ) : bookings.length === 0 ? (
            <div className="empty-state compact-empty">
              <h3>No bookings yet</h3>
              <p>Explore grounds and book a time to see your game schedule here.</p>
            </div>
          ) : (
            <div className="booking-list">
              {bookings.map((booking) => (
                <article className="booking-row" key={booking.id}>
                  <div className="booking-date-mark">
                    <b>{booking.booking_date.slice(8, 10)}</b>
                    <small>{booking.booking_date.slice(5, 7)}/{booking.booking_date.slice(0, 4)}</small>
                  </div>
                  <div className="booking-row-main">
                    <h3>{booking.ground_name}</h3>
                    <p>{booking.location} · {formatTime(booking.start_time)}–{formatTime(booking.end_time)}</p>
                    <div className="booking-tags">
                      <span className={`status-tag status-${booking.booking_status}`}>{booking.booking_status}</span>
                      <span className="status-tag status-payment">{booking.payment_status}</span>
                    </div>
                  </div>
                  <div className="booking-row-actions">
                    <b>Rs. {Number(booking.price_at_booking).toLocaleString()}</b>
                    {booking.can_review === true && (
                      <button className="review-link" onClick={() => openReviewEditor(booking)}>
                        {booking.review_id ? 'Edit review' : 'Rate & review'}
                      </button>
                    )}
                    {booking.booking_status !== 'cancelled' && booking.payment_status !== 'paid' && (
                      <button className="cancel-link" disabled={busy} onClick={() => void cancelBooking(booking.id)}>
                        Cancel
                      </button>
                    )}
                  </div>
                  {reviewBooking?.id === booking.id && (
                    <form className="review-editor" onSubmit={(event) => void saveReview(event)}>
                      <div className="review-editor-heading">
                        <div><b>{booking.review_id ? 'Update your review' : 'How was your game?'}</b><small>{booking.ground_name}</small></div>
                        <button type="button" className="text-button" onClick={() => setReviewBooking(null)}>Close</button>
                      </div>
                      <label className="review-rating-label">Your rating</label>
                      <RatingStars rating={reviewRating} interactive onChange={setReviewRating} />
                      <label className="review-comment-label">
                        Review <span className="optional-label">Optional · up to 1000 characters</span>
                        <textarea
                          maxLength={1000}
                          rows={3}
                          placeholder="Share a helpful note about the ground, facilities, or overall experience."
                          value={reviewComment}
                          onChange={(event) => setReviewComment(event.target.value)}
                        />
                      </label>
                      <div className="review-editor-footer">
                        <small>{reviewComment.length}/1000</small>
                        <button className="button button-primary button-small" disabled={busy}>
                          {busy ? 'Saving…' : 'Submit review'}
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="dashboard-panel" id="player-reviews" aria-labelledby="player-reviews-title">
          <div className="panel-heading">
            <div><p className="eyebrow">YOUR FEEDBACK</p><h2 id="player-reviews-title">My reviews</h2></div>
            <button className="button button-outline button-small" disabled={loading} onClick={() => void loadBookings()}>
              Refresh
            </button>
          </div>
          {loading ? (
            <div className="loading-state"><span className="spinner" /> Loading reviews…</div>
          ) : (
            <>
              {reviewedBookings.length === 0 ? (
                <div className="empty-state compact-empty">
                  <h3>No reviews yet</h3>
                  <p>After a confirmed booking ends, you can rate the ground and share feedback here.</p>
                </div>
              ) : (
                <div className="review-record-list">
                  {reviewedBookings.map((booking) => (
                    <article className="review-record-card" key={booking.id}>
                      <div className="review-record-heading">
                        <div>
                          <h3>{booking.ground_name}</h3>
                          <p>{booking.booking_date} · {booking.location}</p>
                        </div>
                        <RatingStars rating={booking.review_rating ?? 0} />
                      </div>
                      <p className="review-record-comment">
                        {booking.review_comment || 'You left a rating without a written comment.'}
                      </p>
                      <button className="text-button" onClick={() => openReviewEditor(booking)}>Edit review</button>
                    </article>
                  ))}
                </div>
              )}
              {reviewableBookings.length > 0 && (
                <section className="review-invite" aria-labelledby="review-invite-title">
                  <div>
                    <p className="eyebrow">YOUR COMPLETED GAMES</p>
                    <h3 id="review-invite-title">Ready to review</h3>
                  </div>
                  {reviewableBookings.map((booking) => (
                    <div className="review-invite-row" key={booking.id}>
                      <span><b>{booking.ground_name}</b><small>{booking.booking_date}</small></span>
                      <button className="button button-primary button-small" onClick={() => openReviewEditor(booking)}>
                        Rate this ground
                      </button>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}
