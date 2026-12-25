document.addEventListener("click",async e=>{
 const target=e.target.closest("[data-member-action]");if(!target)return;
 e.preventDefault();
 try{const s=await window.BuddyAuth.session();if(!s){location.href="/login.html";return;}}
 catch(err){alert(err.message);}
});