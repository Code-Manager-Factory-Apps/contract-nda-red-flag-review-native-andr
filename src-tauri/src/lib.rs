mod storage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            storage::storage_list,
            storage::storage_get,
            storage::storage_upsert,
            storage::storage_remove,
            storage::storage_replace
        ])
        .run(tauri::generate_context!())
        .expect("failed to run agreement review");
}
