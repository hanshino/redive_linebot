"""Rebuild mapping.json after the TW client changes its obfuscated names.

Compares the last clean database with a newly downloaded, still obfuscated one. The
obfuscation renames tables and columns and shuffles the column order, but keeps the values:

1. Tables are matched by how many rows have the same values, in any order.
2. Columns are matched by comparing those paired rows value by value.

Usage:
    python rebuild_mapping.py [--dry-run] [--old-db PATH] [--new-db PATH]
"""
import argparse
import collections
import json
import os
import sqlite3

import config
from deobfuscate import MAPPING_FILE

# A column pair may disagree on a few rows that the game reordered between versions.
MIN_COLUMN_AGREEMENT = 0.95


def row_key(row):
    """The row's values without their order; repr keeps 1 and '1' apart."""
    return tuple(sorted(map(repr, row)))


def load_tables(path):
    conn = sqlite3.connect(f"file:{os.path.abspath(path)}?mode=ro", uri=True)
    names = [
        r[0]
        for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
    ]
    tables = {}
    for name in names:
        info = conn.execute(f'PRAGMA table_info("{name}")').fetchall()
        rows = conn.execute(f'SELECT * FROM "{name}"').fetchall()
        tables[name] = {
            "cols": [c[1] for c in info],
            "kinds": [(c[2], c[5] > 0) for c in info],
            "rows": rows,
            "keys": [row_key(r) for r in rows],
        }
    conn.close()
    return tables


def match_tables(old, new):
    """{old name: new name}, strongest matches first, each new table used once."""
    index = collections.defaultdict(set)
    for name, table in new.items():
        for key in table["keys"]:
            index[key].add(name)

    candidates = []
    # Unnamed old tables compete too, so a named one cannot take a table that is not its own.
    for name, table in old.items():
        keys = set(table["keys"])
        votes = collections.Counter(u for key in keys for u in index.get(key, ()))
        candidates += [(n / len(keys), n, name, u) for u, n in votes.items()]

    matched, claimed = {}, set()
    for _, _, name, target in sorted(candidates, reverse=True):
        if name not in matched and target not in claimed:
            matched[name] = target
            claimed.add(target)
    return matched


def unique_rows(table):
    rows = collections.defaultdict(list)
    for key, row in zip(table["keys"], table["rows"]):
        rows[key].append(row)
    return {key: found[0] for key, found in rows.items() if len(found) == 1}


def match_columns(old, new):
    """({old column: new column}, columns that could equally be another one)."""
    old_rows, new_rows = unique_rows(old), unique_rows(new)
    pairs = [(old_rows[k], new_rows[k]) for k in old_rows.keys() & new_rows.keys()]
    scores = []
    for i, kind in enumerate(old["kinds"]):
        for j, other in enumerate(new["kinds"]):
            if kind != other or not pairs:
                continue
            agreement = sum(a[i] == b[j] for a, b in pairs) / len(pairs)
            if agreement >= MIN_COLUMN_AGREEMENT:
                scores.append((agreement, i, j))

    found, used = {}, set()
    for _, i, j in sorted(scores, key=lambda s: (-s[0], s[1], s[2])):
        if i not in found and j not in used:
            found[i] = j
            used.add(j)

    # Columns that agree on every paired row are told apart only by chance. That is harmless
    # while the new data is equal in them too, and worth a warning when it is not.
    best = {i: max(s for s, a, _ in scores if a == i) for i in found}
    doubtful = [
        old["cols"][i]
        for i, j in found.items()
        if any(
            a == i and s == best[i] and k != j
            and any(row[j] != row[k] for row in new["rows"])
            for s, a, k in scores
        )
    ]
    return {old["cols"][i]: new["cols"][found[i]] for i in sorted(found)}, doubtful


def rebuild_mapping(old_path, new_path):
    old, new = load_tables(old_path), load_tables(new_path)
    matched = match_tables(old, new)
    mapping = {}
    for name in old:
        if name.startswith("v1_"):
            continue
        if name not in matched:
            print(f"UNMATCHED {name} ({len(old[name]['rows'])} rows)")
            continue
        target = matched[name]
        columns, doubtful = match_columns(old[name], new[target])
        missing = [c for c in old[name]["cols"] if c not in columns]
        if missing:
            print(f"MISSING COLUMNS {name}: {', '.join(missing)}")
        if doubtful:
            print(f"DOUBTFUL COLUMNS {name}: {', '.join(doubtful)}")
        mapping[name] = {"table": target, "column": columns}
    return mapping


def main():
    parser = argparse.ArgumentParser(description="Rebuild mapping.json")
    parser.add_argument("--dry-run", action="store_true", help="Don't write mapping.json")
    parser.add_argument("--old-db", default=config.OUTPUT_DB, help="The last clean DB")
    parser.add_argument("--new-db", default=config.PENDING_DB, help="The new obfuscated DB")
    args = parser.parse_args()

    mapping = rebuild_mapping(args.old_db, args.new_db)
    print(f"Matched {len(mapping)} tables")
    if not args.dry_run:
        with open(MAPPING_FILE, "w") as f:
            json.dump(mapping, f, indent=2, ensure_ascii=False)


if __name__ == "__main__":
    main()
