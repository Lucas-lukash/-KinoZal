use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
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

    // Если не нашли (например, локальный запуск tauri dev на Linux) — берём из системы
    PathBuf::from(binary_name)
}

pub fn fetch_channel_movies(
    channel_url: &str,
    channel_name: &str,
    limit: Option<usize>,
) -> Result<Vec<Movie>, String> {
    let mut cmd = Command::new(resolve_yt_dlp_path());
    cmd.args(["--flat-playlist", "--dump-json"]);

    if let Some(n) = limit {
        cmd.args(["--playlist-end", &n.to_string()]);
    }

    cmd.arg(channel_url);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd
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
        ("https://www.youtube.com/@%D0%92%D0%BA%D0%BB%D1%8E%D1%87%D0%B0%D0%B9_%D0%9A%D0%B8%D0%BD%D0%BE/videos", "ВКЛЮЧАЙ КИНО"),
        ("https://www.youtube.com/@gorkyfilmstudio/videos", "Киностудия Горького"),
        ("https://www.youtube.com/@OdesaFilmStudio/videos", "Odesa Film Studio"),
    ];

    // Читаем уже существующий каталог, если он есть
    let mut existing_movies: Vec<Movie> = if output_path.exists() {
        let content = fs::read_to_string(output_path).unwrap_or_default();
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        Vec::new()
    };

    let mut seen_ids: HashSet<String> = existing_movies
        .iter()
        .map(|m| m.video_id.clone())
        .collect();

    // Первый сбор — без лимита; последующие — только последние 50 видео с канала
    let is_initial = existing_movies.is_empty();
    let limit = if is_initial { None } else { Some(50) };

    let mut new_movies = Vec::new();

    for (url, name) in channels {
        match fetch_channel_movies(url, name, limit) {
            Ok(list) => {
                let mut added = 0;
                for movie in list {
                    if seen_ids.insert(movie.video_id.clone()) {
                        new_movies.push(movie);
                        added += 1;
                    }
                }
                println!("[collector] {name}: добавлено {added} новых фильмов");
            }
            Err(e) => {
                eprintln!("[collector] Ошибка для {name}: {e}");
            }
        }
    }

    // Новинки кладём в начало списка, старую базу сохраняем целиком
    new_movies.append(&mut existing_movies);

    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Не удалось создать папку: {e}"))?;
    }

    let json = serde_json::to_string_pretty(&new_movies)
        .map_err(|e| format!("Ошибка сериализации JSON: {e}"))?;
    fs::write(output_path, json).map_err(|e| format!("Не удалось записать movies.json: {e}"))?;

    Ok(new_movies)
}