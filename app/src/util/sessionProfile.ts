/** The player behind a request, as `verifyToken` puts it on `req.profile`. */
export interface SessionProfile {
  userId: string;
  displayName: string;
  pictureUrl: string | null;
  /** The `admin` row, once `verifyAdmin` has let the request through. */
  ID?: number;
  privilege?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    profile?: SessionProfile;
  }
}

/** The player behind the session. Only for a route that runs `verifyToken` first. */
export function callerOf(req: { profile?: SessionProfile }): SessionProfile {
  if (!req.profile) throw new TypeError("The request carries no session profile");
  return req.profile;
}
