import { createContext } from "react";
import type { Profile } from "@/types/api";

export interface LiffContextValue {
  ready: boolean;
  loggedIn: boolean;
  isAdmin: boolean;
  profile: Profile | null;
  liffContext: { viewType?: string; type?: string };
  login: () => void;
  logout: () => void;
}

export const LiffContext = createContext<LiffContextValue>({
  ready: false,
  loggedIn: false,
  isAdmin: false,
  profile: null,
  liffContext: {},
  login: () => {},
  logout: () => {},
});
