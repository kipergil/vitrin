export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Not found') => new AppError(404, 'not_found', what);
export const forbidden = (message = 'You do not have access to this') => new AppError(403, 'forbidden', message);
export const conflict = (message: string) => new AppError(409, 'conflict', message);
export const badRequest = (message: string) => new AppError(400, 'bad_request', message);
export const quotaExceeded = (message: string) => new AppError(403, 'quota_exceeded', message);
