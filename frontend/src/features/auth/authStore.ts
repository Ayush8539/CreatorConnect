import { create } from "zustand";

import { registerSessionExpiredListener } from "@/shared/lib/api";

import { fetchCurrentUser, logoutAccount, logoutAllSessions } from "./authApi";
import type { AuthUser } from "./types";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  postAuthRedirect: string | null;
  initialize: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setAuthenticated: (user: AuthUser, redirectTo?: string | null) => void;
  setUnauthenticated: () => void;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
}

let inFlightInitialize: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set) => {
  registerSessionExpiredListener(() => {
    set({ status: "unauthenticated", user: null });
  });

  const loadMe = async () => {
    try {
      const user = await fetchCurrentUser();
      set({ status: "authenticated", user });
    } catch {
      set({ status: "unauthenticated", user: null });
    }
  };

  return {
    status: "loading",
    user: null,
    postAuthRedirect: null,

    initialize: async () => {
      if (inFlightInitialize) {
        return inFlightInitialize;
      }
      inFlightInitialize = loadMe().finally(() => {
        inFlightInitialize = null;
      });
      return inFlightInitialize;
    },

    refreshUser: async () => {
      await loadMe();
    },

    setAuthenticated: (user, redirectTo = null) =>
      set({ status: "authenticated", user, postAuthRedirect: redirectTo }),

    setUnauthenticated: () =>
      set({ status: "unauthenticated", user: null, postAuthRedirect: null }),

    signOut: async () => {
      try {
        await logoutAccount();
      } finally {
        set({ status: "unauthenticated", user: null, postAuthRedirect: null });
      }
    },

    signOutAll: async () => {
      try {
        await logoutAllSessions();
      } finally {
        set({ status: "unauthenticated", user: null, postAuthRedirect: null });
      }
    },
  };
});
