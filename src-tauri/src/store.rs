use super::history_log::{read_lines, without_visit};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Url};

static HISTORY_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
const HISTORY_FILE: &str = "history.log";
const SEARCH_FILE: &str = "searches.log";
const PINNED_FILE: &str = "pinned.json";
const MAX_VISITS: usize = 5000;
const MAX_SEARCHES: usize = 1000;
const MAX_PINS: usize = 50;

#[derive(Serialize)]
pub struct Visit {
    pub time: u64,
    pub url: String,
    pub title: String,
}

#[derive(Serialize)]
pub struct Search {
    pub time: u64,
    pub query: String,
}

#[derive(Serialize)]
pub struct HistoryData {
    pub visits: Vec<Visit>,
    pub searches: Vec<Search>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Pin {
    pub url: String,
    pub title: String,
}

pub(crate) fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .data_dir()
        .map_err(|e| e.to_string())?
        .join("ftorium");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn clean(text: &str, max: usize) -> String {
    text.chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .take(max)
        .collect::<String>()
        .trim()
        .to_string()
}

fn web_url(raw: &str) -> Option<String> {
    let url = raw.parse::<Url>().ok()?;
    matches!(url.scheme(), "http" | "https").then(|| url.to_string())
}

fn append_line(path: &Path, line: &str) -> Result<(), String> {
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    writeln!(file, "{line}").map_err(|e| e.to_string())
}

fn remove_visit(path: &Path, time: u64, url: &str, title: &str) -> Result<(), String> {
    let Some(lines) = without_visit(path, time, url, title)? else {
        return Ok(());
    };
    let mut temp =
        tempfile::NamedTempFile::new_in(path.parent().unwrap()).map_err(|e| e.to_string())?;
    for line in lines {
        writeln!(temp, "{line}").map_err(|e| e.to_string())?;
    }
    temp.as_file().sync_all().map_err(|e| e.to_string())?;
    temp.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn history_add(app: AppHandle, url: String, title: String) -> Result<(), String> {
    let _guard = HISTORY_LOCK.lock().map_err(|e| e.to_string())?;
    let Some(url) = web_url(&url) else {
        return Ok(());
    };
    let line = format!("{}\t{}\t{}", now_ms(), url, clean(&title, 200));
    append_line(&data_dir(&app)?.join(HISTORY_FILE), &line)
}

#[tauri::command]
pub fn search_add(app: AppHandle, query: String) -> Result<(), String> {
    let _guard = HISTORY_LOCK.lock().map_err(|e| e.to_string())?;
    let query = clean(&query, 300);
    if query.is_empty() {
        return Ok(());
    }
    let line = format!("{}\t{}", now_ms(), query);
    append_line(&data_dir(&app)?.join(SEARCH_FILE), &line)
}

#[tauri::command]
pub fn history_load(app: AppHandle) -> Result<HistoryData, String> {
    let _guard = HISTORY_LOCK.lock().map_err(|e| e.to_string())?;
    let dir = data_dir(&app)?;

    let mut visits: Vec<Visit> = read_lines(&dir.join(HISTORY_FILE))?
        .iter()
        .filter_map(|line| {
            let mut parts = line.splitn(3, '\t');
            let time = parts.next()?.parse().ok()?;
            let url = parts.next()?.to_string();
            let title = parts.next().unwrap_or("").to_string();
            Some(Visit { time, url, title })
        })
        .collect();
    visits.reverse();
    visits.truncate(MAX_VISITS);

    let mut searches: Vec<Search> = read_lines(&dir.join(SEARCH_FILE))?
        .iter()
        .filter_map(|line| {
            let mut parts = line.splitn(2, '\t');
            let time = parts.next()?.parse().ok()?;
            let query = parts.next()?.to_string();
            Some(Search { time, query })
        })
        .collect();
    searches.reverse();
    searches.truncate(MAX_SEARCHES);

    Ok(HistoryData { visits, searches })
}

#[tauri::command]
pub fn history_remove(app: AppHandle, time: u64, url: String, title: String) -> Result<(), String> {
    let _guard = HISTORY_LOCK.lock().map_err(|e| e.to_string())?;
    let path = data_dir(&app)?.join(HISTORY_FILE);
    remove_visit(&path, time, &url, &title)
}

#[tauri::command]
pub fn history_clear(app: AppHandle) -> Result<(), String> {
    let _guard = HISTORY_LOCK.lock().map_err(|e| e.to_string())?;
    let dir = data_dir(&app)?;
    for name in [HISTORY_FILE, SEARCH_FILE] {
        std::fs::write(dir.join(name), "").map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn pinned_load(app: AppHandle) -> Result<Vec<Pin>, String> {
    let path = data_dir(&app)?.join(PINNED_FILE);
    match std::fs::read_to_string(&path) {
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn pinned_save(app: AppHandle, pins: Vec<Pin>) -> Result<(), String> {
    let cleaned: Vec<Pin> = pins
        .into_iter()
        .filter_map(|pin| {
            web_url(&pin.url).map(|url| Pin {
                url,
                title: clean(&pin.title, 120),
            })
        })
        .take(MAX_PINS)
        .collect();
    let text = serde_json::to_string_pretty(&cleaned).map_err(|e| e.to_string())?;
    std::fs::write(data_dir(&app)?.join(PINNED_FILE), text).map_err(|e| e.to_string())
}
