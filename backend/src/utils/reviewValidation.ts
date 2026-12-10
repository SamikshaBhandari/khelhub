export type ValidReviewInput = {
    rating: number;
    comment: string | null;
};

export type ReviewInputResult =
    | { valid: true; value: ValidReviewInput }
    | { valid: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export function validateReviewInput(input: unknown): ReviewInputResult {
    if (!isRecord(input)) {
        return { valid: false, error: 'A JSON object with a rating and optional comment is required.' };
    }

    const { rating, comment } = input;
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
        return { valid: false, error: 'Rating must be a whole number from 1 to 5.' };
    }
    if (comment !== undefined && comment !== null && typeof comment !== 'string') {
        return { valid: false, error: 'Comment must be text.' };
    }
    if (typeof comment === 'string' && comment.trim().length > 1000) {
        return { valid: false, error: 'Comment must be 1000 characters or fewer.' };
    }

    return {
        valid: true,
        value: {
            rating,
            comment: typeof comment === 'string' && comment.trim() ? comment.trim() : null,
        },
    };
}
