import { create } from "zustand";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "creatorconnect-theme-v2";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredPreference(): ThemePreference {
  if (typeof window === "undefined") {
    return "light";
  }
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  return "light";
}

export function resolveThemePreference(pref: ThemePreference): ResolvedTheme {
  return pref === "system" ? getSystemTheme() : pref;
}

interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
  syncFromSystem: () => void;
}

const initialPref = readStoredPreference();

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: initialPref,
  resolved: resolveThemePreference(initialPref),
  setPreference: (preference) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Ignore storage write errors
    }
    set({
      preference,
      resolved: resolveThemePreference(preference),
    });
  },
  toggleTheme: () => {
    const next: ResolvedTheme = get().resolved === "dark" ? "light" : "dark";
    get().setPreference(next);
  },
  syncFromSystem: () => {
    if (get().preference === "system") {
      set({ resolved: getSystemTheme() });
    }
  },
}));
