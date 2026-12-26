//! Work around NSH 0.10.1's iOS runner dropping the native link directive
//! emitted by `quickjs-jit-sys`'s build script. The archive is still built
//! and its search path is passed to the final link, so re-declaring the
//! static library here lets the iOS binary resolve the `qjsjit_*` symbols.
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("ios") {
        println!("cargo:rustc-link-lib=static=quickjs");
    }
}
