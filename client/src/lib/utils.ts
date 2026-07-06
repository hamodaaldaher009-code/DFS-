import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// Re-export presence helper so pages can import from "@/lib/utils"
export { setupOnlineStatus } from "./firebase";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
