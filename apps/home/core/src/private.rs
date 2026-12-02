//! What the core keeps from other users of the machine (ADR 7).

/// Creates `dir` if needed, readable by the core alone: its database holds the connections'
/// secrets, and the site folder the exact position's image.
pub fn dir(dir: &std::path::Path) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt as _;
    std::fs::create_dir_all(dir)?;
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
}
