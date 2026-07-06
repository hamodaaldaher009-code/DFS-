import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CountryPhoneInput } from "@/components/country-phone-input";

const MAROON = "#3a0f1d";
const MAROON_LIGHT = "#4a1525";
const GOLD = "#c9a96e";
const BEIGE = "#ebddd0";

type HeroPopupFormProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description: string;
  buttonText: string;
  onSubmit: (data: { name: string; email: string; phone: string }) => Promise<void>;
};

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
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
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
        <p className="text-red-500 text-xs" data-testid={`${testId}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function HeroPopupForm({
  isOpen,
  onClose,
  title,
  description,
  buttonText,
  onSubmit,
}: HeroPopupFormProps) {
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
    submit?: string;
  }>({});

  const formLoadTime = useRef(Date.now());
  const interactionCount = useRef(0);
  const hasMouseMoved = useRef(false);

  useEffect(() => {
    if (isOpen) {
      formLoadTime.current = Date.now();
      interactionCount.current = 0;
      hasMouseMoved.current = false;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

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
  }, [isOpen]);

  const isBotDetected = (): boolean => {
    if (honeypot) return true;
    const timeSpent = Date.now() - formLoadTime.current;
    if (timeSpent < 800) return true;
    return false;
  };

  const validatePhone = (phoneNum: string): boolean => {
    const cleanPhone = phoneNum.replace(/\s/g, "");
    if (/^\+\d{8,16}$/.test(cleanPhone)) return true;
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
        await onSubmit({ name, email, phone });
        // Reset form on success
        setName("");
        setEmail("");
        setPhone("");
        setErrors({});
        onClose();
      } catch (err: any) {
        setErrors((prev) => ({
          ...prev,
          submit: err?.message || "تعذر إكمال الطلب، يرجى المحاولة مرة أخرى",
        }));
        setIsSubmitting(false);
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="w-[calc(100%-1.5rem)] sm:w-full max-w-md rounded-2xl p-0 overflow-hidden max-h-[90vh] overflow-y-auto"
        showCloseButton={false}
        data-testid="dialog-hero-popup"
      >
        <div
          className="px-4 sm:px-6 py-3 sm:py-4 text-white text-base sm:text-lg font-bold text-center flex justify-between items-center sticky top-0 z-10"
          style={{ backgroundColor: MAROON_LIGHT }}
        >
          <button
            onClick={onClose}
            className="text-white hover:opacity-70 transition-opacity w-8 h-8 flex items-center justify-center"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
          <span>{title}</span>
          <div className="w-8" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="p-4 sm:p-6"
          dir="rtl"
        >
          {description && (
            <p className="text-gray-600 text-sm mb-6 text-right leading-relaxed">
              {description}
            </p>
          )}

          <div className="space-y-3 sm:space-y-4">
            <input
              type="text"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              style={{ display: "none" }}
              tabIndex={-1}
              autoComplete="off"
            />

            <Field
              id="hero-name"
              label="الاسم"
              value={name}
              onChange={setName}
              error={errors.name}
              placeholder="أدخل اسمك"
              dir="rtl"
              testId="hero-name"
            />

            <Field
              id="hero-email"
              label="البريد الإلكتروني"
              value={email}
              onChange={setEmail}
              error={errors.email}
              type="email"
              placeholder="example@email.com"
              dir="ltr"
              testId="hero-email"
            />

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                رقم الجوال
              </label>
              <CountryPhoneInput
                value={phone}
                onChange={setPhone}
                hasError={!!errors.phone}
                testId="hero-phone"
              />
              {errors.phone && (
                <p className="text-red-500 text-xs mt-1" data-testid="hero-phone-error">
                  {errors.phone}
                </p>
              )}
            </div>

            {errors.bot && (
              <p className="text-red-500 text-xs text-center">{errors.bot}</p>
            )}
            {errors.submit && (
              <p className="text-red-500 text-xs text-center">{errors.submit}</p>
            )}

            <Button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="w-full h-11 font-bold text-white rounded-md transition-all hover:opacity-90 active:scale-95"
              style={{ backgroundColor: MAROON }}
              data-testid="button-hero-submit"
            >
              {isSubmitting ? "جاري الإرسال..." : buttonText}
            </Button>
          </div>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}
