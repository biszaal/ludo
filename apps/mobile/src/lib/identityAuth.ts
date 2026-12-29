/**
 * lib/identity.ts asks three questions of Supabase auth. This is where the
 * library's answers are turned into identity's terms, apart from the native
 * wiring (lib/identityClient.ts) so it runs in Node against the real library.
 */

import { isAuthApiError, isAuthSessionMissingError, type Session, type SupabaseClient } from "@supabase/supabase-js";
import type { IdentityDeps, IdentitySession } from "./identity";

type AuthClient = Pick<SupabaseClient["auth"], "getSession" | "refreshSession" | "signInAnonymously">;

/** 4xx answers that are about the moment and not about the login: the project
 *  is over its quota, the request timed out, it came too early, too many. */
const NOT_ABOUT_THE_LOGIN = [402, 408, 425, 429];

/**
 * Did the server itself say this login no longer exists?
 *
 * Only a real answer from the auth server counts. A dead connection, a server
 * error, a rate limit or a Wi-Fi login page answering in its place all leave the
 * login exactly as good as it was, and it must be kept and tried again.
 */
function loginIsGone(error: unknown): boolean {
  if (isAuthSessionMissingError(error)) return true;
  if (!isAuthApiError(error)) return false;
  return error.status >= 400 && error.status < 500 && !NOT_ABOUT_THE_LOGIN.includes(error.status);
}

/**
 * The session on this phone, or null when there is none. Throws when there is
 * one and it could not be refreshed.
 *
 * The library reports both as `session: null` and tells them apart only in
 * `error`. Reading just the session turned every returning player with a bad
 * connection into someone who had never signed in.
 */
export async function readSession(auth: Pick<AuthClient, "getSession">): Promise<Session | null> {
  const { data, error } = await auth.getSession();
  if (!data.session && error && !loginIsGone(error)) throw error;
  return data.session;
}

export function createAuthDeps(
  auth: AuthClient,
  /** Builds the error a player may read; `cause` is for the crash report. */
  signInFailed: (cause: unknown) => Error,
): Pick<IdentityDeps, "getSession" | "refreshSession" | "signInAnonymously"> {
  return {
    getSession: async () => {
      try {
        return toIdentitySession(await readSession(auth));
      } catch (error) {
        throw signInFailed(error);
      }
    },

    refreshSession: async (refreshToken) => {
      const { data, error } = await auth.refreshSession({ refresh_token: refreshToken });
      if (error && !loginIsGone(error)) throw signInFailed(error);
      return toIdentitySession(data.session);
    },

    signInAnonymously: async () => {
      const { data, error } = await auth.signInAnonymously();
      const session = toIdentitySession(data.session);
      if (error || !session) throw signInFailed(error ?? "no session");
      return session;
    },
  };
}

export function toIdentitySession(session: Session | null): IdentitySession | null {
  if (!session?.refresh_token) return null;
  return { userId: session.user.id, refreshToken: session.refresh_token };
}
