mod collector;

use collector::Movie;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn movies_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Не удалось получить app_data_dir: {e}"))?;
    Ok(dir.join("movies.json"))
}

#[tauri::command]
fn get_movies(app: AppHandle) -> Result<Vec<Movie>, String> {
    let path = movies_file_path(&app)?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Не удалось прочитать {}: {e}", path.display()))?;
    serde_json::from_str(&content).map_err(|e| format!("Ошибка парсинга movies.json: {e}"))
}

#[tauri::command]
fn sync_movies(app: AppHandle) -> Result<usize, String> {
    let path = movies_file_path(&app)?;
    let movies = collector::build_catalog(&path)?;
    Ok(movies.len())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![get_movies, sync_movies])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}