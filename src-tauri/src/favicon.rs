use cairo::{Context, Format, ImageSurface};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use webkit2gtk::{WebContextExt, WebView, WebViewExt, glib};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Icon {
    tab_id: u32,
    url: String,
    png: String,
}

fn encode(source: &ImageSurface) -> Option<String> {
    let edge = source.width().max(source.height());
    if edge <= 0 {
        return None;
    }
    let output = ImageSurface::create(Format::ARgb32, 32, 32).ok()?;
    let ctx = Context::new(&output).ok()?;
    let scale = 32.0 / f64::from(edge);
    ctx.scale(scale, scale);
    ctx.set_source_surface(
        source,
        f64::from(edge - source.width()) / 2.0,
        f64::from(edge - source.height()) / 2.0,
    )
    .ok()?;
    ctx.paint().ok()?;
    let mut buffer = Vec::new();
    output.write_to_png(&mut buffer).ok()?;
    Some(glib::base64_encode(&buffer).to_string())
}

pub fn watch(app: &AppHandle, view: &WebView, tab_id: u32) {
    // Use WebKit's own icon loader and a session-only database.
    if let Some(context) = view.context() {
        if context.favicon_database_directory().is_none() {
            if let Some(dir) = app.try_state::<tempfile::TempDir>() {
                context.set_favicon_database_directory(dir.path().to_str());
            }
        }
    }
    let handle = app.clone();
    view.connect_favicon_notify(move |v| {
        let Some(url) = v.uri() else { return };
        let Some(image) = v
            .favicon()
            .and_then(|surface| ImageSurface::try_from(surface).ok())
        else {
            return;
        };
        if let Some(png) = encode(&image) {
            let _ = handle.emit_to(
                "main",
                "tab-icon",
                Icon {
                    tab_id,
                    url: url.to_string(),
                    png,
                },
            );
        }
    });
}

#[test]
fn normalizes_icon_size() {
    let source = ImageSurface::create(Format::ARgb32, 128, 64).unwrap();
    let data = glib::base64_decode(&encode(&source).unwrap());
    let icon = ImageSurface::create_from_png(&mut &data[..]).unwrap();
    assert_eq!((icon.width(), icon.height()), (32, 32));
}
