#!/usr/bin/env python3
"""Validate the current schema in an isolated in-memory SQLite database."""

import re
import sqlite3
from pathlib import Path


api = Path(__file__).resolve().parents[1]
sources = [
    api / "src/Meowv.Api.Host/System/Authentication/AccessCodeMigration.cs",
    *sorted((api / "src/Modules").glob("*/Persistence/Migrations/*.cs")),
]
pattern = re.compile(r'new DatabaseMigration\((\d+),\s*"""\n(.*?)\n\s*"""\)', re.S)
schemas = {}
for path in sources:
    text = path.read_text()
    definitions = pattern.findall(text)
    if path.name == "MeowvOSSchema.cs":
        owner = re.search(r'Owner\s*=\s*"([^"]+)"', text).group(1)
        version = int(re.search(r'Version\s*=\s*(\d+)', text).group(1))
        ddl = re.search(r'Ddl\s*=\s*"""\n(.*?)\n\s*"""', text, re.S).group(1)
    else:
        assert len(definitions) == 1, f"{path.name} must contain only the current schema"
        owner = re.search(r'database.Migrate\("([^"]+)"', text).group(1)
        version, ddl = definitions[0]
        version = int(version)
    assert owner not in schemas, f"Duplicate schema owner {owner}"
    assert not re.search(r"\b(?:ALTER|DROP)\s+TABLE\b", ddl, re.I), path.name
    assert not re.search(r"CREATE\s+(?:TABLE|INDEX)\s+IF\s+NOT\s+EXISTS", ddl, re.I), path.name
    schemas[owner] = (version, ddl)

assert len(schemas) == 8, f"Unexpected schema count {len(schemas)}"
connection = sqlite3.connect(":memory:")
connection.execute("PRAGMA foreign_keys=ON")
for owner, (_, ddl) in schemas.items():
    connection.executescript("BEGIN IMMEDIATE;\n" + ddl + "\nCOMMIT;")
assert connection.execute("PRAGMA integrity_check").fetchone() == ("ok",)
assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
tables = {name for name, in connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
assert not any(name.startswith("studio_") for name in tables)
assert not {"music_device_tokens", "music_removed_installations"} & tables
assert {"chat_message_replies", "chat_message_mentions"} <= tables
connection.close()
print(f"通过最新表结构检查，共 {len(schemas)} 个 owner、{len(tables)} 张表。")
