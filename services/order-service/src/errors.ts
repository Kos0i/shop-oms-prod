export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} не найден`);
export const conflict = (msg: string, code = 'CONFLICT') => new AppError(409, code, msg);
