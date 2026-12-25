/* Buddy member profiles: public discovery, profile editing and follower actions. */
(() => {
 const $=s=>document.querySelector(s), db=()=>window.supabaseClient;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const status=(m,bad=false)=>{const e=$('#profileStatus')||$('#editStatus');if(e){e.textContent=m;e.className=bad?'error':'muted';}};
 async function current(){if(!db())throw Error('Supabase is not configured.');const {data,error}=await db().auth.getSession();if(error)throw error;return data.session?.user||null;}
 async function upload(file,userId,kind){if(!file)return null;if(!file.type.startsWith('image/'))throw Error('Please choose an image file.');if(file.size>5*1024*1024)throw Error('Images must be 5 MB or smaller.');const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');const path=`${userId}/${kind}-${Date.now()}.${ext}`;const {error}=await db().storage.from('buddy-profiles').upload(path,file,{upsert:true,contentType:file.type});if(error)throw error;return db().storage.from('buddy-profiles').getPublicUrl(path).data.publicUrl;}
 function completion(p){const fields=[p.full_name,p.username,p.bio,p.location,p.avatar_url,p.cover_url];return Math.round(fields.filter(v=>String(v||'').trim()).length/fields.length*100);}
 let cachedPosts=[],viewedProfileId=null,viewingOwnProfile=false,currentPostFilter='all';
 function showPosts(filter='all',own=viewingOwnProfile){
  currentPostFilter=filter;
  const host=$('#profilePosts');if(!host)return;
  const rows=cachedPosts.filter(x=>filter==='all'||(filter==='video'?x.media_type==='video':filter==='photo'&&x.media_url&&x.media_type!=='video'));
  host.innerHTML=rows.map(x=>`<article class="card" data-profile-post-id="${esc(x.id)}"><p class="post-content">${esc(x.content||'')}</p>${x.media_url?(x.media_type==='video'?`<video controls playsinline preload="metadata" src="${esc(x.media_url)}"></video>`:`<img loading="lazy" src="${esc(x.media_url)}" alt="Member post">`):''}<div class="post-meta"><small class="muted">${x.created_at?new Date(x.created_at).toLocaleDateString():''}</small></div>${own&&x.user_id===viewedProfileId?'<div class="profile-post-actions"><button type="button" class="btn secondary" data-profile-post-action="edit">Edit post</button><button type="button" class="btn danger" data-profile-post-action="delete">Delete post</button></div>':''}</article>`).join('')||`<p class="muted">${filter==='all'?'No posts shared yet.':filter==='photo'?'No photos shared yet.':'No videos shared yet.'}</p>`;
 }
 async function manageProfilePost(event){
  const button=event.target.closest('button[data-profile-post-action]');if(!button)return;
  const card=button.closest('[data-profile-post-id]');if(!card)return;
  try{
   const me=await current(),post=cachedPosts.find(row=>row.id===card.dataset.profilePostId);
   if(!me||!viewingOwnProfile||me.id!==viewedProfileId||!post||post.user_id!==me.id)throw Error('You can only edit or delete your own posts.');
   button.disabled=true;
   if(button.dataset.profilePostAction==='edit'){
    const next=window.prompt('Edit your post:',post.content||'');if(next===null)return;
    const content=next.trim();
    const {error}=await db().from('posts').update({content:content||null,updated_at:new Date().toISOString()}).eq('id',post.id).eq('user_id',me.id);if(error)throw error;
    post.content=content||null;showPosts(currentPostFilter,true);status('Post updated.');
   }else if(button.dataset.profilePostAction==='delete'){
    if(!window.confirm('Delete this post?'))return;
    const {error}=await db().from('posts').delete().eq('id',post.id).eq('user_id',me.id);if(error)throw error;
    cachedPosts=cachedPosts.filter(row=>row.id!==post.id);$('#postsCount').textContent=cachedPosts.length;showPosts(currentPostFilter,true);status('Post deleted.');
   }
  }catch(e){status(e.message,true);}
  finally{button.disabled=false;}
 }
 async function profilePage(){const host=$('#profileContent');if(!host)return;try{
  const me=await current(),id=new URLSearchParams(location.search).get('id')||me?.id;
  if(!id){location.href='/login.html?next='+encodeURIComponent('/profile.html');return;}
  const {data:p,error}=await db().from('profiles').select('*').eq('id',id).single();if(error)throw error;if(!p)throw Error('This member profile could not be found.');
  const own=me?.id===id;viewedProfileId=id;viewingOwnProfile=own;let followRow=null,canView=true;
  const followersUrl='/followers.html?id='+encodeURIComponent(id),followingUrl='/following.html?id='+encodeURIComponent(id);
  $('#followersCountLink').href=followersUrl;$('#followingCountLink').href=followingUrl;$('#followersViewAll').href=followersUrl;$('#followingViewAll').href=followingUrl;
  if(!own&&me){const r=await db().from('follows').select('status').eq('follower_id',me.id).eq('following_id',id).maybeSingle();if(r.error)throw r.error;followRow=r.data;}
  if(!own&&p.is_private)canView=followRow?.status==='active';
  $('#displayName').textContent=p.full_name||'Buddy member';$('#username').textContent=p.username?'@'+p.username:'';$('#bio').textContent=p.bio||'This member has not added a bio yet.';$('#location').textContent=p.location||'';$('#joinedAt').textContent=p.created_at?'Joined '+new Date(p.created_at).toLocaleDateString(undefined,{month:'long',year:'numeric'}):'';
  $('#avatarImage').src=p.avatar_url||'assets/images/profiles/default-avatar.svg';$('#avatarImage').onerror=()=>{$('#avatarImage').src='/assets/images/profiles/default-avatar.svg'};
  if(p.cover_url){$('#coverImage').src=p.cover_url;$('#coverImage').hidden=false;$('#coverImage').onerror=()=>{$('#coverImage').hidden=true}}else $('#coverImage').hidden=true;
  $('#editButton').hidden=!own;$('#messageButton').hidden=own||!me;$('#messageButton').href='/messages/new-message.html?user='+encodeURIComponent(id);$('#followButton').hidden=own||!me;$('#followButton').dataset.member=id;
  const progress=completion(p);if(own){$('#profileCompletion').hidden=false;$('#profileCompletionText').textContent=progress+'%';$('#profileProgressBar').style.width=progress+'%';}
  const counts=await Promise.all([db().from('follows').select('*',{count:'exact',head:true}).eq('following_id',id).eq('status','active'),db().from('follows').select('*',{count:'exact',head:true}).eq('follower_id',id).eq('status','active')]);
  $('#followersCount').textContent=counts[0].count||0;$('#followingCount').textContent=counts[1].count||0;
  if(!canView){$('#postsCount').textContent='—';$('#profilePosts').innerHTML='<div class="notice">This profile is private. Follow this member and wait for approval to see their posts.</div>';$('#followersList').innerHTML='';$('#followingList').innerHTML='';$('#followers').hidden=true;$('#following').hidden=true;host.hidden=false;$('#profileStatus').textContent='';$('#followButton').textContent=followRow?.status==='pending'?'Requested':'Follow';$('#followButton').disabled=followRow?.status==='pending';$('#followButton').onclick=()=>toggleFollow(me,id,followRow);return;}
  $('#followers').hidden=false;$('#following').hidden=false;
  const {data:posts,error:postErr}=await db().from('posts').select('id,user_id,content,media_url,media_type,created_at').eq('user_id',id).order('created_at',{ascending:false}).limit(50);if(postErr)throw postErr;
  cachedPosts=posts||[];$('#postsCount').textContent=cachedPosts.length;showPosts('all');
  document.querySelectorAll('[data-profile-filter]').forEach(b=>{b.onclick=()=>{document.querySelectorAll('[data-profile-filter]').forEach(x=>x.classList.toggle('active',x===b));showPosts(b.dataset.profileFilter,own);};});
  const profilePosts=$('#profilePosts');if(!profilePosts.dataset.actionsBound){profilePosts.dataset.actionsBound='true';profilePosts.addEventListener('click',manageProfilePost);}
  await renderConnections('followers',id);await renderConnections('following',id);host.hidden=false;$('#profileStatus').textContent='';
  $('#followButton').textContent=followRow?.status==='active'?'Following':followRow?.status==='pending'?'Requested':'Follow';$('#followButton').disabled=followRow?.status==='pending';$('#followButton').onclick=()=>toggleFollow(me,id,followRow);
 }catch(e){status(e.message,true);}}
 async function renderConnections(kind,id){
  const follower=kind==='followers',col=follower?'follower_id':'following_id',other=follower?'following_id':'follower_id',box=$('#'+kind+'List');
  const {data:edges,error:edgeError}=await db().from('follows').select(`${col},created_at`).eq(other,id).eq('status','active').order('created_at',{ascending:false}).limit(30);
  if(edgeError){console.error(`Could not load ${kind}.`,edgeError);box.textContent='Could not load this list. Please try again.';return;}
  const ids=(edges||[]).map(row=>row[col]);
  if(!ids.length){box.innerHTML='<span class="muted">No members to show yet.</span>';return;}
  const {data:members,error:memberError}=await db().from('profiles').select('id,full_name,username,avatar_url').in('id',ids);
  if(memberError){console.error(`Could not load ${kind} profiles.`,memberError);box.textContent='Could not load this list. Please try again.';return;}
  const byId=new Map((members||[]).map(member=>[member.id,member]));
  box.innerHTML=ids.map(id=>{const p=byId.get(id);if(!p)return'';return `<a class="connection-item" href="/profile.html?id=${encodeURIComponent(p.id)}"><img loading="lazy" src="${esc(p.avatar_url||'/assets/images/profiles/default-avatar.svg')}" alt=""><span><b>${esc(p.full_name||'Buddy member')}</b><small>@${esc(p.username||'member')}</small></span></a>`;}).join('')||'<span class="muted">No member profiles available to show.</span>';
 }
 async function toggleFollow(me,id,existing){if(!me){location.href='/login.html';return;}const b=$('#followButton');b.disabled=true;try{if(existing){const {error}=await db().from('follows').delete().eq('follower_id',me.id).eq('following_id',id);if(error)throw error;}else{const {data:target,error:pe}=await db().from('profiles').select('is_private').eq('id',id).single();if(pe)throw pe;const {error}=await db().from('follows').insert({follower_id:me.id,following_id:id,status:target.is_private?'pending':'active'});if(error)throw error;}await profilePage();}catch(e){status(e.message,true);b.disabled=false;}}
 async function editPage(){const form=$('#editProfileForm');if(!form)return;try{const me=await current();if(!me){location.href='/login.html?next='+encodeURIComponent('/edit-profile.html');return;}const {data:p,error}=await db().from('profiles').select('*').eq('id',me.id).maybeSingle();if(error)throw error;$('#fullName').value=p?.full_name||me.user_metadata?.full_name||'';$('#usernameField').value=p?.username||me.user_metadata?.username||'';$('#bioField').value=p?.bio||'';$('#locationField').value=p?.location||'';$('#privateField').checked=!!p?.is_private;
 form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const username=$('#usernameField').value.trim().toLowerCase();if(!/^[a-z0-9_]{3,30}$/.test(username))throw Error('Username must be 3–30 characters using letters, numbers or underscores.');const avatar=await upload($('#avatarField').files[0],me.id,'avatar'),cover=await upload($('#coverField').files[0],me.id,'cover');const record={id:me.id,full_name:$('#fullName').value.trim(),username,bio:$('#bioField').value.trim(),location:$('#locationField').value.trim(),is_private:$('#privateField').checked,updated_at:new Date().toISOString()};if(avatar)record.avatar_url=avatar;if(cover)record.cover_url=cover;const {error}=await db().from('profiles').upsert(record,{onConflict:'id'});if(error)throw error;await db().auth.updateUser({data:{full_name:record.full_name,username}});location.href='/profile.html';}catch(err){status(err.message,true);btn.disabled=false;}});
 }catch(e){status(e.message,true);}}
 document.addEventListener('DOMContentLoaded',()=>{if($('#profileContent'))profilePage();if($('#editProfileForm'))editPage();});
})();
