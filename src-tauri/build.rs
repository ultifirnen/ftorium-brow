fn main() {
    println!("cargo:rerun-if-changed=src/keyring.c");
    let secret = pkg_config::Config::new()
        .atleast_version("0.20")
        .probe("libsecret-1")
        .expect("Install libsecret (Debian: libsecret-1-dev)");
    cc::Build::new()
        .includes(secret.include_paths)
        .file("src/keyring.c")
        .compile("ftorium_keyring");
    tauri_build::build()
}
