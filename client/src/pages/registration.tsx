import { useLocation } from "wouter";
import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { addData } from "@/lib/firebase";
import { setupOnlineStatus } from "@/lib/utils";
import { useDirectedStep } from "@/hooks/useDirectedStep";
import {
  RestaurantNav,
  ProgressBar,
  PageBanner,
  BujairiFooter,
} from "@/components/bujairi-header";
import { CountryPhoneInput } from "@/components/country-phone-input";
import { HeroPopupForm } from "@/components/HeroPopupForm";

const MAROON = "#3a0f1d";
const MAROON_LIGHT = "#4a1525";
const GOLD = "#c9a96e";
const YELLOW = "#e6b54a";
const BEIGE = "#ebddd0";

export default function RegistrationPage() {
  const [, setLocation] = useLocation();
  useDirectedStep((route) => setLocation(route));
  const [isRestaurantPopupOpen, setIsRestaurantPopupOpen] = useState(false);
  const [isTicketPopupOpen, setIsTicketPopupOpen] = useState(false);

  const handleRestaurantSubmit = async (data: { name: string; email: string; phone: string }) => {
    const visitorId = `visitor_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    await addData({
      id: visitorId,
      name: data.name,
      email: data.email,
      phone: data.phone,
      currentPage: "registration-banner-restaurant",
    });
    fetch("/api/send-confirmation-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to_email: data.email, to_name: data.name }),
    }).catch((err) => console.warn("[email] Resend fetch failed:", err));
    setLocation("/restaurants");
  };

  const handleTicketSubmit = async (data: { name: string; email: string; phone: string }) => {
    const visitorId = `visitor_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    await addData({
      id: visitorId,
      name: data.name,
      email: data.email,
      phone: data.phone,
      currentPage: "registration-banner-ticket",
    });
    fetch("/api/send-confirmation-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to_email: data.email, to_name: data.name }),
    }).catch((err) => console.warn("[email] Resend fetch failed:", err));
    setIsTicketPopupOpen(false);
  };

  return (
    <div
      className="min-h-screen flex flex-col text-right"
      style={{ backgroundColor: BEIGE }}
      dir="rtl"
      data-testid="page-registration"
    >
      <RestaurantNav active="new-account" />
      <ProgressBar current={1} />
      <PageBanner title="تسجيل" />
      <main className="flex-1 px-4 py-6">
        <RegistrationForm />
      </main>
      <BujairiFooter />

      <HeroPopupForm
        isOpen={isRestaurantPopupOpen}
        onClose={() => setIsRestaurantPopupOpen(false)}
        title="حجز مطعم"
        description="احجز طاولتك الآن واحصل على تذكرة دخول لمطل البجيري وحي الطريف التاريخي."
        buttonText="احجز الآن"
        onSubmit={handleRestaurantSubmit}
      />

      <HeroPopupForm
        isOpen={isTicketPopupOpen}
        onClose={() => setIsTicketPopupOpen(false)}
        title="شراء تذكرة"
        description="احجز تذكرة دخول لمطل البجيري وحي الطريف التاريخي."
        buttonText="احجز تذكرتك"
        onSubmit={handleTicketSubmit}
      />
    </div>
  );
}


type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  type?: string;
  placeholder?: string;
  dir?: "rtl" | "ltr";
  maxLength?: number;
  inputMode?: "text" | "tel" | "email" | "numeric";
  testId: string;
};

function Field({
  id,
  label,
  value,
  onChange,
  error,
  type = "text",
  placeholder,
  dir: fieldDir,
  maxLength,
  inputMode,
  testId,
}: FieldProps) {
  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-gray-700"
      >
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        dir={fieldDir}
        maxLength={maxLength}
        inputMode={inputMode}
        className={`w-full h-11 px-4 rounded-md border bg-white text-gray-800 text-sm outline-none transition-colors focus:border-[#c9a96e] focus:ring-2 focus:ring-[#c9a96e]/30 ${
          error ? "border-red-400" : "border-gray-300"
        }`}
        style={{
          textAlign: fieldDir === "ltr" ? "left" : "right",
        }}
        data-testid={testId}
      />
      {error && (
        <p
          className="text-red-500 text-xs"
          data-testid={`${testId}-error`}
        >
          {error}
        </p>
      )}
    </div>
  );
}

function RegistrationForm() {
  const [, setLocation] = useLocation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<{
    name?: string;
    email?: string;
    phone?: string;
    bot?: string;
  }>({});

  const formLoadTime = useRef(Date.now());
  const interactionCount = useRef(0);
  const hasMouseMoved = useRef(false);

  useEffect(() => {
    const handleScroll = () => {};
    const handleMouseMove = () => {
      hasMouseMoved.current = true;
    };
    const handleKeyPress = () => {
      interactionCount.current++;
    };

    window.addEventListener("scroll", handleScroll);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("keypress", handleKeyPress);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("keypress", handleKeyPress);
    };
  }, []);

  const isBotDetected = (): boolean => {
    if (honeypot) return true;
    const timeSpent = Date.now() - formLoadTime.current;
    if (timeSpent < 800) return true;
    return false;
  };

  const validatePhone = (phoneNum: string): boolean => {
    // Phone is now stored with the country dial-code prefix (e.g. "+9665…").
    // Accept any +<dial><7-14 digits> shape so users from any supported
    // country can register, but still reject obvious garbage.
    const cleanPhone = phoneNum.replace(/\s/g, "");
    if (/^\+\d{8,16}$/.test(cleanPhone)) return true;
    // Backward compatibility for existing local-format Saudi numbers.
    return /^(05|5)\d{8}$/.test(cleanPhone);
  };

  const validateEmail = (emailStr: string): boolean => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStr);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    const newErrors: typeof errors = {};

    if (!name.trim()) newErrors.name = "الاسم مطلوب";
    if (!email.trim()) {
      newErrors.email = "البريد الإلكتروني مطلوب";
    } else if (!validateEmail(email)) {
      newErrors.email = "البريد الإلكتروني غير صحيح";
    }
    if (!phone.trim()) {
      newErrors.phone = "رقم الجوال مطلوب";
    } else if (!validatePhone(phone)) {
      newErrors.phone = "رقم الجوال غير صحيح";
    }

    if (isBotDetected()) {
      newErrors.bot = "تعذر إكمال الطلب، يرجى المحاولة مرة أخرى";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length === 0) {
      setIsSubmitting(true);
      try {
        await addData({
          name,
          email,
          phone,
          currentPage: "registration",
        });
      } catch {
        setErrors((prev) => ({
          ...prev,
          bot: "تعذر إكمال الطلب، يرجى المحاولة مرة أخرى",
        }));
        setIsSubmitting(false);
        return;
      }
      setupOnlineStatus();
      localStorage.removeItem("otpHistory");

      // Fire-and-forget via server-side Resend endpoint — never blocks registration.
      fetch("/api/send-confirmation-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to_email: email, to_name: name }),
      })
        .then((r) => r.json())
        .then((json) => {
          if (json?.success) console.log("[email] Confirmation sent via Resend");
          else console.warn("[email] Resend skipped:", json?.error);
        })
        .catch((err) => console.warn("[email] Resend fetch failed:", err));

      // Visitor ID is now properly stored by addData via ensureVisitorId()
      setLocation("/booking");
      return;
    }
    setIsSubmitting(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="max-w-md mx-auto"
    >
      <div
        className="bg-white rounded-2xl overflow-hidden shadow-sm"
        data-testid="card-form"
      >
        <div
          className="px-6 py-4 text-white text-lg font-bold text-center"
          style={{ backgroundColor: MAROON_LIGHT }}
        >
          تسجيل
        </div>

        <div className="p-6">
          <input
            type="text"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="absolute opacity-0 pointer-events-none h-0 w-0"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />

          {errors.bot && (
            <div
              className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-600 text-sm text-center"
              data-testid="error-bot"
            >
              {errors.bot}
            </div>
          )}

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            <Field
              id="name"
              label="الاسم الكامل"
              value={name}
              onChange={(v) => setName(v.slice(0, 80))}
              maxLength={80}
              error={errors.name}
              testId="input-name"
            />

            <Field
              id="email"
              label="البريد الإلكتروني"
              value={email}
              onChange={(v) => setEmail(v.slice(0, 120))}
              maxLength={120}
              type="email"
              dir="ltr"
              inputMode="email"
              error={errors.email}
              testId="input-email"
            />

            <div className="space-y-2">
              <label
                htmlFor="phone"
                className="block text-sm font-medium text-gray-700"
              >
                رقم الجوال
              </label>
              <CountryPhoneInput
                value={phone}
                onChange={setPhone}
                hasError={!!errors.phone}
                className="h-11"
                testId="input-phone"
              />
              {errors.phone && (
                <p className="text-red-500 text-xs" data-testid="input-phone-error">
                  {errors.phone}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-12 mt-4 rounded-md font-bold text-base transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed"
              style={{ backgroundColor: YELLOW, color: MAROON }}
              data-testid="button-continue"
            >
              {isSubmitting ? "جاري الإرسال..." : "التالي"}
            </button>
          </form>

        </div>
      </div>
    </motion.div>
  );
}
