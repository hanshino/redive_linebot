import { useEffect, useRef, useState, useMemo, useCallback, type ReactNode } from "react";
import { isAxiosError } from "axios";
import liff from "@line/liff";
import api from "@/lib/api";
import FullPageLoading from "@/components/FullPageLoading";
import { identify, page, track } from "@/lib/analytics";
import { debugLog } from "@/lib/debugLogger";
import { buildLiffRedirectUri, getLiffSize } from "@/lib/liffAuth";
import { LiffContext, type LiffContextValue } from "./LiffContext";
import type { Profile } from "@/types/api";

const errMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
const errStatus = (err: unknown) => (isAxiosError(err) ? err.response?.status : undefined);

/**
 * Fetch LIFF ID and call liff.init().
 */
async function initLiffSdk(): Promise<string> {
  const { data } = await api.get<{ id: string }>(`/api/liff-ids?size=${getLiffSize()}`);
  await liff.init({ liffId: data.id });
  return data.id;
}

export default function LiffProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [liffCtx, setLiffCtx] = useState<LiffContextValue["liffContext"]>({});
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const initPromiseRef = useRef<Promise<string> | null>(null);
  const initStartedRef = useRef(false);

  // `loggedIn` now means "the backend holds a session for us", not "the LIFF
  // SDK has a token". The only credential in the browser is the HttpOnly
  // redive_session cookie, which JS cannot read — so /api/me is the probe.
  const applyProfile = useCallback((data: Profile) => {
    setProfile(data);
    setIsAdmin(data.privilege !== undefined);
    setLoggedIn(true);
  }, []);

  const clearProfile = useCallback(() => {
    setProfile(null);
    setIsAdmin(false);
    setLoggedIn(false);
  }, []);

  const fetchProfile = useCallback(async (): Promise<"ok" | "unauthorized" | "error"> => {
    try {
      const { data } = await api.get<Profile>("/api/me");
      applyProfile(data);
      debugLog("FETCH_PROFILE_OK", {
        isAdmin: data.privilege !== undefined,
        userId: data.userId?.substring(0, 8),
      });
      return "ok";
    } catch (err) {
      const status = errStatus(err);
      debugLog("FETCH_PROFILE_FAIL", { status, message: errMessage(err) });
      if (status === 401) {
        clearProfile();
        return "unauthorized";
      }
      // 503 (Redis down) / network / 5xx are transient: the cookie may still
      // be perfectly valid, so don't tear the session down over it.
      return "error";
    }
  }, [applyProfile, clearProfile]);

  // Any 401 anywhere in the app means the cookie session is gone. Sync the
  // logged-out state and stop there: no automatic re-exchange, because the
  // bootstrap effect below owns the single exchange attempt and a second
  // trigger point is exactly how this turns into a login loop.
  //
  // Registered before the bootstrap effect so the bootstrap's own initial 401
  // is observed too — that path is harmless, it clears state that a later
  // successful exchange then restores via applyProfile.
  useEffect(() => {
    window.addEventListener("auth:unauthorized", clearProfile);
    return () => window.removeEventListener("auth:unauthorized", clearProfile);
  }, [clearProfile]);

  useEffect(() => {
    // Guard against StrictMode double-invoke — ref survives unmount/remount
    if (initStartedRef.current) return;
    initStartedRef.current = true;

    debugLog("INIT_START", { route: window.location.pathname });

    // Always run liff.init(): LIFF's secondary redirect lands on the user's
    // intended path (e.g. /rankings) without a /liff/ prefix or liff.state
    // query, so path-based detection misses canonical LIFF URL entries.
    // Calling init unconditionally is the only reliable way to recover the
    // LIFF browser session.
    initPromiseRef.current ??= initLiffSdk();

    initPromiseRef.current
      .then(() => {
        debugLog("LIFF_SDK_INIT", { success: true, isLoggedIn: liff.isLoggedIn() });
        try {
          setLiffCtx(liff.getContext() || {});
          // 統計分群：LINE 裡開還是外部瀏覽器、從哪種聊天室打開、LIFF 視窗大小（沒有個人資料）
          identify({
            client: liff.isInClient() ? "line" : "browser",
            liffSize: liff.getContext()?.viewType ?? "none",
            openedFrom: liff.getContext()?.type ?? "none",
          });
        } catch (err) {
          console.warn("Failed to get LIFF context:", err);
        }
        return true;
      })
      .catch((err: unknown) => {
        debugLog("LIFF_SDK_INIT", { success: false, error: errMessage(err) });
        track("liff_init_fail", { msg: errMessage(err).slice(0, 120) });
        console.warn("LIFF init failed:", err);
        return false;
      })
      .then(async (sdkReady: boolean) => {
        // Existing cookie session first — the common case, and the only path
        // available to a browser that never went through LIFF login.
        if ((await fetchProfile()) !== "unauthorized") return;

        // Exactly one ID-token exchange attempt. Anything that fails here
        // leaves the user logged out until they press login, which is what
        // stops this from becoming a redirect loop.
        if (!sdkReady || !liff.isLoggedIn()) return;

        let idToken;
        try {
          idToken = liff.getIDToken();
        } catch (err) {
          debugLog("ID_TOKEN_FAIL", { message: errMessage(err) });
          return;
        }
        if (!idToken) {
          debugLog("ID_TOKEN_MISSING");
          return;
        }

        try {
          await api.post("/api/auth/session", { idToken });
          debugLog("SESSION_EXCHANGE_OK");
        } catch (err) {
          debugLog("SESSION_EXCHANGE_FAIL", {
            status: errStatus(err),
            message: errMessage(err),
          });
          return;
        }

        await fetchProfile();
      })
      .catch((err: unknown) => {
        // Never let bootstrap reject: `ready` must still flip or the app
        // stays stuck on the full-page spinner forever.
        debugLog("BOOTSTRAP_FAIL", { message: errMessage(err) });
        console.warn("Auth bootstrap failed:", err);
      })
      .finally(() => {
        debugLog("READY");
        setReady(true);
      });
  }, [fetchProfile]);

  const login = useCallback(async () => {
    track("login_start", { page: page() });
    // Reuse in-flight init or start a new one
    initPromiseRef.current ??= initLiffSdk();
    try {
      await initPromiseRef.current;
    } catch (err) {
      console.warn("LIFF init failed:", err);
      return;
    }
    liff.login({ redirectUri: buildLiffRedirectUri(getLiffSize()) });
  }, []);

  const logout = useCallback(async () => {
    // Server first: the cookie is HttpOnly, so only the backend can revoke
    // it. Bailing out on failure keeps the UI honest instead of showing a
    // logged-out shell that still carries a live session.
    try {
      await api.post("/api/auth/logout");
    } catch (err) {
      console.warn("Logout failed:", err);
      return;
    }

    clearProfile();
    try {
      liff.logout();
    } catch {
      // SDK not initialized, nothing to clean up
    }
    window.location.reload();
  }, [clearProfile]);

  const value = useMemo<LiffContextValue>(
    () => ({ ready, loggedIn, isAdmin, profile, liffContext: liffCtx, login, logout }),
    [ready, loggedIn, isAdmin, profile, liffCtx, login, logout]
  );

  if (!ready) {
    return <FullPageLoading />;
  }

  return <LiffContext.Provider value={value}>{children}</LiffContext.Provider>;
}
