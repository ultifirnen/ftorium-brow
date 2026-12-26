import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";

const body = readFileSync(new URL("../src-tauri/src/fill-login.js", import.meta.url), "utf8");
const origin = "https://example.org";
function fixture() {
  const window = { isSecureContext: true, origin };
  window.top = window;
  const form = {
    method: "POST", action: "/login",
    getAttribute(key) { return this[key]; },
    querySelectorAll: () => [],
    submit() { assert.fail("Should never submit a form"); },
  };
  const makeInput = type => ({
    type, form, value: "", autocomplete: "", maxLength: -1, events: [],
    matches: () => false, closest: () => null,
    getBoundingClientRect: () => ({width: 200, height: 20, bottom: 40, top: 20, left: 0, right: 200}),
    dispatchEvent(e) { this.events.push(e.type); },
  });
  const user = makeInput("email");
  const pass = makeInput("password");
  const fields = [user, pass];
  const context = {
    window, Event, URL, innerWidth: 800, innerHeight: 600,
    document: {querySelectorAll: () => fields, baseURI: origin},
    location: new URL(origin), expectedOrigin: origin,
    getComputedStyle: () => ({opacity: "1", visibility: "visible"}),
    login: "test@example.org", secret: "test-only-'🗝",
  };
  const fill = () => runInNewContext(`(function () { ${body} })()`, context);
  return { context, user, pass, form, fields, fill };
}

test("fills a matching visible login without submitting", () => {
  const {context, user, pass, fill} = fixture();
  assert.equal(fill(), true);
  assert.equal(user.value, context.login);
  assert.equal(pass.value, context.secret);
  assert.deepEqual(pass.events, ["input", "change"]);
});

for (const [label, change] of Object.entries({
  "navigation": f => f.context.location = new URL("https://other.example.org"),
  "hidden tab": f => f.context.document.hidden = true,
  "subframe": f => f.context.window.top = {},
  "nonsecure context": f => f.context.window.isSecureContext = false,
  "hidden field": f => f.pass.closest = () => ({}),
  "account creation": f => f.pass.autocomplete = "new-password",
  "multiple password fields": f => f.fields.push({...f.pass}),
  "other account": f => f.user.value = "another@example.org",
  "GET form": f => f.form.method = "GET",
  "cross-origin submit": f => f.form.action = "https://other.example.org",
  "existing password": f => f.pass.value = "already typed",
})) {
  test("leaves inputs untouched on " + label, () => {
    const f = fixture();
    change(f);
    const before = f.fields.map(el => el.value);
    assert.equal(f.fill(), false);
    assert.deepEqual(f.fields.map(el => el.value), before);
    assert.deepEqual(f.pass.events, []);
  });
}
