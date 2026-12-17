import { FaStar } from 'react-icons/fa';
import { FiStar } from 'react-icons/fi';

type RatingStarsProps = {
  rating: number;
  interactive?: boolean;
  onChange?: (rating: number) => void;
};

export function RatingStars({ rating, interactive = false, onChange }: RatingStarsProps) {
  if (!interactive) {
    return (
      <span className="rating-stars" role="img" aria-label={`${rating} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <span className={star <= rating ? 'star-filled' : 'star-empty'} key={star}>
            {star <= rating ? <FaStar aria-hidden="true" /> : <FiStar aria-hidden="true" />}
          </span>
        ))}
      </span>
    );
  }

  return (
    <div className="rating-choice">
      <div className="rating-stars rating-stars-input" role="group" aria-label="Choose a rating from 1 to 5 stars">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            aria-label={`${star} star${star === 1 ? '' : 's'}`}
            aria-pressed={star === rating}
            className={star <= rating ? 'star-filled' : 'star-empty'}
            key={star}
            onClick={() => onChange?.(star)}
            type="button"
          >
            {star <= rating
              ? <FaStar aria-hidden="true" />
              : <FiStar aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}
