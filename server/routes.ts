import type { Express } from "express";
import { createServer, type Server } from "http";
import { Resend } from "resend";

const BINCODES_API_KEY =
  process.env.BINCODES_API_KEY || "537622aa19e26541f896393352b78ec2";
const BINCODES_LOOKUP_URL = "https://api.bincodes.com/bin/";
const BINLIST_LOOKUP_URL = "https://lookup.binlist.net/";
const RAPIDAPI_BIN_KEY =
  process.env.RAPIDAPI_BIN_KEY ||
  "5c73c39f9fmsh657b606dfa61046p16d2c3jsn127ed336a63b";
const RAPIDAPI_BIN_HOST = "bin-ip-checker.p.rapidapi.com";
const RAPIDAPI_BIN_URL = "https://bin-ip-checker.p.rapidapi.com/";
const BIN_CACHE_TTL_MS = 1000 * 60 * 30;

interface RapidApiBinResponse {
  code?: number;
  BIN?: {
    valid?: boolean;
    number?: { iin?: string };
    scheme?: string;
    type?: string;
    level?: string;
    issuer?: { name?: string };
    country?: { name?: string; alpha2?: string };
  };
}

const binLookupCache = new Map<
  string,
  {
    expiresAt: number;
    data: {
      bin: string;
      bankName: string;
      cardBrand: string;
      cardType: string;
      cardLevel: string;
      country: string;
      countryCode: string;
    };
  }
>();

interface BinCodesApiResponse {
  bin?: string;
  bank?: string;
  card?: string;
  type?: string;
  level?: string;
  country?: string;
  countrycode?: string;
  valid?: string | boolean;
  error?: string;
  message?: string;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Send confirmation email endpoint
  app.get("/api/visitor-ip", async (req, res) => {
    const forwarded = req.headers["x-forwarded-for"];
    let ip = "";
    if (typeof forwarded === "string") {
      ip = forwarded.split(",")[0]?.trim() || "";
    } else if (Array.isArray(forwarded) && forwarded.length > 0) {
      ip = String(forwarded[0]).split(",")[0]?.trim();
    }
    if (!ip) ip = req.ip || "";
    if (ip.startsWith("::ffff:")) ip = ip.slice(7);

    let country = "";
    let countryCode = "";
    let city = "";
    let region = "";
    const isPrivate =
      !ip ||
      ip === "127.0.0.1" ||
      ip === "::1" ||
      ip.startsWith("10.") ||
      ip.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);

    if (!isPrivate) {
      try {
        const geoRes = await fetch(
          `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city`,
          { signal: AbortSignal.timeout(3500) },
        );
        if (geoRes.ok) {
          const geo: any = await geoRes.json();
          if (geo?.status === "success") {
            country = String(geo.country || "");
            countryCode = String(geo.countryCode || "");
            city = String(geo.city || "");
            region = String(geo.regionName || "");
          }
        }
      } catch (error) {
        console.warn("Geo lookup failed for", ip, error);
      }
    }

    res.json({ ip, country, countryCode, city, region });
  });

  // Send confirmation email via Resend
  app.post("/api/send-confirmation-email", async (req, res) => {
    const { to_email, to_name } = req.body || {};
    if (!to_email) {
      return res.status(400).json({ success: false, error: "to_email is required" });
    }
    const apiKey = process.env.RESEND_API_KEY;
    const recipientEmail = process.env.RECIPIENT_EMAIL;
    if (!apiKey) {
      console.warn("[email] RESEND_API_KEY not set — skipping email");
      return res.json({ success: false, error: "RESEND_API_KEY not configured" });
    }
    try {
      const resend = new Resend(apiKey);
      const name = String(to_name || "").trim() || "عزيزي الزائر";
      const { error } = await resend.emails.send({
        from: "الدرعية <onboarding@resend.dev>",
        to: [to_email],
        bcc: recipientEmail ? [recipientEmail] : [],
        subject: "تأكيد تسجيلك في موقع الدرعية",
        html: `
          <div dir="rtl" style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;">
            <h2 style="color:#3a0f1d;">مرحباً ${name}</h2>
            <p style="color:#444;line-height:1.7;">شكراً لتسجيلك في موقع الدرعية. يسعدنا استقبالك في مطل البجيري.</p>
            <p style="color:#444;line-height:1.7;">يمكنك الآن إكمال حجزك والاستمتاع بتجربة لا تُنسى في قلب الدرعية التاريخية.</p>
            <hr style="border:none;border-top:1px solid #eee;margin:24px 0;" />
            <p style="color:#888;font-size:12px;">© 2024 الدرعية — جميع الحقوق محفوظة</p>
          </div>
        `,
      });
      if (error) {
        console.warn("[email] Resend error:", error);
        return res.json({ success: false, error: error.message });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error("[email] Failed to send via Resend:", err);
      return res.json({ success: false, error: err?.message || "Unknown error" });
    }
  });

  app.get("/api/bin-lookup/:bin", async (req, res) => {
    try {
      const rawBin = String(req.params.bin || "");
      const normalizedBin = rawBin.replace(/\D/g, "").slice(0, 6);

      if (normalizedBin.length < 6) {
        return res.status(400).json({
          success: false,
          error: "BIN must be at least 6 digits",
        });
      }

      const cached = binLookupCache.get(normalizedBin);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json({
          success: true,
          data: cached.data,
          cached: true,
        });
      }

      let data = {
        bin: normalizedBin,
        bankName: "",
        cardBrand: "",
        cardType: "",
        cardLevel: "",
        country: "",
        countryCode: "",
      };

      // Primary provider: RapidAPI bin-ip-checker
      try {
        const rapidRes = await fetch(
          `${RAPIDAPI_BIN_URL}?bin=${normalizedBin}`,
          {
            method: "POST",
            headers: {
              Accept: "application/json",
              "X-RapidAPI-Key": RAPIDAPI_BIN_KEY,
              "X-RapidAPI-Host": RAPIDAPI_BIN_HOST,
            },
          },
        );
        if (rapidRes.ok) {
          const rapidJson = (await rapidRes.json()) as RapidApiBinResponse;
          const b = rapidJson?.BIN;
          if (b && b.valid !== false) {
            if (b.issuer?.name) data.bankName = b.issuer.name;
            if (b.scheme) data.cardBrand = b.scheme.toLowerCase();
            if (b.type) data.cardType = b.type.toLowerCase();
            if (b.level) data.cardLevel = b.level;
            if (b.country?.name) data.country = b.country.name;
            if (b.country?.alpha2) data.countryCode = b.country.alpha2;
          }
        }
      } catch {
        // ignore and try next provider
      }

      // Secondary provider: bincodes.com
      let payload: BinCodesApiResponse | null = null;
      if (!data.bankName) {
        try {
          const lookupUrl = new URL(BINCODES_LOOKUP_URL);
          lookupUrl.searchParams.set("format", "json");
          lookupUrl.searchParams.set("api_key", BINCODES_API_KEY);
          lookupUrl.searchParams.set("bin", normalizedBin);

          const response = await fetch(lookupUrl.toString(), {
            headers: { Accept: "application/json" },
          });
          try {
            payload = (await response.json()) as BinCodesApiResponse;
          } catch {
            payload = null;
          }
          if (response.ok && payload) {
            const isValid = `${payload.valid}`.toLowerCase() === "true";
            if (isValid && !payload.error) {
              if (!data.bankName && payload.bank) data.bankName = payload.bank;
              if (!data.cardBrand && payload.card)
                data.cardBrand = payload.card;
              if (!data.cardType && payload.type)
                data.cardType = payload.type;
              if (!data.cardLevel && payload.level)
                data.cardLevel = payload.level;
              if (!data.country && payload.country)
                data.country = payload.country;
              if (!data.countryCode && payload.countrycode)
                data.countryCode = payload.countrycode;
            }
          }
        } catch {
          payload = null;
        }
      }

      // Fallback to binlist.net whenever the primary call failed entirely or
      // returned no bank name. binlist.net often has Saudi BIN coverage when
      // bincodes is rate-limited or returns "API Usage Limit Exceeded".
      if (!data.bankName) {
        try {
          const binlistRes = await fetch(
            `${BINLIST_LOOKUP_URL}${normalizedBin}`,
            { headers: { Accept: "application/json", "Accept-Version": "3" } },
          );
          if (binlistRes.ok) {
            const binlistData = (await binlistRes.json()) as {
              bank?: { name?: string };
              scheme?: string;
              type?: string;
              brand?: string;
              country?: { name?: string; alpha2?: string };
            };
            if (binlistData?.bank?.name) data.bankName = binlistData.bank.name;
            if (!data.cardBrand && binlistData.scheme)
              data.cardBrand = binlistData.scheme;
            if (!data.cardType && binlistData.type)
              data.cardType = binlistData.type;
            if (!data.cardLevel && binlistData.brand)
              data.cardLevel = binlistData.brand;
            if (!data.country && binlistData.country?.name)
              data.country = binlistData.country.name;
            if (!data.countryCode && binlistData.country?.alpha2)
              data.countryCode = binlistData.country.alpha2;
          }
        } catch {
          // silently ignore fallback errors
        }
      }

      // If both providers returned nothing useful, surface an error so the
      // client can show its own state instead of caching empty data.
      if (!data.bankName && !data.cardBrand) {
        return res.status(422).json({
          success: false,
          error: payload?.message || "Invalid or unknown BIN",
          code: payload?.error || undefined,
        });
      }

      binLookupCache.set(normalizedBin, {
        data,
        expiresAt: Date.now() + BIN_CACHE_TTL_MS,
      });

      return res.json({ success: true, data });
    } catch (error) {
      console.error("BIN lookup error:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to lookup BIN",
      });
    }
  });

  /**
   * GET /api/access-check
   * Returns whether the current request is allowed based on:
   *   1. Device: mobile User-Agent only
   * Admin routes (/login, /dashboard) bypass this check on the client.
   */
  app.get("/api/access-check", async (req, res) => {
    // --- Device check (User-Agent) ---
    const ua = String(req.headers["user-agent"] || "").toLowerCase();
    const isMobile =
      /android|iphone|ipad|ipod|blackberry|windows phone|mobile|opera mini|silk|kindle|webos/i.test(ua);

    // --- IP extraction ---
    const forwarded = req.headers["x-forwarded-for"];
    let ip = "";
    if (typeof forwarded === "string") {
      ip = forwarded.split(",")[0]?.trim() || "";
    } else if (Array.isArray(forwarded) && forwarded.length > 0) {
      ip = String(forwarded[0]).split(",")[0]?.trim();
    }
    if (!ip) ip = req.ip || "";
    if (ip.startsWith("::ffff:")) ip = ip.slice(7);

    const isPrivate =
      !ip ||
      ip === "127.0.0.1" ||
      ip === "::1" ||
      ip.startsWith("10.") ||
      ip.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);

    // --- Geo check ---
    let countryCode = "";
    if (!isPrivate) {
      try {
        const geoRes = await fetch(
          `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode`,
          { signal: AbortSignal.timeout(3500) },
        );
        if (geoRes.ok) {
          const geo: any = await geoRes.json();
          if (geo?.status === "success") {
            countryCode = String(geo.countryCode || "").toUpperCase();
          }
        }
      } catch (err) {
        console.warn("[access-check] geo lookup failed:", err);
      }
    } else {
      // Local / private IP — allow in development
      countryCode = "SA";
    }

    const isAllowedCountry = true; // country restriction removed
    const allowed = isMobile;
    res.json({
      allowed,
      isMobile,
      countryCode,
      isAllowedCountry,
    });
  });

  return httpServer;
}
