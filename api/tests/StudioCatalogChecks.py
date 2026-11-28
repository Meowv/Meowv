"""Verify the running Studio routes and the runtime JSON in an isolated content root."""

import json
from pathlib import Path
import sys
import time
from typing import Optional
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import ProxyHandler, Request, build_opener


def check(api: str, content_root: Path, extended: bool = False) -> None:
    if extended:
        target = urlsplit(api)
        assert target.scheme == "http" and target.hostname == "127.0.0.1", "use an isolated local API"
    client = build_opener(ProxyHandler({}))
    catalog_path = content_root / "data/studio/preset-catalog.json"
    draft_path = catalog_path.with_suffix(".tmp")
    categories_route = "/preset-categories"

    def request(route: str, *, address: Optional[str] = None, timeout: int = 4):
        headers = {"X-Forwarded-For": address} if address else {}
        try:
            return client.open(Request(api + "/api/studio" + route, headers=headers), timeout=timeout)
        except HTTPError as response:
            return response

    def get(route: str, expected_status: int = 200):
        with request(route) as response:
            assert response.status == expected_status, (route, response.status, expected_status)
            return json.load(response) if response.status == 200 else None

    def categories():
        return get(categories_route)["categories"]

    def install(value) -> None:
        draft_path.write_text(json.dumps(value), encoding="utf-8")
        draft_path.replace(catalog_path)

    def wait_for_names(*names: str) -> None:
        deadline = time.monotonic() + 6
        while time.monotonic() < deadline:
            if tuple(item["name"] for item in categories()) == names:
                return
            time.sleep(0.25)
        raise AssertionError(f"Runtime catalog failed to load {names}")

    def assert_retains_snapshot(*names: str) -> None:
        time.sleep(2.25)  # The next request must inspect the replacement after the reload interval.
        assert tuple(item["name"] for item in categories()) == names

    assert not catalog_path.exists(), f"Expected an isolated content root: {content_root}"
    catalog = categories()
    installed = json.loads(catalog_path.read_text(encoding="utf-8"))
    assert isinstance(installed, list) and len(installed) > 0
    assert [item["id"] for item in catalog] == [item["id"] for item in installed]
    first_id = catalog[0]["id"]
    assert get(f"{categories_route}/{first_id}/sites")["sites"] == installed[0]["sites"]
    get(f"{categories_route}/invalid/sites", 400)
    get(f"{categories_route}/00000000-0000-0000-0000-000000000000/sites", 404)
    get("/favicon?" + urlencode({"url": "http://127.0.0.1", "size": 64}), 400)
    get("/favicon?" + urlencode({"url": "https://example.com", "size": 257}), 400)
    get("/preset-sites/search?" + urlencode({"q": "x" * 201}), 400)

    first = {"id": first_id, "name": "First", "icon": "", "sort_order": 1, "sites": [
        {"id": "long", "title": "Quick Start Guide", "url": "https://example.com/guide",
         "icon": "", "description": "", "sort_order": 1},
        {"id": "exact", "title": "Quick Start", "url": "https://example.com/start",
         "icon": "", "description": "", "sort_order": 2},
    ]}
    last = {"id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "name": "Last",
            "icon": "", "sort_order": 2, "sites": []}
    install([last, first])
    wait_for_names("First", "Last")
    hits = get("/preset-sites/search?" + urlencode({"q": "quick start", "limit": 2}))["results"]
    assert [hit["id"] for hit in hits] == ["exact", "long"]
    assert all(hit["category_id"] == first_id for hit in hits)

    draft_path.write_text("[{", encoding="utf-8")
    draft_path.replace(catalog_path)
    assert_retains_snapshot("First", "Last")

    with draft_path.open("wb") as oversized:
        oversized.truncate(32 * 1024 * 1024 + 1)
    draft_path.replace(catalog_path)
    assert_retains_snapshot("First", "Last")

    install({"categories": [{**first, "name": "Legacy format"}]})
    wait_for_names("Legacy format")
    install([{**first, "name": "Recovered"}])
    wait_for_names("Recovered")
    print("OK: catalog bootstrap, anonymous queries, ranking, invalid arguments, and runtime reload")

    if not extended:
        return

    icon_route = "/favicon?" + urlencode({"url": "https://github.com", "size": 64})

    def get_icon(route):
        with request(route, timeout=18) as response:
            assert response.status == 200, ("favicon", response.status)
            assert response.headers.get_content_type() in (
                "image/png", "image/vnd.microsoft.icon", "image/x-icon", "image/gif", "image/jpeg", "image/webp",
            )
            assert "max-age=" in response.headers.get("Cache-Control", "")
            assert response.headers.get("X-Content-Type-Options") == "nosniff"
            content = response.read(512 * 1024 + 1)
            assert 0 < len(content) <= 512 * 1024
            return content

    icon = get_icon(icon_route)
    same_host = "/favicon?" + urlencode({"url": "https://github.com/topics", "size": 64})
    assert get_icon(same_host) == icon
    print("OK: anonymous favicon binary response, security/cache headers, and same-host bytes")

    # Use a separate partition in the isolated host so earlier catalog requests consume no quota here.
    test_address = "192.0.2.123"
    for _ in range(120):
        with request(categories_route, address=test_address) as response:
            assert response.status == 200, ("catalog before limit", response.status)
    with request(categories_route, address=test_address) as response:
        assert response.status == 429 and "Retry-After" in response.headers
        assert json.load(response)["code"] == "throttled"
    print("OK: catalog returns structured 429 after its read quota")


if __name__ == "__main__":
    check(sys.argv[1], Path(sys.argv[2]), "--check-icons-and-limit" in sys.argv[3:])
