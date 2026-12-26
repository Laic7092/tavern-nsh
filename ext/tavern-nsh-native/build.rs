//! Work around NSH 0.10.1's iOS runner not propagating the native link
//! directive from `quickjs-jit-sys` (a transitive dependency of the runtime).
//! The archive is built into the sibling `quickjs-jit-sys-*` build directory;
//! locate it and declare both its search path and static library here so the
//! final iOS binary resolves the `qjsjit_*` symbols.
use std::env;
use std::fs;
use std::path::PathBuf;
use std::thread;
use std::time::Duration;

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("ios") {
        return;
    }

    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR is set by Cargo"));
    let build_dir = out_dir
        .ancestors()
        .nth(2)
        .expect("OUT_DIR has a Cargo build directory")
        .to_path_buf();

    let mut found = None;
    for _ in 0..600 {
        if let Ok(entries) = fs::read_dir(&build_dir) {
            for entry in entries.flatten() {
                if !entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with("quickjs-jit-sys-")
                {
                    continue;
                }
                let dir = entry.path().join("out");
                if dir.join("libquickjs.a").is_file() {
                    found = Some(dir);
                    break;
                }
            }
        }
        if found.is_some() {
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }

    let dir = found.expect("quickjs-jit-sys did not produce libquickjs.a");
    println!("cargo:rustc-link-search=native={}", dir.display());
    println!("cargo:rustc-link-lib=static=quickjs");
}
