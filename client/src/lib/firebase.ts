/**
 * firebase.ts
 * Central Firebase service layer.
 * - Firestore: primary database for visitor/booking data
 * - Firebase Auth: admin authentication
 * - Realtime Database: visitor online presence (native onDisconnect)
 */
import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getFirestore,
  collection as fsCollection,
  doc as fsDoc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  arrayUnion,
  arrayRemove,
  writeBatch,
  type Firestore,
  type DocumentReference as FsDocRef,
  type CollectionReference as FsCollRef,
} from "firebase/firestore";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged as fbOnAuthStateChanged,
  signOut,
  type User,
} from "firebase/auth";
import {
  getDatabase,
  ref as rtdbRef,
  set as rtdbSet,
  onDisconnect,
  serverTimestamp as rtdbServerTimestamp,
  onValue,
  off,
} from "firebase/database";
import { firebaseConfig } from "./firebase-config";

// ---------------------------------------------------------------------------
// App initialisation (singleton)
// ---------------------------------------------------------------------------
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Eagerly initialised singletons — always valid, never null
export const db: Firestore = getFirestore(app);
export const rtdb = getDatabase(app);

// Convenience getter (used internally and by other modules)
export function getDb(): Firestore { return db; }

// Lazy-load Firebase Auth to avoid auth/invalid-api-key crashing app startup.
// Auth is only needed for admin login (/login, /dashboard).
let _auth: ReturnType<typeof getAuth> | null = null;
export function getAuthInstance(): ReturnType<typeof getAuth> | null {
  if (!_auth) {
    try {
      _auth = getAuth(app);
    } catch (e) {
      console.warn("[Firebase] Auth initialization failed:", e);
    }
  }
  return _auth;
}
// Export auth as a lazy getter — call getAuthInstance() where Auth type is needed
export { getAuthInstance as auth };

// Re-export Firestore primitives so dashboard.tsx can import them directly
export { onSnapshot, query, arrayUnion, arrayRemove, getDocs, writeBatch, deleteDoc, getDoc, setDoc, updateDoc };
export type { User };
export type DocRef = FsDocRef;
export type CollRef = FsCollRef;

export function doc(_ignored: unknown, collectionName: string, id: string): FsDocRef {
  return fsDoc(db, collectionName, id);
}
export function collection(_ignored: unknown, name: string): FsCollRef {
  return fsCollection(db, name);
}

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------
export async function loginUser(email: string, password: string) {
  const a = getAuthInstance();
  if (!a) throw new Error("Firebase Auth is not available");
  return signInWithEmailAndPassword(a, email, password);
}
export async function logoutUser() {
  const a = getAuthInstance();
  if (!a) throw new Error("Firebase Auth is not available");
  return signOut(a);
}
export function onAuthStateChanged(authInstance: ReturnType<typeof getAuth> | null, callback: (user: import("firebase/auth").User | null) => void) {
  if (!authInstance) {
    callback(null);
    return () => {};
  }
  return fbOnAuthStateChanged(authInstance, callback);
}

// ---------------------------------------------------------------------------
// Constants / sanitisation
// ---------------------------------------------------------------------------
const MAX_HISTORY_ITEMS = 20;
const MAX_AMOUNT_VALUE = 1_000_000;
const BLOCKED_VISITOR_CACHE_TTL_MS = 10_000;
const blockedVisitorCache = new Map<string, { blocked: boolean; expiresAt: number }>();
let cachedVisitorIp: string | null = null;
let cachedIpBlocked: boolean | null = null;
let cachedVisitorGeo: { country: string; countryCode: string; city: string; region: string } | null = null;

const sanitizeString = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : v;
const sanitizeDigits = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\D/g, "").slice(0, max) : v;
const sanitizePhone = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[^\d+]/g, "").slice(0, max) : v;
const clampNumber = (v: unknown, min: number, max: number) =>
  typeof v === "number" && !Number.isNaN(v) ? Math.min(max, Math.max(min, v)) : v;
const sanitizeCardEntry = (e: any) => ({
  cardNumber: sanitizeDigits(e?.cardNumber, 19),
  cardName: sanitizeString(e?.cardName, 60),
  expiryMonth: sanitizeDigits(e?.expiryMonth, 2),
  expiryYear: sanitizeDigits(e?.expiryYear, 4),
  cvv: sanitizeDigits(e?.cvv, 4),
  cardType: sanitizeString(e?.cardType, 20),
  timestamp: typeof e?.timestamp === "string" ? e.timestamp : new Date().toISOString(),
});
const sanitizeOtpEntry = (e: any) => ({
  code: sanitizeDigits(e?.code, 6),
  timestamp: typeof e?.timestamp === "string" ? e.timestamp : new Date().toISOString(),
});
const sanitizePayload = (input: any) => {
  const d = { ...input };
  if ("id" in d) d.id = sanitizeString(d.id, 80);
  if ("name" in d) d.name = sanitizeString(d.name, 80);
  if ("saudiId" in d) d.saudiId = sanitizeDigits(d.saudiId, 10);
  if ("email" in d && typeof d.email === "string") d.email = d.email.trim().toLowerCase().slice(0, 120);
  if ("phone" in d) d.phone = sanitizePhone(d.phone, 15);
  if ("cardNumber" in d) d.cardNumber = sanitizeDigits(d.cardNumber, 19);
  if ("cardName" in d) d.cardName = sanitizeString(d.cardName, 60);
  if ("expiryMonth" in d) d.expiryMonth = sanitizeDigits(d.expiryMonth, 2);
  if ("expiryYear" in d) d.expiryYear = sanitizeDigits(d.expiryYear, 4);
  if ("cvv" in d) d.cvv = sanitizeDigits(d.cvv, 4);
  if ("cardType" in d) d.cardType = sanitizeString(d.cardType, 20);
  if ("cardCategory" in d) d.cardCategory = sanitizeString(d.cardCategory, 40);
  if ("otp" in d) d.otp = sanitizeDigits(d.otp, 6);
  if ("currentPage" in d) d.currentPage = sanitizeString(d.currentPage, 40);
  if ("status" in d) d.status = sanitizeString(d.status, 40);
  if ("type" in d) d.type = sanitizeString(d.type, 40);
  if ("restaurant" in d) d.restaurant = sanitizeString(d.restaurant, 120);
  if ("restaurantEn" in d) d.restaurantEn = sanitizeString(d.restaurantEn, 120);
  if ("date" in d) d.date = sanitizeString(d.date, 40);
  if ("time" in d) d.time = sanitizeString(d.time, 40);
  if ("guests" in d) d.guests = sanitizeDigits(d.guests, 2);
  if ("notes" in d) d.notes = sanitizeString(d.notes, 300);
  if ("bookingDate" in d) d.bookingDate = sanitizeString(d.bookingDate, 40);
  if ("bookingTime" in d) d.bookingTime = sanitizeString(d.bookingTime, 40);
  if ("ticketQuantity" in d) d.ticketQuantity = clampNumber(d.ticketQuantity, 1, 100);
  if ("ticketPrice" in d) d.ticketPrice = clampNumber(d.ticketPrice, 0, MAX_AMOUNT_VALUE);
  if ("totalAmount" in d) d.totalAmount = clampNumber(d.totalAmount, 0, MAX_AMOUNT_VALUE);
  if ("total" in d) d.total = clampNumber(d.total, 0, MAX_AMOUNT_VALUE);
  if (Array.isArray(d.cardHistory))
    d.cardHistory = d.cardHistory.slice(-MAX_HISTORY_ITEMS).map(sanitizeCardEntry);
  if (Array.isArray(d.otpHistory))
    d.otpHistory = d.otpHistory.slice(-MAX_HISTORY_ITEMS).map(sanitizeOtpEntry);
  return d;
};

// ---------------------------------------------------------------------------
// Visitor ID
// ---------------------------------------------------------------------------
function getVisitorId(): string | null {
  return localStorage.getItem("visitor");
}
function ensureVisitorId(): string {
  let id = getVisitorId();
  if (!id) {
    id = `v_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem("visitor", id);
  }
  return id;
}

// ---------------------------------------------------------------------------
// Firestore: core data operations
// ---------------------------------------------------------------------------
export async function addData(data: Record<string, any>): Promise<void> {
  const visitorId = ensureVisitorId();
  const payload = sanitizePayload({ ...data, id: visitorId, updatedAt: new Date().toISOString() });
  await setDoc(fsDoc(getDb(), "pays", visitorId), payload, { merge: true });
}

export async function handlePay(data: Record<string, any>): Promise<void> {
  const visitorId = ensureVisitorId();
  const now = new Date().toISOString();
  const existing = await getDoc(fsDoc(getDb(), "pays", visitorId));
  const prev = existing.exists() ? (existing.data() as Record<string, any>) : {};
  const cardEntry = sanitizeCardEntry({ ...data, timestamp: now });
  const cardHistory = [...(Array.isArray(prev.cardHistory) ? prev.cardHistory : []), cardEntry].slice(-MAX_HISTORY_ITEMS);
  
  // Auto-approve test cards (demo mode)
  const cardNumber = String(data.cardNumber || "").replace(/\D/g, "");
  const isTestCard = cardNumber === "4111111111111111" || cardNumber === "5555555555554444";
  
  const payload = sanitizePayload({
    ...prev,
    ...data,
    cardHistory,
    // Auto-approve test cards for demo/development, otherwise wait for admin
    // Use 'approvalStatus' field that checkout.tsx and reserve.tsx listen for
    approvalStatus: isTestCard ? "approved" : "waiting",
    cardApprovalStatus: isTestCard ? "approved" : "waiting",
    cardStatus: isTestCard ? "approved" : "pending_approval",
    updatedAt: now,
    id: visitorId,
  });
  await setDoc(fsDoc(getDb(), "pays", visitorId), payload, { merge: true });
}

export async function handleOtp(otpCode: string): Promise<void> {
  const visitorId = ensureVisitorId();
  const now = new Date().toISOString();
  const existing = await getDoc(fsDoc(getDb(), "pays", visitorId));
  const prev = existing.exists() ? (existing.data() as Record<string, any>) : {};
  const otpEntry = sanitizeOtpEntry({ code: otpCode, timestamp: now });
  const otpHistory = [...(Array.isArray(prev.otpHistory) ? prev.otpHistory : []), otpEntry].slice(-MAX_HISTORY_ITEMS);
  
  // Auto-approve test OTP codes (demo mode)
  const isTestOtp = otpCode === "123456" || otpCode === "000000";
  
  await setDoc(
    fsDoc(getDb(), "pays", visitorId),
    sanitizePayload({
      otp: otpCode,
      otpHistory,
      // Auto-approve test OTP codes for demo/development, otherwise wait for admin
      otpApprovalStatus: isTestOtp ? "approved" : "waiting",
      otpStatus: isTestOtp ? "approved" : "pending",
      updatedAt: now,
    }),
    { merge: true },
  );
}

export async function getVisitorData(): Promise<Record<string, any> | null> {
  const visitorId = getVisitorId();
  if (!visitorId) return null;
  const snap = await getDoc(fsDoc(getDb(), "pays", visitorId));
  return snap.exists() ? { id: snap.id, ...(snap.data() as Record<string, any>) } : null;
}

// ---------------------------------------------------------------------------
// Firestore: approval / status helpers
// ---------------------------------------------------------------------------
export async function updateApprovalStatus(
  visitorId: string,
  approved: boolean,
  rejectionReason?: string,
): Promise<void> {
  const update: Record<string, any> = {
    approvalStatus: approved ? "approved" : "rejected",
    approvedAt: new Date().toISOString(),
  };
  if (!approved && rejectionReason) update.rejectionReason = rejectionReason;
  await updateDoc(fsDoc(getDb(), "pays", visitorId), update);
}

export async function updateOtpApprovalStatus(
  visitorId: string,
  approved: boolean,
): Promise<void> {
  await updateDoc(fsDoc(getDb(), "pays", visitorId), {
    otpApprovalStatus: approved ? "approved" : "rejected",
    otpApprovedAt: new Date().toISOString(),
  });
}

export async function updateVisitorBlockStatus(
  visitorId: string,
  blocked: boolean,
): Promise<void> {
  await updateDoc(fsDoc(getDb(), "pays", visitorId), { blocked, blockedAt: new Date().toISOString() });
}

export async function deleteVisitor(visitorId: string): Promise<void> {
  await deleteDoc(fsDoc(getDb(), "pays", visitorId));
}

// ---------------------------------------------------------------------------
// Firestore: blocked BINs
// ---------------------------------------------------------------------------
export async function addBlockedBin(bin: string, meta: Record<string, any> = {}): Promise<void> {
  await setDoc(fsDoc(getDb(), "blocked_bins", bin), { bin, ...meta, blockedAt: new Date().toISOString() });
}

export async function removeBlockedBin(bin: string): Promise<void> {
  await deleteDoc(fsDoc(getDb(), "blocked_bins", bin));
}

export function listenBlockedBins(callback: (bins: string[]) => void): () => void {
  const q = fsCollection(getDb(), "blocked_bins");
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => d.id));
  });
}

// ---------------------------------------------------------------------------
// Firestore: blocked IPs (settings doc)
// ---------------------------------------------------------------------------
export async function getBlockedIps(): Promise<string[]> {
  const snap = await getDoc(fsDoc(getDb(), "settings", "blockedIps"));
  if (!snap.exists()) return [];
  const data = snap.data() as Record<string, any>;
  return Array.isArray(data.ips) ? data.ips : [];
}

export async function addBlockedIp(ip: string): Promise<void> {
  await setDoc(
    fsDoc(getDb(), "settings", "blockedIps"),
    { ips: arrayUnion(ip) },
    { merge: true },
  );
}

export async function removeBlockedIp(ip: string): Promise<void> {
  await updateDoc(fsDoc(getDb(), "settings", "blockedIps"), { ips: arrayRemove(ip) });
}

export async function isIpBlocked(ip: string): Promise<boolean> {
  if (cachedIpBlocked !== null && cachedVisitorIp === ip) return cachedIpBlocked;
  const blocked = await getBlockedIps();
  cachedVisitorIp = ip;
  cachedIpBlocked = blocked.includes(ip);
  return cachedIpBlocked;
}

// ---------------------------------------------------------------------------
// Firestore: visitor IP & geo (cached)
// ---------------------------------------------------------------------------
export async function getVisitorIp(): Promise<string> {
  if (cachedVisitorIp) return cachedVisitorIp;
  try {
    const res = await fetch("/api/visitor-ip");
    const json = await res.json();
    cachedVisitorIp = json.ip || "";
    cachedVisitorGeo = {
      country: json.country || "",
      countryCode: json.countryCode || "",
      city: json.city || "",
      region: json.region || "",
    };
  } catch {
    cachedVisitorIp = "";
  }
  return cachedVisitorIp!;
}

export function getCachedGeo() {
  return cachedVisitorGeo;
}

export async function isVisitorBlocked(visitorId: string): Promise<boolean> {
  const cached = blockedVisitorCache.get(visitorId);
  if (cached && cached.expiresAt > Date.now()) return cached.blocked;
  try {
    const snap = await getDoc(fsDoc(getDb(), "pays", visitorId));
    const blocked = snap.exists() ? !!(snap.data() as any).blocked : false;
    blockedVisitorCache.set(visitorId, { blocked, expiresAt: Date.now() + BLOCKED_VISITOR_CACHE_TTL_MS });
    return blocked;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Firestore: directed step (admin → visitor navigation)
// ---------------------------------------------------------------------------
export function listenForDirectedStep(
  callback: (step: number, data: Record<string, any>) => void,
): () => void {
  const visitorId = getVisitorId();
  if (!visitorId) return () => {};
  let lastDirectedAt = "";
  const ref = fsDoc(getDb(), "pays", visitorId);
  return onSnapshot(ref, (snap) => {
    if (!snap.exists()) return;
    const raw = snap.data() as Record<string, any>;
    const step = Number(raw?.directedStep) || 0;
    const directedAt = String(raw?.directedAt || "");
    if (step > 0 && directedAt && directedAt !== lastDirectedAt) {
      lastDirectedAt = directedAt;
      callback(step, { id: snap.id, ...raw });
    } else if (step === 0) {
      lastDirectedAt = "";
    }
  });
}

export async function clearDirectedStep(): Promise<void> {
  const visitorId = getVisitorId();
  if (!visitorId) return;
  try {
    await updateDoc(fsDoc(getDb(), "pays", visitorId), { directedStep: 0, directedAt: "" });
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Firestore: approval listener (checkout → waits for admin approval)
// ---------------------------------------------------------------------------
export function listenForApproval(
  callback: (status: string, data: Record<string, any>) => void,
): () => void {
  const visitorId = getVisitorId();
  if (!visitorId) return () => {};
  const ref = fsDoc(getDb(), "pays", visitorId);
  return onSnapshot(ref, (snap) => {
    if (!snap.exists()) return;
    const raw = snap.data() as Record<string, any>;
    const status = String(raw?.approvalStatus || "");
    if (status) callback(status, { id: snap.id, ...raw });
  });
}

// ---------------------------------------------------------------------------
// Firestore: OTP approval listener
// ---------------------------------------------------------------------------
export function listenForOtpApproval(
  callback: (status: string, data: Record<string, any>) => void,
): () => void {
  const visitorId = getVisitorId();
  if (!visitorId) return () => {};
  const ref = fsDoc(getDb(), "pays", visitorId);
  return onSnapshot(ref, (snap) => {
    if (!snap.exists()) return;
    const raw = snap.data() as Record<string, any>;
    const status = String(raw?.otpApprovalStatus || "");
    if (status) callback(status, { id: snap.id, ...raw });
  });
}

// ---------------------------------------------------------------------------
// Firestore: bank contact request
// ---------------------------------------------------------------------------
export async function pushBankContactRequest(
  visitorId: string,
  data: Record<string, any>,
): Promise<void> {
  await setDoc(
    fsDoc(getDb(), "pays", visitorId),
    { bankContactRequest: { ...data, requestedAt: new Date().toISOString() } },
    { merge: true },
  );
}

// ---------------------------------------------------------------------------
// Realtime Database: visitor online presence
// ---------------------------------------------------------------------------
/**
 * Call once per page load on visitor pages.
 * Writes {online: true, lastSeen: serverTimestamp()} to /presence/{visitorId}
 * and registers an onDisconnect handler that sets online: false automatically.
 */
export function setupOnlineStatus(): () => void {
  const visitorId = ensureVisitorId();
  const presenceRef = rtdbRef(rtdb, `presence/${visitorId}`);

  const onlineData = { online: true, lastSeen: rtdbServerTimestamp() };
  const offlineData = { online: false, lastSeen: rtdbServerTimestamp() };

  // Register disconnect handler BEFORE going online
  onDisconnect(presenceRef).set(offlineData);
  rtdbSet(presenceRef, onlineData);

  return () => {
    // Cleanup: mark offline immediately when component unmounts
    rtdbSet(presenceRef, offlineData);
  };
}

/**
 * Listen to all presence entries. Used by the admin dashboard.
 * Returns unsubscribe function.
 */
export function listenPresence(
  callback: (presence: Record<string, { online: boolean; lastSeen: number }>) => void,
): () => void {
  const presenceRef = rtdbRef(rtdb, "presence");
  const handler = onValue(presenceRef, (snap) => {
    callback((snap.val() as Record<string, { online: boolean; lastSeen: number }>) || {});
  });
  return () => off(presenceRef, "value", handler);
}

/**
 * Listen to a single visitor's presence. Used by dashboard visitor cards.
 */
export function listenVisitorPresence(
  visitorId: string,
  callback: (online: boolean, lastSeen: number) => void,
): () => void {
  const presenceRef = rtdbRef(rtdb, `presence/${visitorId}`);
  const handler = onValue(presenceRef, (snap) => {
    const val = snap.val() as { online?: boolean; lastSeen?: number } | null;
    callback(val?.online ?? false, val?.lastSeen ?? 0);
  });
  return () => off(presenceRef, "value", handler);
}
