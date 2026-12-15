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
export {};
