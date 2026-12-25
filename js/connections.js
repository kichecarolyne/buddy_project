(() => {
  const kind = document.body.dataset.connectionsKind;
  const followerList = kind === "followers";
  const title = document.querySelector("#connectionsTitle");
  const subtitle = document.querySelector("#connectionsSubtitle");
  const list = document.querySelector("#connectionsList");
  const status = document.querySelector("#connectionsStatus");
  const loadMoreButton = document.querySelector("#loadMoreConnections");
  const profileId = new URLSearchParams(location.search).get("id");
  const pageSize = 30;
  let targetId;
  let targetName;
  let loadedEdges = 0;
  let edgeCount = 0;

  const reportError = error => {
    console.error(`Could not load ${kind}.`, error);
    status.textContent = "Could not load this list. Please try again.";
  };

  const setProfileLinks = id => {
    const query = `?id=${encodeURIComponent(id)}`;
    document.querySelector("#backToProfile").href = `/profile.html${query}`;
    document.querySelector("#connectionsProfileLink").href = `/profile.html${query}`;
    document.querySelector("#otherConnectionsLink").href =
      `/${followerList ? "following" : "followers"}.html${query}`;
  };

  const appendMembers = (ids, members) => {
    const byId = new Map((members || []).map(member => [member.id, member]));
    let appended = 0;
    ids.forEach(id => {
      const member = byId.get(id);
      if (!member) return;

      const item = document.createElement("a");
      item.className = "connection-item";
      item.href = `/profile.html?id=${encodeURIComponent(member.id)}`;
      const avatar = document.createElement("img");
      avatar.loading = "lazy";
      avatar.alt = "";
      avatar.src = member.avatar_url || "/assets/images/profiles/default-avatar.svg";
      avatar.addEventListener("error", () => {
        avatar.src = "/assets/images/profiles/default-avatar.svg";
      }, {once: true});
      const details = document.createElement("span");
      const name = document.createElement("b");
      name.textContent = member.full_name || "Buddy member";
      const username = document.createElement("small");
      username.textContent = `@${member.username || "member"}`;
      details.append(name, username);
      item.append(avatar, details);
      list.append(item);
      appended += 1;
    });
    return appended;
  };

  const loadNextPage = async () => {
    const userColumn = followerList ? "follower_id" : "following_id";
    const targetColumn = followerList ? "following_id" : "follower_id";
    const {data: edges, count, error: edgeError} = await window.supabaseClient
      .from("follows")
      .select(`${userColumn},created_at`, {count: "exact"})
      .eq(targetColumn, targetId)
      .eq("status", "active")
      .order("created_at", {ascending: false})
      .range(loadedEdges, loadedEdges + pageSize - 1);
    if (edgeError) throw edgeError;

    const ids = (edges || []).map(edge => edge[userColumn]);
    edgeCount = count || 0;
    loadedEdges += ids.length;
    if (ids.length) {
      const {data: members, error: memberError} = await window.supabaseClient
        .from("profiles")
        .select("id,full_name,username,avatar_url")
        .in("id", ids);
      if (memberError) throw memberError;
      const visibleCount = appendMembers(ids, members);
      if (!visibleCount && !list.children.length) {
        status.textContent = "No visible member profiles to show.";
      } else {
        status.textContent = list.children.length ? "" : "No members to show yet.";
      }
    } else if (!list.children.length) {
      status.textContent = `No ${followerList ? "followers" : "members"} to show yet.`;
    }

    loadMoreButton.hidden = loadedEdges >= edgeCount;
  };

  const initialize = async () => {
    if (!window.supabaseClient) throw new Error("Supabase is not configured.");
    const session = await window.BuddyAuth.session();
    if (!session?.user) {
      const next = encodeURIComponent(location.pathname + location.search);
      location.href = `/login.html?next=${next}`;
      return;
    }

    targetId = profileId || session.user.id;
    setProfileLinks(targetId);
    const {data: profile, error: profileError} = await window.supabaseClient
      .from("profiles")
      .select("id,full_name,is_private")
      .eq("id", targetId)
      .single();
    if (profileError) throw profileError;
    targetName = profile.full_name || "Buddy member";
    title.textContent = `${followerList ? "Followers" : "Following"} · ${targetName}`;
    subtitle.textContent = followerList
      ? `Members who follow ${targetName}.`
      : `Members ${targetName} follows.`;

    if (profile.is_private && profile.id !== session.user.id) {
      const {data: approval, error: approvalError} = await window.supabaseClient
        .from("follows")
        .select("status")
        .eq("follower_id", session.user.id)
        .eq("following_id", profile.id)
        .maybeSingle();
      if (approvalError) throw approvalError;
      if (approval?.status !== "active") {
        status.textContent = "This member's connection lists are private.";
        return;
      }
    }

    await loadNextPage();
    loadMoreButton.addEventListener("click", async () => {
      loadMoreButton.disabled = true;
      status.textContent = "Loading more…";
      try {
        await loadNextPage();
      } catch (error) {
        reportError(error);
      } finally {
        loadMoreButton.disabled = false;
      }
    });
  };

  initialize().catch(reportError);
})();
