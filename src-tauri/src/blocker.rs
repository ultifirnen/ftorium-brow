// The high-level webkit2gtk bindings omit UserContentFilter.
use std::{cell::RefCell, ptr};
use webkit2gtk::{
    WebView, WebViewExt, ffi, gio,
    glib::{self, translate::*},
};

const DOMAINS: &str = include_str!("blocked-domains.txt");

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn normalize(input: &str) -> Result<Vec<String>, String> {
    let mut hosts = std::collections::BTreeSet::new();
    for line in input.lines().map(str::trim).filter(|s| !s.is_empty()) {
        let invalid = || format!("Invalid domain: {line}");
        let raw = if line.contains("://") {
            line.to_owned()
        } else {
            format!("https://{line}")
        };
        let url = tauri::Url::parse(&raw).map_err(|_| invalid())?;
        if !matches!(url.scheme(), "http" | "https")
            || !url.username().is_empty()
            || url.password().is_some()
            || line.chars().any(char::is_whitespace)
        {
            return Err(invalid());
        }
        let host = url.host_str().ok_or_else(invalid)?;
        let host = host.strip_suffix('.').unwrap_or(host);
        if host.len() > 253
            || host.split('.').any(|label| {
                label.is_empty()
                    || label.len() > 63
                    || label.starts_with('-')
                    || label.ends_with('-')
                    || !label
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'-')
            })
        {
            return Err(invalid());
        }
        hosts.insert(host.to_owned());
    }
    Ok(hosts.into_iter().collect())
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::store::data_dir(app)?.join("blocked-domains.txt"))
}

#[tauri::command]
pub fn local_domains(app: AppHandle) -> Result<String, String> {
    match std::fs::read_to_string(file(&app)?) {
        Ok(text) => Ok(text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn init(app: &AppHandle) -> Result<(), String> {
    let text = local_domains(app.clone())?;
    let domains = text
        .lines()
        .filter_map(|line| normalize(line).ok())
        .flatten()
        .collect();
    STATE.with_borrow_mut(|s| s.domains = domains);
    Ok(())
}

struct Update {
    domains: Vec<String>,
    file: PathBuf,
    reply: tauri::async_runtime::Sender<Result<Vec<String>, String>>,
}

#[tauri::command]
pub async fn save_domains(app: AppHandle, input: String) -> Result<Vec<String>, String> {
    let domains = normalize(&input)?;
    let path = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("filters");
    let (reply, mut result) = tauri::async_runtime::channel(1);
    let update = Update {
        domains,
        file: file(&app)?,
        reply,
    };
    app.run_on_main_thread(move || {
        if STATE.with_borrow(|s| s.update.is_some() || !s.waiting.is_empty()) {
            let _ = update
                .reply
                .try_send(Err("Filter is busy. Try again.".into()));
            return;
        }
        STATE.with_borrow_mut(|s| s.update = Some(update));
        compile(path);
    })
    .map_err(|e| e.to_string())?;
    result.recv().await.ok_or("Filter update interrupted")?
}

fn persist(update: &Update) -> Result<(), String> {
    let temp = update.file.with_extension("tmp");
    std::fs::write(&temp, update.domains.join("\n"))
        .and_then(|_| std::fs::rename(temp, &update.file))
        .map_err(|e| e.to_string())
}

fn rules(domains: &[String]) -> String {
    let mut list = Vec::new();
    for host in DOMAINS
        .split_whitespace()
        .chain(domains.iter().map(String::as_str))
    {
        let pattern = format!(r"^https?://([^/]+\.)?{}\.?[/:]", host.replace('.', r"\."));
        list.push(serde_json::json!({"trigger":{"url-filter":pattern},"action":{"type":"block"}}));
    }
    list.push(serde_json::json!({"trigger":{"url-filter":".*"},
         "action":{"type":"css-display-none","selector":"ins.adsbygoogle, [id^='div-gpt-ad-'], [data-ad-slot], iframe[id^='google_ads_iframe_']"}}));
    serde_json::Value::Array(list).to_string()
}

glib::wrapper! {
    struct Filter(Shared<ffi::WebKitUserContentFilter>);
    match fn {
        ref => |p| ffi::webkit_user_content_filter_ref(p),
        unref => |p| ffi::webkit_user_content_filter_unref(p),
    }
}

#[derive(Default)]
struct State {
    domains: Vec<String>,
    update: Option<Update>,
    views: Vec<glib::WeakRef<WebView>>,
    filter: Option<Filter>,
    waiting: Vec<(glib::WeakRef<WebView>, String)>,
}
thread_local! { static STATE: RefCell<State> = RefCell::default(); }

fn attach(view: &WebView, filter: &Filter) {
    let manager = view.user_content_manager().expect("WebKit content manager");
    // WebKit retains its own reference to the filter.
    unsafe {
        ffi::webkit_user_content_manager_remove_filter_by_id(
            manager.to_glib_none().0,
            c"ftorium".as_ptr(),
        );
        ffi::webkit_user_content_manager_add_filter(
            manager.to_glib_none().0,
            filter.to_glib_none().0,
        )
    };
}

fn load(view: &WebView, url: &str, filter: &Filter) {
    use glib::prelude::*;
    let new = STATE.with_borrow_mut(|s| {
        s.views.retain(|v| v.upgrade().is_some());
        if s.views.iter().any(|v| v.upgrade().as_ref() == Some(view)) {
            return false;
        }
        s.views.push(view.downgrade());
        true
    });
    if new {
        attach(view, filter);
    }
    view.load_uri(url);
}

unsafe extern "C" fn compiled(
    store: *mut glib::gobject_ffi::GObject,
    result: *mut gio::ffi::GAsyncResult,
    _: glib::ffi::gpointer,
) {
    let mut error = ptr::null_mut();
    let raw = unsafe {
        ffi::webkit_user_content_filter_store_save_finish(store.cast(), result, &mut error)
    };
    let filter: Option<Filter> = unsafe { from_glib_full(raw) };
    if !error.is_null() {
        let err: glib::Error = unsafe { from_glib_full(error) };
        eprintln!("Content filter: {err}");
    }
    let update = STATE.with_borrow_mut(|s| s.update.take());
    let mut filter = filter;
    if let Some(update) = update {
        let result = filter
            .as_ref()
            .ok_or_else(|| "WebKit could not compile these rules.".to_string())
            .and_then(|f| {
                persist(&update)?;
                let views = STATE.with_borrow_mut(|s| {
                    s.domains = update.domains.clone();
                    s.views.clone()
                });
                for view in views.iter().filter_map(|v| v.upgrade()) {
                    attach(&view, f);
                }
                Ok(update.domains.clone())
            });
        if result.is_err() {
            filter = STATE.with_borrow(|s| s.filter.clone());
        }
        let _ = update.reply.try_send(result);
    }
    let waiting = STATE.with_borrow_mut(|state| {
        state.filter = filter.clone();
        std::mem::take(&mut state.waiting)
    });
    for (weak, url) in waiting {
        if let Some(view) = weak.upgrade() {
            if let Some(f) = &filter {
                load(&view, &url, f);
            } else {
                view.load_html(
                    "<p>Ad blocker unavailable. Close this tab and try again.</p>",
                    None,
                );
            }
        }
    }
}

pub fn start(view: &WebView, url: String, path: std::path::PathBuf) {
    use glib::prelude::*;
    let cached = STATE.with_borrow(|state| state.filter.clone());
    if let Some(filter) = cached {
        return load(view, &url, &filter);
    }
    let first = STATE.with_borrow_mut(|state| {
        if let Some((_, target)) = state
            .waiting
            .iter_mut()
            .find(|(weak, _)| weak.upgrade().as_ref() == Some(view))
        {
            *target = url;
            return false;
        }
        state.waiting.push((view.downgrade(), url));
        state.waiting.len() == 1 && state.update.is_none()
    });
    if first {
        compile(path);
    }
}

fn compile(path: std::path::PathBuf) {
    let json =
        STATE.with_borrow(|s| rules(s.update.as_ref().map(|u| &u.domains).unwrap_or(&s.domains)));
    let bytes = glib::Bytes::from_owned(json.into_bytes());
    // The asynchronous operation keeps the store and source alive until completion.
    unsafe {
        let store = ffi::webkit_user_content_filter_store_new(path.to_glib_none().0);
        ffi::webkit_user_content_filter_store_save(
            store,
            c"ftorium".as_ptr(),
            bytes.to_glib_none().0,
            ptr::null_mut(),
            Some(compiled),
            ptr::null_mut(),
        );
        glib::gobject_ffi::g_object_unref(store.cast());
    }
}

#[test]
fn webkit_compiles_rules() {
    let path = std::env::temp_dir().join(format!("ftorium-filter-test-{}", std::process::id()));
    let context = glib::MainContext::new();
    context
        .with_thread_default(|| {
            compile(path.clone());
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(8);
            while !STATE.with_borrow(|state| state.filter.is_some()) {
                assert!(
                    std::time::Instant::now() < deadline,
                    "WebKit did not compile the filter"
                );
                context.iteration(false);
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            let file = path.join("local.txt");
            for domains in [vec!["local.example".to_string()], vec![]] {
                let (reply, mut result) = tauri::async_runtime::channel(1);
                STATE.with_borrow_mut(|s| {
                    s.update = Some(Update {
                        domains: domains.clone(),
                        file: file.clone(),
                        reply,
                    })
                });
                compile(path.clone());
                while STATE.with_borrow(|s| s.update.is_some()) {
                    assert!(std::time::Instant::now() < deadline);
                    context.iteration(false);
                    std::thread::sleep(std::time::Duration::from_millis(10));
                }
                assert_eq!(result.try_recv().unwrap().unwrap(), domains);
                assert_eq!(std::fs::read_to_string(&file).unwrap(), domains.join("\n"));
                assert_eq!(STATE.with_borrow(|s| s.domains.clone()), domains);
            }
        })
        .unwrap();
    let _ = std::fs::remove_dir_all(path);
}

#[test]
fn filter_matches_hosts_and_subdomains_only() {
    let rules: serde_json::Value = serde_json::from_str(&rules(&["local.example".into()])).unwrap();
    let patterns = rules
        .as_array()
        .unwrap()
        .iter()
        .filter(|rule| rule["action"]["type"] == "block")
        .map(|rule| rule["trigger"]["url-filter"].as_str().unwrap());
    let matcher = regex::RegexSet::new(patterns).unwrap();
    for host in DOMAINS.split_whitespace().chain(["local.example"]) {
        assert!(matcher.is_match(&format!("https://{host}/")));
        assert!(matcher.is_match(&format!("http://a.b.{host}:8080/ad.js")));
        assert!(!matcher.is_match(&format!("https://example.org/{host}/?src=https://{host}/")));
        assert!(!matcher.is_match(&format!("https://{host}.example.org/")));
        assert!(!matcher.is_match(&format!("https://other{host}/")));
    }
}

#[test]
fn normalizes_local_list() {
    assert_eq!(
        normalize(" Example.ORG.\nhttps://example.org/path\n\nAds.example.org").unwrap(),
        ["ads.example.org", "example.org"]
    );
    assert!(normalize("").unwrap().is_empty());
    for bad in [
        "abc..com",
        "example.org\nbad entry",
        "*.com",
        "ftp://example.org",
        "https://a@example.org",
    ] {
        assert!(normalize(bad).is_err());
    }
}
