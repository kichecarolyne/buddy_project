(() => {
  const db = () => {
    if (!window.supabaseClient) throw new Error("Supabase is not configured.");
    return window.supabaseClient;
  };

  const params = new URLSearchParams(location.search);
  const setStatus = (element, message, kind) => {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("error", kind === "error");
    element.classList.toggle("success", kind === "success");
  };

  const getUser = async () => {
    const { data, error } = await db().auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Sign in to use challenges.");
    return data.user;
  };

  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const challengeUrl = id => `/challenges/challenge-details.html?id=${encodeURIComponent(id)}`;
  const isOpen = challenge => {
    const now = Date.now();
    return challenge.status === "active"
      && (!challenge.starts_at || Date.parse(challenge.starts_at) <= now)
      && (!challenge.ends_at || Date.parse(challenge.ends_at) > now);
  };
  const formatDate = value => value
    ? new Date(value).toLocaleString(undefined, {dateStyle: "medium", timeStyle: "short"})
    : "Anytime";
  const rewardLabel = challenge => challenge.status === "draft"
    ? `Proposed reward: ${Number(challenge.proposed_reward_coins || 0)} Buddy coins (awaiting review).`
    : `Reward: ${Number(challenge.reward_coins || 0)} Buddy coins.`;
  const getChallenges = async ids => {
    if (!ids.length) return [];
    const { data, error } = await db()
      .from("challenges")
      .select("id,title,description,starts_at,ends_at,reward_coins,status")
      .in("id", ids)
      .order("title");
    if (error) throw error;
    return data || [];
  };

  const renderChallengeCard = (challenge, options) => {
    const card = make("article", "card challenge-card");
    const heading = make("h3");
    const link = make("a", "", challenge.title);
    link.href = challengeUrl(challenge.id);
    heading.append(link);
    const description = make("p", "muted", challenge.description || "No description provided.");
    const dates = make("p", "muted",
      `${challenge.starts_at ? `Starts ${formatDate(challenge.starts_at)}` : challenge.status === "draft" ? "Not open to participants" : "Open now"} · ${challenge.ends_at ? `Ends ${formatDate(challenge.ends_at)}` : "No end date"}`);
    const reward = make("p", "notice", challenge.status === "draft"
      ? `${rewardLabel(challenge)} No coins have been awarded.`
      : `${rewardLabel(challenge)} Payouts require review and are not automatically credited.`);
    const actions = make("div", "row");
    if (options && options.stateLabel) card.append(make("span", "pill", options.stateLabel));
    const detailsLink = make("a", "btn secondary", "View details");
    detailsLink.href = link.href;
    actions.append(detailsLink);

    if (options && options.join) {
      const joinButton = make("button", "btn", "Join challenge");
      joinButton.type = "button";
      joinButton.addEventListener("click", async () => {
        joinButton.disabled = true;
        try {
          await joinChallenge(challenge.id, options.userId);
          setStatus(options.status, `You joined “${challenge.title}”.`, "success");
          await options.refresh();
        } catch (error) {
          setStatus(options.status, error.message || "Could not join this challenge.", "error");
          joinButton.disabled = false;
        }
      });
      actions.append(joinButton);
    }

    if (options && options.manageDraft && challenge.status === "draft") {
      const editLink = make("a", "btn secondary", "Edit draft");
      editLink.href = `/challenges/create-challenge.html?id=${encodeURIComponent(challenge.id)}`;
      const deleteButton = make("button", "btn danger", "Delete draft");
      deleteButton.type = "button";
      deleteButton.addEventListener("click", async () => {
        if (!window.confirm(`Delete the draft “${challenge.title}”? This cannot be undone.`)) return;
        deleteButton.disabled = true;
        try {
          const {data, error} = await db().from("challenges")
            .delete()
            .eq("id", challenge.id)
            .eq("created_by", options.userId)
            .eq("status", "draft")
            .select("id")
            .maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("This draft is no longer available to delete.");
          await options.refresh();
          setStatus(options.status, "Challenge draft deleted.", "success");
        } catch (error) {
          setStatus(options.status, error.message || "Could not delete this draft.", "error");
          deleteButton.disabled = false;
        }
      });
      actions.append(editLink, deleteButton);
    }

    card.append(heading, description, dates, reward, actions);
    return card;
  };

  const joinChallenge = async (challengeId, userId) => {
    const { error } = await db().from("challenge_participants").insert({
      challenge_id: challengeId,
      user_id: userId
    });
    if (error && error.code !== "23505") throw error;
  };

  const initMine = async () => {
    const user = await getUser();
    const mineStatus = document.querySelector("#myChallengesStatus");
    const availableStatus = document.querySelector("#availableChallengesStatus");
    const mineList = document.querySelector("#myChallengesList");
    const availableList = document.querySelector("#availableChallengesList");
    const draftsStatus = document.querySelector("#myChallengeDraftsStatus");
    const draftsList = document.querySelector("#myChallengeDraftsList");

    const refresh = async () => {
      mineList.replaceChildren();
      availableList.replaceChildren();
      draftsList.replaceChildren();
      const { data: participants, error: participantError } = await db()
        .from("challenge_participants")
        .select("challenge_id,joined_at")
        .eq("user_id", user.id)
        .order("joined_at", {ascending: false});
      if (participantError) throw participantError;

      const joinedIds = (participants || []).map(row => row.challenge_id);
      const [joinedChallenges, activeResult, submissionsResult, draftsResult] = await Promise.all([
        getChallenges(joinedIds),
        db().from("challenges")
          .select("id,title,description,starts_at,ends_at,reward_coins,status")
          .eq("status", "active")
          .order("title"),
        joinedIds.length
          ? db().from("challenge_submissions")
            .select("challenge_id,review_status")
            .eq("user_id", user.id)
            .in("challenge_id", joinedIds)
          : Promise.resolve({data: [], error: null}),
        db().from("challenges")
          .select("id,title,description,starts_at,ends_at,reward_coins,proposed_reward_coins,status")
          .eq("created_by", user.id)
          .eq("status", "draft")
          .order("title")
      ]);
      if (activeResult.error) throw activeResult.error;
      if (submissionsResult.error) throw submissionsResult.error;
      if (draftsResult.error) throw draftsResult.error;

      const submissionCounts = new Map();
      (submissionsResult.data || []).forEach(row => {
        submissionCounts.set(row.challenge_id, (submissionCounts.get(row.challenge_id) || 0) + 1);
      });
      joinedChallenges.forEach(challenge => {
        const card = renderChallengeCard(challenge);
        const count = submissionCounts.get(challenge.id) || 0;
        card.insertBefore(make("p", "muted", `${count} submission${count === 1 ? "" : "s"} · ${isOpen(challenge) ? "Open" : "Closed"}`), card.lastChild);
        mineList.append(card);
      });
      (draftsResult.data || []).forEach(challenge => {
        draftsList.append(renderChallengeCard(challenge, {
          stateLabel: "Draft · awaiting review",
          manageDraft: true,
          userId: user.id,
          status: draftsStatus,
          refresh
        }));
      });
      const active = (activeResult.data || []).filter(isOpen);
      active.filter(challenge => !joinedIds.includes(challenge.id)).forEach(challenge => {
        availableList.append(renderChallengeCard(challenge, {
          join: true,
          userId: user.id,
          status: availableStatus,
          refresh
        }));
      });

      setStatus(mineStatus, joinedChallenges.length
        ? `You have joined ${joinedChallenges.length} challenge${joinedChallenges.length === 1 ? "" : "s"}.`
        : "You have not joined a challenge yet.");
      setStatus(draftsStatus, draftsResult.data && draftsResult.data.length
        ? `${draftsResult.data.length} draft${draftsResult.data.length === 1 ? "" : "s"} awaiting trusted review.`
        : "You have not submitted any challenge drafts.");
      setStatus(availableStatus, active.filter(challenge => !joinedIds.includes(challenge.id)).length
        ? "Select a challenge to see its rules, or join it here."
        : "There are no new active challenges available right now.");
    };

    await refresh();
  };

  const initChallengePage = async mode => {
    const user = await getUser();
    const status = document.querySelector("#challengeStatus");
    const challengeId = params.get("id");
    if (!challengeId) throw new Error("This link is missing the challenge ID.");

    const { data: challenge, error } = await db()
      .from("challenges")
      .select("id,title,description,starts_at,ends_at,reward_coins,proposed_reward_coins,status")
      .eq("id", challengeId)
      .maybeSingle();
    if (error) throw error;
    if (!challenge) throw new Error("This challenge is unavailable.");

    const { data: participant, error: participantError } = await db()
      .from("challenge_participants")
      .select("challenge_id")
      .eq("challenge_id", challenge.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (participantError) throw participantError;
    const joined = Boolean(participant);
    const open = isOpen(challenge);

    if (mode === "participate") {
      document.querySelector("#participateTitle").textContent = challenge.title;
      document.querySelector("#participateDescription").textContent = challenge.description || "No description provided.";
      document.querySelector("#participateDates").textContent = `${challenge.starts_at ? `Starts ${formatDate(challenge.starts_at)}` : "Open now"} · ${challenge.ends_at ? `Ends ${formatDate(challenge.ends_at)}` : "No end date"}`;
      document.querySelector("#participateReward").textContent = `${rewardLabel(challenge)} Payouts require review and are not automatically credited.`;
      const button = document.querySelector("#joinChallengeButton");
      const formStatus = document.querySelector("#participateStatus");
      button.textContent = joined ? "Already joined" : "Join challenge";
      button.disabled = joined || !open;
      if (!open) setStatus(formStatus, "This challenge is not currently accepting participants.");
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await joinChallenge(challenge.id, user.id);
          location.assign(challengeUrl(challenge.id));
        } catch (error) {
          setStatus(formStatus, error.message || "Could not join this challenge.", "error");
          button.disabled = false;
        }
      });
      return;
    }

    document.querySelector("#challengeDetails").hidden = false;
    document.querySelector("#challengeTitle").textContent = challenge.title;
    document.querySelector("#challengeDescription").textContent = challenge.description || "No description provided.";
    document.querySelector("#challengeDates").textContent = `${challenge.starts_at ? `Starts ${formatDate(challenge.starts_at)}` : "Open now"} · ${challenge.ends_at ? `Ends ${formatDate(challenge.ends_at)}` : "No end date"}`;
    document.querySelector("#challengeState").textContent = open ? "Open" : challenge.status === "closed" ? "Closed" : "Not currently open";
    document.querySelector("#challengeReward").textContent = challenge.status === "draft"
      ? `${rewardLabel(challenge)} No coins have been awarded.`
      : `${rewardLabel(challenge)} Payouts require review and are not automatically credited.`;

    const joinButton = document.querySelector("#joinChallengeButton");
    const submitLink = document.querySelector("#submitChallengeLink");
    const participateLink = document.querySelector("#participateChallengeLink");
    if (joined) {
      submitLink.href = `/challenges/submit-challenge.html?id=${encodeURIComponent(challenge.id)}`;
      submitLink.hidden = !open;
      participateLink.href = `/challenges/participate.html?id=${encodeURIComponent(challenge.id)}`;
      participateLink.hidden = false;
    } else {
      joinButton.hidden = !open;
      participateLink.href = `/challenges/participate.html?id=${encodeURIComponent(challenge.id)}`;
      participateLink.hidden = !open;
      joinButton.addEventListener("click", async () => {
        joinButton.disabled = true;
        setStatus(status, "Joining challenge…");
        try {
          await joinChallenge(challenge.id, user.id);
          location.reload();
        } catch (error) {
          setStatus(status, error.message || "Could not join this challenge.", "error");
          joinButton.disabled = false;
        }
      });
    }
    setStatus(status, "");

    if (joined) {
      const section = document.querySelector("#myChallengeSubmissions");
      const list = document.querySelector("#challengeSubmissionList");
      const submissionStatus = document.querySelector("#challengeSubmissionStatus");
      section.hidden = false;
      const { data: submissions, error: submissionsError } = await db()
        .from("challenge_submissions")
        .select("id,caption,review_status,created_at")
        .eq("challenge_id", challenge.id)
        .eq("user_id", user.id)
        .order("created_at", {ascending: false});
      if (submissionsError) throw submissionsError;
      if (!submissions || !submissions.length) {
        setStatus(submissionStatus, "You have not submitted an entry yet.");
      } else {
        setStatus(submissionStatus, `${submissions.length} submission${submissions.length === 1 ? "" : "s"}.`);
        submissions.forEach(submission => {
          const item = make("article", "card");
          item.append(
            make("span", "pill", submission.review_status),
            make("p", "", submission.caption || "No caption"),
            make("p", "muted", `Submitted ${formatDate(submission.created_at)}. Your uploaded media stays private.`)
          );
          list.append(item);
        });
      }
    }
  };

  const populateSelect = (select, challenges, selectedId) => {
    select.replaceChildren(new Option("Choose a challenge", ""));
    challenges.forEach(challenge => {
      select.add(new Option(`${challenge.title} — ${Number(challenge.reward_coins || 0)} Buddy coins`, challenge.id));
    });
    if (selectedId && challenges.some(challenge => challenge.id === selectedId)) select.value = selectedId;
    select.disabled = challenges.length === 0;
  };

  const initSubmit = async () => {
    const user = await getUser();
    const form = document.querySelector("#challengeSubmissionForm");
    const status = document.querySelector("#challengeStatus");
    const select = document.querySelector("#challengeId");
    const { data: participation, error: participationError } = await db()
      .from("challenge_participants")
      .select("challenge_id")
      .eq("user_id", user.id);
    if (participationError) throw participationError;
    const joinedIds = (participation || []).map(row => row.challenge_id);
    const challenges = (await getChallenges(joinedIds)).filter(isOpen);
    populateSelect(select, challenges, params.get("id"));
    if (!challenges.length) {
      setStatus(status, "Join an open challenge before submitting an entry.");
      return;
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      setStatus(status, "Uploading your private submission…");
      let bucket;
      let path;
      let uploaded = false;
      let inserted = false;
      try {
        const challenge = challenges.find(row => row.id === select.value);
        if (!challenge) throw new Error("Choose one of your open challenges.");
        const fileInput = document.querySelector("#challengeFile");
        const file = fileInput.files && fileInput.files[0];
        if (!file) throw new Error("Choose a photo or video to submit.");
        if (file.size > 50 * 1024 * 1024) throw new Error("Files must be 50 MB or smaller.");

        const extensions = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/gif": "gif",
          "image/webp": "webp",
          "video/mp4": "mp4",
          "video/webm": "webm",
          "video/ogg": "ogv"
        };
        const extension = extensions[file.type];
        if (!extension) throw new Error("Choose a supported image or video file.");
        const randomId = window.crypto && window.crypto.randomUUID
          ? window.crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        path = `${user.id}/${challenge.id}/${randomId}.${extension}`;
        bucket = db().storage.from("buddy-challenge-submissions");
        const { error: uploadError } = await bucket.upload(path, file, {
          contentType: file.type,
          upsert: false
        });
        if (uploadError) throw uploadError;
        uploaded = true;

        const { error: insertError } = await db().from("challenge_submissions").insert({
          challenge_id: challenge.id,
          user_id: user.id,
          storage_path: path,
          caption: document.querySelector("#submissionCaption").value.trim() || null,
          review_status: "pending",
          publish_consent: false,
          visibility: "private"
        });
        if (insertError) throw insertError;
        inserted = true;
        location.assign(challengeUrl(challenge.id));
      } catch (error) {
        let message = error.message || "Could not submit your entry.";
        if (uploaded && !inserted) {
          const { error: cleanupError } = await bucket.remove([path]);
          if (cleanupError) message += ` The uploaded file could not be cleaned up: ${cleanupError.message}`;
        }
        setStatus(status, message, "error");
        button.disabled = false;
      }
    });
  };

  const initLeaderboard = async () => {
    const status = document.querySelector("#leaderboardStatus");
    const list = document.querySelector("#leaderboardList");
    const filter = document.querySelector("#leaderboardChallenge");
    const { data: challenges, error: challengeError } = await db()
      .from("challenges")
      .select("id,title,reward_coins")
      .eq("status", "active")
      .order("title");
    if (challengeError) throw challengeError;
    filter.add(new Option("All active challenges", ""));
    (challenges || []).forEach(challenge => {
      filter.add(new Option(`${challenge.title} — ${Number(challenge.reward_coins || 0)} Buddy coins`, challenge.id));
    });

    const load = async () => {
      list.replaceChildren();
      const challengeIds = filter.value
        ? [filter.value]
        : (challenges || []).map(challenge => challenge.id);
      if (!challengeIds.length) {
        setStatus(status, "No active challenges are available for the leaderboard.");
        return;
      }
      const { data: submissions, error } = await db()
        .from("challenge_submissions")
        .select("challenge_id,user_id")
        .in("challenge_id", challengeIds)
        .eq("review_status", "approved")
        .eq("publish_consent", true)
        .eq("visibility", "public")
        .limit(1000);
      if (error) throw error;
      const counts = new Map();
      (submissions || []).forEach(row => {
        counts.set(row.user_id, (counts.get(row.user_id) || 0) + 1);
      });
      const userIds = Array.from(counts.keys());
      if (!userIds.length) {
        setStatus(status, "No public, approved entries yet. Only consented submissions appear here.");
        return;
      }
      const { data: profiles, error: profileError } = await db()
        .from("profiles")
        .select("id,username,full_name")
        .in("id", userIds);
      if (profileError) throw profileError;
      const names = new Map((profiles || []).map(profile => [
        profile.id,
        profile.full_name || profile.username || "Buddy member"
      ]));
      Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .forEach(([id, count], index) => {
          const row = make("article", "card row between");
          row.append(
            make("strong", "", `#${index + 1} ${names.get(id) || "Buddy member"}`),
            make("span", "pill", `${count} approved entr${count === 1 ? "y" : "ies"}`)
          );
          list.append(row);
        });
      setStatus(status, "Ranked by approved, publicly shared entries—not coin awards.");
    };
    filter.addEventListener("change", () => load().catch(error => setStatus(status, error.message, "error")));
    await load();
  };

  const initAchievements = async () => {
    const user = await getUser();
    const status = document.querySelector("#achievementsStatus");
    const list = document.querySelector("#achievementsList");
    const { data: submissions, error } = await db()
      .from("challenge_submissions")
      .select("challenge_id,caption,created_at")
      .eq("user_id", user.id)
      .eq("review_status", "approved")
      .order("created_at", {ascending: false});
    if (error) throw error;
    if (!submissions || !submissions.length) {
      setStatus(status, "Approved challenge entries will appear here.");
      return;
    }
    const challenges = await getChallenges(Array.from(new Set(submissions.map(row => row.challenge_id))));
    const challengeById = new Map(challenges.map(challenge => [challenge.id, challenge]));
    submissions.forEach(submission => {
      const challenge = challengeById.get(submission.challenge_id);
      const item = make("article", "card");
      item.append(
        make("span", "pill", "Approved"),
        make("h3", "", challenge ? challenge.title : "Challenge completed"),
        challenge ? make("p", "notice", `${rewardLabel(challenge)} Payouts require review and are not automatically credited.`) : make("p", "notice", "Reward details are unavailable."),
        make("p", "", submission.caption || "Approved challenge entry"),
        make("p", "muted", `Approved entry submitted ${formatDate(submission.created_at)}.`)
      );
      list.append(item);
    });
    setStatus(status, `${submissions.length} approved challenge achievement${submissions.length === 1 ? "" : "s"}.`);
  };

  const initCreate = async () => {
    const user = await getUser();
    const form = document.querySelector("#createChallengeForm");
    const status = document.querySelector("#createChallengeStatus");
    const challengeId = params.get("id");
    const titleField = document.querySelector("#newChallengeTitle");
    const descriptionField = document.querySelector("#newChallengeDescription");
    const startsField = document.querySelector("#newChallengeStarts");
    const endsField = document.querySelector("#newChallengeEnds");
    const rewardField = document.querySelector("#proposedRewardCoins");
    const submitButton = form.querySelector('button[type="submit"]');
    let editing = false;

    if (challengeId) {
      const {data: challenge, error} = await db().from("challenges")
        .select("id,title,description,starts_at,ends_at,proposed_reward_coins")
        .eq("id", challengeId)
        .eq("created_by", user.id)
        .eq("status", "draft")
        .maybeSingle();
      if (error) throw error;
      if (!challenge) throw new Error("This challenge draft is unavailable or no longer editable.");
      editing = true;
      titleField.value = challenge.title || "";
      descriptionField.value = challenge.description || "";
      startsField.value = toLocalDateTime(challenge.starts_at);
      endsField.value = toLocalDateTime(challenge.ends_at);
      rewardField.value = String(challenge.proposed_reward_coins ?? "");
      document.querySelector("#challengeFormTitle").textContent = "Edit challenge draft";
      document.querySelector("#challengeFormIntro").textContent = "Update your draft before it is reviewed.";
      submitButton.textContent = "Save draft changes";
      document.querySelector("#cancelChallengeEdit").hidden = false;
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      submitButton.disabled = true;
      setStatus(status, editing ? "Saving your changes…" : "Saving your draft…");
      try {
        const title = titleField.value.trim();
        const description = descriptionField.value.trim();
        if (!title || !description) throw new Error("Enter a title and challenge rules.");
        const startsValue = startsField.value;
        const endsValue = endsField.value;
        const proposedRewardValue = rewardField.value.trim();
        if (!proposedRewardValue) throw new Error("Enter a proposed reward amount, or enter 0 if there is no proposed reward.");
        const proposedRewardCoins = Number(proposedRewardValue);
        const startsAt = startsValue ? new Date(startsValue) : null;
        const endsAt = endsValue ? new Date(endsValue) : null;
        if (startsAt && Number.isNaN(startsAt.getTime())) throw new Error("Enter a valid start date.");
        if (endsAt && Number.isNaN(endsAt.getTime())) throw new Error("Enter a valid end date.");
        if (!Number.isSafeInteger(proposedRewardCoins) || proposedRewardCoins < 0) {
          throw new Error("Enter a non-negative whole number of Buddy coins.");
        }
        if (startsAt && endsAt && endsAt <= startsAt) {
          throw new Error("The end date must be after the start date.");
        }
        const draft = {
          title,
          description,
          starts_at: startsAt ? startsAt.toISOString() : null,
          ends_at: endsAt ? endsAt.toISOString() : null,
          proposed_reward_coins: proposedRewardCoins
        };
        const result = editing
          ? await db().from("challenges").update(draft)
            .eq("id", challengeId)
            .eq("created_by", user.id)
            .eq("status", "draft")
            .select("id")
            .maybeSingle()
          : await db().from("challenges").insert({
            ...draft,
            created_by: user.id,
            reward_coins: 0,
            status: "draft"
          });
        const {data, error} = result;
        if (error) throw error;
        if (editing && !data) throw new Error("This challenge draft is no longer available to edit.");
        if (!editing) form.reset();
        setStatus(status, editing
          ? "Challenge draft updated."
          : "Challenge draft submitted. It will remain unavailable to participants until a trusted reviewer publishes it.", "success");
        const link = make("a", "", "View your challenge drafts");
        link.href = "/challenges/my-challenges.html";
        status.append(document.createTextNode(" "), link);
      } catch (error) {
        setStatus(status, error.message || "Could not save your challenge draft.", "error");
      } finally {
        submitButton.disabled = false;
      }
    });
  };

  const toLocalDateTime = value => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  const page = document.querySelector("[data-challenge-page]")?.dataset.challengePage;
  if (!page) return;
  const initializers = {
    mine: initMine,
    details: () => initChallengePage("details"),
    participate: () => initChallengePage("participate"),
    submit: initSubmit,
    leaderboard: initLeaderboard,
    achievements: initAchievements,
    create: initCreate
  };
  const init = initializers[page];
  if (init) init().catch(error => {
    const status = document.querySelector("[role='status']");
    if (status) setStatus(status, error.message || "Could not load challenges.", "error");
  });
})();
