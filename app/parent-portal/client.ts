import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { projectUrl } from "../grant-tracker/client";

let client: SupabaseClient | undefined;
export function getParentClient() {
  if (typeof window === "undefined") throw new Error("Sign-in requires a browser.");
  client ??= createClient(projectUrl, "sb_publishable_7faanD-Y_384Flwtj81gcg_zvHAUdpQ", {
    auth: { storage: window.sessionStorage, storageKey: "fom-family-session", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}
