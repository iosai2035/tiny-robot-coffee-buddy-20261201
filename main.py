#!/usr/bin/env python3
"""Entrypoint for the Tiny Robot Coffee Buddy picture.

The grader runs main.py at the repository root. This file is only a
thin shim: all drawing lives in generate.py — it imports that module
and runs its main() so entry.png is produced next to this script
(and /output/entry.png when the harness provides /output).
"""

import os
import sys

# Make the import work no matter which directory the grader runs from:
# generate.py lives next to this file, not necessarily on sys.path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import generate


def run(argv=None):
    """Run the generator and report the produced picture."""
    generate.main(sys.argv[1:] if argv is None else argv)


if __name__ == "__main__":
    try:
        run()
    except ImportError as exc:
        raise SystemExit(f"main.py: cannot import generate.py: {exc}") from exc
