"""Build per-page provenance for the curated notes.

Provenance is measured, not assumed. For every page of every source it compares
the notes text with the text layer of the source PDF:

  x  the page still carries the "No readable text detected" marker
  n  the PDF page has a text layer and the notes text comes from it
  o  the notes page has text the PDF layer does not contain, i.e. OCR

The output is one string per subject, one character per page, in page order.
Run it with the source PDFs present; the app only reads the result.

    python3 scripts/build-note-provenance.py
"""
import json
import re
import sys
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parent.parent
ROUTE = ROOT / 'app/api/curated-text/route.js'
NOTES_DIR = ROOT / 'lib/data/extracted/notes'
OUT = NOTES_DIR / 'provenance.json'
PDF_DIR = Path('/Users/jabirul/Downloads/Telegram Lite')

MARKER_PREFIX = '[No readable text detected'
MARKER_RE = re.compile(r'^## Page (\d+)\s*$', re.M)
ENTRY_RE = re.compile(r"'([^']+)': \{ file: '([^']+)', pages: (\d+), kind: '(full|rapid)' \}")
WORD_RE = re.compile(r'[a-z0-9]{3,}')

# A page counts as native when most of its words appear in the PDF text layer.
# Below this, the text came from somewhere else, which for this library is OCR.
NATIVE_OVERLAP = 0.8


def page_bodies(path):
    text = path.read_text(errors='replace')
    marks = list(MARKER_RE.finditer(text))
    return {
        int(mark.group(1)): text[mark.end(): (marks[i + 1].start() if i + 1 < len(marks) else len(text))].strip()
        for i, mark in enumerate(marks)
    }


def words(text):
    return WORD_RE.findall(text.lower())


def find_pdf(page_count):
    matches = [pdf for pdf in PDF_DIR.glob('*.pdf') if fitz.open(pdf).page_count == page_count]
    if len(matches) != 1:
        raise SystemExit(f'expected exactly one {page_count}-page PDF, found {len(matches)}')
    return matches[0]


def main():
    entries = ENTRY_RE.findall(ROUTE.read_text())
    if len(entries) != 38:
        raise SystemExit(f'expected 38 catalog entries, found {len(entries)}')
    if not PDF_DIR.is_dir():
        raise SystemExit(f'source PDFs not found at {PDF_DIR}')

    result, totals = {}, {'n': 0, 'o': 0, 'x': 0}
    for subject, file_name, pages, _kind in entries:
        bodies = page_bodies(NOTES_DIR / file_name)
        if len(bodies) != int(pages):
            raise SystemExit(f'{subject}: {len(bodies)} pages in file, catalog says {pages}')
        with fitz.open(find_pdf(int(pages))) as doc:
            flags = []
            for number in range(1, int(pages) + 1):
                body = bodies[number]
                if body.startswith(MARKER_PREFIX):
                    flags.append('x')
                elif not (layer := doc[number - 1].get_text().strip()):
                    flags.append('o')
                else:
                    layer_words = set(words(layer))
                    page_words = words(body)
                    overlap = (
                        sum(1 for word in page_words if word in layer_words) / len(page_words)
                        if page_words else 0.0
                    )
                    flags.append('n' if overlap >= NATIVE_OVERLAP else 'o')
        assert len(flags) == int(pages)
        result[subject] = ''.join(flags)
        for flag in flags:
            totals[flag] += 1
        print(f'{subject:42s} n={flags.count("n"):5d} o={flags.count("o"):4d} x={flags.count("x"):3d}', flush=True)

    OUT.write_text(json.dumps(result, indent=0) + '\n')
    print(f'\nwrote {OUT} for {len(result)} sources, {sum(totals.values())} pages')
    print(f'native={totals["n"]} ocr={totals["o"]} unreadable={totals["x"]}')
    if totals['x'] != 401:
        print('warning: unreadable count does not match the catalog figure of 401', file=sys.stderr)


if __name__ == '__main__':
    main()
