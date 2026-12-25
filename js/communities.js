(() => {
  const db = () => {
    if (!window.supabaseClient) throw new Error("Supabase is not configured.");
    return window.supabaseClient;
  };
  const page = document.querySelector("[data-community-page]")?.dataset.communityPage;
  const params = new URLSearchParams(location.search);
  const communityId = params.get("id");
  const byId = id => document.getElementById(id);
  const setStatus = (element, text, isError = false) => {
    if (!element) return;
    element.textContent = text;
    element.classList.toggle("error", isError);
  };
  const requireUser = async () => {
    const session = await window.BuddyAuth.session();
    if (!session?.user) {
      location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
      return null;
    }
    return session.user;
  };
  const communityUrl = id => `/communities/community-details.html?id=${encodeURIComponent(id)}`;

  function makeCard(community, membership, userId) {
    const article = document.createElement("article");
    article.className = "card community-card";
    const heading = document.createElement("div");
    heading.className = "row between";
    const title = document.createElement("h2");
    title.textContent = community.name;
    const privacy = document.createElement("span");
    privacy.className = "pill";
    privacy.textContent = community.privacy === "private" ? "Private" : "Public";
    heading.append(title, privacy);

    const description = document.createElement("p");
    description.textContent = community.description || "No description yet.";
    const actions = document.createElement("div");
    actions.className = "row";
    const details = document.createElement("a");
    details.className = "btn secondary";
    details.href = communityUrl(community.id);
    details.textContent = "View community";
    actions.append(details);

    const isOwner = community.owner_id === userId || membership?.role === "owner";
    if (membership?.status === "active") {
      const state = document.createElement("span");
      state.className = "muted";
      state.textContent = isOwner ? "Owner" : "Member";
      actions.append(state);
      if (!isOwner) {
        const leave = document.createElement("button");
        leave.type = "button";
        leave.className = "btn outline";
        leave.textContent = "Leave";
        leave.addEventListener("click", () => changeMembership(community.id, "leave"));
        actions.append(leave);
      }
    } else if (membership?.status === "pending") {
      const pending = document.createElement("span");
      pending.className = "muted";
      pending.textContent = "Join request pending";
      actions.append(pending);
    } else if (community.privacy === "public") {
      const join = document.createElement("button");
      join.type = "button";
      join.className = "btn";
      join.textContent = "Join";
      join.addEventListener("click", () => changeMembership(community.id, "join"));
      actions.append(join);
    }

    article.append(heading, description, actions);
    return article;
  }

  async function changeMembership(id, action) {
    const buttons = document.querySelectorAll(".community-card button");
    const status = byId("communityStatus");
    try {
      const user = await requireUser();
      if (!user) return;
      buttons.forEach(button => { button.disabled = true; });
      setStatus(status, action === "join" ? "Joining community…" : "Leaving community…");
      if (action === "join") {
        const {error} = await db().from("community_members").insert({
          community_id: id,
          user_id: user.id,
          role: "member",
          status: "active"
        });
        if (error) throw error;
      } else {
        const {error} = await db()
          .from("community_members")
          .delete()
          .eq("community_id", id)
          .eq("user_id", user.id)
          .eq("role", "member");
        if (error) throw error;
      }
      await loadCommunityList();
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  async function loadCommunityList() {
    const host = byId("communityList");
    const status = byId("communityStatus");
    const user = await requireUser();
    if (!user) return;
    setStatus(status, "Loading communities…");
    host.replaceChildren();

    let rows = [];
    if (page === "mine") {
      const {data: memberships, error: membershipError} = await db()
        .from("community_members")
        .select("community_id,role,status,created_at")
        .eq("user_id", user.id)
        .in("status", ["active", "pending"])
        .order("created_at", {ascending: false});
      if (membershipError) throw membershipError;
      if (!memberships?.length) {
        setStatus(status, "You haven't joined any communities yet.");
        return;
      }
      const ids = memberships.map(row => row.community_id);
      const {data: communities, error} = await db()
        .from("communities")
        .select("id,name,description,privacy,owner_id,created_at")
        .in("id", ids)
        .order("created_at", {ascending: false});
      if (error) throw error;
      const membershipById = new Map(memberships.map(row => [row.community_id, row]));
      rows = (communities || []).map(community => ({
        community,
        membership: membershipById.get(community.id)
      }));
    } else {
      const {data: communities, error} = await db()
        .from("communities")
        .select("id,name,description,privacy,owner_id,created_at")
        .order("created_at", {ascending: false})
        .limit(200);
      if (error) throw error;
      const ids = (communities || []).map(row => row.id);
      const membershipsById = new Map();
      if (ids.length) {
        const {data: memberships, error: membershipError} = await db()
          .from("community_members")
          .select("community_id,role,status")
          .eq("user_id", user.id)
          .in("community_id", ids);
        if (membershipError) throw membershipError;
        (memberships || []).forEach(row => membershipsById.set(row.community_id, row));
      }
      rows = (communities || []).map(community => ({
        community,
        membership: membershipsById.get(community.id)
      }));
    }

    const search = (byId("communitySearch")?.value || "").trim().toLocaleLowerCase();
    if (search) {
      rows = rows.filter(({community}) =>
        `${community.name} ${community.description || ""}`.toLocaleLowerCase().includes(search)
      );
    }
    rows.forEach(({community, membership}) => host.append(makeCard(community, membership, user.id)));
    setStatus(status, rows.length ? "" : search ? "No communities match your search." : "No communities to show yet.");
  }

  async function discoverPage() {
    const search = byId("communitySearch");
    const clear = byId("communitySearchClear");
    let timer;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        loadCommunityList().catch(error => setStatus(byId("communityStatus"), error.message, true));
      }, 180);
    });
    clear.addEventListener("click", () => {
      search.value = "";
      loadCommunityList().catch(error => setStatus(byId("communityStatus"), error.message, true));
      search.focus();
    });
    await loadCommunityList();
  }

  async function detailPage() {
    const status = byId("communityStatus");
    const user = await requireUser();
    if (!user) return;
    if (!communityId) throw new Error("Choose a community to view.");

    const {data: community, error} = await db()
      .from("communities")
      .select("id,name,description,privacy,owner_id,created_at")
      .eq("id", communityId)
      .single();
    if (error) throw error;

    const {data: membership, error: membershipError} = await db()
      .from("community_members")
      .select("role,status")
      .eq("community_id", communityId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (membershipError) throw membershipError;

    byId("communityName").textContent = community.name;
    byId("communityDescription").textContent = community.description || "No description yet.";
    byId("communityPrivacy").textContent = community.privacy === "private" ? "Private" : "Public";
    byId("communityMembersLink").href = `/communities/community-members.html?id=${encodeURIComponent(communityId)}`;
    byId("communityPollsLink").href = `/communities/create-poll.html?community=${encodeURIComponent(communityId)}`;
    byId("startDiscussionLink").href = `/communities/create-discussion.html?community=${encodeURIComponent(communityId)}`;
    byId("communitySettingsLink").href = `/communities/community-settings.html?id=${encodeURIComponent(communityId)}`;
    byId("communitySettingsLink").hidden = community.owner_id !== user.id;
    byId("communityDetail").hidden = false;
    setStatus(status, "");

    const {count, error: countError} = await db()
      .from("community_members")
      .select("*", {count: "exact", head: true})
      .eq("community_id", communityId)
      .eq("status", "active");
    if (countError) throw countError;
    byId("communityMemberCount").textContent = String(count || 0);

    const action = byId("communityMembershipAction");
    if (membership?.status === "active") {
      if (membership.role !== "owner") {
        action.textContent = "Leave community";
        action.hidden = false;
        action.addEventListener("click", async () => {
          action.disabled = true;
          try {
            const {error: leaveError} = await db()
              .from("community_members")
              .delete()
              .eq("community_id", communityId)
              .eq("user_id", user.id)
              .eq("role", "member");
            if (leaveError) throw leaveError;
            location.reload();
          } catch (leaveError) {
            setStatus(status, leaveError.message, true);
            action.disabled = false;
          }
        });
      }
    } else if (community.privacy === "public") {
      action.textContent = "Join community";
      action.hidden = false;
      action.addEventListener("click", async () => {
        action.disabled = true;
        setStatus(status, "Joining community…");
        try {
          const {error: joinError} = await db().from("community_members").insert({
            community_id: communityId,
            user_id: user.id,
            role: "member",
            status: "active"
          });
          if (joinError) throw joinError;
          location.reload();
        } catch (joinError) {
          setStatus(status, joinError.message, true);
          action.disabled = false;
        }
      });
    }

    await loadCommunityDiscussions(communityId);
    await loadCommunityPolls(communityId);
  }

  async function loadCommunityDiscussions(id) {
    const host = byId("communityDiscussions");
    const status = byId("discussionStatus");
    const {data, error} = await db()
      .from("discussions")
      .select("id,title,body,author_id,created_at")
      .eq("community_id", id)
      .order("created_at", {ascending: false})
      .limit(10);
    if (error) throw error;
    host.replaceChildren();
    (data || []).forEach(discussion => {
      const article = document.createElement("article");
      article.className = "community-card";
      const title = document.createElement("h3");
      title.textContent = discussion.title;
      const body = document.createElement("p");
      body.textContent = discussion.body;
      const meta = document.createElement("small");
      meta.className = "muted";
      meta.textContent = new Date(discussion.created_at).toLocaleString();
      article.append(title, body, meta);
      host.append(article);
    });
    setStatus(status, data?.length ? "" : "No discussions yet. Start the first one.");
  }

  async function loadCommunityPolls(id) {
    const host = byId("communityPolls");
    const status = byId("pollsStatus");
    const {data: polls, error} = await db()
      .from("community_polls")
      .select("id,question,closes_at,created_at")
      .eq("community_id", id)
      .order("created_at", {ascending: false})
      .limit(20);
    if (error) throw error;
    host.replaceChildren();
    if (!polls?.length) {
      setStatus(status, "No polls yet. Create the first one.");
      return;
    }

    const {data: options, error: optionsError} = await db()
      .from("poll_options")
      .select("poll_id,option_text")
      .in("poll_id", polls.map(poll => poll.id));
    if (optionsError) throw optionsError;
    const optionsByPoll = new Map();
    (options || []).forEach(option => {
      if (!optionsByPoll.has(option.poll_id)) optionsByPoll.set(option.poll_id, []);
      optionsByPoll.get(option.poll_id).push(option.option_text);
    });

    polls.forEach(poll => {
      const article = document.createElement("article");
      article.className = "community-card";
      const question = document.createElement("h3");
      question.textContent = poll.question;
      article.append(question);
      const choices = document.createElement("ul");
      (optionsByPoll.get(poll.id) || []).forEach(text => {
        const choice = document.createElement("li");
        choice.textContent = text;
        choices.append(choice);
      });
      article.append(choices);
      const details = document.createElement("small");
      details.className = "muted";
      details.textContent = poll.closes_at
        ? `Closes ${new Date(poll.closes_at).toLocaleString()}`
        : `Created ${new Date(poll.created_at).toLocaleDateString()}`;
      article.append(details);
      host.append(article);
    });
    setStatus(status, "");
  }

  async function membersPage() {
    const status = byId("communityMembersStatus");
    const user = await requireUser();
    if (!user) return;
    if (!communityId) throw new Error("Choose a community to view its members.");
    byId("communityBackLink").href = communityUrl(communityId);

    const {data: community, error: communityError} = await db()
      .from("communities")
      .select("id,name")
      .eq("id", communityId)
      .single();
    if (communityError) throw communityError;
    byId("communityMembersTitle").textContent = `${community.name} members`;

    const {data: memberships, error} = await db()
      .from("community_members")
      .select("user_id,role,created_at")
      .eq("community_id", communityId)
      .eq("status", "active")
      .order("created_at", {ascending: true})
      .limit(200);
    if (error) throw error;
    const ids = (memberships || []).map(row => row.user_id);
    if (!ids.length) {
      setStatus(status, "No members to show yet.");
      return;
    }
    const {data: profiles, error: profilesError} = await db()
      .from("profiles")
      .select("id,full_name,username,avatar_url")
      .in("id", ids);
    if (profilesError) throw profilesError;
    const profilesById = new Map((profiles || []).map(profile => [profile.id, profile]));
    const host = byId("communityMembersList");
    host.replaceChildren();
    memberships.forEach(member => {
      const profile = profilesById.get(member.user_id);
      if (!profile) return;
      const card = document.createElement("article");
      card.className = "community-member";
      const link = document.createElement("a");
      link.className = "connection-item";
      link.href = `/profile.html?id=${encodeURIComponent(profile.id)}`;
      const avatar = document.createElement("img");
      avatar.alt = "";
      avatar.loading = "lazy";
      avatar.src = profile.avatar_url || "/assets/images/profiles/default-avatar.svg";
      const info = document.createElement("span");
      const name = document.createElement("b");
      name.textContent = profile.full_name || "Buddy member";
      const username = document.createElement("small");
      username.textContent = `@${profile.username || "member"}`;
      info.append(name, username);
      link.append(avatar, info);
      const role = document.createElement("span");
      role.className = "pill";
      role.textContent = member.role;
      card.append(link, role);
      host.append(card);
    });
    setStatus(status, host.children.length ? "" : "No member profiles available to show.");
  }

  async function settingsPage() {
    const form = byId("communitySettingsForm");
    const status = byId("communitySettingsStatus");
    const user = await requireUser();
    if (!user) return;
    if (!communityId) throw new Error("Choose a community to edit.");
    byId("communityBackLink").href = communityUrl(communityId);
    const {data: community, error} = await db()
      .from("communities")
      .select("id,name,description,privacy,owner_id")
      .eq("id", communityId)
      .single();
    if (error) throw error;
    if (community.owner_id !== user.id) throw new Error("Only the community owner can change these settings.");

    byId("settingsName").value = community.name;
    byId("settingsDescription").value = community.description || "";
    byId("settingsPrivacy").value = community.privacy;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      setStatus(status, "Saving settings…");
      try {
        const name = byId("settingsName").value.trim();
        if (!name) throw new Error("Enter a community name.");
        const {error: updateError} = await db()
          .from("communities")
          .update({
            name,
            description: byId("settingsDescription").value.trim() || null,
            privacy: byId("settingsPrivacy").value
          })
          .eq("id", communityId)
          .eq("owner_id", user.id);
        if (updateError) throw updateError;
        location.assign(communityUrl(communityId));
      } catch (updateError) {
        setStatus(status, updateError.message, true);
      } finally {
        button.disabled = false;
      }
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    try {
      if (page === "discover") {
        await discoverPage();
      } else if (page === "mine") {
        await loadCommunityList();
      } else if (page === "detail") {
        await detailPage();
      } else if (page === "members") {
        await membersPage();
      } else if (page === "settings") {
        await settingsPage();
      }
    } catch (error) {
      const status = byId("communityStatus") || byId("communityMembersStatus") || byId("communitySettingsStatus");
      setStatus(status, error.message || "Could not load communities.", true);
    }
  });
})();
