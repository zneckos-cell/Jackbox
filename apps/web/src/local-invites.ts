const nicknameKey = "jackbox.guestNickname";
const entry = document.querySelector<HTMLFormElement>("#guest-entry");
const nameInput = entry?.querySelector<HTMLInputElement>('[name="name"]');
if (entry && nameInput) {
  try { nameInput.value = localStorage.getItem(nicknameKey)?.slice(0, 32) ?? ""; } catch { /* Storage may be disabled. */ }
  entry.addEventListener("submit", () => {
    try { localStorage.setItem(nicknameKey, nameInput.value.trim()); } catch { /* Storage is optional. */ }
  });
  document.querySelector("#forget-name")?.addEventListener("click", () => {
    try { localStorage.removeItem(nicknameKey); } catch { /* Storage is optional. */ }
    nameInput.value = "";
    nameInput.focus();
  });
}

const invite = document.querySelector<HTMLInputElement>("#invite-link");
const copy = document.querySelector<HTMLButtonElement>("#copy-invite");
const status = document.querySelector<HTMLElement>("#invite-status");
if (invite && copy && status) {
  invite.value = new URL(invite.value, location.origin).href;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(invite.value);
      status.textContent = copy.dataset.copied ?? "";
    } catch {
      invite.focus();
      invite.select();
      status.textContent = copy.dataset.select ?? "";
    }
  });
}
// Play the transition once when a lobby actually enters a server session.
try {
  const marker = "neonnest.lobby";
  if (document.body.matches(".arena:not(.playing)")) sessionStorage.setItem(marker, "1");
  else if (document.body.dataset.soundKey && sessionStorage.getItem(marker)) {
    sessionStorage.removeItem(marker);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const flash = document.createElement("div");
      flash.className = "arena-flash";
      flash.setAttribute("aria-hidden", "true");
      document.body.append(flash);
      for (const [index, digit] of ["3","2","1"].entries()) {
        setTimeout(() => {
          flash.textContent = digit;
          flash.animate([{ transform: "scale(1.3)" }, { opacity: 0 }], 480);
        }, index * 500);
      }
      setTimeout(() => flash.remove(), 1500);
    }
  } else sessionStorage.removeItem(marker);
} catch { /* Storage may be disabled. */ }
export {};

function rememberAvatar(name:string) {
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: Synchronous preference must survive navigation and random loopback ports in browsers without CookieStore.
    document.cookie = `nnAvatar=${encodeURIComponent(name)}; Path=/play; Max-Age=31536000; SameSite=Lax`;
  } catch { /* Optional preference */ }
}
document.querySelector("#avatar-picker form")?.addEventListener("submit",event=>{
  if(event instanceof SubmitEvent && event.submitter instanceof HTMLButtonElement) rememberAvatar(event.submitter.value);
});
if(entry){
  const faces = Array.from(entry.querySelectorAll<HTMLInputElement>('[name="avatar"]'));
  const hero = entry.querySelector<HTMLImageElement>(".hero-avatar");
  function selectFace(face:HTMLInputElement){
    if(!hero)return;
    face.checked=true;
    hero.src = `/avatars/${face.value}.png`;
    hero.alt = face.value;
    rememberAvatar(face.value);
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches && !document.querySelector("#pause-entry:checked")){
      hero.animate([{scale:.7,opacity:.2},{scale:1.06,opacity:1},{scale:1}],330);
    }
  }
  for(const face of faces)face.onchange=()=>selectFace(face);
  for(const arrow of entry.querySelectorAll<HTMLButtonElement>("[data-cycle]")){
    arrow.onclick=()=>{
      const next=faces[(faces.findIndex(f=>f.checked)+Number(arrow.dataset.cycle)+faces.length)%faces.length];
      if(next)selectFace(next);
    };
  }
  const code=entry.querySelector<HTMLInputElement>('[name="code"]');
  entry.onkeydown=event=>{
    if(event.key==="Enter" && code && (event.target===code || (event.target===nameInput && code.value.trim()))){
      event.preventDefault();
      entry.requestSubmit(entry.querySelector('button[value="join"]'));
    }
  };
}

try {
  const transition = "neonnest.arriving";
  const arriving = sessionStorage.getItem(transition);
  sessionStorage.removeItem(transition);
  entry?.addEventListener("submit",()=>{
    if(!document.querySelector("#pause-entry:checked")) {
      try { sessionStorage.setItem(transition,"1"); } catch { /* Optional animation */ }
    }
  });
  if(arriving && document.body.matches(".arena:not(.playing)") && !matchMedia("(prefers-reduced-motion: reduce)").matches){
    document.querySelector(".play-shell")?.animate([{opacity:0,scale:.84},{opacity:1,scale:1}],{duration:500,easing:"ease-out"});
  }
} catch { /* Storage may be disabled. */ }
