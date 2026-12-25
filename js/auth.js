(() => {
  const client = () => window.supabaseClient;
  window.BuddyAuth = {
    async session() {
      if (!client()) return null;
      const { data, error } = await client().auth.getSession();
      if (error) throw error;
      return data.session;
    },
    async requireLogin() {
      const s = await this.session();
      if (!s) {
        const next = encodeURIComponent(location.pathname + location.search);
        location.href = "/login.html?next=" + next;
        return null;
      }
      return s;
    },
    async register(email, password, name, username) {
      if (!client()) throw new Error("Supabase is not configured.");
      return client().auth.signUp({email, password, options:{data:{full_name:name, username}}});
    },
    async login(email, password) {
      if (!client()) throw new Error("Supabase is not configured.");
      return client().auth.signInWithPassword({email, password});
    },
    async resetPasswordForEmail(email) {
      if (!client()) throw new Error("Supabase is not configured.");
      const redirectTo = new URL("/reset-password.html", location.origin).toString();
      return client().auth.resetPasswordForEmail(email, {redirectTo});
    },
    async updatePassword(password) {
      if (!client()) throw new Error("Supabase is not configured.");
      return client().auth.updateUser({password});
    },
    async logout() {
      if (client()) await client().auth.signOut();
      location.href = "/login.html";
    }
  };
})();