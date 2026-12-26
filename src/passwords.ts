import { invoke } from "@tauri-apps/api/core";
import { language, t } from "./i18n";

interface Account {
  origin: string;
  username: string;
}

const local = (ru: string, en: string) => language() === "ru" ? ru : en;

function message(code: unknown): string {
  switch (code) {
    case "site": return local("Откройте нужный сайт по HTTPS и дождитесь загрузки.", "Load the matching HTTPS site first.");
    case "form": return local("Нужна видимая форма входа с пустым полем пароля. Проверьте логин и адрес сайта.", "Show the login form, check the username and clear the password field.");
    case "duplicate": return local("Такой логин уже есть. Выберите «Изменить».", "Login already saved. Choose Edit.");
    case "invalid": return local("Проверьте HTTPS-адрес, логин и пароль.", "Check the HTTPS address, username and password.");
    case "missing": return local("Запись изменилась. Откройте панель заново.", "Entry changed. Reopen the panel.");
    case "busy": return local("Хранилище занято. Повторите попытку.", "Vault busy. Please retry.");
    case "invalidVault": return local("Не удалось прочитать данные. Хранилище не изменено.", "Unreadable data. Vault left unchanged.");
    default: return local("Запустите и разблокируйте Secret Service, например GNOME Keyring или KWallet.", "Start and unlock a Secret Service provider such as GNOME Keyring or KWallet.");
  }
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

function button(label: string, action: () => void, primary = false) {
  const el = node("button", primary ? "action-btn primary" : "action-btn", label);
  el.type = "button";
  el.onclick = action;
  return el;
}

function input(label: string, type = "text") {
  const el = node("input", "text-input");
  el.type = type;
  el.autocomplete = "off";
  el.spellcheck = false;
  el.placeholder = label;
  el.setAttribute("aria-label", label);
  return el;
}

function generatedPassword(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), n => alphabet[n & 63]).join("");
}

function site(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
  } catch { /* Start page or incomplete address. */ }
  return "";
}

export function mountPasswords(
  active: () => { id: number; url: string },
  resize: (width: number) => void,
  closePermissions: () => void,
) {
  const trigger = document.querySelector<HTMLButtonElement>("#password-btn")!;
  const panel = document.getElementById("password-panel")!;
  const content = node("div", "vault-body");
  const status = node("p", "vault-status");
  status.setAttribute("role", "status");
  let entries: Account[] = [];
  let origin = "";
  let generation = 0;
  let idleTimer = 0;

  function close() {
    if (panel.hidden) return;
    generation++;
    window.clearTimeout(idleTimer);
    entries = [];
    content.replaceChildren();
    panel.replaceChildren();
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    resize(0);
  }

  async function request(command: string, args: Record<string, unknown> = {}) {
    const token = ++generation;
    status.textContent = t("Loading…");
    const controls = content.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button:enabled,input:enabled");
    controls.forEach(el => el.disabled = true);
    try {
      const result = await invoke<Account[]>(command, args);
      if (token !== generation) return;
      if (command === "password_fill") {
        close();
        return;
      }
      entries = result;
      list();
      if (command === "password_save") status.textContent = local("Сохранено", "Saved");
      if (command === "password_delete") status.textContent = local("Удалено", "Deleted");
    } catch (error) {
      if (token !== generation) return;
      controls.forEach(el => el.disabled = false);
      status.textContent = message(error);
      if (command === "password_list") {
        content.replaceChildren(button(local("Повторить", "Retry"), () => void request("password_list")));
      }
    }
  }

  function edit(entry?: Account) {
    status.textContent = "";
    const form = node("form", "vault-form");
    form.autocomplete = "off";
    const address = input(local("Сайт", "Website"), "url");
    address.placeholder = "https://example.org";
    address.value = entry?.origin ?? origin;
    const user = input(local("Логин", "Username"));
    user.value = entry?.username ?? "";
    user.maxLength = 256;
    user.readOnly = address.readOnly = !!entry;
    const password = input(local("Новый пароль", "New password"), "password");
    password.autocomplete = "new-password";
    password.maxLength = 1024;
    for (const field of [address, user, password]) {
      field.required = true;
      const label = node("label", "", field.getAttribute("aria-label")!);
      label.append(field);
      form.append(label);
    }
    const show = button(local("Показать", "Show"), () => {
      const hidden = password.type === "password";
      password.type = hidden ? "text" : "password";
      show.textContent = hidden ? local("Скрыть", "Hide") : local("Показать", "Show");
    });
    const tools = node("div", "vault-actions");
    tools.append(show, button(local("Сгенерировать", "Generate"), () => {
      password.value = generatedPassword();
    }));
    const actions = node("div", "vault-actions");
    const submit = node("button", "action-btn primary", entry ? local("Обновить", "Update") : local("Сохранить", "Save"));
    submit.type = "submit";
    actions.append(submit, button(t("Cancel"), list));
    form.append(tools, actions);
    form.onsubmit = event => {
      event.preventDefault();
      const account = { origin: site(address.value), username: user.value.trim() };
      if (!account.origin || !account.username) {
        status.textContent = message("invalid");
        return;
      }
      void request("password_save", { account, password: password.value, replace: !!entry });
    };
    content.replaceChildren(form);
    (entry ? password : origin ? user : address).focus();
  }

  function list() {
    status.textContent = "";
    const search = input(local("Сайт или логин", "Site or username"), "search");
    const add = button(local("Добавить", "Add"), () => edit(), true);
    const tools = node("div", "vault-actions");
    tools.append(search, add);
    const rows = node("div", "vault-list");
    const sorted = [...entries].sort((a, b) => Number(b.origin === origin) - Number(a.origin === origin));
    function render() {
      const q = search.value.trim().toLowerCase();
      rows.replaceChildren();
      for (const account of sorted) {
        if (!(account.origin + " " + account.username).toLowerCase().includes(q)) continue;
        const row = node("div", "vault-row");
        const actions = node("div", "vault-actions");
        if (account.origin === origin) {
          actions.append(button(local("Заполнить", "Fill"), () => {
            void request("password_fill", { tabId: active().id, account });
          }, true));
        }
        actions.append(button(t("Edit"), () => edit(account)), button(t("Delete"), () => {
          actions.replaceChildren(button(local("Удалить логин?", "Delete login?"), () => {
            void request("password_delete", { account });
          }), button(t("Cancel"), render));
        }));
        row.append(node("div", "vault-site", account.origin), node("bdi", "", account.username), actions);
        rows.append(row);
      }
      if (!rows.childElementCount) rows.append(node("p", "row-desc", t(q ? "No matches." : "Nothing here yet.")));
    }
    search.oninput = render;
    content.replaceChildren(tools, rows);
    render();
  }

  function resetTimeout() {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(close, 120_000);
  }

  function open() {
    if (!panel.hidden) return;
    closePermissions();
    origin = site(active().url);
    const head = node("div", "vault-head");
    head.append(node("h2", "", t("Passwords")), button(t("Close"), close));
    const hint = node("p", "row-desc", origin
      ? local("Заполнение доступно для ", "Fill available for ") + origin
      : local("Для заполнения откройте сайт по HTTPS.", "Open an HTTPS site to fill a login."));
    panel.replaceChildren(head, hint, status, content);
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    resetTimeout();
    resize(panel.offsetWidth);
    void request("password_list");
  }

  panel.addEventListener("keydown", resetTimeout);
  panel.addEventListener("pointerdown", resetTimeout);
  trigger.onclick = () => panel.hidden ? open() : close();
  document.addEventListener("pointerdown", event => {
    if (!event.composedPath().includes(panel) && !event.composedPath().includes(trigger)) close();
  });
  window.addEventListener("ftorium:language", close);
  window.addEventListener("ftorium:passwords", open);
  return { close, visible: () => !panel.hidden };
}
