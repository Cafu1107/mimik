# Security

Mimik moves the mouse and presses keys on the user's behalf, so a bug can mean unintended input. Please report security problems privately.

## Reporting

Use GitHub's **private vulnerability report** (Security tab, "Report a vulnerability"). Please do not open a public issue for a security problem. You will get an answer within a week.

Useful to include: Mimik version, Windows version, steps to reproduce, and what input happened that should not have.

## In scope

- Input sent while control is off, or after the emergency hotkey.
- A web page, file or other program making Mimik send input or read the camera.
- The camera image or training data leaving the computer.
- A backup file that makes Mimik misbehave when loaded.

## Supported versions

Only the latest release gets fixes. Download installers only from this repository's Releases page and check the `.sha256` file.
