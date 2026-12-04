import tempfile
import unittest
from pathlib import Path

from check_docs import broken_links


class CheckDocsTests(unittest.TestCase):
    def test_existing_missing_and_encoded_relative_links(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "other file.md").write_text("# Title\n", encoding="utf-8")
            file = root / "README.md"
            file.write_text(
                "[good](other%20file.md#title)\n"
                "[bad](missing.md)\n"
                "[external](https://example.com)\n"
                "[section](#section)\n",
                encoding="utf-8",
            )
            self.assertEqual(
                broken_links(root, file),
                ["README.md:2: broken local link: missing.md"],
            )

    def test_ignores_fenced_examples_and_rejects_outside_root(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            file = root / "README.md"
            file.write_text(
                "```md\n[example](missing.md)\n```\n[outside](../other.md)\n",
                encoding="utf-8",
            )
            self.assertEqual(
                broken_links(root, file),
                ["README.md:4: broken local link: ../other.md"],
            )


if __name__ == "__main__":
    unittest.main()
