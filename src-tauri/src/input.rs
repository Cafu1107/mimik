//! The input engine: one thread that owns the system cursor while head control
//! is on. The frontend sends ~30 targets per second (one per camera frame);
//! this thread glides the real cursor toward them at 125 Hz so motion looks
//! smooth, and steps aside the moment someone moves the physical mouse.

use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum MouseButton {
    Left,
    Right,
    Middle,
}

/// The monitor the pointer is mapped onto, in physical pixels.
#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct ScreenRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale: f64,
}

/// Sent when the physical mouse takes over (active) or hands back control.
/// The position lets joystick mode continue from where the mouse left the cursor.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct OverrideEvent {
    pub active: bool,
    pub x: f64,
    pub y: f64,
}

impl OverrideEvent {
    fn idle() -> Self {
        Self {
            active: false,
            x: -1.0,
            y: -1.0,
        }
    }

    fn at(active: bool, p: (i32, i32), s: ScreenRect) -> Self {
        let w = f64::from(s.width.saturating_sub(1).max(1));
        let h = f64::from(s.height.saturating_sub(1).max(1));
        Self {
            active,
            x: (f64::from(p.0 - s.x) / w).clamp(0.0, 1.0),
            y: (f64::from(p.1 - s.y) / h).clamp(0.0, 1.0),
        }
    }
}

pub enum Cmd {
    Enable(bool),
    /// Normalized 0..1 position on the screen.
    Target(f64, f64),
    Screen(ScreenRect),
    Click(MouseButton, u32),
    Button(MouseButton, bool),
    Scroll(i32),
    Keys(Vec<u16>),
}

pub struct InputHandle {
    tx: Sender<Cmd>,
}

impl InputHandle {
    pub fn send(&self, cmd: Cmd) -> Result<(), String> {
        self.tx
            .send(cmd)
            .map_err(|_| "input engine stopped".to_string())
    }
}

pub fn spawn(app: AppHandle) -> InputHandle {
    let (tx, rx) = channel();
    std::thread::Builder::new()
        .name("mimik-input".into())
        .spawn(move || run(app, rx))
        .expect("failed to start input thread");
    InputHandle { tx }
}

const TICK: Duration = Duration::from_millis(8);
/// Glide time constant: small enough to feel direct, big enough to hide 30 fps steps.
const TAU_SECS: f64 = 0.035;
/// How long head control yields after the physical mouse moves.
const OVERRIDE: Duration = Duration::from_millis(1200);
/// Cursor drift (px) that counts as someone else moving the mouse.
const OVERRIDE_PX: i32 = 3;
const EMIT_EVERY: Duration = Duration::from_millis(15);

#[derive(Default)]
struct Engine {
    enabled: bool,
    screen: Option<ScreenRect>,
    target: Option<(f64, f64)>,
    pos: Option<(f64, f64)>,
    last_set: Option<(i32, i32)>,
    override_until: Option<Instant>,
    held: Vec<MouseButton>,
    last_emit: Option<((i32, i32), Instant)>,
}

fn run(app: AppHandle, rx: Receiver<Cmd>) {
    let mut e = Engine::default();
    let mut last_tick = Instant::now();
    loop {
        match rx.recv_timeout(TICK) {
            Ok(cmd) => {
                e.handle(cmd, &app);
                while let Ok(cmd) = rx.try_recv() {
                    e.handle(cmd, &app);
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                e.release_all();
                return;
            }
        }
        let now = Instant::now();
        let dt = now - last_tick;
        if dt >= TICK {
            last_tick = now;
            e.tick(dt, now, &app);
        }
    }
}

impl Engine {
    fn handle(&mut self, cmd: Cmd, app: &AppHandle) {
        match cmd {
            Cmd::Enable(on) => {
                if on == self.enabled {
                    return;
                }
                self.enabled = on;
                self.pos = None;
                self.last_set = None;
                self.target = None;
                self.last_emit = None;
                if self.override_until.take().is_some() {
                    let _ = app.emit("mimik://override", OverrideEvent::idle());
                }
                if !on {
                    self.release_all();
                }
            }
            Cmd::Screen(rect) => self.screen = Some(rect),
            Cmd::Target(nx, ny) => {
                if let Some(s) = self.screen {
                    let x =
                        f64::from(s.x) + nx.clamp(0.0, 1.0) * f64::from(s.width.saturating_sub(1));
                    let y =
                        f64::from(s.y) + ny.clamp(0.0, 1.0) * f64::from(s.height.saturating_sub(1));
                    self.target = Some((x, y));
                }
            }
            // Clicks and keys only while head control is on: a stray call can never type or click.
            Cmd::Click(b, count) if self.enabled => platform::click(b, count.clamp(1, 3)),
            Cmd::Button(b, down) if self.enabled => {
                platform::button(b, down);
                self.held.retain(|h| *h != b);
                if down {
                    self.held.push(b);
                }
            }
            Cmd::Scroll(delta) if self.enabled => platform::scroll(delta.clamp(-2400, 2400)),
            Cmd::Keys(keys) if self.enabled => platform::keys(&keys),
            _ => {}
        }
    }

    fn release_all(&mut self) {
        for b in self.held.drain(..) {
            platform::button(b, false);
        }
    }

    fn tick(&mut self, dt: Duration, now: Instant, app: &AppHandle) {
        if !self.enabled {
            return;
        }
        let (Some(target), Some(screen)) = (self.target, self.screen) else {
            return;
        };
        let Some(actual) = platform::cursor_pos() else {
            return;
        };

        // Someone moved the real mouse (a caregiver, or the user's own hand): step aside.
        if let Some(ls) = self.last_set {
            if (actual.0 - ls.0).abs() > OVERRIDE_PX || (actual.1 - ls.1).abs() > OVERRIDE_PX {
                if self.override_until.is_none() {
                    let _ = app.emit("mimik://override", OverrideEvent::at(true, actual, screen));
                }
                self.override_until = Some(now + OVERRIDE);
                self.last_set = Some(actual);
                self.pos = Some((f64::from(actual.0), f64::from(actual.1)));
                return;
            }
        }
        if let Some(until) = self.override_until {
            if now < until {
                return;
            }
            self.override_until = None;
            let _ = app.emit("mimik://override", OverrideEvent::at(false, actual, screen));
        }

        let pos = self
            .pos
            .unwrap_or((f64::from(actual.0), f64::from(actual.1)));
        let a = 1.0 - (-dt.as_secs_f64() / TAU_SECS).exp();
        let next = (
            pos.0 + (target.0 - pos.0) * a,
            pos.1 + (target.1 - pos.1) * a,
        );
        self.pos = Some(next);
        let p = (next.0.round() as i32, next.1.round() as i32);
        if self.last_set != Some(p) {
            platform::set_cursor(p);
            self.last_set = Some(p);
        }

        let due = self
            .last_emit
            .is_none_or(|(lp, t)| lp != p && now - t >= EMIT_EVERY);
        if due {
            self.last_emit = Some((p, now));
            let _ = app.emit_to(
                "overlay",
                "mimik://cursor",
                (p.0 - screen.x, p.1 - screen.y),
            );
        }
    }
}

#[cfg(windows)]
mod platform {
    use super::MouseButton;
    use crate::keys::is_extended;
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYBD_EVENT_FLAGS,
        KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
        MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP,
        MOUSEEVENTF_WHEEL, MOUSEINPUT, MOUSE_EVENT_FLAGS, VIRTUAL_KEY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, SetCursorPos};

    pub fn cursor_pos() -> Option<(i32, i32)> {
        let mut p = POINT::default();
        unsafe { GetCursorPos(&mut p) }.ok()?;
        Some((p.x, p.y))
    }

    pub fn set_cursor(p: (i32, i32)) {
        let _ = unsafe { SetCursorPos(p.0, p.1) };
    }

    fn mouse(flags: MOUSE_EVENT_FLAGS, data: u32) -> INPUT {
        INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx: 0,
                    dy: 0,
                    mouseData: data,
                    dwFlags: flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    fn send(inputs: &[INPUT]) {
        unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
    }

    fn flags(b: MouseButton) -> (MOUSE_EVENT_FLAGS, MOUSE_EVENT_FLAGS) {
        match b {
            MouseButton::Left => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
            MouseButton::Right => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
            MouseButton::Middle => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
        }
    }

    pub fn click(b: MouseButton, count: u32) {
        let (down, up) = flags(b);
        let mut inputs = Vec::with_capacity(count as usize * 2);
        for _ in 0..count {
            inputs.push(mouse(down, 0));
            inputs.push(mouse(up, 0));
        }
        send(&inputs);
    }

    pub fn button(b: MouseButton, down: bool) {
        let (d, u) = flags(b);
        send(&[mouse(if down { d } else { u }, 0)]);
    }

    pub fn scroll(delta: i32) {
        if delta != 0 {
            // mouseData carries a signed wheel delta in an unsigned field.
            send(&[mouse(MOUSEEVENTF_WHEEL, delta as u32)]);
        }
    }

    fn key(vk: u16, up: bool) -> INPUT {
        let mut f = KEYBD_EVENT_FLAGS(0);
        if up {
            f |= KEYEVENTF_KEYUP;
        }
        if is_extended(vk) {
            f |= KEYEVENTF_EXTENDEDKEY;
        }
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(vk),
                    wScan: 0,
                    dwFlags: f,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    /// Press all keys in order, release in reverse: modifiers wrap the main key.
    pub fn keys(vks: &[u16]) {
        let mut inputs: Vec<INPUT> = vks.iter().map(|&vk| key(vk, false)).collect();
        inputs.extend(vks.iter().rev().map(|&vk| key(vk, true)));
        send(&inputs);
    }
}

#[cfg(not(windows))]
mod platform {
    //! Mimik targets Windows; other platforms compile but do not move the cursor.
    use super::MouseButton;
    pub fn cursor_pos() -> Option<(i32, i32)> {
        None
    }
    pub fn set_cursor(_: (i32, i32)) {}
    pub fn click(_: MouseButton, _: u32) {}
    pub fn button(_: MouseButton, _: bool) {}
    pub fn scroll(_: i32) {}
    pub fn keys(_: &[u16]) {}
}
