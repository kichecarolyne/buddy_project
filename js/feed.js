/* Buddy Feed: Supabase-backed CRUD + media + social actions.
   Requires public.posts, database/public-posts.sql, database/phase2.sql, and buddy-media. */
(() => {
  const $ = (s, r=document) => r.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const db = () => window.supabaseClient;
  let me = null;
  async function user() {
    if (!db()) { me = null; return null; }
    // The public feed is viewable by guests. getUser() throws
    // AuthSessionMissingError when nobody is signed in, so read the
    // persisted session first and treat an absent session as a guest.
    const { data, error } = await db().auth.getSession();
    if (error) throw error;
    me = data.session?.user || null;
    return me;
  }
  function status(msg, bad=false) {
    const el=$("#feedStatus"); if(el){el.textContent=msg;el.className=bad?"error":"muted";}
  }
  async function upload(file) {
    const allowed = file.type.startsWith("image/") || ["video/mp4","video/webm","video/ogg"].includes(file.type);
    if (!allowed) throw new Error("Choose an image or an MP4, WebM or OGG video.");
    if (file.size > 50*1024*1024) throw new Error("Media must be 50 MB or smaller.");
    const ext=(file.name.split(".").pop()||"bin").toLowerCase();
    const token=(window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const path=`${me.id}/${Date.now()}-${token}.${ext}`;
    const {error}=await db().storage.from("buddy-media").upload(path,file,{upsert:false,contentType:file.type});
    if(error) throw error;
    const {data}=db().storage.from("buddy-media").getPublicUrl(path);
    return {url:data.publicUrl,type:file.type.startsWith("video/")?"video":"image"};
  }
  function mediaHTML(p) {
    if(!p.media_url)return "";
    return p.media_type==="video"
      ? `<video class="post-media" controls playsinline preload="metadata" src="${esc(p.media_url)}"></video>`
      : `<img class="post-media" loading="lazy" src="${esc(p.media_url)}" alt="Post image">`;
  }
  async function counts(postId) {
    const [likes,comments]=await Promise.all([
      db().from("post_likes").select("*",{count:"exact",head:true}).eq("post_id",postId),
      db().from("post_comments").select("*",{count:"exact",head:true}).eq("post_id",postId)
    ]);
    return {likes:likes.count||0,comments:comments.count||0};
  }
  async function render() {
    const host=$("#feedPosts"); if(!host)return;
    if(!db()){host.innerHTML='<article class="card">Connect Supabase in <b>js/supabase.js</b> to load the live feed.</article>';return;}
    try {
      const {data,error}=await db().from("posts").select("id,user_id,content,media_url,media_type,created_at").order("created_at",{ascending:false}).limit(50);
      if(error)throw error;
      const posts=data||[];
      const targetPostId=new URLSearchParams(location.search).get("post");
      if(targetPostId&&!posts.some(post=>post.id===targetPostId)){
        const {data:targetPost,error:targetError}=await db().from("posts")
          .select("id,user_id,content,media_url,media_type,created_at")
          .eq("id",targetPostId)
          .maybeSingle();
        if(targetError)throw targetError;
        if(targetPost)posts.unshift(targetPost);
      }
      if(!posts.length){host.replaceChildren();return;}
      // Resolve post authors from public profiles so the feed shows their real names.
      // Keep the feed usable if profile lookup is restricted or a profile is incomplete.
      const authorIds=[...new Set(posts.map(p=>p.user_id).filter(Boolean))];
      const authorNames=new Map();
      if(authorIds.length){
        const {data:profiles,error:profileError}=await db().from("profiles").select("id,full_name,username").in("id",authorIds);
        if(profileError) console.warn("Could not load post author profiles:",profileError.message);
        (profiles||[]).forEach(profile=>{
          const name=(profile.full_name||"").trim();
          const username=(profile.username||"").trim();
          authorNames.set(profile.id,name|| (username?`@${username}`:""));
        });
      }
      host.innerHTML="";
      for(const p of posts){
        const c=await counts(p.id);
        const mine=me && me.id===p.user_id;
        const authorName=mine
          ? ((authorNames.get(p.user_id)) || me.user_metadata?.full_name || me.user_metadata?.name || me.email?.split("@")[0] || "Your profile")
          : (authorNames.get(p.user_id) || "Name unavailable");
        const card=document.createElement("article");card.className="card post-card";card.dataset.postId=p.id;
        card.innerHTML=`<div class="post-head"><a href="/profile.html?id=${encodeURIComponent(p.user_id)}"><b>${esc(authorName)}</b></a><small>${new Date(p.created_at).toLocaleString()}</small></div>
          <p class="post-content">${esc(p.content)}</p>${mediaHTML(p)}
          <div class="post-actions"><button data-action="like">♡ Like (${c.likes})</button><button data-action="comment">Comment (${c.comments})</button><button data-action="share">Share</button><button data-action="repost">Repost</button><button data-action="save">Save</button></div>
          <div class="comment-area" hidden><textarea maxlength="1000" placeholder="Write a comment"></textarea><button data-action="send-comment">Post comment</button><div class="comments-list"></div></div>`;
        host.append(card);
      }
      if(targetPostId){
        const targetCard=[...host.children].find(card=>card.dataset.postId===targetPostId);
        if(targetCard){
          targetCard.classList.add("notification-target");
          targetCard.scrollIntoView({behavior:"smooth",block:"center"});
        }
      }
    } catch(e){status(e.message,true);}
  }
  async function needLogin(){const s=await window.BuddyAuth.session();if(!s){location.href="/login.html";return false;}me=s.user;return true;}
  async function comments(card) {
    const area=$(".comment-area",card), list=$(".comments-list",area);
    const {data,error}=await db().from("post_comments").select("id,user_id,body,created_at").eq("post_id",card.dataset.postId).order("created_at");
    if(error)throw error;
    const commenterIds=[...new Set((data||[]).map(x=>x.user_id).filter(Boolean))];
    const names=new Map();
    if(commenterIds.length){
      const {data:profiles,error:profileError}=await db().from("profiles").select("id,full_name,username").in("id",commenterIds);
      if(profileError)console.warn("Could not load commenter profiles:",profileError.message);
      (profiles||[]).forEach(p=>{
        const fullName=(p.full_name||"").trim(), username=(p.username||"").trim();
        names.set(p.id,fullName||(username?`@${username}`:"Name unavailable"));
      });
    }
    list.innerHTML=(data||[]).map(x=>{
      const name=names.get(x.user_id)||"Name unavailable";
      return `<p><b>${esc(name)}:</b> ${esc(x.body)}</p>`;
    }).join("")||"<p>No comments yet.</p>";
  }
  document.addEventListener("DOMContentLoaded",async()=>{
    const feedPosts=$("#feedPosts");
    const form=$("#postForm");
    if(!feedPosts&&!form)return;
    try{await user();if(feedPosts)await render();}catch(e){status(e.message,true);}
    const mediaInput=$("#postMedia"), preview=$("#mediaPreview");
    if(mediaInput && preview) mediaInput.addEventListener("change",()=>{
      preview.replaceChildren(); const file=mediaInput.files?.[0]; if(!file)return;
      if(file.size>50*1024*1024){mediaInput.value="";status("Media must be 50 MB or smaller.",true);return;}
      const url=URL.createObjectURL(file); const el=document.createElement(file.type.startsWith("video/")?"video":"img");
      el.src=url; if(el.tagName==="VIDEO"){el.controls=true;el.playsInline=true;} else el.alt="Selected image preview";
      el.className="post-media"; preview.append(el);
    });
    if(form)form.addEventListener("submit",async e=>{
      e.preventDefault();
      try{
        if(!await needLogin())return;
        const text=$("#postText").value.trim(), file=$("#postMedia")?.files?.[0];
        if(!text&&!file)throw new Error("Add text or choose a photo/video.");
        if(file && file.size>50*1024*1024)throw new Error("Media must be 50 MB or smaller.");
        let m={url:null,type:null};if(file)m=await upload(file);
        const {error}=await db().from("posts").insert({user_id:me.id,content:text||null,media_url:m.url,media_type:m.type});
        if(error)throw error;form.reset();status("Post published.");await render();
      }catch(err){status(err.message,true);}
    });
    if(feedPosts)feedPosts.addEventListener("click",async e=>{
      const b=e.target.closest("button[data-action]");if(!b)return;
      try{
        if(!await needLogin())return;
        const card=b.closest("[data-post-id]"), id=card.dataset.postId, action=b.dataset.action;
        if(action==="like"){
          const {data:existing,error:q}=await db().from("post_likes").select("post_id").eq("post_id",id).eq("user_id",me.id).maybeSingle();if(q)throw q;
          const result=existing?await db().from("post_likes").delete().eq("post_id",id).eq("user_id",me.id):await db().from("post_likes").insert({post_id:id,user_id:me.id});
          if(result.error)throw result.error;await render();
        } else if(action==="comment"){const area=$(".comment-area",card);area.hidden=!area.hidden;if(!area.hidden)await comments(card);}
        else if(action==="send-comment"){
          const body=$(".comment-area textarea",card).value.trim();if(!body)throw new Error("Write a comment first.");
          const {error}=await db().from("post_comments").insert({post_id:id,user_id:me.id,body});if(error)throw error;
          $(".comment-area textarea",card).value="";await comments(card);
        } else if(action==="share"){
          if(navigator.share)await navigator.share({title:"Buddy post",url:location.origin+location.pathname+"?post="+id});
          else {await navigator.clipboard.writeText(location.origin+location.pathname+"?post="+id);status("Post link copied.");}
        } else if(action==="repost"||action==="save"){
          const table=action==="repost"?"post_reposts":"post_saves";
          const {error}=await db().from(table).upsert({post_id:id,user_id:me.id},{onConflict:"post_id,user_id"});if(error)throw error;status(action==="repost"?"Reposted.":"Saved.");
        }
      }catch(err){status(err.message,true);}
    });
  });
})();