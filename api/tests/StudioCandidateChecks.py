"""Verify the built StudioNew candidate on loopback with an isolated database."""

import hashlib
import json
import os
import re
import shutil
import socket
import socketserver
import sqlite3
import subprocess
from contextlib import contextmanager
from pathlib import Path
from queue import Queue
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

from StudioMailChecks import FRONTEND, Inbox, isolated_api, mail_token


ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "studioNew"
API = ROOT / "api" / "src" / "Meowv.Api"
HOST = "http://127.0.0.1:5000"
BOOTSTRAP = "fixture-candidate-bootstrap-only-1234567890"
PASSWORD = "FixtureCandidatePass1234"
ACCOUNTS = [
    {"username": "candidate-a", "email": "a@fixture.test", "password": PASSWORD},
    {"username": "candidate-b", "email": "b@fixture.test", "password": PASSWORD},
]
ADMIN = {"username": "candidateadmin", "email": "admin@fixture.test", "password": "FixtureCandidateAdmin1234"}


def get(path):
    opener = build_opener(ProxyHandler({}))
    with opener.open(FRONTEND + path, timeout=5) as response:
        return response.headers.get_content_type(), response.read()


@contextmanager
def preview(separate_dist, log_path):
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        probe.bind(("127.0.0.1", 4002))
    command = ["node", str(WEB / "node_modules" / "vite" / "bin" / "vite.js"), "preview",
               "--host", "127.0.0.1", "--outDir", str(separate_dist)]
    with log_path.open("wb") as log:
        child = subprocess.Popen(command, cwd=WEB, stdout=log, stderr=log)
        try:
            deadline = monotonic() + 15
            while child.poll() is None and monotonic() < deadline:
                try:
                    get("/")
                    break
                except (URLError, TimeoutError):
                    sleep(0.25)
            else:
                raise RuntimeError("candidate preview did not start")
            yield
        finally:
            if child.poll() is None:
                child.terminate()
            child.wait(timeout=5)


def verify_assets():
    home = get("/")[1]
    for route in ("/settings", "/explore", "/verify-email", "/reset-password"):
        assert get(route)[1] == home, route
    admin = get("/admin.html")[1]
    assert admin != home and b'id="admin-app"' in admin
    for entry in (home, admin):
        assets = re.findall(rb'(?:src|href)="(/assets/[^"]+)"', entry)
        assert assets, "entry has no generated assets"
        for asset in assets:
            url = asset.decode()
            mime, content = get(url)
            assert content and (("javascript" in mime and url.endswith(".js")) or (mime == "text/css" and url.endswith(".css")))
    assert json.loads(get("/api/health")[1])["status"] == "healthy"
    assert len(json.loads(get("/api/studio/preset-categories")[1])["categories"]) == 76
    return home


def login_first(request):
    account = ACCOUNTS[0]
    return request("POST", "/api/studio/auth/login", 200, payload={
        "identifier": account["username"], "password": account["password"],
    })["token"]


def copy_db(source, target):
    with sqlite3.connect(source) as current, sqlite3.connect(target) as destination:
        current.backup(destination)


def check(work):
    dist = work / "served-dist"
    shutil.copytree(WEB / "dist", dist)
    previous_entries = [ROOT / "studio" / "dist" / page for page in ("index.html", "zitie/index.html")]
    previous_digests = {path: hashlib.sha256(path.read_bytes()).digest() for path in previous_entries if path.exists()}
    dll = API / "bin" / "Release" / "net10.0" / "Meowv.Api.dll"
    assert dll.is_file(), "Build the local Release API before verification"
    shutil.copy2(API / "appsettings.json", work)
    db = work / "studio.db"
    os.environ["ConnectionStrings__DefaultConnection"] = f"Data Source={db}"
    os.environ["Modules__Studio__AvatarDirectory"] = str(work / "avatars")
    os.environ["Security__BootstrapToken"] = BOOTSTRAP
    command = ["dotnet", str(dll), "--contentRoot", str(work), "--urls", HOST]

    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Inbox) as smtp:
        smtp.inbox = Queue()
        smtp.recipients = tuple(account["email"] for account in ACCOUNTS)
        thread = Thread(target=smtp.serve_forever, daemon=True)
        thread.start()
        try:
            with preview(dist, work / "preview.log"):
                with isolated_api(command, HOST, work / "api.log", smtp.server_address[1], registration=True) as request:
                    assert request("GET", "/api/studio/auth/config", 200)["user_count"] == 0
                    home = verify_assets()
                    print("PASS built entries, static assets, deep links and API proxy from a blank database", flush=True)
                    test_accounts = []
                    for account in ACCOUNTS:
                        result = request("POST", "/api/studio/auth/register", 201, payload=account)
                        assert result["requires_verification"]
                        test_accounts.append({**account, "mailToken": mail_token(smtp.inbox, "/verify-email", account["email"])})
                    subprocess.run(
                        ["node", str(WEB / "scripts" / "check-candidate-ui.mjs")],
                        input=json.dumps({"first": test_accounts[0], "second": test_accounts[1],
                                          "administrator": ADMIN, "bootstrap": BOOTSTRAP}),
                        text=True, cwd=ROOT, check=True,
                    )
                    original = request("GET", "/api/studio/layout", 200, token=login_first(request))
                    assert original["exists"]

                # Both filesystem and database restore affect only this temporary verification environment.
                snapshot = work / "known-good.db"
                copy_db(db, snapshot)
                index = dist / "index.html"
                entry_path = re.search(rb'src="(/assets/[^"]+\.js)"', home).group(1).decode()
                entry = dist / entry_path.lstrip("/")
                known_entry = entry.read_bytes()
                index.write_text("<!doctype html><title>Rollback fixture</title><p>broken-candidate</p>", encoding="utf-8")
                entry.write_text("/* broken-candidate */", encoding="utf-8")
                assert b"broken-candidate" in get("/")[1]
                assert get(entry_path)[1] != known_entry
                with isolated_api(command, HOST, work / "api.log", smtp.server_address[1], registration=True) as request:
                    token = login_first(request)
                    revision = original["revision"]
                    changed = request("PUT", "/api/studio/layout", 200, token=token, extra_headers={"If-Match": f'"layout-{revision}"'},
                                      payload={"layout": {"pages": [[]], "dock": []}, "revision": revision})
                    assert changed["revision"] > revision
                    assert request("GET", "/api/studio/layout", 200, token=token)["layout"] != original["layout"]

                shutil.copy2(WEB / "dist" / "index.html", index)
                shutil.copy2(WEB / "dist" / entry_path.lstrip("/"), entry)
                copy_db(snapshot, db)
                with isolated_api(command, HOST, work / "api.log", smtp.server_address[1], registration=True) as request:
                    assert verify_assets() == home
                    assert get(entry_path)[1] == known_entry
                    restored = request("GET", "/api/studio/layout", 200, token=login_first(request))
                    assert restored["layout"] == original["layout"] and restored["revision"] == original["revision"]
                print("PASS application file rollback, SQLite restore, restart and remote layout readback", flush=True)
        finally:
            smtp.shutdown()
            thread.join()
    assert all(hashlib.sha256(path.read_bytes()).digest() == checksum for path, checksum in previous_digests.items())
    if previous_digests:
        print("PASS existing Studio and Zitie artifacts preserved", flush=True)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="studio-candidate-") as folder:
        check(Path(folder))
