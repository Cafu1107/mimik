//! Parses shortcut strings such as "Ctrl+C" or "Win+H" into Windows virtual-key
//! codes. Kept platform-independent so it can be unit tested anywhere.

pub const VK_SHIFT: u16 = 0x10;
pub const VK_CONTROL: u16 = 0x11;
pub const VK_MENU: u16 = 0x12;
pub const VK_LWIN: u16 = 0x5B;

const MODIFIERS: [u16; 4] = [VK_SHIFT, VK_CONTROL, VK_MENU, VK_LWIN];

/// Maximum number of keys in one combo (e.g. Ctrl+Shift+Alt+X).
const MAX_KEYS: usize = 4;

fn vk_for(name: &str) -> Option<u16> {
    let n = name.trim().to_ascii_lowercase();
    let vk = match n.as_str() {
        "ctrl" | "control" => VK_CONTROL,
        "alt" => VK_MENU,
        "shift" => VK_SHIFT,
        "win" | "meta" | "super" => VK_LWIN,
        "enter" | "return" => 0x0D,
        "esc" | "escape" => 0x1B,
        "space" => 0x20,
        "tab" => 0x09,
        "backspace" => 0x08,
        "delete" | "del" => 0x2E,
        "insert" => 0x2D,
        "home" => 0x24,
        "end" => 0x23,
        "pageup" => 0x21,
        "pagedown" => 0x22,
        "left" => 0x25,
        "up" => 0x26,
        "right" => 0x27,
        "down" => 0x28,
        "plus" => 0xBB,
        "minus" => 0xBD,
        _ => {
            let b = n.as_bytes();
            if b.len() == 1 && b[0].is_ascii_lowercase() {
                return Some(u16::from(b[0].to_ascii_uppercase()));
            }
            if b.len() == 1 && b[0].is_ascii_digit() {
                return Some(u16::from(b[0]));
            }
            if let Some(num) = n.strip_prefix('f').and_then(|d| d.parse::<u16>().ok()) {
                if (1..=24).contains(&num) {
                    return Some(0x6F + num);
                }
            }
            return None;
        }
    };
    Some(vk)
}

pub fn is_modifier(vk: u16) -> bool {
    MODIFIERS.contains(&vk)
}

/// Keys that need KEYEVENTF_EXTENDEDKEY so they are not read as numpad keys.
pub fn is_extended(vk: u16) -> bool {
    matches!(vk, 0x21..=0x28 | 0x2D | 0x2E | 0x5B | 0x5C | 0x5D)
}

/// "Ctrl+Shift+T" → [VK_CONTROL, VK_SHIFT, 'T']. Modifiers come first in the
/// order given; at most one non-modifier key, and it must be last.
pub fn parse_combo(combo: &str) -> Result<Vec<u16>, String> {
    let parts: Vec<&str> = combo.split('+').map(str::trim).collect();
    if combo.trim().is_empty() || parts.iter().any(|p| p.is_empty()) {
        return Err(format!("invalid shortcut: {combo:?}"));
    }
    if parts.len() > MAX_KEYS {
        return Err(format!("too many keys in shortcut: {combo:?}"));
    }
    let mut keys = Vec::with_capacity(parts.len());
    for (i, part) in parts.iter().enumerate() {
        let vk = vk_for(part).ok_or_else(|| format!("unknown key {part:?} in {combo:?}"))?;
        if keys.contains(&vk) {
            return Err(format!("duplicate key in {combo:?}"));
        }
        if !is_modifier(vk) && i != parts.len() - 1 {
            return Err(format!(
                "only the last key may be a non-modifier: {combo:?}"
            ));
        }
        keys.push(vk);
    }
    Ok(keys)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_common_shortcuts() {
        assert_eq!(parse_combo("Enter").unwrap(), vec![0x0D]);
        assert_eq!(parse_combo("Ctrl+C").unwrap(), vec![VK_CONTROL, 0x43]);
        assert_eq!(parse_combo("Alt+Tab").unwrap(), vec![VK_MENU, 0x09]);
        assert_eq!(parse_combo("win+h").unwrap(), vec![VK_LWIN, 0x48]);
        assert_eq!(
            parse_combo(" Ctrl + Shift + T ").unwrap(),
            vec![VK_CONTROL, VK_SHIFT, 0x54]
        );
        assert_eq!(parse_combo("F5").unwrap(), vec![0x74]);
        assert_eq!(parse_combo("F12").unwrap(), vec![0x7B]);
        assert_eq!(parse_combo("PageDown").unwrap(), vec![0x22]);
        assert_eq!(parse_combo("Win").unwrap(), vec![VK_LWIN]);
        assert_eq!(parse_combo("7").unwrap(), vec![0x37]);
    }

    #[test]
    fn rejects_bad_input() {
        assert!(parse_combo("").is_err());
        assert!(parse_combo("Ctrl+").is_err());
        assert!(parse_combo("Ctrl+Nope").is_err());
        assert!(parse_combo("C+Ctrl").is_err());
        assert!(parse_combo("Ctrl+Ctrl").is_err());
        assert!(parse_combo("F25").is_err());
        assert!(parse_combo("Ctrl+Alt+Shift+Win+X").is_err());
    }

    #[test]
    fn marks_extended_keys() {
        assert!(is_extended(0x27)); // right arrow
        assert!(is_extended(VK_LWIN));
        assert!(!is_extended(0x0D));
        assert!(!is_extended(0x41));
    }
}
