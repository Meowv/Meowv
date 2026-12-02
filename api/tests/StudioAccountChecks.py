import base64
import json
import struct
import sys
import zlib
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener


def check(origin, admin_session=None, asset_root=None):
    base = origin + "/api/studio"
    password = "FixtureAccountPass1234"
    new_password = "FixtureChangedPass1234"
    opener = build_opener(ProxyHandler({}))

    def request(method, path, status, *, token=None, data=None, mime=None):
        headers = {}
        if token:
            headers["Authorization"] = "Bearer " + token
        if isinstance(data, dict):
            data = json.dumps(data).encode()
            mime = "application/json"
        if mime:
            headers["Content-Type"] = mime
        message = Request(base + path, data=data, headers=headers, method=method)
        try:
            response = opener.open(message, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            assert response.status == status, (method, path, response.status, status)
            content = response.read()
            return json.loads(content) if response.headers.get_content_type() == "application/json" and content else content

    def login(identifier, current_password):
        return request("POST", "/auth/login", 200, data={"identifier": identifier, "password": current_password})["token"]

    def register(name):
        return request("POST", "/auth/register", 201, data={
            "username": name, "email": name + "@fixture.test", "password": password,
        })

    if admin_session is None:
        check_wallpaper(request, login, register, password)
        return

    registered = register("accountfixture")
    current = login("accountfixture", password)
    other = login("accountfixture", password)
    separate_account = register("separatefixture")
    separate = separate_account["token"]
    admin = admin_session["token"]
    account_id = registered["user"]["id"]

    request("GET", "/admin/stats", 401)
    request("GET", "/admin/stats", 403, token=current)
    request("GET", "/admin/stats", 200, token=admin)
    unknown_role = request("PUT", f"/admin/users/{account_id}/role", 400, token=admin, data={"role": "owner"})
    assert unknown_role["code"] == "validation"
    admin_id = admin_session["user"]["id"]
    admin_sessions = request("GET", f"/admin/users/{admin_id}/sessions?activeOnly=true", 200, token=admin)["sessions"]
    assert any(item["active"] for item in admin_sessions)
    request("DELETE", f"/admin/users/{admin_id}/sessions", 200, token=admin)
    request("GET", "/user/profile", 200, token=admin)
    print("PASS unknown role rejected and self-revocation preserves the current admin session", flush=True)
    preferences = request("PATCH", "/user/preferences", 200, token=current, data={
        "preferences": {
            "language": "xx", "backgroundImage": "/assets/bg-old-content-hash.webp",
            "searchMode": "desktop", "showPageDots": True,
        },
    })["preferences"]
    # searchMode 已随桌面搜索框移除，与 showPageDots 一样按未知键丢弃。
    assert preferences == {"backgroundImage": "/assets/bg-old-content-hash.webp"}
    print("PASS preferences reject malformed and retired values", flush=True)
    assert request("PUT", "/user/profile", 200, token=current, data={"username": "renamedfixture"})["username"] == "renamedfixture"
    sessions = request("GET", "/user/sessions", 200, token=current)
    assert sum(item["is_current"] for item in sessions) == 1 and len(sessions) >= 2
    request("DELETE", "/user/sessions", 200, token=current)
    request("GET", "/user/profile", 401, token=other)
    request("GET", "/user/profile", 200, token=current)
    later = login("renamedfixture", password)
    request("POST", "/user/password", 200, token=current, data={"current_password": password, "new_password": new_password})
    request("GET", "/user/profile", 401, token=later)
    request("GET", "/user/profile", 200, token=current)
    request("POST", "/auth/login", 401, data={"identifier": "renamedfixture", "password": password})
    login("renamedfixture", new_password)
    print("PASS profile update, ordinary/admin permissions, session revocation and password change", flush=True)

    image = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAL0lEQVR4nO3OIQEAAAgDMDIRjNjUgBg3E/Ornr2kEhAQEBAQEBAQEBAQEBAQSAceVOAUl1NHMbYAAAAASUVORK5CYII="
    )
    boundary = "studio-account-check"
    upload = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="avatar.png"\r\n'
        f"Content-Type: image/png\r\n\r\n"
    ).encode() + image + f"\r\n--{boundary}--\r\n".encode()
    request("POST", "/user/avatar", 200, token=current, data=upload, mime="multipart/form-data; boundary=" + boundary)
    assert request("GET", "/user/avatar", 200, token=current) == image
    request("GET", "/user/avatar?userId=" + account_id, 403, token=separate)
    assert request("GET", "/user/avatar?userId=" + account_id, 200, token=admin) == image
    account_avatar_directory = asset_root / account_id.replace("-", "") if asset_root else None
    previous_avatar = list(account_avatar_directory.glob("avatar*")) if account_avatar_directory else []
    if asset_root:
        assert len(previous_avatar) == 1
    print("PASS avatar upload, binary read and cross-account permissions", flush=True)

    request("DELETE", "/user/account", 401, token=current, data={"password": password})
    request("DELETE", "/user/account", 200, token=current, data={"password": new_password})
    request("GET", "/user/profile", 401, token=current)
    request("GET", "/user/profile", 200, token=separate)
    if asset_root:
        assert not previous_avatar[0].exists()
    print("PASS account deletion, password gate and isolation", flush=True)

    request("POST", "/user/avatar", 200, token=separate, data=upload, mime="multipart/form-data; boundary=" + boundary)
    separate_avatar = list((asset_root / separate_account["user"]["id"].replace("-", "")).glob("avatar*")) if asset_root else []
    if asset_root:
        assert len(separate_avatar) == 1
    request("DELETE", "/user/avatar", 204, token=separate)
    request("GET", "/user/avatar", 404, token=separate)
    assert request("GET", "/user/profile", 200, token=separate).get("avatar_url") is None
    if asset_root:
        assert not separate_avatar[0].exists()
    print("PASS avatar removal and profile fallback", flush=True)

    request("GET", "/auth/external", 404)
    request("POST", "/auth/external/github/start", 404)
    request("GET", "/auth/external/google/callback", 404)
    request("POST", "/auth/external/complete", 404)
    request("GET", "/user/login-methods", 404, token=separate)
    request("POST", "/user/login-methods/github/start", 404, token=separate)
    request("POST", "/user/login-methods/complete", 404, token=separate)
    request("DELETE", "/user/login-methods/github", 404, token=separate)
    print("PASS retired third-party routes unavailable", flush=True)



def check_wallpaper(request, login, register, password):
    path = "/user/background"
    preferences = "/user/preferences"

    def image(red):
        def chunk(name, data):
            value = name + data
            return struct.pack(">I", len(data)) + value + struct.pack(">I", zlib.crc32(value))

        return (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes([0, red, 0, 0])))
            + chunk(b"IEND", b"")
        )

    def upload(token, content):
        boundary = "studio-background-check"
        prefix = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="wallpaper.png"\r\n'
            "Content-Type: image/png\r\n\r\n"
        )
        form = prefix.encode() + content + f"\r\n--{boundary}--\r\n".encode()
        result = request("POST", path, 200, token=token, data=form, mime="multipart/form-data; boundary=" + boundary)
        assert result["fileSize"] == len(content) and result["contentType"] == "image/png"
        prefix, revision = result["reference"].split(":", 1)
        assert prefix == "cloud-wallpaper" and len(revision) == 64
        return result["reference"], f"{path}?revision={revision}"

    first = register("wallfixture")["token"]
    second = login("wallfixture", password)
    other_account = register("wallother")["token"]
    request("PUT", preferences, 200, token=first, data={"preferences": {"language": "zh"}})
    request("GET", path, 401)
    request("GET", path, 404, token=first)
    initial_image, replacement = image(96), image(192)
    initial, initial_path = upload(first, initial_image)
    assert request("GET", preferences, 200, token=second)["preferences"] == {
        "language": "zh", "backgroundImage": initial,
    }
    assert request("GET", initial_path, 200, token=second) == initial_image
    request("GET", initial_path, 404, token=other_account)
    print("PASS two sessions see the same cloud image with account isolation", flush=True)

    current, current_path = upload(second, replacement)
    assert current != initial
    merged = request("PATCH", preferences, 200, token=first, data={"preferences": {"lockIdleTimeout": 300}})
    assert merged["preferences"] == {"language": "zh", "lockIdleTimeout": 300, "backgroundImage": current}
    assert request("DELETE", initial_path, 409, token=first)["code"] == "conflict"
    request("GET", initial_path, 404, token=first)
    assert request("GET", current_path, 200, token=first) == replacement
    assert request("GET", preferences, 200, token=first)["preferences"]["backgroundImage"] == current
    request("DELETE", current_path, 200, token=first)
    request("GET", current_path, 404, token=second)
    result = request("GET", preferences, 200, token=second)["preferences"]
    assert result["language"] == "zh" and result["lockIdleTimeout"] == 300 and result.get("backgroundImage") is None
    print("PASS outdated delete refused, matching delete propagated and other preferences preserved", flush=True)


if __name__ == "__main__":
    session_file = sys.argv[2]
    session = None if session_file == "--wallpaper-only" else json.loads(Path(session_file).read_text(encoding="utf-8"))
    check(sys.argv[1], session, Path(sys.argv[3]) if len(sys.argv) > 3 else None)
