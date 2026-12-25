document.addEventListener("DOMContentLoaded",async()=>{
  if(document.body.dataset.auth!=="required")return;
  try{const s=await window.BuddyAuth.session();if(!s){const n=encodeURIComponent(location.pathname+location.search);location.href="/login.html?next="+n;}}
  catch(e){console.error(e);}
});