import ipaddress
import json
import math
import struct
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import ProxyHandler, Request, build_opener


FIXTURE_IP = "223.5.5.5"


def prepare(content_root):
    # Synthetic v3 IPv4 xdb with one city and two non-overlapping ranges in its vector.
    start = 256 + 256 * 256 * 8
    region = "中国|浙江省|杭州市|0|CN".encode()
    data = bytearray(start)
    first = start + len(region)
    last = first + 14
    struct.pack_into("<HHIIIHH", data, 0, 3, 1, 0, first, last, 4, 4)
    address = ipaddress.ip_address(FIXTURE_IP)
    first_byte, second_byte, *_ = address.packed
    struct.pack_into("<II", data, 256 + 8 * (first_byte * 256 + second_byte), first, last)
    data.extend(region)
    ip = int(address)
    data.extend(struct.pack("<IIHI", ip - 1, ip - 1, 0, 0))
    data.extend(struct.pack("<IIHI", ip, ip + 1, len(region), start))
    directory = Path(content_root) / "data" / "studio"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "ip2region.xdb").write_bytes(data)


def check(base):
    target = urlsplit(base)
    assert target.scheme == "http" and target.hostname == "127.0.0.1"
    opener = build_opener(ProxyHandler({}))

    def get(path, *, status=200, query=None, address=None):
        target = base + "/api/studio" + path
        if query:
            target += "?" + urlencode(query)
        headers = {} if address is None else {"X-Forwarded-For": address}
        try:
            response = opener.open(Request(target, headers=headers), timeout=18)
        except HTTPError as error:
            response = error
        with response:
            assert response.status == status, (path, response.status, status)
            return json.load(response)

    weather = "/weather"
    wuhan = get(weather, query={"lang": "zh", "unit": "C"})
    assert wuhan["city"] == "武汉" and wuhan["unit"] == "C"
    assert isinstance(wuhan["updatedAt"], int) and 0 < wuhan["updatedAt"] and not wuhan["stale"]
    fahrenheit = get(weather, query={"lang": "zh", "unit": "F"}, address="10.0.0.1")
    assert fahrenheit["city"] == "武汉" and fahrenheit["unit"] == "F"
    assert math.isclose(fahrenheit["temperature"], wuhan["temperature"] * 1.8 + 32, abs_tol=0.11)
    assert fahrenheit["updatedAt"] == wuhan["updatedAt"]
    assert get(weather, query={"lang": "zh"}, address=FIXTURE_IP)["city"].startswith("杭州")
    assert get(weather, query={"lang": "en", "city": "Shanghai"}, address=FIXTURE_IP)["city"] == "Shanghai"
    assert get(weather, status=400, query={"unit": "K"})["code"] == "validation_failed"
    assert get(weather, status=404, query={"city": "zzznosuchfixtureplacezz"})["code"] == "weather_city_not_found"
    print("PASS weather default, fixture IPv4 location, explicit city, converted temperature and validation", flush=True)

    for feed, query in [
        ("github", {"language": "python", "since": "weekly"}),
        ("weibo", None),
        ("bilibili", None),
        ("bbc", None),
    ]:
        path = "/trending/" + feed
        result = get(path, query=query)
        assert result["items"] and result["updatedAt"] > 0 and result["stale"] is False, feed
        assert all(row["title"] and urlsplit(row["url"]).scheme in ("https", "http") for row in result["items"]), feed
        assert get(path, query=query)["updatedAt"] == result["updatedAt"], feed
        if feed == "github":
            assert result["period"] == "weekly"
        print("PASS " + feed + " result and repeated request", flush=True)
    assert get("/trending/github", status=400, query={"since": "unknown"})["code"] == "validation_failed"


if __name__ == "__main__":
    if sys.argv[1] == "--prepare":
        prepare(sys.argv[2])
    else:
        check(sys.argv[1])
