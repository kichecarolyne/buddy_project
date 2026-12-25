(() => {
  const db = () => {
    if (!window.supabaseClient) throw new Error("Supabase is not configured.");
    return window.supabaseClient;
  };
  const $ = selector => document.querySelector(selector);
  const setStatus = (element, message, isError) => {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("error", Boolean(isError));
  };
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const formatDate = value => new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });
  const chatUrl = userId => `/messages/chat.html?user=${encodeURIComponent(userId)}`;

  const currentUser = async () => {
    if (!db()) throw new Error("Supabase is not configured.");
    const { data, error } = await db().auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Sign in to use messages.");
    return data.user;
  };

  const loadProfiles = async ids => {
    if (!ids.length) return new Map();
    const { data, error } = await db()
      .from("profiles")
      .select("id,full_name,username,avatar_url")
      .in("id", ids);
    if (error) throw error;
    return new Map((data || []).map(profile => [profile.id, profile]));
  };
  const profileName = profile => {
    if (profile?.full_name && profile.username) return `${profile.full_name} (@${profile.username})`;
    return profile?.full_name || (profile?.username ? `@${profile.username}` : "Buddy member");
  };
  const signedInAs = (user, profile) => {
    const name = profileName(profile);
    return name === "Buddy member" ? (user.email || "your signed-in account") : name;
  };

  const initInbox = async () => {
    const user = await currentUser();
    const list = $("#conversationList");
    const status = $("#messagesStatus");
    const account = $("#inboxAccount");
    const ownProfiles = await loadProfiles([user.id]);
    account.textContent = `Signed in as ${signedInAs(user, ownProfiles.get(user.id))}`;
    const render = async () => {
      const { data, error } = await db()
        .from("messages")
        .select("id,sender_id,recipient_id,body,created_at,read_at")
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order("created_at", {ascending: false})
        .limit(500);
      if (error) throw error;

      const latestByPeer = new Map();
      (data || []).forEach(message => {
        const peerId = message.sender_id === user.id ? message.recipient_id : message.sender_id;
        if (!latestByPeer.has(peerId)) {
          latestByPeer.set(peerId, {
            message,
            unread: message.recipient_id === user.id && !message.read_at,
            unreadCount: message.recipient_id === user.id && !message.read_at ? 1 : 0
          });
        } else if (message.recipient_id === user.id && !message.read_at) {
          const conversation = latestByPeer.get(peerId);
          conversation.unread = true;
          conversation.unreadCount += 1;
        }
      });
      const peerIds = Array.from(latestByPeer.keys());
      const profiles = await loadProfiles(peerIds);
      list.replaceChildren();

      if (!peerIds.length) {
        setStatus(status, "No conversations yet. Start a message to an accepted connection.");
        return;
      }
      const rows = Array.from(latestByPeer.entries())
        .sort((a, b) => Date.parse(b[1].message.created_at) - Date.parse(a[1].message.created_at));
      rows.forEach(([peerId, item]) => {
        const profile = profiles.get(peerId);
        const link = make("a", `message-conversation${item.unread ? " unread" : ""}`);
        link.href = chatUrl(peerId);
        const avatar = make("span", "message-avatar", (profileName(profile).charAt(0) || "B").toUpperCase());
        const details = make("span", "message-conversation-details");
        const name = make("strong", "", profileName(profile));
        const preview = make("span", "message-preview", item.message.body);
        const time = make("time", "muted", formatDate(item.message.created_at));
        details.append(name, preview, time);
        if (item.unread) link.append(make("span", "pill", `${item.unreadCount} unread`));
        link.append(avatar, details);
        list.append(link);
      });
      setStatus(status, `${peerIds.length} conversation${peerIds.length === 1 ? "" : "s"}.`);
    };

    await render();
    window.setInterval(() => render().catch(error => setStatus(status, error.message, true)), 15000);
  };

  const loadActiveConnectionProfiles = async userId => {
    const [following, followers] = await Promise.all([
      db().from("follows")
        .select("follower_id,following_id")
        .eq("follower_id", userId)
        .eq("status", "active"),
      db().from("follows")
        .select("follower_id,following_id")
        .eq("following_id", userId)
        .eq("status", "active")
    ]);
    if (following.error) throw following.error;
    if (followers.error) throw followers.error;
    const ids = new Set([
      ...(following.data || []).map(row => row.following_id),
      ...(followers.data || []).map(row => row.follower_id)
    ]);
    ids.delete(userId);
    return loadProfiles(Array.from(ids));
  };

  const initNewMessage = async () => {
    const user = await currentUser();
    const form = $("#newMessageForm");
    const recipient = $("#messageRecipient");
    const search = $("#messageRecipientSearch");
    const body = $("#messageBody");
    const status = $("#newMessageStatus");
    const ownProfiles = await loadProfiles([user.id]);
    $("#newMessageAccount").textContent = `Sending as ${signedInAs(user, ownProfiles.get(user.id))}`;
    const selectedUserId = new URLSearchParams(location.search).get("user");
    const profiles = await loadActiveConnectionProfiles(user.id);
    const choices = Array.from(profiles.values()).sort((a, b) =>
      profileName(a).localeCompare(profileName(b))
    );

    recipient.replaceChildren(new Option("Choose an accepted connection", ""));
    choices.forEach(profile => {
      recipient.add(new Option(profileName(profile), profile.id));
    });
    if (selectedUserId && profiles.has(selectedUserId)) recipient.value = selectedUserId;
    else if (selectedUserId) {
      setStatus(status, "That member is not an available messaging connection. Follow each other and ensure the connection is accepted.", true);
    }

    search.addEventListener("input", () => {
      const term = search.value.trim().toLocaleLowerCase();
      Array.from(recipient.options).forEach((option, index) => {
        if (index === 0) return;
        option.hidden = !option.text.toLocaleLowerCase().includes(term);
      });
    });

    if (!choices.length) {
      setStatus(status, "You have no accepted connections to message yet.");
      recipient.disabled = true;
      form.querySelector('button[type="submit"]').disabled = true;
      return;
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      setStatus(status, "Sending message…");
      try {
        const recipientId = recipient.value;
        const messageBody = body.value.trim();
        if (!recipientId || !profiles.has(recipientId)) throw new Error("Choose an accepted connection.");
        if (!messageBody) throw new Error("Write a message before sending.");
        const { error } = await db().from("messages").insert({
          sender_id: user.id,
          recipient_id: recipientId,
          body: messageBody
        });
        if (error) throw error;
        location.assign(chatUrl(recipientId));
      } catch (error) {
        setStatus(status, error.message || "Could not send the message.", true);
        button.disabled = false;
      }
    });
  };

  const initChat = async () => {
    const user = await currentUser();
    const status = $("#chatStatus");
    const list = $("#chatMessages");
    const form = $("#chatForm");
    const body = $("#chatMessageBody");
    const params = new URLSearchParams(location.search);
    const findLatestPeer = async () => {
      const { data, error } = await db()
        .from("messages")
        .select("sender_id,recipient_id")
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order("created_at", {ascending: false})
        .limit(200);
      if (error) throw error;
      const latest = (data || []).find(message => message.sender_id !== message.recipient_id);
      if (!latest) return null;
      return latest.sender_id === user.id ? latest.recipient_id : latest.sender_id;
    };
    let peerId = params.get("user") || params.get("recipient") || params.get("id");
    if (!peerId || peerId === user.id) {
      peerId = await findLatestPeer();
      if (!peerId) {
        location.replace("/messages/messages.html");
        return;
      }
      location.replace(chatUrl(peerId));
      return;
    }

    const profiles = await loadProfiles([peerId, user.id]);
    const peer = profiles.get(peerId);
    const peerName = profileName(peer);
    const ownName = signedInAs(user, profiles.get(user.id));
    $("#chatPartnerName").textContent = `Chat with ${peerName}`;
    $("#chatAccount").textContent = `Private conversation · signed in as ${ownName}`;
    const profileLink = $("#chatPartnerProfile");
    if (peer) profileLink.href = `/profile.html?id=${encodeURIComponent(peerId)}`;
    else profileLink.hidden = true;

    const loadMessages = async () => {
      const [sent, received] = await Promise.all([
        db().from("messages")
          .select("id,sender_id,recipient_id,body,created_at,read_at,edited_at,deleted_at")
          .eq("sender_id", user.id)
          .eq("recipient_id", peerId)
          .order("created_at", {ascending: true})
          .limit(200),
        db().from("messages")
          .select("id,sender_id,recipient_id,body,created_at,read_at,edited_at,deleted_at")
          .eq("sender_id", peerId)
          .eq("recipient_id", user.id)
          .order("created_at", {ascending: true})
          .limit(200)
      ]);
      if (sent.error) throw sent.error;
      if (received.error) throw received.error;
      const messages = [...(sent.data || []), ...(received.data || [])]
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      const signature = messages.map(message => `${message.id}:${message.read_at || ""}:${message.edited_at || ""}:${message.deleted_at || ""}:${message.body}`).join("|");
      if (list.dataset.signature !== signature) {
        const wasAtBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        list.replaceChildren();
        messages.forEach(message => {
          const mine = message.sender_id === user.id;
          const bubble = make("article", `message-bubble${mine ? " mine" : ""}`);
          const messageText = message.deleted_at ? "This message was deleted" : message.body;
          bubble.append(
            make("strong", "message-sender", mine ? `You · ${ownName}` : peerName),
            make("p", message.deleted_at ? "message-deleted" : "", messageText),
            make("time", "muted", message.deleted_at
              ? `Deleted ${formatDate(message.deleted_at)}`
              : `${message.edited_at ? "Edited · " : ""}${formatDate(message.created_at)}`)
          );
          if (mine && !message.deleted_at) {
            const actions = make("div", "message-actions");
            const editButton = make("button", "btn secondary", "Edit");
            editButton.type = "button";
            editButton.addEventListener("click", async () => {
              const updatedBody = window.prompt("Edit your message:", message.body);
              if (updatedBody === null) return;
              const trimmedBody = updatedBody.trim();
              if (!trimmedBody || trimmedBody.length > 4000) {
                setStatus(status, "Messages must contain 1–4000 characters.", true);
                return;
              }
              editButton.disabled = true;
              try {
                const { error } = await db().from("messages")
                  .update({body: trimmedBody})
                  .eq("id", message.id)
                  .eq("sender_id", user.id)
                  .is("deleted_at", null);
                if (error) throw error;
                await loadMessages();
              } catch (error) {
                setStatus(status, error.message || "Could not edit this message.", true);
              } finally {
                editButton.disabled = false;
              }
            });
            const deleteButton = make("button", "btn danger", "Delete");
            deleteButton.type = "button";
            deleteButton.addEventListener("click", async () => {
              if (!window.confirm("Delete this message for everyone? A deleted-message placeholder will remain in the conversation.")) return;
              deleteButton.disabled = true;
              try {
                const { error } = await db().rpc("buddy_delete_message", {
                  p_message_id: message.id
                });
                if (error) throw error;
                await loadMessages();
              } catch (error) {
                setStatus(status, error.message || "Could not delete this message.", true);
              } finally {
                deleteButton.disabled = false;
              }
            });
            actions.append(editButton, deleteButton);
            bubble.append(actions);
          }
          list.append(bubble);
        });
        list.dataset.signature = signature;
        if (wasAtBottom || !signature) list.scrollTop = list.scrollHeight;
      }
      const unreadIds = messages
        .filter(message => message.recipient_id === user.id && !message.read_at)
        .map(message => message.id);
      if (unreadIds.length) {
        const { error } = await db().from("messages")
          .update({read_at: new Date().toISOString()})
          .in("id", unreadIds)
          .eq("recipient_id", user.id);
        if (error) throw error;
        list.dataset.signature = "";
      }
      setStatus(status, messages.length ? "" : "Start the conversation with a message.");
    };

    await loadMessages();
    window.setInterval(() => loadMessages().catch(error => setStatus(status, error.message, true)), 5000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) loadMessages().catch(error => setStatus(status, error.message, true));
    });

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      setStatus(status, "Sending…");
      try {
        const messageBody = body.value.trim();
        if (!messageBody) throw new Error("Write a message before sending.");
        const { error } = await db().from("messages").insert({
          sender_id: user.id,
          recipient_id: peerId,
          body: messageBody
        });
        if (error) throw error;
        body.value = "";
        await loadMessages();
      } catch (error) {
        setStatus(status, error.message || "Could not send the message.", true);
      } finally {
        button.disabled = false;
        body.focus();
      }
    });
  };

  const page = $("[data-messages-page]")?.dataset.messagesPage;
  if (!page) return;
  const initializers = {inbox: initInbox, new: initNewMessage, chat: initChat};
  const init = initializers[page];
  if (init) init().catch(error => {
    const status = $("[role='status']");
    if (status) setStatus(status, error.message || "Could not load messages.", true);
  });
})();
