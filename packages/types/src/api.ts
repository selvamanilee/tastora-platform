/** Every non-2xx API response has this body. */
export interface ApiErrorBody {
  error: {
    /** Stable, machine-readable identifier such as `NOT_FOUND`. */
    code: string;
    /** Safe to show to a person. */
    message: string;
    /** Field-level validation messages, when there are any. */
    details?: string[];
    /** Matches the `x-request-id` response header and the server logs. */
    requestId: string;
  };
}
