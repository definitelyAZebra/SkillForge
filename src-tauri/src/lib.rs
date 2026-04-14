use std::fs;
use std::path::PathBuf;

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    fs::write(&path, &contents).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_files_to_dir(dir: String, files: Vec<(String, String)>) -> Result<usize, String> {
    let dir_path = PathBuf::from(&dir);
    fs::create_dir_all(&dir_path).map_err(|e| e.to_string())?;
    let mut count = 0;
    for (name, content) in &files {
        let file_path = dir_path.join(name);
        fs::write(&file_path, content).map_err(|e| e.to_string())?;
        count += 1;
    }
    Ok(count)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            write_files_to_dir,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
