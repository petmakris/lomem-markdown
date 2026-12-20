// Where the tests that open an IDE window may run. On a Mac the window comes to the front of the person's work, takes the
// focus from it and loses keys to it, so these tests refuse to start there. On Linux they run on a virtual screen of their
// own (xvfb-run). MDE_WINDOWS=1 opens the windows on the screen of this computer anyway.
import { spawnSync } from "node:child_process";

const mine = () => process.env.MDE_WINDOWS === "1" || process.env.MDE_SCREEN === "1";

/** On Linux, runs `script` again inside a virtual screen and exits with its status. */
export function virtualScreen(script) {
  if (mine() || process.platform !== "linux") return;
  const r = spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1920x1080x24", process.execPath, script], { stdio: "inherit", env: { ...process.env, MDE_SCREEN: "1" } });
  if (r.error) { console.log("xvfb-run is not on this computer: install Xvfb (the package xvfb), or set MDE_WINDOWS=1 to use this screen."); process.exit(1); }
  process.exit(r.status ?? 1);
}

/** Exits on a Mac, where a window of the test would take the front of the screen. */
export function noWindowsOnMac() {
  if (mine() || process.platform !== "darwin") return;
  console.log("These tests open IDE windows, which take the front of the screen: run them on a Linux computer with a virtual screen, or set MDE_WINDOWS=1.");
  process.exit(1);
}
