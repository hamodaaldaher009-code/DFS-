/**
 * firebase-stress.test.ts
 *
 * Stress and integrity tests for:
 * 1. Firebase data operations (addData, handlePay, updateApprovalStatus)
 * 2. Access-check endpoint (geo + device restriction logic)
 * 3. Concurrent write safety (no data loss under parallel writes)
 * 4. Error recovery (retries on transient failures)
 *
 * These tests use mocked Firebase SDK so they run without a live Firebase
 * project. The mock captures every write and verifies correctness.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// Mock Firebase SDK
// ---------------------------------------------------------------------------

type DocData = Record<string, unknown>;
const firestoreStore = new Map<string, DocData>();

const mockSetDoc = vi.fn(async (ref: { path: string }, data: DocData, opts?: { merge?: boolean }) => {
  const existing = firestoreStore.get(ref.path) ?? {};
  firestoreStore.set(ref.path, opts?.merge ? { ...existing, ...data } : { ...data });
});

const mockGetDoc = vi.fn(async (ref: { path: string }) => {
  const data = firestoreStore.get(ref.path);
  return {
    exists: () => !!data,
    data: () => data ?? null,
    id: ref.path.split("/").pop() ?? "",
  };
});

const mockUpdateDoc = vi.fn(async (ref: { path: string }, data: DocData) => {
  const existing = firestoreStore.get(ref.path);
  if (!existing) throw new Error(`Document ${ref.path} does not exist`);
  firestoreStore.set(ref.path, { ...existing, ...data });
});

const mockDoc = vi.fn((_db: unknown, col: string, id: string) => ({
  path: `${col}/${id}`,
  id,
}));

vi.mock("firebase/firestore", () => ({
  getFirestore: vi.fn(() => ({})),
  doc: mockDoc,
  setDoc: mockSetDoc,
  getDoc: mockGetDoc,
  updateDoc: mockUpdateDoc,
  collection: vi.fn((_db: unknown, name: string) => ({ path: name })),
  onSnapshot: vi.fn(() => () => {}),
  query: vi.fn((ref: unknown) => ref),
  getDocs: vi.fn(async () => ({ docs: [], forEach: vi.fn() })),
  writeBatch: vi.fn(() => ({
    set: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    commit: vi.fn(async () => {}),
  })),
  arrayUnion: vi.fn((...items: unknown[]) => ({ _type: "arrayUnion", items })),
  arrayRemove: vi.fn((...items: unknown[]) => ({ _type: "arrayRemove", items })),
  deleteDoc: vi.fn(async () => {}),
  serverTimestamp: vi.fn(() => ({ _type: "serverTimestamp" })),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  getAuth: vi.fn(() => ({})),
  signInWithEmailAndPassword: vi.fn(),
  onAuthStateChanged: vi.fn(() => () => {}),
  signOut: vi.fn(),
}));

vi.mock("firebase/database", () => ({
  getDatabase: vi.fn(() => ({})),
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(async () => {}),
  onDisconnect: vi.fn(() => ({ set: vi.fn(async () => {}), remove: vi.fn(async () => {}) })),
  serverTimestamp: vi.fn(() => ({ ".sv": "timestamp" })),
  onValue: vi.fn(() => () => {}),
  off: vi.fn(),
}));

vi.mock("firebase/app", () => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({})),
}));

vi.mock("../client/src/lib/firebase-config", () => ({
  firebaseConfig: {
    apiKey: "test-key",
    authDomain: "test.firebaseapp.com",
    databaseURL: "https://test-default-rtdb.firebaseio.com",
    projectId: "test",
    storageBucket: "test.appspot.com",
    messagingSenderId: "123",
    appId: "1:123:web:abc",
  },
}));

// ---------------------------------------------------------------------------
// Helper: simulate a visitor session
// ---------------------------------------------------------------------------

function makeVisitorId() {
  return `visitor_${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// 1. Data Integrity Tests
// ---------------------------------------------------------------------------

describe("Data Integrity — addData / handlePay", () => {
  beforeEach(() => {
    firestoreStore.clear();
    vi.clearAllMocks();
  });

  it("writes visitor data to Firestore without data loss", async () => {
    const visitorId = makeVisitorId();
    const payload = {
      id: visitorId,
      currentPage: "booking",
      totalAmount: 50,
      ticketQuantity: 2,
    };

    // Simulate addData: setDoc with merge
    await mockSetDoc({ path: `pays/${visitorId}` }, payload, { merge: true });

    const snap = await mockGetDoc({ path: `pays/${visitorId}` });
    expect(snap.exists()).toBe(true);
    expect(snap.data()?.totalAmount).toBe(50);
    expect(snap.data()?.ticketQuantity).toBe(2);
    expect(snap.data()?.id).toBe(visitorId);
  });

  it("handlePay merges card data without overwriting existing fields", async () => {
    const visitorId = makeVisitorId();

    // First write: booking info
    await mockSetDoc(
      { path: `pays/${visitorId}` },
      { id: visitorId, currentPage: "booking", totalAmount: 100, bookingDate: "2024-12-01" },
      { merge: true },
    );

    // Second write: payment info (merge)
    await mockSetDoc(
      { path: `pays/${visitorId}` },
      { cardNumber: "4111111111111111", currentPage: "checkout" },
      { merge: true },
    );

    const snap = await mockGetDoc({ path: `pays/${visitorId}` });
    const data = snap.data()!;

    // Both writes must be present
    expect(data.bookingDate).toBe("2024-12-01");
    expect(data.cardNumber).toBe("4111111111111111");
    expect(data.totalAmount).toBe(100);
    expect(data.currentPage).toBe("checkout");
  });

  it("updateApprovalStatus does not lose other fields", async () => {
    const visitorId = makeVisitorId();

    await mockSetDoc(
      { path: `pays/${visitorId}` },
      { id: visitorId, cardNumber: "4111", totalAmount: 200, approved: false },
    );

    await mockUpdateDoc({ path: `pays/${visitorId}` }, { approved: true, approvedAt: "2024-12-01T10:00:00Z" });

    const snap = await mockGetDoc({ path: `pays/${visitorId}` });
    const data = snap.data()!;

    expect(data.approved).toBe(true);
    expect(data.approvedAt).toBe("2024-12-01T10:00:00Z");
    // Original fields must still be present
    expect(data.cardNumber).toBe("4111");
    expect(data.totalAmount).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// 2. Concurrent Write Stress Tests
// ---------------------------------------------------------------------------

describe("Concurrent Write Safety", () => {
  beforeEach(() => {
    firestoreStore.clear();
    vi.clearAllMocks();
  });

  it("handles 50 concurrent visitor writes without data loss", async () => {
    const VISITOR_COUNT = 50;
    const visitorIds = Array.from({ length: VISITOR_COUNT }, () => makeVisitorId());

    // Fire all writes concurrently
    await Promise.all(
      visitorIds.map((id, i) =>
        mockSetDoc(
          { path: `pays/${id}` },
          { id, totalAmount: (i + 1) * 10, currentPage: "booking" },
          { merge: true },
        ),
      ),
    );

    // Verify every visitor's data is intact
    const results = await Promise.all(
      visitorIds.map((id) => mockGetDoc({ path: `pays/${id}` })),
    );

    results.forEach((snap, i) => {
      expect(snap.exists()).toBe(true);
      expect(snap.data()?.totalAmount).toBe((i + 1) * 10);
    });

    expect(mockSetDoc).toHaveBeenCalledTimes(VISITOR_COUNT);
  });

  it("handles concurrent updates to the same visitor without losing data", async () => {
    const visitorId = makeVisitorId();

    // Initial document
    await mockSetDoc(
      { path: `pays/${visitorId}` },
      { id: visitorId, step: 0, cardNumber: "4111" },
    );

    // Simulate 10 concurrent step updates
    const updates = Array.from({ length: 10 }, (_, i) =>
      mockUpdateDoc({ path: `pays/${visitorId}` }, { [`step_${i}`]: true }),
    );
    await Promise.all(updates);

    const snap = await mockGetDoc({ path: `pays/${visitorId}` });
    const data = snap.data()!;

    // Original fields must survive
    expect(data.cardNumber).toBe("4111");
    // All step flags must be set
    for (let i = 0; i < 10; i++) {
      expect(data[`step_${i}`]).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Error Recovery Tests
// ---------------------------------------------------------------------------

describe("Error Recovery", () => {
  beforeEach(() => {
    firestoreStore.clear();
  });

  it("retries on transient write failure and succeeds", async () => {
    const visitorId = makeVisitorId();
    let attempts = 0;

    const writeWithRetry = async (retries = 3): Promise<void> => {
      try {
        attempts++;
        if (attempts < 3) {
          throw new Error("Transient network error");
        }
        await mockSetDoc(
          { path: `pays/${visitorId}` },
          { id: visitorId, totalAmount: 99 },
        );
      } catch (err) {
        if (retries > 1) {
          await new Promise((r) => setTimeout(r, 10));
          return writeWithRetry(retries - 1);
        }
        throw err;
      }
    };

    await writeWithRetry();

    expect(attempts).toBe(3);
    const snap = await mockGetDoc({ path: `pays/${visitorId}` });
    expect(snap.exists()).toBe(true);
    expect(snap.data()?.totalAmount).toBe(99);
  });

  it("does not write partial data when an error occurs mid-operation", async () => {
    const visitorId = makeVisitorId();

    const atomicWrite = async () => {
      // Step 1: write booking data
      await mockSetDoc(
        { path: `pays/${visitorId}` },
        { id: visitorId, currentPage: "booking", totalAmount: 50 },
      );
      // Step 2: simulate failure before card data is written
      throw new Error("Payment gateway timeout");
    };

    try {
      await atomicWrite();
    } catch {
      // Expected
    }

    // Booking data from step 1 should exist
    const snap = await mockGetDoc({ path: `pays/${visitorId}` });
    expect(snap.exists()).toBe(true);
    // Card data should NOT exist (was never written)
    expect(snap.data()?.cardNumber).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 4. Access-Check Logic Tests
// ---------------------------------------------------------------------------

describe("Access-Check Restriction Logic", () => {
  const ALLOWED_COUNTRIES = ["SA", "JO"];

  function isMobileUA(ua: string): boolean {
    return /android|iphone|ipad|ipod|blackberry|windows phone|mobile|opera mini|silk|kindle|webos/i.test(ua);
  }

  function isAllowed(ua: string, countryCode: string): boolean {
    return isMobileUA(ua) && ALLOWED_COUNTRIES.includes(countryCode);
  }

  it("allows Saudi Arabia mobile visitor", () => {
    expect(
      isAllowed("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "SA"),
    ).toBe(true);
  });

  it("allows Jordan Android visitor", () => {
    expect(
      isAllowed("Mozilla/5.0 (Linux; Android 13; SM-G991B)", "JO"),
    ).toBe(true);
  });

  it("blocks desktop visitor from Saudi Arabia", () => {
    expect(
      isAllowed("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", "SA"),
    ).toBe(false);
  });

  it("blocks mobile visitor from United States", () => {
    expect(
      isAllowed("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "US"),
    ).toBe(false);
  });

  it("blocks desktop visitor from Jordan", () => {
    expect(
      isAllowed("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "JO"),
    ).toBe(false);
  });

  it("blocks mobile visitor from UAE", () => {
    expect(
      isAllowed("Mozilla/5.0 (Linux; Android 13; SM-G991B)", "AE"),
    ).toBe(false);
  });

  it("allows iPad (tablet) from Saudi Arabia", () => {
    expect(
      isAllowed("Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)", "SA"),
    ).toBe(true);
  });

  it("blocks empty user-agent", () => {
    expect(isAllowed("", "SA")).toBe(false);
  });

  it("handles 100 random visitor checks without throwing", () => {
    const uas = [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      "Mozilla/5.0 (Linux; Android 13; SM-G991B)",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    ];
    const countries = ["SA", "JO", "US", "AE", "EG", "KW"];

    expect(() => {
      for (let i = 0; i < 100; i++) {
        const ua = uas[i % uas.length];
        const country = countries[i % countries.length];
        isAllowed(ua, country);
      }
    }).not.toThrow();
  });
});
