"""
Self-contained launcher for Weltrade Synthetics Trading Terminal & Tick Replay Engine.
- Verifies Python dependencies (auto-installs any missing ones from backend/requirements.txt)
- Verifies frontend/node_modules (runs npm.cmd install if missing)
- Starts FastAPI backend on http://127.0.0.1:8002
- Starts Vite frontend on http://127.0.0.1:5175 (auto-picks free port in 5173..5176)
- Opens browser automatically once both services are healthy
"""

import argparse
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
FRONTEND_DIR = os.path.join(ROOT_DIR, "frontend")
LOGS_DIR = os.path.join(ROOT_DIR, "logs")

REQUIRED_MODULES = [
    "fastapi",
    "uvicorn",
    "websockets",
    "pydantic",
    "MetaTrader5",
    "pandas",
    "numpy",
    "pyarrow",
    "polars",
    "requests",
]


def is_port_open(host: str, port: int, timeout: float = 0.4) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def http_get_text(url: str, timeout: float = 1.5) -> str | None:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return resp.read().decode("utf-8", errors="ignore")
    except Exception:
        return None


def ensure_backend_deps() -> None:
    missing = []
    for mod in REQUIRED_MODULES:
        try:
            __import__(mod)
        except ImportError:
            missing.append(mod)
    if missing:
        print(f"[Launcher] Installing missing Python packages: {', '.join(missing)}")
        req_file = os.path.join(BACKEND_DIR, "requirements.txt")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", req_file])
    else:
        print(f"[Launcher] Python {sys.version.split()[0]} backend dependencies OK.")


def ensure_frontend_deps() -> str:
    npm_cmd = shutil.which("npm.cmd") or shutil.which("npm")
    if not npm_cmd:
        raise RuntimeError("Node.js / npm is not installed or not in PATH. Install Node.js LTS from https://nodejs.org/")
    node_modules = os.path.join(FRONTEND_DIR, "node_modules")
    if not os.path.isdir(node_modules):
        print("[Launcher] Installing frontend Node.js dependencies...")
        subprocess.check_call([npm_cmd, "install"], cwd=FRONTEND_DIR)
    else:
        print("[Launcher] Frontend node_modules OK.")
    return npm_cmd


def is_our_backend_running(port: int = 8002) -> bool:
    if not is_port_open("127.0.0.1", port):
        return False
    body = http_get_text(f"http://127.0.0.1:{port}/openapi.json")
    return bool(body and "/api/replay/" in body)


def is_our_frontend_running(port: int) -> bool:
    if not is_port_open("127.0.0.1", port):
        return False
    body = http_get_text(f"http://127.0.0.1:{port}/")
    return bool(body and "Tick Replay" in body)


def start_backend(port: int = 8002) -> subprocess.Popen | None:
    if is_our_backend_running(port):
        print(f"[Launcher] Backend already running on http://127.0.0.1:{port}")
        return None

    os.makedirs(LOGS_DIR, exist_ok=True)
    log_path = os.path.join(LOGS_DIR, "backend.log")
    log_file = open(log_path, "ab")

    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS

    cmd = [
        sys.executable, "-m", "uvicorn", "main:app",
        "--host", "127.0.0.1",
        "--port", str(port),
    ]
    print(f"[Launcher] Starting backend on http://127.0.0.1:{port} ...")
    proc = subprocess.Popen(
        cmd,
        cwd=BACKEND_DIR,
        stdout=log_file,
        stderr=subprocess.STDOUT,
        creationflags=creationflags,
    )

    for _ in range(45):
        if is_our_backend_running(port):
            print(f"[Launcher] Backend ready on http://127.0.0.1:{port}")
            return proc
        if proc.poll() is not None:
            raise RuntimeError(f"Backend exited unexpectedly (code {proc.returncode}). Check {log_path}")
        time.sleep(0.5)

    print(f"[Launcher] Warning: Backend still initializing; check {log_path}")
    return proc


def start_frontend(npm_cmd: str, preferred_port: int = 5175) -> tuple[int, subprocess.Popen | None]:
    for p in (preferred_port, 5175, 5176, 5174, 5173):
        if is_our_frontend_running(p):
            print(f"[Launcher] Frontend already running on http://127.0.0.1:{p}")
            return p, None

    target_port = preferred_port
    for p in (preferred_port, 5175, 5176, 5174, 5173):
        if not is_port_open("127.0.0.1", p):
            target_port = p
            break

    os.makedirs(LOGS_DIR, exist_ok=True)
    log_path = os.path.join(LOGS_DIR, "frontend.log")
    log_file = open(log_path, "ab")

    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS

    cmd = [npm_cmd, "run", "dev", "--", "--host", "127.0.0.1", "--port", str(target_port), "--strictPort"]
    print(f"[Launcher] Starting frontend on http://localhost:{target_port} ...")
    proc = subprocess.Popen(
        cmd,
        cwd=FRONTEND_DIR,
        stdout=log_file,
        stderr=subprocess.STDOUT,
        creationflags=creationflags,
    )

    for _ in range(40):
        if is_port_open("127.0.0.1", target_port):
            print(f"[Launcher] Frontend ready on http://localhost:{target_port}")
            return target_port, proc
        if proc.poll() is not None:
            raise RuntimeError(f"Frontend exited unexpectedly (code {proc.returncode}). Check {log_path}")
        time.sleep(0.5)

    return target_port, proc


def main() -> None:
    parser = argparse.ArgumentParser(description="Launch Weltrade Trading Terminal & Replay Engine")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser")
    parser.add_argument("--port", type=int, default=5175, help="Preferred frontend port")
    args = parser.parse_args()

    ensure_backend_deps()
    npm_cmd = ensure_frontend_deps()
    start_backend(8002)
    fe_port, _ = start_frontend(npm_cmd, args.port)

    url = f"http://127.0.0.1:{fe_port}"
    print("")
    print("============================================================================")
    print(f"  Weltrade Trading Terminal & Tick Replay Engine is RUNNING!")
    print(f"  Backend API : http://127.0.0.1:8002")
    print(f"  Frontend UI : {url}")
    print("============================================================================")

    if not args.no_browser:
        webbrowser.open(url)


if __name__ == "__main__":
    main()
