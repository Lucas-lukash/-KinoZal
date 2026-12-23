use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Movie {
    pub id: String,
    pub title: String,
    pub year: Option<u32>,
    pub genre: Vec<String>,
    pub description: String,
    pub poster_url: String,
    pub source: String,
    pub video_id: String,
    pub channel_name: String,
    pub duration_min: u64,
}

const STOP_WORDS: &[&str] = &[
    "трейлер",
    "анонс",
    "тизер",
    "фрагмент",
    "интервью",
    "trailer",
    "teaser",
];

/// Вытягивает 4-значный год из названия (если он там есть)
fn extract_year(title: &str) -> Option<u32> {
    title
        .split(|c: char| !c.is_ascii_digit())
        .find(|part| part.len() == 4)
        .and_then(|s| s.parse::<u32>().ok())
        .filter(|&y| (1910..=2026).contains(&y))
}

fn is_garbage(title: &str) -> bool {
    let lower = title.to_lowercase();
    STOP_WORDS.iter().any(|w| lower.contains(w))
}

pub fn fetch_channel_movies(channel_url: &str, channel_name: &str, limit: usize) -> Result<Vec<Movie>, String> {
    let output = Command::new(resolve_yt_dlp_path())
        .args([
            "--flat-playlist",
            "--dump-json",
            "--playlist-end",
            &limit.to_string(),
            channel_url,
        ])
        .output()
        .map_err(|e| format!("Не удалось запустить yt-dlp: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp вернул ошибку: {stderr}"));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut movies = Vec::new();

    for line in stdout.lines() {
        let v: Value = match serde_json::from_str(line) {
            Ok(val) => val,
            Err(_) => continue,
        };

        let Some(video_id) = v["id"].as_str() else { continue };
        let Some(raw_title) = v["title"].as_str() else { continue };
        let duration_sec = v["duration"].as_f64().unwrap_or(0.0);
        let duration_min = (duration_sec / 60.0).round() as u64;

        // Отсеиваем ролики короче 60 минут и трейлеры/анонсы
        if duration_min < 60 || is_garbage(raw_title) {
            continue;
        }

        // Берём стандартное превью YouTube вместо TMDB на этапе MVP
        let poster_url = format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg");

        movies.push(Movie {
            id: format!("yt_{video_id}"),
            title: raw_title.to_string(),
            year: extract_year(raw_title),
            genre: Vec::new(),
            description: String::new(),
            poster_url,
            source: "youtube".to_string(),
            video_id: video_id.to_string(),
            channel_name: channel_name.to_string(),
            duration_min,
        });
    }

    Ok(movies)
}

pub fn build_catalog(output_path: &Path) -> Result<Vec<Movie>, String> {
    let channels = [
        ("https://www.youtube.com/@MosfilmRuOfficial/videos", "Мосфильм"),
        ("https://www.youtube.com/@STVFilm/videos", "Кинокомпания СТВ"),
    ];

    let mut all_movies = Vec::new();

    for (url, name) in channels {
        match fetch_channel_movies(url, name, 40) {
            Ok(mut list) => {
                println!("[collector] {name}: найдено {} фильмов", list.len());
                all_movies.append(&mut list);
            }
            Err(e) => {
                eprintln!("[collector] Ошибка для {name}: {e}");
            }
        }
    }

    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Не удалось создать папку: {e}"))?;
    }

    let json = serde_json::to_string_pretty(&all_movies)
        .map_err(|e| format!("Ошибка сериализации JSON: {e}"))?;
    fs::write(output_path, json).map_err(|e| format!("Не удалось записать movies.json: {e}"))?;

    Ok(all_movies)
}
use std::path::PathBuf;

fn resolve_yt_dlp_path() -> PathBuf {
    let binary_name = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };

    // Сначала ищем встроенный sidecar рядом с самим приложением
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(dir) = exe_path.parent() {
            let candidate = dir.join(binary_name);
            if candidate.exists() {
                return candidate;
            }
        }
    }

    // Если не нашли (например, локальный запуск tauri dev на Fedora) — берём из системы
    PathBuf::from(binary_name)
}