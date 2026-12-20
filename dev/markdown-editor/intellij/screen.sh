# Sourced by test.sh and shot.sh, which open an IntelliJ window. On a Mac that window comes to the front of the person's
# work, takes the focus from it and loses keys to it, so they refuse to start there. On Linux they start again inside a
# virtual screen of their own (xvfb-run). MDE_WINDOWS=1 opens the window on the screen of this computer anyway.
if [ "${MDE_WINDOWS:-}" != 1 ] && [ "${MDE_SCREEN:-}" != 1 ]; then
  case "$(uname -s)" in
    Darwin)
      echo "This opens an IntelliJ window, which takes the front of the screen: run it on a Linux computer with a virtual screen, or set MDE_WINDOWS=1." >&2
      exit 1 ;;
    Linux)
      command -v xvfb-run >/dev/null || { echo "xvfb-run is not on this computer: install Xvfb (the package xvfb), or set MDE_WINDOWS=1 to use this screen." >&2; exit 1; }
      MDE_SCREEN=1 exec xvfb-run -a -s "-screen 0 1920x1080x24" "$(readlink -f "$0")" "$@" ;;
  esac
fi
