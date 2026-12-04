export const reviewSchemaSetupMessage =
    'Review storage is not initialized. Run backend/database/migrations/001_create_reviews.sql against the backend database.';

export const isMissingReviewTable = (error: unknown): boolean =>
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '42P01' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.toLowerCase().includes('reviews');
