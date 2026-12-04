#!/usr/bin/env python3
"""Check relative inline Markdown links in tracked documentation."""

import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit


LINK = re.compile(r"!?\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+['\"][^)]*['\"])?\)")
FENCE = re.compile(r"^\s{0,3}(`{3,}|~{3,})")


def broken_links(root: Path, file: Path) -> list[str]:
    errors = []
    fence = None
    for number, line in enumerate(file.read_text(encoding="utf-8").splitlines(), 1):
        match = FENCE.match(line)
        if match:
            marker = match.group(1)
            if fence is None:
                fence = marker
            elif marker[0] == fence[0] and len(marker) >= len(fence):
                fence = None
            continue
        if fence is not None:
            continue
        for match in LINK.finditer(line):
            target = match.group(1).strip("<>")
            url = urlsplit(target)
            if url.scheme or url.netloc or not url.path:
                continue
            path = unquote(url.path)
            resolved = (root / path.lstrip("/") if path.startswith("/") else file.parent / path).resolve()
            if not resolved.is_relative_to(root) or not resolved.exists():
                errors.append(f"{file.relative_to(root)}:{number}: broken local link: {target}")
    return errors


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    result = subprocess.run(
        ["git", "-C", str(root), "ls-files", "-z", "--", "*.md"],
        check=True,
        capture_output=True,
    )
    files = [root / path.decode("utf-8") for path in result.stdout.split(b"\0") if path]
    errors = [error for file in files for error in broken_links(root, file)]
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Checked relative inline links in {len(files)} tracked Markdown files.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
