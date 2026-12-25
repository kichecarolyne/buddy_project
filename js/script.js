document.addEventListener("DOMContentLoaded",()=>{
 document.querySelectorAll("[data-year]").forEach(x=>x.textContent=new Date().getFullYear());
 document.querySelectorAll("[data-logout]").forEach(x=>x.addEventListener("click",()=>window.BuddyAuth.logout()));
});