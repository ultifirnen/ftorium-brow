use crate::{ACTIVE_TAB, PANEL_GENERATION, PANEL_WIDTH, label, store, with_view};
use gtk::{glib::VariantDict, prelude::WidgetExt};
use javascriptcore::ValueExt;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::ffi::{CStr, CString, c_char, c_int};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager, Url, async_runtime};
use webkit2gtk::WebViewExt;

type Vault = BTreeMap<String, BTreeMap<String, String>>;
type Result<T> = std::result::Result<T, &'static str>;
const PROFILE: &CStr = if cfg!(test) {
    c"test-v1"
} else if cfg!(debug_assertions) {
    c"development-v1"
} else {
    c"release-v1"
};

#[derive(Deserialize, Serialize, PartialEq, Eq)]
pub struct Account {
    origin: String,
    username: String,
}

unsafe extern "C" {
    fn ftorium_read_logins(profile: *const c_char, out: *mut *mut c_char, len: *mut usize)
    -> c_int;
    fn ftorium_write_logins(profile: *const c_char, json: *const c_char) -> c_int;
    fn secret_password_free(password: *mut c_char);
}

fn load() -> Result<Vault> {
    let mut raw = std::ptr::null_mut();
    let mut len = 0;
    // The adapter returns a libsecret-owned allocation or NULL for a missing item.
    if unsafe { ftorium_read_logins(PROFILE.as_ptr(), &mut raw, &mut len) } == 0 {
        return Err("keyring");
    }
    if raw.is_null() {
        return Ok(Vault::new());
    }
    let vault =
        serde_json::from_slice(unsafe { std::slice::from_raw_parts(raw.cast::<u8>(), len) });
    unsafe { secret_password_free(raw) };
    vault.map_err(|_| "invalidVault")
}

fn persist(vault: &Vault) -> Result<()> {
    let json = if vault.is_empty() {
        None
    } else {
        let bytes = serde_json::to_vec(vault).map_err(|_| "invalidVault")?;
        Some(CString::new(bytes).map_err(|_| "invalidVault")?)
    };
    // NULL deletes the final item. The synchronous call borrows both strings.
    let data = json.as_ref().map_or(std::ptr::null(), |s| s.as_ptr());
    if unsafe { ftorium_write_logins(PROFILE.as_ptr(), data) } == 0 {
        return Err("keyring");
    }
    Ok(())
}

async fn access<T: Send + 'static>(
    app: AppHandle,
    operation: impl FnOnce(Vault) -> Result<T> + Send + 'static,
) -> Result<T> {
    async_runtime::spawn_blocking(move || {
        // Serialize read-modify-write across windows and processes, even during unlock.
        let dir = store::data_dir(&app).map_err(|_| "keyring")?;
        let lock = std::fs::File::open(dir).map_err(|_| "keyring")?;
        lock.try_lock().map_err(|_| "busy")?;
        operation(load()?)
    })
    .await
    .map_err(|_| "keyring")?
}

fn matches_site(url: &Url, origin: &str) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.origin().ascii_serialization() == origin
}

fn accounts(vault: Vault) -> Vec<Account> {
    vault
        .into_iter()
        .flat_map(|(origin, users)| {
            users.into_keys().map(move |username| Account {
                origin: origin.clone(),
                username,
            })
        })
        .collect()
}

fn save(vault: &mut Vault, account: Account, password: String, replace: bool) -> Result<()> {
    let Account { origin, username } = account;
    let url = Url::parse(&origin).map_err(|_| "invalid")?;
    if !matches_site(&url, &origin)
        || origin.len() > 512
        || username.trim().is_empty()
        || username.len() > 1024
        || username.chars().any(char::is_control)
        || password.is_empty()
        || password.len() > 4096
        || password.contains(['\0', '\n', '\r'])
    {
        return Err("invalid");
    }
    if vault
        .get(&origin)
        .is_some_and(|users| users.contains_key(&username))
        != replace
    {
        return Err(if replace { "missing" } else { "duplicate" });
    }
    vault.entry(origin).or_default().insert(username, password);
    Ok(())
}

fn remove(vault: &mut Vault, account: &Account) -> Result<()> {
    let users = vault.get_mut(&account.origin).ok_or("missing")?;
    users.remove(&account.username).ok_or("missing")?;
    if users.is_empty() {
        vault.remove(&account.origin);
    }
    Ok(())
}

#[tauri::command]
pub async fn password_list(app: AppHandle) -> Result<Vec<Account>> {
    access(app, |vault| Ok(accounts(vault))).await
}

#[tauri::command]
pub async fn password_save(
    app: AppHandle,
    account: Account,
    password: String,
    replace: bool,
) -> Result<Vec<Account>> {
    access(app, move |mut vault| {
        save(&mut vault, account, password, replace)?;
        persist(&vault)?;
        Ok(accounts(vault))
    })
    .await
}

#[tauri::command]
pub async fn password_delete(app: AppHandle, account: Account) -> Result<Vec<Account>> {
    access(app, move |mut vault| {
        remove(&mut vault, &account)?;
        persist(&vault)?;
        Ok(accounts(vault))
    })
    .await
}

#[tauri::command]
pub async fn password_fill(app: AppHandle, tab_id: u32, account: Account) -> Result<()> {
    let generation = PANEL_GENERATION.load(Ordering::Acquire);
    let current = app.get_webview(&label(tab_id)).ok_or("site")?;
    if PANEL_WIDTH.load(Ordering::Relaxed) == 0
        || ACTIVE_TAB.load(Ordering::Relaxed) != tab_id
        || !matches_site(&current.url().map_err(|_| "site")?, &account.origin)
    {
        return Err("site");
    }
    let (account, password) = access(app.clone(), move |mut vault| {
        let password = vault
            .get_mut(&account.origin)
            .and_then(|users| users.remove(&account.username))
            .ok_or("missing")?;
        Ok((account, password))
    })
    .await?;
    let (tx, mut rx) = async_runtime::channel(1);
    with_view(&app, tab_id, move |view| {
        // A keyring unlock may have taken minutes. Check the actual view again.
        if generation != PANEL_GENERATION.load(Ordering::Acquire)
            || ACTIVE_TAB.load(Ordering::Relaxed) != tab_id
            || !view.is_mapped()
            || view.is_loading()
            || !view.tls_info().is_some_and(|(_, errors)| errors.is_empty())
            || !view
                .uri()
                .and_then(|s| Url::parse(&s).ok())
                .is_some_and(|url| matches_site(&url, &account.origin))
        {
            let _ = tx.try_send(Err("site"));
            return;
        }
        let args = VariantDict::new(None);
        args.insert("expectedOrigin", account.origin);
        args.insert("login", account.username);
        args.insert("secret", password);
        view.call_async_javascript_function(
            include_str!("fill-login.js"),
            Some(&args.end()),
            Some("dev.ftorium.browser.passwords"),
            None,
            None::<&webkit2gtk::gio::Cancellable>,
            move |result| {
                let filled = result.is_ok_and(|value| value.is_boolean() && value.to_boolean());
                let _ = tx.try_send(if filled { Ok(()) } else { Err("form") });
            },
        );
    })
    .map_err(|_| "site")?;
    rx.recv().await.unwrap_or(Err("site"))
}

#[cfg(test)]
mod tests {
    use super::*;
    const SITE: &str = "https://example.org";

    fn account(name: &str) -> Account {
        Account {
            origin: SITE.into(),
            username: name.into(),
        }
    }

    #[test]
    fn exact_https_origin() {
        let matches = |raw| matches_site(&Url::parse(raw).unwrap(), SITE);
        assert!(matches("https://example.org:443/login"));
        for other in [
            "http://example.org",
            "https://example.org:8443",
            "https://www.example.org",
            "https://user@example.org",
            "https://example.org.invalid",
            "about:blank",
            "blob:https://example.org/test",
        ] {
            assert!(!matches(other));
        }
    }

    #[test]
    fn separate_logins_and_explicit_replacement() {
        let mut vault = Vault::new();
        assert_eq!(
            save(&mut vault, account("one"), "first".into(), true),
            Err("missing")
        );
        save(&mut vault, account("one"), "first".into(), false).unwrap();
        save(&mut vault, account("two"), "second".into(), false).unwrap();
        assert_eq!(
            save(&mut vault, account("one"), "new".into(), false),
            Err("duplicate")
        );
        assert_eq!(vault[SITE]["one"], "first");
        save(&mut vault, account("one"), "new".into(), true).unwrap();
        assert_eq!(vault[SITE]["one"], "new");
        remove(&mut vault, &account("two")).unwrap();
        assert!(accounts(vault.clone()) == vec![account("one")]);
        assert_eq!(
            serde_json::to_value(accounts(vault.clone())).unwrap(),
            serde_json::json!([{"origin":SITE,"username":"one"}])
        );
        remove(&mut vault, &account("one")).unwrap();
        assert!(vault.is_empty());
    }

    #[test]
    fn invalid_entries_never_enter_vault() {
        let mut vault = Vault::new();
        for origin in [
            "http://example.org",
            "https://example.org/login",
            "https://user@example.org",
        ] {
            let item = Account {
                origin: origin.into(),
                ..account("one")
            };
            assert_eq!(save(&mut vault, item, "test".into(), false), Err("invalid"));
        }
        assert_eq!(
            save(&mut vault, account(""), "test".into(), false),
            Err("invalid")
        );
        assert_eq!(
            save(&mut vault, account("one"), "".into(), false),
            Err("invalid")
        );
        assert!(vault.is_empty());
    }

    #[test]
    fn isolated_keyring() {
        // libsecret reads its backend configuration once. Never open the desktop keyring.
        let temp = tempfile::tempdir().unwrap();
        let result = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--ignored", "--exact", "passwords::tests::keyring_child"])
            .env("DBUS_SESSION_BUS_ADDRESS", "unix:path=/nonexistent")
            .env("SECRET_BACKEND", "file")
            .env("SECRET_FILE_TEST_PATH", temp.path().join("test.keyring"))
            .env("SECRET_FILE_TEST_PASSWORD", "test-only")
            .env("HOME", temp.path())
            .output()
            .unwrap();
        assert!(
            result.status.success(),
            "{} {}",
            String::from_utf8_lossy(&result.stdout),
            String::from_utf8_lossy(&result.stderr)
        );
        assert!(temp.path().join("test.keyring").exists());
    }

    #[test]
    #[ignore = "run via isolated_keyring"]
    fn keyring_child() {
        assert_eq!(std::env::var("SECRET_BACKEND").as_deref(), Ok("file"));
        assert_eq!(
            std::env::var("DBUS_SESSION_BUS_ADDRESS").as_deref(),
            Ok("unix:path=/nonexistent")
        );
        let mut vault = load().unwrap();
        assert!(vault.is_empty());
        save(&mut vault, account("тест"), "test-only-🔐".into(), false).unwrap();
        persist(&vault).unwrap();
        assert_eq!(load().unwrap(), vault);
        save(&mut vault, account("тест"), "changed".into(), true).unwrap();
        persist(&vault).unwrap();
        assert_eq!(load().unwrap(), vault);
        remove(&mut vault, &account("тест")).unwrap();
        persist(&vault).unwrap();
        assert!(load().unwrap().is_empty());
    }
}
