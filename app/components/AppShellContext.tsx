"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "@/app/components/api";
import type { AuthMePayload, MetaPayload, TopicWithCount } from "@/app/components/types";
import {
  DEMO_CATEGORIES,
  DEMO_NICHE_TAGS,
  DEMO_SITE_SETTINGS,
  DEMO_TOPICS,
} from "@/lib/demo-fallback";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { AuthenticatedSessionUser, Category, NicheTag, SiteSettings } from "@/types/domain";

type ThemeMode = "light" | "dark";

const THEME_STORAGE_KEY = "trickwise-theme";

interface AppShellContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  demoMode: boolean;
  metaLoaded: boolean;
  settings: SiteSettings;
  categories: Category[];
  topics: TopicWithCount[];
  nicheTags: NicheTag[];
  user: AuthenticatedSessionUser | null;
  authLoaded: boolean;
  refreshMeta: () => Promise<void>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function AppShellProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [metaLoaded, setMetaLoaded] = useState<boolean>(false);
  const [settings, setSettings] = useState<SiteSettings>(DEMO_SITE_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(DEMO_CATEGORIES);
  const [topics, setTopics] = useState<TopicWithCount[]>(DEMO_TOPICS);
  const [nicheTags, setNicheTags] = useState<NicheTag[]>(DEMO_NICHE_TAGS);
  const [user, setUser] = useState<AuthenticatedSessionUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState<boolean>(false);

  // Sync light-first theme from localStorage after mount (zero inline script & zero hydration mismatch).
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "dark") {
        setTheme("dark");
        document.documentElement.classList.add("dark");
      } else {
        setTheme("light");
        document.documentElement.classList.remove("dark");
      }
    } catch {
      document.documentElement.classList.remove("dark");
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      if (next === "dark") {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors in private contexts
      }
      return next;
    });
  }, []);

  const refreshMeta = useCallback(async () => {
    const res = await apiFetch<MetaPayload>("/api/meta");
    if (res.ok && res.data) {
      setDemoMode(Boolean(res.data.demoMode));
      if (res.data.settings) setSettings(res.data.settings);
      if (Array.isArray(res.data.categories)) setCategories(res.data.categories);
      if (Array.isArray(res.data.topics)) setTopics(res.data.topics);
      if (Array.isArray(res.data.nicheTags)) setNicheTags(res.data.nicheTags);
    }
    setMetaLoaded(true);
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await apiFetch<AuthMePayload | AuthenticatedSessionUser | null>("/api/auth/me");
    if (res.ok && res.data !== undefined) {
      if (res.data === null) {
        setUser(null);
      } else if ("user" in res.data) {
        setUser(res.data.user ?? null);
        if (typeof res.data.demoMode === "boolean") {
          setDemoMode(res.data.demoMode);
        } else if (
          "configured" in res.data &&
          (res.data as { configured?: unknown }).configured === false
        ) {
          setDemoMode(true);
        }
      } else if ("id" in res.data && "role" in res.data) {
        setUser(res.data);
      } else {
        setUser(null);
      }
    } else if (res.status === 401) {
      setUser(null);
    }
    setAuthLoaded(true);
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Continue to clear server session state
      }
    }
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    setUser(null);
  }, []);

  useEffect(() => {
    void refreshMeta();
    void refreshUser();
  }, [refreshMeta, refreshUser]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED"
      ) {
        void refreshUser();
      } else if (event === "SIGNED_OUT") {
        setUser(null);
        void refreshUser();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [refreshUser]);

  const value = useMemo<AppShellContextValue>(
    () => ({
      theme,
      toggleTheme,
      demoMode,
      metaLoaded,
      settings,
      categories,
      topics,
      nicheTags,
      user,
      authLoaded,
      refreshMeta,
      refreshUser,
      signOut,
    }),
    [
      theme,
      toggleTheme,
      demoMode,
      metaLoaded,
      settings,
      categories,
      topics,
      nicheTags,
      user,
      authLoaded,
      refreshMeta,
      refreshUser,
      signOut,
    ],
  );

  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>;
}

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) {
    throw new Error("useAppShell must be used inside AppShellProvider");
  }
  return ctx;
}
