import { useCallback, useEffect, useState } from 'react';
import {
  FiArrowDown,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiMapPin,
  FiSearch,
} from 'react-icons/fi';
import { GiSoccerBall } from 'react-icons/gi';
import { FaStar } from 'react-icons/fa';
import {
  apiRequest,
  assetUrl,
  authHeaders,
  formatTime,
  localDateString,
} from '../../api';
import type { Booking, Ground, GroundReview, Slot } from '../../api';
import { fallbackGroundImage } from '../../shared/groundArtwork';
import { RatingStars } from '../reviews/RatingStars';

type PlayerDashboardProps = {
  token: string;
  onRequireLogin: () => void;
  readOnly?: boolean;
};

const today = localDateString(new Date());

export function PlayerDashboard({
  token,
  onRequireLogin,
  readOnly = false,
}: PlayerDashboardProps) {
  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [groundLoading, setGroundLoading] = useState(true);
  const [groundError, setGroundError] = useState('');
  const [search, setSearch] = useState('');
  const [showAllGrounds, setShowAllGrounds] = useState(false);
  const [selectedGround, setSelectedGround] = useState<Ground | null>(null);
  const [bookingDate, setBookingDate] = useState(today);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedTime, setSelectedTime] = useState('');
  const [groundReviews, setGroundReviews] = useState<GroundReview[]>([]);
  const [groundReviewsLoading, setGroundReviewsLoading] = useState(false);
  const [groundReviewsError, setGroundReviewsError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const loadGrounds = useCallback(async (query: string, signal?: AbortSignal) => {
    setGroundLoading(true);
    setGroundError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('search', query.trim());
      const result = await apiRequest<{ grounds: Ground[] }>(
        `/grounds?${params.toString()}`,
        { signal },
      );
      setGrounds(result.grounds);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setGroundError(error instanceof Error ? error.message : 'We could not load the grounds.');
    } finally {
      if (!signal?.aborted) setGroundLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadGrounds(search, controller.signal);
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadGrounds, search]);

  const loadAvailability = useCallback(async (groundId: number, date: string) => {
    setSlotsLoading(true);
    setSlots([]);
    setSelectedTime('');
    setActionError('');
    try {
      const result = await apiRequest<{ slots: Slot[] }>(
        `/bookings/availability?groundId=${groundId}&date=${date}`,
      );
      setSlots(result.slots);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'We could not load availability.');
    } finally {
      setSlotsLoading(false);
    }
  }, []);

  const loadGroundReviews = useCallback(async (groundId: number) => {
    setGroundReviewsLoading(true);
    setGroundReviewsError('');
    try {
      const result = await apiRequest<{ reviews: GroundReview[] }>(`/grounds/${groundId}/reviews`);
      setGroundReviews(result.reviews);
    } catch (error) {
      setGroundReviewsError(error instanceof Error ? error.message : 'We could not load reviews.');
    } finally {
      setGroundReviewsLoading(false);
    }
  }, []);

  const openGround = (ground: Ground) => {
    setSelectedGround(ground);
    setBookingDate(today);
    setGroundReviews([]);
    setNotice('');
    void loadAvailability(ground.id, today);
    void loadGroundReviews(ground.id);
  };

  const handleBooking = async () => {
    if (!selectedGround || !selectedTime) return;
    if (!token) {
      onRequireLogin();
      return;
    }
    setActionError('');
    setNotice('');
    try {
      const result = await apiRequest<{ message: string; booking: Booking }>('/bookings', {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({
          groundId: selectedGround.id,
          bookingDate,
          startTime: selectedTime,
          paymentMethod: 'on_site',
        }),
      });
      setNotice(`${result.message} Booking reference: ${result.booking.id}`);
      await loadAvailability(selectedGround.id, bookingDate);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'We could not create your booking.');
    }
  };

  const closeDetails = () => {
    setSelectedGround(null);
    setSlots([]);
    setSelectedTime('');
    setActionError('');
  };

  const selectedGroundReviewCount = selectedGround?.review_count ?? 0;
  const displayedGrounds = showAllGrounds ? grounds : grounds.slice(0, 5);

  return (
    <>
      {!selectedGround && <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow"><span className="live-dot" /> FIND A COURT. BOOK A GAME.</p>
            <h1>Your game.<br /><span>Your ground.</span></h1>
            <p className="hero-description">
              Discover sports grounds nearby, check their status, and book an available time.
            </p>
            <a className="button button-primary hero-cta" href="#grounds">Explore grounds <FiArrowDown aria-hidden="true" /></a>
          </div>
          <div className="hero-art" aria-label="Sports court illustration">
            <div className="stadium-glow" />
            <div className="stadium">
              <div className="stadium-line halfway" />
              <div className="stadium-circle" />
              <div className="stadium-box left-box" />
              <div className="stadium-box right-box" />
              <span className="stadium-ball"><GiSoccerBall aria-hidden="true" /></span>
            </div>
            <span className="art-tag tag-top">BOOK YOUR SLOT</span>
            <span className="art-tag tag-bottom">PLAY MORE <b><FaStar aria-hidden="true" /></b></span>
          </div>
          <div className="hero-index"><span>01</span> / FIND YOUR GAME</div>
        </section>

        {notice && <div className="notice page-notice" role="status">{notice}</div>}
        {actionError && <div className="alert alert-error page-notice" role="alert">{actionError}</div>}

        <section className="search-section" id="grounds">
          <div className="section-heading">
            <div>
              <p className="eyebrow">YOUR NEXT MATCH STARTS HERE</p>
              <h2>Sports grounds</h2>
            </div>
            <label className="search-box">
              <FiSearch className="search-icon" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setShowAllGrounds(false);
                }}
                placeholder="Search by ground, sport, or location"
                aria-label="Search by ground, sport, or location"
              />
              <kbd>SEARCH</kbd>
            </label>
          </div>

          {groundError && <div className="alert alert-error" role="alert">{groundError}</div>}
          {groundLoading ? (
            <div className="loading-state"><span className="spinner" /> Loading grounds…</div>
          ) : grounds.length === 0 ? (
            <div className="empty-state">
              <FiSearch className="empty-icon" aria-hidden="true" />
              <h3>No grounds found</h3>
              <p>Try searching for a different name or location.</p>
            </div>
          ) : (
            <div className="ground-grid">
              {displayedGrounds.map((ground, index) => {
                const fallbackImage = fallbackGroundImage(ground.id);
                const reviewCount = ground.review_count ?? 0;
                return (
                  <article className="ground-card" key={ground.id}>
                    <button
                      className={`ground-photo photo-${index % 4}`}
                      onClick={() => openGround(ground)}
                      aria-label={`View ${ground.name} details`}
                    >
                      <img
                        src={ground.images?.[0] ? assetUrl(ground.images[0]) : fallbackImage}
                        alt=""
                        loading="lazy"
                        onError={(event) => {
                          if (event.currentTarget.getAttribute('src') !== fallbackImage) {
                            event.currentTarget.src = fallbackImage;
                          }
                        }}
                      />
                      <span className="sport-badge">{ground.sport_type || 'Futsal'}</span>
                      <span className={`availability-pill ${ground.is_available ? 'is-open' : 'is-closed'}`}>
                        {ground.is_available ? 'Listed' : 'Not listed'}
                      </span>
                      <span className="photo-open">View details <b><FiArrowUpRight aria-hidden="true" /></b></span>
                    </button>
                    <div className="ground-info">
                      <div className="ground-title-row">
                        <div>
                          <h3>{ground.name}</h3>
                          <p className="ground-location"><FiMapPin aria-hidden="true" /> {ground.location}</p>
                          {reviewCount > 0 ? (
                            <div className="ground-rating">
                              <RatingStars rating={Math.round(Number(ground.average_rating ?? 0))} />
                              <b>{Number(ground.average_rating).toFixed(1)}</b>
                              <span>({reviewCount})</span>
                            </div>
                          ) : (
                            <p className="no-rating">No reviews yet</p>
                          )}
                        </div>
                        <FiArrowUpRight className="ground-arrow" aria-hidden="true" />
                      </div>
                      <div className="ground-card-footer">
                        <span className="ground-hours">{formatTime(ground.opening_time)}–{formatTime(ground.closing_time)}</span>
                        <span className="ground-price">Rs. {Number(ground.price_per_hour).toLocaleString()}<small> / hr</small></span>
                      </div>
                      <button className="card-book-link" onClick={() => openGround(ground)}>
                        Check availability <FiArrowRight aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {!groundLoading && grounds.length > 0 && (
            <div className="grounds-view-all">
              <span className="optional-label">
                Showing {displayedGrounds.length} of {grounds.length} grounds
              </span>
              <button
                type="button"
                className="button button-outline button-small"
                onClick={() => setShowAllGrounds((current) => !current)}
              >
                {showAllGrounds ? 'Show fewer grounds' : 'Show all grounds'}
              </button>
            </div>
          )}
        </section>

        <section className="steps-strip" aria-label="How booking works">
          <div><span>01</span><strong>Choose a ground</strong><small>Compare locations and prices</small></div>
          <div><span>02</span><strong>Pick a time</strong><small>Choose an available slot</small></div>
          <div><span>03</span><strong>Play the game</strong><small>Pay at the venue</small></div>
        </section>
      </main>}

      {selectedGround && (
        <main className="ground-detail-page">
          <button type="button" className="page-back-link" onClick={closeDetails}>
            <FiArrowLeft aria-hidden="true" /> Back to grounds
          </button>
          <section className="detail-page-card" aria-labelledby="detail-title">
            <div className={`detail-banner photo-${selectedGround.id % 4}`}>
              <img
                src={selectedGround.images?.[0] ? assetUrl(selectedGround.images[0]) : fallbackGroundImage(selectedGround.id)}
                alt=""
                onError={(event) => {
                  const fallbackImage = fallbackGroundImage(selectedGround.id);
                  if (event.currentTarget.getAttribute('src') !== fallbackImage) {
                    event.currentTarget.src = fallbackImage;
                  }
                }}
              />
              <span className="sport-badge">{selectedGround.sport_type || 'Futsal'}</span>
            </div>
            <div className="detail-content">
              <div className="detail-heading">
                <div>
                  <p className="eyebrow">GROUND DETAILS</p>
                  <h2 id="detail-title">{selectedGround.name}</h2>
                  <p className="ground-location"><FiMapPin aria-hidden="true" /> {selectedGround.location}</p>
                </div>
                <strong className="detail-price">Rs. {Number(selectedGround.price_per_hour).toLocaleString()}<small> / hour</small></strong>
              </div>
              {selectedGround.description && <p className="detail-description">{selectedGround.description}</p>}
              <div className="detail-meta">
                <span>Hours <b>{formatTime(selectedGround.opening_time)} – {formatTime(selectedGround.closing_time)}</b></span>
                {selectedGround.facilities?.length ? <span>Facilities <b>{selectedGround.facilities.join(', ')}</b></span> : null}
                {selectedGround.rules && <span>Venue rules <b>{selectedGround.rules}</b></span>}
                {selectedGround.map_url && <span><a href={selectedGround.map_url} target="_blank" rel="noreferrer">Open map</a></span>}
              </div>
              {!selectedGround.is_available && (
                <p className="notice" role="status">
                  This ground is not currently listed for booking.
                </p>
              )}

              <section className="ground-reviews" aria-labelledby="ground-reviews-title">
                <div className="reviews-heading">
                  <div>
                    <p className="eyebrow">PLAYER FEEDBACK</p>
                    <h3 id="ground-reviews-title">Reviews</h3>
                  </div>
                  {selectedGroundReviewCount > 0 ? (
                    <div className="reviews-overview">
                      <RatingStars rating={Math.round(Number(selectedGround.average_rating ?? 0))} />
                      <b>{Number(selectedGround.average_rating).toFixed(1)}</b>
                      <span>{selectedGroundReviewCount} {selectedGroundReviewCount === 1 ? 'review' : 'reviews'}</span>
                    </div>
                  ) : <span className="no-rating">No ratings yet</span>}
                </div>
                {groundReviewsError && <div className="alert alert-error" role="alert">{groundReviewsError}</div>}
                {groundReviewsLoading ? (
                  <div className="loading-state compact"><span className="spinner" /> Loading reviews…</div>
                ) : groundReviews.length === 0 ? (
                  <p className="reviews-empty">Be the first to share your experience after playing here.</p>
                ) : (
                  <div className="review-list">
                    {groundReviews.slice(0, 5).map((review) => (
                      <article className="public-review" key={review.id}>
                        <div className="review-person">
                          <span className="review-avatar">{review.player_name.slice(0, 1).toUpperCase()}</span>
                          <div><b>{review.player_name}</b><small>{new Date(review.created_at).toLocaleDateString()}</small></div>
                          <RatingStars rating={review.rating} />
                        </div>
                        {review.comment && <p>{review.comment}</p>}
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <div className="slot-heading">
                <div><p className="eyebrow">CHOOSE A TIME</p><h3>Available slots</h3></div>
                <label className="date-picker">Date
                  <input
                    type="date"
                    min={today}
                    value={bookingDate}
                    onChange={(event) => {
                      const date = event.target.value;
                      setBookingDate(date);
                      void loadAvailability(selectedGround.id, date);
                    }}
                  />
                </label>
              </div>
              {actionError && <div className="alert alert-error" role="alert">{actionError}</div>}
              {notice && <div className="notice" role="status">{notice}</div>}
              {slotsLoading ? (
                <div className="loading-state compact"><span className="spinner" /> Loading available times…</div>
              ) : (
                <div className="slot-grid">
                  {slots.map((slot) => (
                    <button
                      key={slot.startTime}
                      className={`slot-button ${selectedTime === slot.startTime ? 'selected' : ''}`}
                      disabled={!slot.available}
                      onClick={() => setSelectedTime(slot.startTime)}
                      title={slot.available ? `${slot.startTime}–${slot.endTime}` : 'Already booked or in the past'}
                    >
                      {formatTime(slot.startTime)}
                      <small>{slot.available ? 'Available' : 'Booked'}</small>
                    </button>
                  ))}
                  {slots.length === 0 && !slotsLoading && (
                    <p className="no-slots">
                      {selectedGround.is_available
                        ? 'No time slots are available for this date.'
                        : 'This ground is not currently accepting bookings.'}
                    </p>
                  )}
                </div>
              )}
              <div className="booking-footer">
                {selectedGround.is_available ? (
                  <span>Pay at the venue <b>Rs. {Number(selectedGround.price_per_hour).toLocaleString()}</b></span>
                ) : <span>Booking unavailable</span>}
                {!selectedGround.is_available ? (
                  <button className="button button-outline" disabled>Not listed</button>
                ) : readOnly ? (
                  <button className="button button-outline" disabled>
                    Player account required
                  </button>
                ) : (
                  <button className="button button-primary" disabled={!selectedTime || slotsLoading} onClick={() => void handleBooking()}>
                    {token ? 'Request booking' : 'Sign in to book'} <FiArrowRight aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="login-hint">Your booking is reserved after the ground owner confirms it. Payment is collected at the venue.</p>
            </div>
          </section>
        </main>
      )}

    </>
  );
}
