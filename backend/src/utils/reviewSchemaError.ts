export const reviewSchemaSetupMessage =
    'Review storage is not initialized. Create the required reviews table and columns in PostgreSQL using pgAdmin.';

export const isMissingReviewTable = (error: unknown): boolean =>
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '42P01' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.toLowerCase().includes('reviews');
