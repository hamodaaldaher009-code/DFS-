// Re-exports from the real Firebase Firestore SDK.
// This file replaces the old Supabase-backed Firestore shim.

export {
  getFirestore,
  doc,
  collection,
  query,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  writeBatch,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  where,
  orderBy,
  limit,
  type DocumentReference,
  type CollectionReference,
  type DocumentSnapshot,
  type QuerySnapshot,
  type QueryDocumentSnapshot,
} from "firebase/firestore";

export { getDb as db } from "../firebase";
