/* Buddy navigation interactions; isolated from existing application scripts. */
document.addEventListener("DOMContentLoaded", async () => {
  const drawer = document.getElementById("buddyDrawer");
  const backdrop = document.querySelector("[data-menu-backdrop]");
  const openButton = document.querySelector("[data-menu-open]");
  const closeButton = document.querySelector("[data-menu-close]");
  const profile = document.getElementById("buddyProfileMenu");
  const profileButton = document.querySelector("[data-profile-toggle]");
  const primaryNav = document.querySelector(".buddy-primary");

  profile?.querySelectorAll(".buddy-menu-section a").forEach(link => {
    if (link.querySelector("span")?.textContent.trim() === "Edit Profile") {
      link.href = "/edit-profile.html";
    }
  });

  if (primaryNav && !primaryNav.querySelector('[data-nav="create"]')) {
    const createLink = document.createElement("a");
    createLink.href = "/create.html";
    createLink.className = "buddy-create-link";
    createLink.dataset.nav = "create";
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "＋";
    createLink.append(icon, document.createTextNode(" Create"));
    primaryNav.append(createLink);
  }
  const mobileCreate = document.querySelector(".buddy-mobile-bottom .mobile-create");
  if (mobileCreate) mobileCreate.href = "/create.html";
  document.querySelectorAll('.buddy-drawer-section a[href="/index.html#postMedia"]').forEach(link => {
    link.href = "/create.html";
  });

  const closeDrawer = () => {
    drawer?.classList.remove("is-open");
    drawer?.setAttribute("aria-hidden", "true");
    if (backdrop) backdrop.hidden = true;
    openButton?.setAttribute("aria-expanded", "false");
    document.body.classList.remove("buddy-menu-open");
  };
  const openDrawer = () => {
    if (!drawer || !backdrop) return;
    if (profile) profile.hidden = true;
    profileButton?.setAttribute("aria-expanded", "false");
    backdrop.hidden = false;
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    openButton?.setAttribute("aria-expanded", "true");
    document.body.classList.add("buddy-menu-open");
    closeButton?.focus();
  };

  openButton?.addEventListener("click", openDrawer);
  closeButton?.addEventListener("click", closeDrawer);
  backdrop?.addEventListener("click", closeDrawer);
  drawer?.querySelectorAll("a").forEach(link => link.addEventListener("click", closeDrawer));
  profileButton?.addEventListener("click", () => {
    if (!profile || profileButton.hidden) return;
    const show = profile.hidden;
    profile.hidden = !show;
    profileButton.setAttribute("aria-expanded", String(show));
    if (show) closeDrawer();
  });
  document.addEventListener("click", event => {
    if (profile && !profile.hidden && !event.target.closest(".buddy-profile-wrap")) {
      profile.hidden = true;
      profileButton?.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeDrawer();
      if (profile) profile.hidden = true;
      profileButton?.setAttribute("aria-expanded", "false");
    }
  });

  const path = location.pathname;
  const key = path === "/" || path.endsWith("/index.html")
    ? "home"
    : path.endsWith("/create.html")
      ? "create"
    : path.includes("/messages/")
      ? "messages"
      : path.endsWith("/search.html")
        ? "explore"
        : "";
  if (key) document.querySelectorAll(`[data-nav="${key}"]`).forEach(link => link.classList.add("active"));

  const setBadges = count => {
    document.querySelectorAll(".buddy-badge").forEach(badge => {
      badge.textContent = count > 99 ? "99+" : String(count);
      badge.hidden = count < 1;
    });
  };

  try {
    const session = window.BuddyAuth?.session ? await window.BuddyAuth.session() : null;
    const user = session?.user;
    document.querySelectorAll(".buddy-profile-wrap").forEach(wrap => {
      const button = wrap.querySelector("[data-profile-toggle]");
      if (button) button.hidden = !user;
    });
    document.querySelectorAll("[data-guest-auth]").forEach(element => { element.hidden = !!user; });

    if (!user) {
      setBadges(0);
      return;
    }

    const name = user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.email?.split("@")[0] ||
      "Buddy member";
    const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "U";
    document.querySelectorAll("[data-user-initials]").forEach(element => { element.textContent = initials; });
    document.querySelectorAll("[data-user-name]").forEach(element => { element.textContent = name; });
    document.querySelectorAll("[data-user-email]").forEach(element => {
      element.textContent = user.email || "Your Buddy account";
    });

    if (window.supabaseClient && document.querySelector(".buddy-badge")) {
      try {
        const {count, error} = await window.supabaseClient
          .from("notifications")
          .select("id", {count: "exact", head: true})
          .eq("recipient_id", user.id)
          .is("read_at", null);
        if (error) throw error;
        setBadges(count || 0);
      } catch (error) {
        console.error("Could not load the unread notification count.", error);
        setBadges(0);
      }
    }
  } catch (error) {
    console.error("Could not load Buddy navigation account or notifications.", error);
    document.querySelectorAll(".buddy-profile-wrap").forEach(wrap => {
      const button = wrap.querySelector("[data-profile-toggle]");
      if (button) button.hidden = true;
    });
    document.querySelectorAll("[data-guest-auth]").forEach(element => { element.hidden = false; });
    setBadges(0);
  }
});
