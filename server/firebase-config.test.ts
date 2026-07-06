import { describe, expect, it } from "vitest";

describe("Firebase environment variables", () => {
  it("VITE_FIREBASE_API_KEY is set and non-empty", () => {
    const key = process.env.VITE_FIREBASE_API_KEY;
    expect(key).toBeTruthy();
    expect(key).toContain("AIzaSy");
  });

  it("VITE_FIREBASE_PROJECT_ID is set to drd-new", () => {
    const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
    expect(projectId).toBe("drd-new");
  });

  it("VITE_FIREBASE_DATABASE_URL is set and points to drd-new", () => {
    const dbUrl = process.env.VITE_FIREBASE_DATABASE_URL;
    expect(dbUrl).toBeTruthy();
    expect(dbUrl).toContain("drd-new");
  });

  it("VITE_FIREBASE_AUTH_DOMAIN is set and points to drd-new", () => {
    const authDomain = process.env.VITE_FIREBASE_AUTH_DOMAIN;
    expect(authDomain).toBeTruthy();
    expect(authDomain).toContain("drd-new");
  });

  it("VITE_FIREBASE_APP_ID is set and non-empty", () => {
    const appId = process.env.VITE_FIREBASE_APP_ID;
    expect(appId).toBeTruthy();
    expect(appId).toContain("278382775396");
  });
});
