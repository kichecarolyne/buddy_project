(() => {
  const search = document.querySelector("#friendSearch");
  const clear = document.querySelector("#clearFriendSearch");
  const results = document.querySelector("#friendResults");
  const status = document.querySelector("#friendsStatus");
  if (!search || !results || !status) return;

  const db = () => window.supabaseClient;
  let userId;
  let debounceTimer;
  let requestId = 0;
  const membersById = new Map();
  const relationshipsById = new Map();

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle("error", isError);
  };

  const memberCard = (member, relationship) => {
    const card = document.createElement("article");
    card.className = "member-result";
    card.dataset.memberId = member.id;

    const avatar = document.createElement("img");
    avatar.src = member.avatar_url || "/assets/images/profiles/default-avatar.svg";
    avatar.alt = "";
    avatar.loading = "lazy";
    avatar.addEventListener("error", () => {
      avatar.src = "/assets/images/profiles/default-avatar.svg";
    }, {once: true});

    const details = document.createElement("span");
    const profileLink = document.createElement("a");
    profileLink.href = `/profile.html?id=${encodeURIComponent(member.id)}`;
    const name = document.createElement("strong");
    name.textContent = member.full_name || "Buddy member";
    profileLink.append(name);
    const username = document.createElement("small");
    username.textContent = `@${member.username || "member"} · ${member.is_private ? "Private profile" : "Public profile"}`;
    const bio = document.createElement("small");
    bio.textContent = member.bio || "";
    details.append(profileLink, username, bio);

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.followMember = "";
    const following = relationship?.status === "active";
    const requested = relationship?.status === "pending";
    button.textContent = following ? "Following" : requested ? "Requested" : relationship?.followsYou ? "Follow back" : "Follow";
    button.className = `btn${following || requested ? " secondary" : ""}`;
    button.setAttribute("aria-label", following
      ? `Unfollow ${member.full_name || "member"}`
      : requested
        ? `Cancel follow request to ${member.full_name || "member"}`
        : `Follow ${member.full_name || "member"}`);

    card.append(avatar, details, button);
    return card;
  };

  async function loadMembers() {
    const thisRequest = ++requestId;
    const term = search.value.trim().replace(/^@/, "").replace(/[^a-zA-Z0-9_ ]/g, " ").replace(/\s+/g, " ");
    if (term && term.length < 2) {
      results.replaceChildren();
      setStatus("Enter at least 2 characters to search.");
      return;
    }

    setStatus(term ? "Searching members…" : "Loading member suggestions…");
    results.replaceChildren();
    try {
      let query = db()
        .from("profiles")
        .select("id,full_name,username,bio,avatar_url,is_private")
        .neq("id", userId)
        .order("created_at", {ascending: false})
        .limit(25);
      if (term) query = query.or(`username.ilike.%${term}%,full_name.ilike.%${term}%`);

      const {data, error} = await query;
      if (error) throw error;
      if (thisRequest !== requestId) return;
      const members = data || [];
      membersById.clear();
      relationshipsById.clear();
      members.forEach(member => membersById.set(member.id, member));

      const ids = members.map(member => member.id);
      if (ids.length) {
        const [following, followers] = await Promise.all([
          db().from("follows")
            .select("following_id,status")
            .eq("follower_id", userId)
            .in("following_id", ids),
          db().from("follows")
            .select("follower_id,status")
            .eq("following_id", userId)
            .in("follower_id", ids)
        ]);
        if (following.error) throw following.error;
        if (followers.error) throw followers.error;
        if (thisRequest !== requestId) return;
        (following.data || []).forEach(row => {
          relationshipsById.set(row.following_id, {status: row.status});
        });
        (followers.data || []).forEach(row => {
          const relationship = relationshipsById.get(row.follower_id) || {};
          relationship.followsYou = row.status === "active";
          relationshipsById.set(row.follower_id, relationship);
        });
      }

      members.forEach(member => {
        results.append(memberCard(member, relationshipsById.get(member.id)));
      });
      setStatus(members.length
        ? `${members.length} member${members.length === 1 ? "" : "s"} found.`
        : term ? "No members found. Try another name or username." : "No members to suggest yet.");
    } catch (error) {
      if (thisRequest !== requestId) return;
      setStatus(error.message || "Could not load members.", true);
    }
  }

  async function toggleFollow(button) {
    const card = button.closest("[data-member-id]");
    const member = membersById.get(card?.dataset.memberId);
    if (!member) return;
    button.disabled = true;
    try {
      const relationship = relationshipsById.get(member.id);
      let result;
      if (relationship?.status) {
        result = await db().from("follows").delete()
          .eq("follower_id", userId)
          .eq("following_id", member.id);
      } else {
        result = await db().from("follows").insert({
          follower_id: userId,
          following_id: member.id,
          status: member.is_private ? "pending" : "active"
        });
      }
      if (result.error) throw result.error;
      setStatus(relationship?.status === "pending"
        ? "Follow request cancelled."
        : relationship?.status === "active"
          ? "You unfollowed this member."
          : member.is_private ? "Follow request sent." : "You are now following this member.");
      await loadMembers();
    } catch (error) {
      setStatus(error.message || "Could not update this connection.", true);
      button.disabled = false;
    }
  }

  search.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(loadMembers, 300);
  });
  clear?.addEventListener("click", () => {
    search.value = "";
    search.focus();
    loadMembers();
  });
  results.addEventListener("click", event => {
    const button = event.target.closest("button[data-follow-member]");
    if (button) toggleFollow(button);
  });

  document.addEventListener("DOMContentLoaded", async () => {
    try {
      if (!db()) throw new Error("Supabase is not configured.");
      const {data, error} = await db().auth.getUser();
      if (error) throw error;
      if (!data.user) {
        location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
        return;
      }
      userId = data.user.id;
      await loadMembers();
    } catch (error) {
      setStatus(error.message || "Could not load members.", true);
    }
  });
})();
