fn main() {
    println!("cargo:rerun-if-changed=../vercel.json");
    tauri_build::build()
}
