import base64
import json
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def check(origin, admin_session):
    base = origin + "/api/studio"
    password = "FixtureAccountPass1234"
    new_password = "FixtureChangedPass1234"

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
            response = urlopen(message, timeout=5)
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

    registered = register("accountfixture")
    current = login("accountfixture", password)
    other = login("accountfixture", password)
    separate = register("separatefixture")["token"]
    admin = admin_session["token"]
    account_id = registered["user"]["id"]

    request("GET", "/admin/stats", 401)
    request("GET", "/admin/stats", 403, token=current)
    request("GET", "/admin/stats", 200, token=admin)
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
    print("PASS avatar upload, binary read and cross-account permissions", flush=True)

    request("DELETE", "/user/account", 401, token=current, data={"password": password})
    request("DELETE", "/user/account", 200, token=current, data={"password": new_password})
    request("GET", "/user/profile", 401, token=current)
    request("GET", "/user/profile", 200, token=separate)
    print("PASS account deletion, password gate and isolation", flush=True)

    request("POST", "/user/avatar", 200, token=separate, data=upload, mime="multipart/form-data; boundary=" + boundary)
    request("DELETE", "/user/avatar", 204, token=separate)
    request("GET", "/user/avatar", 404, token=separate)
    assert request("GET", "/user/profile", 200, token=separate).get("avatar_url") is None
    print("PASS avatar removal and profile fallback", flush=True)


if __name__ == "__main__":
    check(sys.argv[1], json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")))
