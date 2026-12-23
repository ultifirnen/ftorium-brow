use gtk::prelude::*;
use std::collections::HashMap;
use webkit2gtk::{PermissionRequestExt, UserMediaPermissionRequestExt, WebView, WebViewExt};

use std::sync::atomic::{AtomicBool, Ordering};
static RUSSIAN: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn set_language(russian: bool) {
    RUSSIAN.store(russian, Ordering::Relaxed);
}

type Blocks = HashMap<String, [bool; 4]>;
thread_local! { static BLOCKS: std::cell::RefCell<Blocks> = Default::default(); }

#[tauri::command]
pub fn set_blocks(blocks: Blocks, app: tauri::AppHandle) -> Result<(), String> {
    app.run_on_main_thread(move || BLOCKS.set(blocks))
        .map_err(|e| e.to_string())
}

pub fn install(view: &WebView) {
    view.connect_permission_request(|view, req| {
        let origin = view
            .uri()
            .and_then(|u| tauri::Url::parse(&u).ok())
            .filter(|url| url.scheme() == "https")
            .map(|url| url.origin().ascii_serialization());
        let Some(origin) = origin else {
            req.deny();
            return true;
        };
        let mut wanted = [false; 4];
        if let Some(media) = req.downcast_ref::<webkit2gtk::UserMediaPermissionRequest>() {
            wanted[0] = media.is_for_video_device();
            wanted[1] = media.is_for_audio_device();
        } else if req.is::<webkit2gtk::GeolocationPermissionRequest>() {
            wanted[2] = true;
        } else if req.is::<webkit2gtk::NotificationPermissionRequest>() {
            wanted[3] = true;
        }
        let blocked = BLOCKS.with_borrow(|map| map.get(&origin).copied().unwrap_or_default());
        if !view.is_mapped() || !wanted.contains(&true) || (0..4).any(|i| wanted[i] && blocked[i]) {
            req.deny();
            return true;
        }
        let ru = RUSSIAN.load(Ordering::Relaxed);
        let names = if ru {
            ["камера", "микрофон", "геолокация", "уведомления"]
        } else {
            ["camera", "microphone", "location", "notifications"]
        };
        let names = (0..4)
            .filter(|&i| wanted[i])
            .map(|i| names[i])
            .collect::<Vec<_>>()
            .join(", ");
        let parent = view
            .toplevel()
            .and_then(|w| w.downcast::<gtk::Window>().ok());
        let message = if ru {
            format!("Разрешить доступ на этот раз?\n{origin}\n{names}")
        } else {
            format!("Allow {names} for this request?\nPage: {origin}")
        };
        let dialog = gtk::MessageDialog::new(
            parent.as_ref(),
            gtk::DialogFlags::MODAL,
            gtk::MessageType::Question,
            gtk::ButtonsType::None,
            &message,
        );
        dialog.add_button(
            if ru { "Запретить" } else { "Block" },
            gtk::ResponseType::No,
        );
        dialog.add_button(
            if ru {
                "Разрешить один раз"
            } else {
                "Allow once"
            },
            gtk::ResponseType::Yes,
        );
        dialog.set_default_response(gtk::ResponseType::No);
        let request = req.clone();
        let uri = view.uri();
        let weak = view.downgrade();
        dialog.connect_response(move |dialog, response| {
            if response == gtk::ResponseType::Yes
                && weak
                    .upgrade()
                    .is_some_and(|v| v.is_mapped() && v.uri() == uri)
            {
                request.allow();
            } else {
                request.deny();
            }
            // The request is settled and the dialog has no other users.
            unsafe { dialog.destroy() };
        });
        dialog.show_all();
        true
    });
}
