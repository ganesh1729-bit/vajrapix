use std::{collections::VecDeque, sync::Mutex};
use tauri::{Manager, State};
use tauri_plugin_fs::{FilePath, FsExt};

type Launches = Mutex<VecDeque<FilePath>>;

#[tauri::command]
fn launch_names(queue: State<Launches>) -> Result<Vec<String>, ()> {
    let files = queue.lock().map_err(|_| ())?;
    Ok(files
        .iter()
        .map(|file| match file {
            FilePath::Path(path) => path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            FilePath::Url(_) => String::new(), // Android content IDs are not filenames.
        })
        .collect())
}

// Consume OS-supplied paths once. No path argument or general read permission in JS.
#[tauri::command]
async fn read_launch(app: tauri::AppHandle) -> Result<tauri::ipc::Response, ()> {
    let file = app
        .state::<Launches>()
        .lock()
        .map_err(|_| ())?
        .pop_front()
        .ok_or(())?;
    tauri::async_runtime::spawn_blocking(move || app.fs().read(file))
        .await
        .map_err(|_| ())?
        .map(tauri::ipc::Response::new)
        .map_err(|_| ())
}

#[cfg(desktop)]
fn desktop_file(path: std::path::PathBuf) -> Option<FilePath> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    (matches!(
        ext.as_str(),
        "vj" | "jpg" | "jpeg" | "png" | "webp" | "avif" | "heic" | "gif" | "bmp"
    ) && path.is_file())
    .then_some(FilePath::Path(path))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let queue = Launches::default();
    #[cfg(any(windows, target_os = "linux"))]
    queue.lock().unwrap().extend(
        std::env::args_os()
            .skip(1)
            .filter_map(|arg| desktop_file(arg.into())),
    );
    tauri::Builder::default()
        .manage(queue)
        .invoke_handler(tauri::generate_handler![launch_names, read_launch])
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .setup(|app| {
            // Model redirects are allowed only under the web AI worker's exact CSP.
            let config: serde_json::Value =
                serde_json::from_str(include_str!("../../vercel.json"))?;
            let mut policies = Vec::new();
            for rule in config["headers"]
                .as_array()
                .ok_or("Missing worker policies")?
            {
                let prefix = rule["source"]
                    .as_str()
                    .and_then(|s| s.strip_suffix(":hash.js"))
                    .ok_or("Invalid worker path")?;
                let value = rule["headers"][0]["value"]
                    .as_str()
                    .ok_or("Missing worker policy")?;
                policies.push((
                    prefix.to_owned(),
                    tauri::http::HeaderValue::from_str(value)?,
                ));
            }
            tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
                .on_web_resource_request(move |request, response| {
                    let path = request.uri().path();
                    if let Some((_, policy)) = policies.iter().find(|(prefix, _)| {
                        path.starts_with(prefix.as_str()) && path.ends_with(".js")
                    }) {
                        response
                            .headers_mut()
                            .insert("Content-Security-Policy", policy.clone());
                    }
                })
                .build()?;
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Vajrapix")
        .run(|_app, _event| {
            #[cfg(any(target_os = "macos", target_os = "android"))]
            if let tauri::RunEvent::Opened { urls } = _event {
                use tauri::Emitter;
                #[cfg(target_os = "macos")]
                let files = urls
                    .into_iter()
                    .filter_map(|url| desktop_file(url.to_file_path().ok()?));
                #[cfg(target_os = "android")]
                let files = urls
                    .into_iter()
                    .filter(|url| url.scheme() == "content")
                    .map(FilePath::Url);
                _app.state::<Launches>().lock().unwrap().extend(files);
                let _ = _app.emit("launch-files", ());
            }
        });
}
