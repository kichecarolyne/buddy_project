/* Buddy Supabase setup. The publishable key is designed for browser use.
   Keep database access protected with Supabase Row Level Security policies. */
window.BUDDY_CONFIG = {
  supabaseUrl: "https://icoldbzydzxgpiobacbz.supabase.co",
  supabasePublishableKey: "sb_publishable_vz_c1jZsLXsGIFWNDlXQkg_fB5U2u3c"
};

(function () {
  const config = window.BUDDY_CONFIG;
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("Supabase library did not load. Check the Supabase CDN script.");
    return;
  }

  // Avoid creating multiple clients if another page script has already initialized it.
  if (window.supabaseClient) return;

  window.supabaseClient = window.supabase.createClient(
    config.supabaseUrl,
    config.supabasePublishableKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: window.localStorage
      }
    }
  );
  console.info("Buddy Supabase client initialized.");
})();
