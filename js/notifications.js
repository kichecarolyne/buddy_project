(() => {
  const db = () => {
    if (!window.supabaseClient) throw new Error("Supabase is not configured.");
    return window.supabaseClient;
  };
  const list = document.querySelector("#notificationList");
  if (!list) return;

  const status = document.querySelector("#notificationStatus");
  const markAllButton = document.querySelector("#markAllNotificationsRead");
  const loadMoreButton = document.querySelector("#loadMoreNotifications");
  const pageSize = 30;
  let user;
  let filter = "all";
  let offset = 0;
  let total = 0;
  let requestVersion = 0;

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle("error", isError);
  };

  const setBadges = count => {
    document.querySelectorAll(".buddy-badge").forEach(badge => {
      badge.textContent = count > 99 ? "99+" : String(count);
      badge.hidden = count < 1;
    });
  };

  const messageFor = kind => ({
    new_follower: "started following you.",
    follow_request: "requested to follow you.",
    follow_accepted: "accepted your follow request.",
    post_like: "liked your post.",
    post_comment: "commented on your post."
  }[kind] || "sent you a notification.");

  const destinationFor = notification => {
    if ((notification.kind === "post_like" || notification.kind === "post_comment") && notification.entity_id) {
      return `/index.html?post=${encodeURIComponent(notification.entity_id)}`;
    }
    return notification.actor_id
      ? `/profile.html?id=${encodeURIComponent(notification.actor_id)}`
      : "/profile.html";
  };

  const renderNotification = (notification, profile) => {
    const article = document.createElement("article");
    article.className = `notification-item${notification.read_at ? "" : " is-unread"}`;
    article.dataset.notificationId = notification.id;

    const content = document.createElement("div");
    content.className = "notification-content";
    const link = document.createElement("a");
    link.className = "notification-open";
    link.href = destinationFor(notification);
    const actor = document.createElement("strong");
    actor.textContent = profile?.full_name || "A Buddy member";
    const text = document.createElement("span");
    text.textContent = ` ${messageFor(notification.kind)}`;
    link.append(actor, text);

    const date = document.createElement("small");
    date.className = "muted";
    date.textContent = new Date(notification.created_at).toLocaleString();
    content.append(link, date);
    article.append(content);

    const actions = document.createElement("div");
    actions.className = "notification-actions";
    if (notification.kind === "follow_request" && notification.actor_id) {
      const acceptButton = document.createElement("button");
      acceptButton.type = "button";
      acceptButton.className = "btn";
      acceptButton.textContent = "Accept";
      acceptButton.addEventListener("click", () => acceptFollowRequest(notification, acceptButton));
      actions.append(acceptButton);
    }
    if (!notification.read_at) {
      const readButton = document.createElement("button");
      readButton.type = "button";
      readButton.className = "btn secondary";
      readButton.textContent = "Mark read";
      readButton.addEventListener("click", () => markRead(notification.id));
      actions.append(readButton);
    }
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "btn outline";
    deleteButton.textContent = "Remove";
    deleteButton.addEventListener("click", () => removeNotification(notification.id));
    actions.append(deleteButton);
    article.append(actions);

    link.addEventListener("click", async event => {
      if (notification.read_at) return;
      event.preventDefault();
      try {
        await updateReadState([notification.id]);
        location.assign(link.href);
      } catch (error) {
        setStatus(error.message, true);
      }
    });
    return article;
  };

  async function loadNotifications(reset = false) {
    const version = ++requestVersion;
    if (reset) {
      offset = 0;
      list.replaceChildren();
    }
    setStatus("Loading notifications…");
    loadMoreButton.disabled = true;

    let query = db()
      .from("notifications")
      .select("id,actor_id,kind,entity_id,read_at,created_at", {count: "exact"})
      .eq("recipient_id", user.id)
      .order("created_at", {ascending: false})
      .range(offset, offset + pageSize - 1);
    if (filter === "unread") query = query.is("read_at", null);

    const {data: notifications, count, error} = await query;
    if (error) throw error;
    if (version !== requestVersion) return;
    total = count || 0;
    const rows = notifications || [];
    offset += rows.length;

    const actorIds = [...new Set(rows.map(row => row.actor_id).filter(Boolean))];
    let profiles = [];
    if (actorIds.length) {
      const {data, error: profileError} = await db()
        .from("profiles")
        .select("id,full_name")
        .in("id", actorIds);
      if (profileError) throw profileError;
      profiles = data || [];
    }
    if (version !== requestVersion) return;
    const profilesById = new Map(profiles.map(profile => [profile.id, profile]));
    rows.forEach(notification => {
      list.append(renderNotification(notification, profilesById.get(notification.actor_id)));
    });

    setStatus(list.children.length ? "" : filter === "unread"
      ? "You have no unread notifications."
      : "You don't have any notifications yet.");
    loadMoreButton.hidden = offset >= total;
    loadMoreButton.disabled = false;
    const unreadCount = await refreshUnreadCount();
    markAllButton.disabled = unreadCount === 0;
  }

  async function refreshUnreadCount() {
    const {count, error} = await db()
      .from("notifications")
      .select("id", {count: "exact", head: true})
      .eq("recipient_id", user.id)
      .is("read_at", null);
    if (error) throw error;
    setBadges(count || 0);
    return count || 0;
  }

  async function updateReadState(ids) {
    const {error} = await db()
      .from("notifications")
      .update({read_at: new Date().toISOString()})
      .eq("recipient_id", user.id)
      .in("id", ids)
      .is("read_at", null);
    if (error) throw error;
    await loadNotifications(true);
  }

  async function markRead(id) {
    try {
      await updateReadState([id]);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  async function acceptFollowRequest(notification, button) {
    button.disabled = true;
    try {
      const {data, error} = await db()
        .from("follows")
        .update({status: "active"})
        .eq("follower_id", notification.actor_id)
        .eq("following_id", user.id)
        .eq("status", "pending")
        .select("follower_id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("This follow request is no longer pending.");
      await updateReadState([notification.id]);
    } catch (error) {
      setStatus(error.message, true);
      button.disabled = false;
    }
  }

  async function removeNotification(id) {
    try {
      const {error} = await db()
        .from("notifications")
        .delete()
        .eq("recipient_id", user.id)
        .eq("id", id);
      if (error) throw error;
      await loadNotifications(true);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  document.querySelectorAll("[data-notification-filter]").forEach(button => {
    button.addEventListener("click", () => {
      filter = button.dataset.notificationFilter;
      document.querySelectorAll("[data-notification-filter]").forEach(option => {
        option.classList.toggle("active", option === button);
      });
      loadNotifications(true).catch(error => setStatus(error.message, true));
    });
  });

  loadMoreButton.addEventListener("click", () => {
    loadNotifications().catch(error => setStatus(error.message, true));
  });

  markAllButton.addEventListener("click", async () => {
    markAllButton.disabled = true;
    try {
      const {error} = await db()
        .from("notifications")
        .update({read_at: new Date().toISOString()})
        .eq("recipient_id", user.id)
        .is("read_at", null);
      if (error) throw error;
      await loadNotifications(true);
    } catch (error) {
      setStatus(error.message, true);
      markAllButton.disabled = false;
    }
  });

  document.addEventListener("DOMContentLoaded", async () => {
    try {
      const {data, error} = await db().auth.getUser();
      if (error) throw error;
      user = data.user;
      if (!user) {
        location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
        return;
      }
      await loadNotifications(true);
    } catch (error) {
      setStatus(error.message || "Could not load notifications.", true);
      loadMoreButton.disabled = false;
    }
  });
})();
