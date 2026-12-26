// WebKit calls this body in a private script world with three native arguments.
if (window !== window.top || !window.isSecureContext || document.hidden ||
    window.origin !== expectedOrigin || location.origin !== expectedOrigin) return false;

function visible(field) {
  const box = field.getBoundingClientRect();
  const style = getComputedStyle(field);
  return !field.matches(":disabled, [readonly]") && !field.closest("[inert], [hidden]") &&
    style.visibility === "visible" && Number(style.opacity) > 0 &&
    box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 &&
    box.left < innerWidth && box.top < innerHeight;
}

const inputs = Array.from(document.querySelectorAll("input")).filter(visible);
const passwords = inputs.filter(field => field.type === "password");
if (passwords.length !== 1) return false;
const field = passwords[0];
if (field.autocomplete.includes("new-password") || field.autocomplete.includes("one-time-code")) return false;
if (field.value) return false;
const form = field.form;
if (form) {
  const action = form.getAttribute("action") || location.href;
  if (new URL(action, document.baseURI).origin !== expectedOrigin ||
      form.getAttribute("method")?.toLowerCase() !== "post") return false;
  for (const submit of form.querySelectorAll("[formaction], [formmethod]")) {
    if (submit.hasAttribute("formaction") && new URL(submit.formAction).origin !== expectedOrigin) return false;
    if (submit.hasAttribute("formmethod") && submit.formMethod !== "post") return false;
  }
}
const candidates = inputs.filter(input => input.form === form &&
  ["text", "email", "tel"].includes(input.type) && !input.autocomplete.includes("one-time-code"));
const username = candidates.find(input => input.autocomplete.includes("username")) ??
  candidates.find(input => input.type === "email" || /login|user|email/i.test(input.name)) ??
  (form && candidates.length === 1 ? candidates[0] : null);
if (candidates.length && !username) return false;
if (username && username.value && username.value !== login) return false;
if (field.maxLength >= 0 && secret.length > field.maxLength) return false;
if (username) username.value = login;
field.value = secret;
for (const input of [username, field]) {
  if (!input) continue;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
return true;
