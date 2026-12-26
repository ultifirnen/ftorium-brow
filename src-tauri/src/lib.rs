mod blocker;
mod favicon;
mod history_log;
mod passwords;
mod permissions;
mod store;
use gtk::prelude::WidgetExt;
use serde::Serialize;
use tauri::webview::WebviewBuilder;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, WebviewUrl, WindowEvent,
};
use webkit2gtk::WebViewExt;

const TOP_BAR: f64 = 44.0;
const TAB_PREFIX: &str = "tab-";

use std::sync::atomic::{AtomicU32, Ordering};
static ACTIVE_TAB: AtomicU32 = AtomicU32::new(0);
static PANEL_WIDTH: AtomicU32 = AtomicU32::new(0);
static PANEL_GENERATION: AtomicU32 = AtomicU32::new(0);

#[tauri::command]
fn site_panel(app: AppHandle, width: u32) {
    PANEL_WIDTH.store(width.min(320), Ordering::Relaxed);
    PANEL_GENERATION.fetch_add(1, Ordering::Release);
    layout(&app);
}

fn label(tab_id: u32) -> String {
    format!("{TAB_PREFIX}{tab_id}")
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PageState {
    tab_id: u32,
    url: String,
    title: String,
    loading: bool,
    can_back: bool,
    can_forward: bool,
}

fn snapshot(tab_id: u32, view: &webkit2gtk::WebView) -> PageState {
    PageState {
        tab_id,
        url: view.uri().map(|u| u.to_string()).unwrap_or_default(),
        title: view.title().map(|t| t.to_string()).unwrap_or_default(),
        loading: view.is_loading(),
        can_back: view.can_go_back(),
        can_forward: view.can_go_forward(),
    }
}

fn publish(app: &AppHandle, tab_id: u32, view: &webkit2gtk::WebView) {
    let _ = app.emit_to("main", "page-state", snapshot(tab_id, view));
}

fn watch(app: &AppHandle, webview: &tauri::Webview, tab_id: u32, url: String) -> tauri::Result<()> {
    let path = app.path().app_cache_dir()?.join("filters");
    let app = app.clone();
    webview.with_webview(move |platform| {
        let view = platform.inner();

        let handle = app.clone();
        view.connect_uri_notify(move |v| publish(&handle, tab_id, v));

        let handle = app.clone();
        view.connect_title_notify(move |v| publish(&handle, tab_id, v));

        let handle = app.clone();
        view.connect_is_loading_notify(move |v| publish(&handle, tab_id, v));

        let handle = app.clone();
        view.connect_load_changed(move |v, _| publish(&handle, tab_id, v));

        let handle = app.clone();
        view.connect_key_press_event(move |_, event| {
            use gtk::{gdk::ModifierType, glib::Propagation};
            let mods = event.state();
            if !mods.contains(ModifierType::CONTROL_MASK)
                || mods.intersects(
                    ModifierType::SHIFT_MASK | ModifierType::MOD1_MASK | ModifierType::SUPER_MASK,
                )
                || ACTIVE_TAB.load(Ordering::Relaxed) != tab_id
            {
                return Propagation::Proceed;
            }
            let code = match event
                .keyval()
                .to_unicode()
                .and_then(|c| c.to_lowercase().next())
            {
                Some('l' | 'д') => "KeyL",
                Some('t' | 'е') => "KeyT",
                Some('w' | 'ц') => "KeyW",
                Some('h' | 'р') => "KeyH",
                Some(',' | 'б') => "Comma",
                _ => return Propagation::Proceed,
            };
            if let Some(main) = handle.get_webview("main") {
                let _ = main.set_focus();
                let _ = handle.emit_to("main", "browser-shortcut", (tab_id, code));
            }
            Propagation::Stop
        });

        favicon::watch(&app, &view, tab_id);
        permissions::install(&view);
        blocker::start(&view, url, path);
    })
}

fn content_bounds(
    window: &tauri::Window,
) -> tauri::Result<(LogicalPosition<f64>, LogicalSize<f64>)> {
    let scale = window.scale_factor()?;
    let size = window.inner_size()?.to_logical::<f64>(scale);
    let left = PANEL_WIDTH.load(Ordering::Relaxed) as f64;
    Ok((
        LogicalPosition::new(left, TOP_BAR),
        LogicalSize::new(size.width - left, (size.height - TOP_BAR).max(0.0)),
    ))
}

fn layout(app: &AppHandle) {
    let Some(window) = app.get_window("main") else {
        return;
    };
    let Ok((position, size)) = content_bounds(&window) else {
        return;
    };
    for (name, webview) in app.webviews() {
        if name.starts_with(TAB_PREFIX) {
            let _ = webview.set_bounds(Rect {
                position: tauri::Position::Logical(position),
                size: tauri::Size::Logical(size),
            });
        }
    }
}

fn with_view<F>(app: &AppHandle, tab_id: u32, f: F) -> Result<(), String>
where
    F: FnOnce(webkit2gtk::WebView) + Send + 'static,
{
    let webview = app.get_webview(&label(tab_id)).ok_or("no page")?;
    webview
        .with_webview(move |platform| f(platform.inner()))
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn open_page(app: AppHandle, tab_id: u32, url: String) -> Result<(), String> {
    let url = url.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("unsupported scheme".into());
    }

    if app.get_webview(&label(tab_id)).is_some() {
        let path = app
            .path()
            .app_cache_dir()
            .map_err(|e| e.to_string())?
            .join("filters");
        return with_view(&app, tab_id, move |view| {
            blocker::start(&view, url.to_string(), path)
        });
    }

    let window = app.get_window("main").ok_or("main window not found")?;
    let (position, size) = content_bounds(&window).map_err(|e| e.to_string())?;
    let webview = window
        .add_child(
            WebviewBuilder::new(
                label(tab_id),
                WebviewUrl::External("about:blank".parse().unwrap()),
            )
            .on_navigation(|url| {
                matches!(url.scheme(), "http" | "https") || url.as_str() == "about:blank"
            })
            .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny),
            position,
            size,
        )
        .map_err(|e| e.to_string())?;
    if ACTIVE_TAB.load(Ordering::Relaxed) != tab_id {
        let _ = webview.hide();
    }
    watch(&app, &webview, tab_id, url.to_string()).map_err(|e| e.to_string())
}

#[tauri::command]
fn show_tab(app: AppHandle, tab_id: u32) {
    let previous = ACTIVE_TAB.swap(tab_id, Ordering::Relaxed);
    if previous != tab_id {
        if let Some(old) = app.get_webview(&label(previous)) {
            let _ = old.hide();
        }
    }
    if let Some(current) = app.get_webview(&label(tab_id)) {
        let _ = current.show();
    }
}

#[tauri::command]
fn close_tab(app: AppHandle, tab_id: u32) {
    if let Some(webview) = app.get_webview(&label(tab_id)) {
        let _ = webview.close();
    }
}

#[tauri::command]
fn go_back(app: AppHandle, tab_id: u32) -> Result<(), String> {
    with_view(&app, tab_id, |view| view.go_back())
}

#[tauri::command]
fn go_forward(app: AppHandle, tab_id: u32) -> Result<(), String> {
    with_view(&app, tab_id, |view| view.go_forward())
}

#[tauri::command]
fn reload(app: AppHandle, tab_id: u32) -> Result<(), String> {
    with_view(&app, tab_id, |view| view.reload())
}

#[tauri::command]
fn stop(app: AppHandle, tab_id: u32) -> Result<(), String> {
    with_view(&app, tab_id, |view| view.stop_loading())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Ok(dir) = tempfile::tempdir() {
                app.manage(dir);
            }
            blocker::init(app.handle())?;
            let window = app.get_window("main").ok_or("main window not found")?;
            let handle = app.handle().clone();
            window.on_window_event(move |event| {
                if let WindowEvent::Resized(_) = event {
                    layout(&handle);
                }
            });
            Ok(())
        })
        .invoke_handler({
            let commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
                site_panel,
                passwords::password_list,
                passwords::password_save,
                passwords::password_delete,
                passwords::password_fill,
                blocker::local_domains,
                blocker::save_domains,
                permissions::set_blocks,
                permissions::set_language,
                open_page,
                show_tab,
                close_tab,
                go_back,
                go_forward,
                reload,
                stop,
                store::history_add,
                store::search_add,
                store::history_load,
                store::history_remove,
                store::history_clear,
                store::pinned_load,
                store::pinned_save
            ];
            move |invoke| invoke.message.webview_ref().label() == "main" && commands(invoke)
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
