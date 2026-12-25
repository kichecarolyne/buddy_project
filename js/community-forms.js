(() => {
  const db = () => {
    if (!window.supabaseClient) throw new Error("Supabase is not configured.");
    return window.supabaseClient;
  };

  const setStatus = (element, message) => {
    element.textContent = message;
  };

  const signedInUser = async () => {
    const {data, error} = await db().auth.getUser();
    if (error) throw error;
    if (!data.user) {
      const next = encodeURIComponent(location.pathname + location.search);
      location.href = `/login.html?next=${next}`;
      throw new Error("Your session expired. Sign in again to continue.");
    }
    return data.user;
  };

  const populateSelect = (select, rows, emptyLabel, getLabel) => {
    select.replaceChildren(new Option(emptyLabel, ""));
    rows.forEach(row => select.add(new Option(getLabel(row), row.id)));
    select.disabled = rows.length === 0;
  };

  const loadCommunities = async (select, status) => {
    const { data, error } = await db()
      .from("communities")
      .select("id,name")
      .order("name");
    if (error) throw error;
    populateSelect(select, data || [], "Choose a community", row => row.name);
    const requestedCommunity = new URLSearchParams(location.search).get("community");
    if (requestedCommunity && (data || []).some(row => row.id === requestedCommunity)) {
      select.value = requestedCommunity;
    }
    if (!data?.length) {
      setStatus(status, "No communities are available to you yet. Create a public community first.");
    }
  };

  const attachSubmit = (form, status, action) => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      setStatus(status, "Saving...");
      try {
        await action(await signedInUser());
      } catch (error) {
        setStatus(status, error.message || "Could not save. Please try again.");
      } finally {
        button.disabled = false;
      }
    });
  };

  const communityForm = document.querySelector('[data-form="community"]');
  if (communityForm) {
    const status = document.querySelector("#communityStatus");
    attachSubmit(communityForm, status, async user => {
      const name = document.querySelector("#communityName").value.trim();
      if (!name) throw new Error("Enter a community name.");
      const description = document.querySelector("#communityDescription").value.trim();
      const { error } = await db()
        .from("communities")
        .insert({
          name,
          description: description || null,
          privacy: document.querySelector("#communityPrivacy").value,
          owner_id: user.id
        });
      if (error) throw error;
      communityForm.reset();
      status.replaceChildren(document.createTextNode("Community created. "));
      const link = document.createElement("a");
      link.href = "/communities/my-communities.html";
      link.textContent = "View your communities";
      status.append(link);
    });
  }

  const discussionForm = document.querySelector('[data-form^="discussion-"]');
  if (discussionForm) {
    const status = document.querySelector("#discussionStatus");
    const communitySelect = document.querySelector("#discussionCommunity");
    const mode = discussionForm.dataset.form;
    const discussionId = new URLSearchParams(location.search).get("id");
    let discussionReady = mode !== "discussion-edit";

    loadCommunities(communitySelect, status).then(async () => {
      if (mode !== "discussion-edit") return;
      if (!discussionId) throw new Error("This edit link is missing the discussion ID.");
      const { data, error } = await db()
        .from("discussions")
        .select("id,title,body,community_id")
        .eq("id", discussionId)
        .single();
      if (error) throw error;
      document.querySelector("#discussionTitle").value = data.title;
      document.querySelector("#discussionBody").value = data.body;
      communitySelect.value = data.community_id;
      discussionReady = true;
    }).catch(error => setStatus(status, error.message));

    attachSubmit(discussionForm, status, async user => {
      if (!discussionReady) throw new Error("Discussion details are still loading. Try again shortly.");
      if (!communitySelect.value) throw new Error("Choose a community.");
      const payload = {
        community_id: communitySelect.value,
        title: document.querySelector("#discussionTitle").value.trim(),
        body: document.querySelector("#discussionBody").value.trim()
      };
      if (!payload.title || !payload.body) throw new Error("Enter a title and discussion.");

      if (mode === "discussion-edit") {
        if (!discussionId) throw new Error("This edit link is missing the discussion ID.");
        const { error } = await db()
          .from("discussions")
          .update({...payload, updated_at: new Date().toISOString()})
          .eq("id", discussionId);
        if (error) throw error;
        setStatus(status, "Discussion updated successfully.");
        return;
      }

      const { error } = await db()
        .from("discussions")
        .insert({...payload, author_id: user.id});
      if (error) throw error;
      location.assign(`/communities/community-details.html?id=${encodeURIComponent(payload.community_id)}#recentDiscussions`);
    });
  }

  const pollForm = document.querySelector('[data-form="poll"]');
  if (pollForm) {
    const status = document.querySelector("#pollStatus");
    const communitySelect = document.querySelector("#pollCommunity");
    const optionsContainer = document.querySelector("#pollOptions");
    const addOptionButton = document.querySelector("#addPollOption");
    const closingInput = document.querySelector("#pollClosesAt");
    const minClosingDate = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    closingInput.min = minClosingDate;

    loadCommunities(communitySelect, status).catch(error => setStatus(status, error.message));

    addOptionButton.addEventListener("click", () => {
      const currentCount = optionsContainer.querySelectorAll(".poll-option").length;
      if (currentCount >= 6) return;
      const number = currentCount + 1;
      const field = document.createElement("div");
      field.className = "field";
      const label = document.createElement("label");
      label.htmlFor = `pollOption${number}`;
      label.textContent = `Option ${number}`;
      const input = document.createElement("input");
      input.id = `pollOption${number}`;
      input.className = "poll-option";
      input.maxLength = 120;
      input.required = true;
      field.append(label, input);
      optionsContainer.append(field);
      if (currentCount + 1 === 6) addOptionButton.disabled = true;
    });

    attachSubmit(pollForm, status, async () => {
      if (!communitySelect.value) throw new Error("Choose a community.");
      const options = Array.from(optionsContainer.querySelectorAll(".poll-option"))
        .map(input => input.value.trim());
      if (options.some(option => !option)) throw new Error("Fill in every poll option.");
      if (new Set(options.map(option => option.toLocaleLowerCase())).size !== options.length) {
        throw new Error("Poll options must be different.");
      }
      const closingValue = closingInput.value;
      const closesAt = closingValue ? new Date(closingValue).toISOString() : null;
      if (closesAt && new Date(closesAt).getTime() <= Date.now()) {
        throw new Error("Choose a closing time in the future.");
      }
      const { error } = await db().rpc("create_community_poll", {
        p_community_id: communitySelect.value,
        p_question: document.querySelector("#pollQuestion").value.trim(),
        p_options: options,
        p_closes_at: closesAt
      });
      if (error) throw error;
      location.assign(`/communities/community-details.html?id=${encodeURIComponent(communitySelect.value)}#recentPolls`);
    });
  }

})();
