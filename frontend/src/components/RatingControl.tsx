interface RatingControlProps {
  /** The rating to show as filled, or null when a selection has mixed ratings. */
  value: number | null;
  label: string;
  onChange: (value: number) => void;
}

export function RatingControl({ value, label, onChange }: RatingControlProps) {
  return (
    <div className="rating-control" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          className="star-btn"
          aria-pressed={value === star}
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          // choosing the rating a photo already has takes it away
          onClick={() => onChange(value === star ? 0 : star)}
        >
          <span
            className={value !== null && star <= value ? "star on" : "star"}
            aria-hidden="true"
          >
            ★
          </span>
        </button>
      ))}
    </div>
  );
}
