import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// This is a public browser key. Database access is protected by the RLS
// policies in supabase/mentorship-portal-setup.sql.
const projectUrl = "https://jfbxmmsidkljpecktusy.supabase.co";
const publishableKey = "sb_publishable_7faanD-Y_384Flwtj81gcg_zvHAUdpQ";

let client: SupabaseClient | undefined;
let publicApplicationClient: SupabaseClient | undefined;

// Public forms should not wait on or change a staff/student portal session.
export function getPublicApplicationClient() {
  if (typeof window === "undefined") {
    throw new Error("Applications need a browser.");
  }
  publicApplicationClient ??= createClient(projectUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return publicApplicationClient;
}

export function getMentorshipClient() {
  if (typeof window === "undefined") {
    throw new Error("Mentorship sign-in needs a browser.");
  }

  client ??= createClient(projectUrl, publishableKey, {
    auth: {
      storage: window.localStorage,
      storageKey: "fom-mentorship-session",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return client;
}
