mod input;
mod keys;
mod verify;

use std::sync::Mutex;
use std::time::Duration;

use input::{Cmd, InputHandle, MouseButton, ScreenRect};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Size, State,
    WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Every webview in the app must share identical WebView2 arguments. The extra
/// flags keep camera processing running at full speed while another app is in
/// front: that is exactly when Mimik is needed.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
--disable-background-timer-throttling --disable-renderer-backgrounding \
--disable-backgrounding-occluded-windows";

const MAIN_MIN: (f64, f64) = (1000.0, 680.0);
const COMPACT: (f64, f64) = (344.0, 248.0);

fn browser_args() -> String {
    // Debug builds accept extra flags (remote debugging, fake camera) for automated tests.
    #[cfg(debug_assertions)]
    if let Ok(extra) = std::env::var("MIMIK_BROWSER_ARGS") {
        return format!("{BROWSER_ARGS} {extra}");
    }
    BROWSER_ARGS.to_string()
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn primary_screen(app: &AppHandle) -> Result<ScreenRect, String> {
    let m = app
        .primary_monitor()
        .map_err(err)?
        .ok_or("no monitor found")?;
    Ok(ScreenRect {
        x: m.position().x,
        y: m.position().y,
        width: m.size().width,
        height: m.size().height,
        scale: m.scale_factor(),
    })
}

#[tauri::command]
fn screen_info(app: AppHandle, input: State<'_, InputHandle>) -> Result<ScreenRect, String> {
    let s = primary_screen(&app)?;
    input.send(Cmd::Screen(s))?;
    if let Some(o) = app.get_webview_window("overlay") {
        let _ = o.set_position(PhysicalPosition::new(s.x, s.y));
        let _ = o.set_size(PhysicalSize::new(s.width, s.height));
    }
    Ok(s)
}

#[tauri::command]
fn control_enable(
    app: AppHandle,
    input: State<'_, InputHandle>,
    enabled: bool,
) -> Result<(), String> {
    if enabled {
        input.send(Cmd::Screen(primary_screen(&app)?))?;
    }
    input.send(Cmd::Enable(enabled))
}

#[tauri::command]
fn pointer_target(input: State<'_, InputHandle>, x: f64, y: f64) -> Result<(), String> {
    if !(x.is_finite() && y.is_finite()) {
        return Err("invalid position".into());
    }
    input.send(Cmd::Target(x, y))
}

#[tauri::command]
fn mouse_click(
    input: State<'_, InputHandle>,
    button: MouseButton,
    count: u32,
) -> Result<(), String> {
    input.send(Cmd::Click(button, count))
}

#[tauri::command]
fn mouse_button(
    input: State<'_, InputHandle>,
    button: MouseButton,
    down: bool,
) -> Result<(), String> {
    input.send(Cmd::Button(button, down))
}

#[tauri::command]
fn mouse_scroll(input: State<'_, InputHandle>, delta: i32) -> Result<(), String> {
    input.send(Cmd::Scroll(delta))
}

#[tauri::command]
fn send_keys(input: State<'_, InputHandle>, combo: String) -> Result<(), String> {
    input.send(Cmd::Keys(keys::parse_combo(&combo)?))
}

/// Opens the Windows On-Screen Keyboard. osk.exe needs UI access, so it has to
/// go through ShellExecute; CreateProcess would fail with "elevation required".
#[tauri::command]
fn open_keyboard() -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::core::w;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let r =
            unsafe { ShellExecuteW(None, w!("open"), w!("osk.exe"), None, None, SW_SHOWNORMAL) };
        // ShellExecute reports success with a value greater than 32.
        if r.0 as usize > 32 {
            Ok(())
        } else {
            Err(format!(
                "could not open the on-screen keyboard (code {})",
                r.0 as usize
            ))
        }
    }
    #[cfg(not(windows))]
    Err("the on-screen keyboard is only available on Windows".into())
}

#[tauri::command]
fn overlay_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    let o = app.get_webview_window("overlay").ok_or("overlay missing")?;
    if visible {
        o.show().map_err(err)
    } else {
        o.hide().map_err(err)
    }
}

/// Window geometry saved before entering compact mode.
struct SavedFrame {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    maximized: bool,
}

#[derive(Default)]
struct CompactState(Mutex<Option<SavedFrame>>);

/// Compact mode turns the main window into a small always-on-top panel in the
/// corner, so the rest of the screen is free to use. Minimizing is disabled
/// meanwhile: a minimized webview would stop processing the camera.
#[tauri::command]
fn set_compact(
    window: WebviewWindow,
    state: State<'_, CompactState>,
    on: bool,
) -> Result<(), String> {
    let mut saved = state.0.lock().map_err(err)?;
    if on {
        if saved.is_none() {
            let maximized = window.is_maximized().unwrap_or(false);
            if maximized {
                window.unmaximize().map_err(err)?;
            }
            *saved = Some(SavedFrame {
                position: window.outer_position().map_err(err)?,
                size: window.inner_size().map_err(err)?,
                maximized,
            });
        }
        let monitor = window
            .current_monitor()
            .map_err(err)?
            .ok_or("no monitor found")?;
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        window.set_min_size(None::<Size>).map_err(err)?;
        window
            .set_size(LogicalSize::new(COMPACT.0, COMPACT.1))
            .map_err(err)?;
        let w = (COMPACT.0 * scale).round() as i32;
        let h = (COMPACT.1 * scale).round() as i32;
        let margin = (16.0 * scale).round() as i32;
        let x = area.position.x + area.size.width as i32 - w - margin;
        let y = area.position.y + area.size.height as i32 - h - margin;
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(err)?;
        window.set_resizable(false).map_err(err)?;
        window.set_maximizable(false).map_err(err)?;
        window.set_minimizable(false).map_err(err)?;
        window.set_always_on_top(true).map_err(err)?;
    } else {
        window.set_always_on_top(false).map_err(err)?;
        window.set_resizable(true).map_err(err)?;
        window.set_maximizable(true).map_err(err)?;
        window.set_minimizable(true).map_err(err)?;
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(
                MAIN_MIN.0, MAIN_MIN.1,
            ))))
            .map_err(err)?;
        if let Some(frame) = saved.take() {
            window.set_size(frame.size).map_err(err)?;
            window.set_position(frame.position).map_err(err)?;
            if frame.maximized {
                window.maximize().map_err(err)?;
            }
        } else {
            window
                .set_size(LogicalSize::new(1240.0, 800.0))
                .map_err(err)?;
            window.center().map_err(err)?;
        }
    }
    Ok(())
}

/// Eye calibration shows its targets across the whole primary monitor, the
/// same area the pointer is mapped onto.
#[tauri::command]
fn set_fullscreen(app: AppHandle, window: WebviewWindow, on: bool) -> Result<(), String> {
    if on {
        let s = primary_screen(&app)?;
        window
            .set_fullscreen_on_monitor(PhysicalPosition::new(f64::from(s.x), f64::from(s.y)))
            .map_err(err)?;
        window.set_focus().map_err(err)
    } else {
        window.set_fullscreen(false).map_err(err)
    }
}

#[tauri::command]
fn bring_to_front(window: WebviewWindow) -> Result<(), String> {
    if window.is_minimized().unwrap_or(false) {
        window.unminimize().map_err(err)?;
    }
    window.show().map_err(err)?;
    window.set_focus().map_err(err)
}

/// Make the overlay a pure drawing surface: never focused, never in Alt+Tab,
/// and every click goes straight through to the app underneath.
#[cfg(windows)]
fn make_overlay_passive(w: &WebviewWindow) {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };
    if let Ok(hwnd) = w.hwnd() {
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let add =
                (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0)
                    as isize;
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | add);
        }
    }
}

fn create_windows(app: &AppHandle) -> tauri::Result<()> {
    let args = browser_args();
    let main = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Mimik")
        .inner_size(1240.0, 800.0)
        .min_inner_size(MAIN_MIN.0, MAIN_MIN.1)
        .center()
        .decorations(false)
        .visible(false)
        .additional_browser_args(&args)
        // Local, bundled UI only: the camera is granted without a browser prompt.
        .on_permission_request(|_, kind| match kind {
            PermissionKind::Camera => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        .build()?;

    let overlay = WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("overlay.html".into()))
        .title("Mimik overlay")
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .additional_browser_args(&args)
        .on_permission_request(|_, _| PermissionResponse::Deny)
        .build()?;
    if let Ok(s) = primary_screen(app) {
        let _ = overlay.set_position(PhysicalPosition::new(s.x, s.y));
        let _ = overlay.set_size(PhysicalSize::new(s.width, s.height));
    }
    let _ = overlay.set_ignore_cursor_events(true);
    #[cfg(windows)]
    make_overlay_passive(&overlay);

    // The UI shows the window once it has painted. If that never happens
    // (e.g. a broken WebView2 install), show it anyway so the user sees the error.
    let fallback = main.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        if !fallback.is_visible().unwrap_or(true) {
            let _ = fallback.show();
        }
    });
    Ok(())
}

/// Emergency on/off combos, in order of preference. The first one no other
/// app has claimed wins; the UI shows whichever is active.
fn hotkey_candidates() -> [(Shortcut, &'static str); 3] {
    let ctrl_alt = Modifiers::CONTROL | Modifiers::ALT;
    [
        (Shortcut::new(Some(ctrl_alt), Code::KeyM), "Ctrl+Alt+M"),
        (
            Shortcut::new(Some(ctrl_alt | Modifiers::SHIFT), Code::KeyM),
            "Ctrl+Alt+Shift+M",
        ),
        (Shortcut::new(Some(ctrl_alt), Code::F12), "Ctrl+Alt+F12"),
    ]
}

#[derive(Default)]
struct HotkeyState(Mutex<Option<String>>);

#[tauri::command]
fn hotkey_label(state: State<'_, HotkeyState>) -> Option<String> {
    state.0.lock().ok().and_then(|l| l.clone())
}

pub fn run() {
    let context = tauri::generate_context!();
    // Release self-check used by CI before publishing an installer (see verify.rs).
    let args: Vec<String> = std::env::args().collect();
    if let Some(i) = args.iter().position(|a| a == "--verify-assets") {
        let dist = args.get(i + 1).map_or("dist", String::as_str);
        std::process::exit(verify::run(context.assets(), std::path::Path::new(dist)));
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                // Only the emergency toggle is ever registered.
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        let _ = app.emit_to("main", "mimik://hotkey", "toggle");
                    }
                })
                .build(),
        )
        .manage(CompactState::default())
        .manage(HotkeyState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            app.manage(input::spawn(handle.clone()));
            create_windows(&handle)?;
            // Another app may already own a combo (Ctrl+Alt+M often is): try
            // the next one. Mimik keeps working even if none is free.
            for (shortcut, label) in hotkey_candidates() {
                match app.global_shortcut().register(shortcut) {
                    Ok(()) => {
                        if let Ok(mut l) = app.state::<HotkeyState>().0.lock() {
                            *l = Some(label.to_string());
                        }
                        break;
                    }
                    Err(e) => eprintln!("[mimik] {label} unavailable: {e}"),
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                WindowEvent::CloseRequested { .. } => {
                    // Never leave a mouse button held down behind us.
                    if let Some(input) = window.app_handle().try_state::<InputHandle>() {
                        let _ = input.send(Cmd::Enable(false));
                    }
                }
                WindowEvent::Destroyed => window.app_handle().exit(0),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            screen_info,
            control_enable,
            pointer_target,
            mouse_click,
            mouse_button,
            mouse_scroll,
            send_keys,
            open_keyboard,
            overlay_visible,
            set_compact,
            bring_to_front,
            hotkey_label,
            set_fullscreen,
        ])
        .run(context)
        .expect("error while running Mimik");
}
