/**
 * AccessGuard.tsx
 *
 * Restricts visitor access to mobile devices only.
 * Desktop/non-mobile users see a "Page Not Found" screen.
 * Admin routes (/login, /dashboard) always bypass the check.
 * Manus preview (from_webdev=1) also bypasses for internal testing.
 *
 * Strategy:
 * - On mount, calls /api/access-check which performs server-side
 *   User-Agent parsing (no client-side spoofing risk).
 * - While checking: shows a neutral loading screen.
 * - If denied (not mobile): renders NotFound (404 experience).
 * - If allowed (mobile): renders children normally.
 *
 * The check result is cached in sessionStorage so subsequent navigations within
 * the same tab are instant.
 */

import { useState, useEffect, type ReactNode } from "react";
import { useLocation } from "wouter";
import NotFound from "@/pages/NotFound";

// Routes that bypass the mobile check entirely
const ADMIN_ROUTES = ["/login", "/dashboard"];

type CheckResult = {
  allowed: boolean;
  isMobile: boolean;
  countryCode: string;
  isAllowedCountry: boolean;
};

const CACHE_KEY = "access_check_result";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function getCachedResult(): CheckResult | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { result: CheckResult; expiresAt: number };
    if (Date.now() > parsed.expiresAt) {
      sessionStorage.removeItem(CACHE_KEY);
      return null;
    }
    return parsed.result;
  } catch {
    return null;
  }
}

function setCachedResult(result: CheckResult) {
  try {
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ result, expiresAt: Date.now() + CACHE_TTL_MS }),
    );
  } catch {
    // ignore storage errors
  }
}

export function AccessGuard({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [status, setStatus] = useState<"loading" | "allowed" | "denied">("loading");

  // Admin routes always bypass the check
  const isAdminRoute = ADMIN_ROUTES.some(
    (r) => location === r || location.startsWith(r + "/"),
  );

  // Allow access when from_webdev=1 query param is present (Manus preview only)
  const isWebdevPreview = typeof window !== "undefined" && 
    new URLSearchParams(window.location.search).get("from_webdev") === "1";

  useEffect(() => {
    if (isAdminRoute || isWebdevPreview) {
      setStatus("allowed");
      return;
    }

    // Check cache first
    const cached = getCachedResult();
    if (cached) {
      setStatus(cached.allowed ? "allowed" : "denied");
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/access-check", {
          credentials: "include",
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) {
          // On server error, fail open (allow) to avoid blocking legitimate users
          if (!cancelled) setStatus("allowed");
          return;
        }
        const data: CheckResult = await res.json();
        setCachedResult(data);
        if (!cancelled) setStatus(data.allowed ? "allowed" : "denied");
      } catch {
        // Network error or timeout — fail open
        if (!cancelled) setStatus("allowed");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdminRoute, isWebdevPreview]);

  if (status === "loading") {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-[#ebddd0]"
        aria-label="جاري التحميل"
      >
        <div className="w-10 h-10 border-4 border-[#3a0f1d] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (status === "denied") {
    return <NotFound />;
  }

  return <>{children}</>;
}
