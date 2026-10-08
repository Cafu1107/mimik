//! `mimik.exe --verify-assets <dist>`: checks that every frontend file embedded
//! in this binary decodes to exactly the file the frontend build produced.
//!
//! A local release build once embedded corrupted JS/WASM (a dependency artifact
//! damaged by an unstable build machine and reused from the cache). This
//! catches that class of problem without opening a window, so it also runs on
//! headless CI machines.

use std::path::Path;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Report {
    pub checked: usize,
    pub mismatched: Vec<String>,
}

/// Compares `(asset key, embedded bytes)` pairs with the files under `dist`.
/// HTML is skipped: Tauri rewrites it at build time (CSP injection).
pub fn compare<I>(assets: I, dist: &Path) -> Report
where
    I: IntoIterator<Item = (String, Option<Vec<u8>>)>,
{
    let mut report = Report::default();
    for (key, embedded) in assets {
        if key.ends_with(".html") {
            continue;
        }
        let on_disk = std::fs::read(dist.join(key.trim_start_matches('/')));
        match (embedded, on_disk) {
            (Some(e), Ok(d)) if e == d => report.checked += 1,
            _ => report.mismatched.push(key),
        }
    }
    report
}

/// Runs the check against this binary's embedded assets; returns the process exit code.
pub fn run<R: tauri::Runtime>(assets: &dyn tauri::Assets<R>, dist: &Path) -> i32 {
    let keys: Vec<String> = assets.iter().map(|(k, _)| k.into_owned()).collect();
    let items = keys.into_iter().map(|k| {
        let bytes = assets
            .get(&tauri::utils::assets::AssetKey::from(k.as_str()))
            .map(|b| b.into_owned());
        (k, bytes)
    });
    let report = compare(items, dist);
    for key in &report.mismatched {
        println!("MISMATCH {key}");
    }
    if report.checked == 0 && report.mismatched.is_empty() {
        // Debug builds load the dev server and embed nothing: never report that as a pass.
        println!("no embedded assets found (debug build?)");
        return 1;
    }
    println!(
        "{}: {} files verified, {} mismatched",
        if report.mismatched.is_empty() {
            "OK"
        } else {
            "FAILED"
        },
        report.checked,
        report.mismatched.len()
    );
    i32::from(!report.mismatched.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_matches_mismatches_and_missing_files() {
        let dir = std::env::temp_dir().join(format!("mimik-verify-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("assets")).unwrap();
        std::fs::write(dir.join("assets/a.js"), b"console.log(1)").unwrap();
        std::fs::write(dir.join("b.wasm"), [0u8, 97, 115, 109]).unwrap();

        let report = compare(
            vec![
                ("/assets/a.js".to_string(), Some(b"console.log(1)".to_vec())),
                ("/b.wasm".to_string(), Some(vec![0, 97, 115, 0])),
                ("/missing.css".to_string(), Some(vec![1])),
                ("/gone.js".to_string(), None),
                ("/index.html".to_string(), Some(b"rewritten".to_vec())),
            ],
            &dir,
        );
        std::fs::remove_dir_all(&dir).ok();

        assert_eq!(report.checked, 1);
        assert_eq!(
            report.mismatched,
            vec!["/b.wasm", "/missing.css", "/gone.js"]
        );
    }
}
