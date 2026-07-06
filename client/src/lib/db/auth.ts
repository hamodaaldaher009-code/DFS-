// Firebase Auth helpers — thin wrappers used by login.tsx and dashboard.tsx
export { loginUser, logoutUser, onAuthStateChanged, auth } from "@/lib/firebase";
export type { User } from "@/lib/firebase";
