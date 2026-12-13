"""Build PYQ question banks from the notes, under the agreed accuracy bar.

Only questions whose key is written in the source are emitted. Every question
either passes every gate or is recorded in the bank's -excluded.json with a
reason, so `found = emitted + excluded` holds for every bank. Phase 1 reads
native pages only (provenance flag 'n') and skips the held sources entirely.

Usage:
    python3 scripts/build-pyq-banks.py            # build, write data + manifest
    python3 scripts/build-pyq-banks.py --dry-run  # report only, write nothing
"""
import argparse
import hashlib
import json
import re
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NOTES = ROOT / 'lib/data/extracted/notes'
QBANK = ROOT / 'lib/data/extracted/qbank'
PROVENANCE = NOTES / 'provenance.json'
ROUTE = ROOT / 'app/api/curated-text/route.js'

PAGE_RE = re.compile(r'^## Page (\d+)\s*$', re.M)
QSTART = re.compile(r'^\s*Q\s?(\d{1,3})\s*[.)]\s*')
KEY = re.compile(r'Correct Answer\s*:\s*([A-D])\s*[.)]?\s*(.*)', re.I)
PYQ = re.compile(r'previous year questions?', re.I)
SKIP_HEAD = re.compile(r'^(?:Q\s?\d|Correct Answer|Explanation|Ans\b|Reference|INDEX|Table|Fig|Note\b|\[No readable|\[Additional)', re.I)
BULLET = re.compile(r'^[^A-Za-z0-9]+')
OPTION_MARK = re.compile(r'(?:^|(?<=\s))([A-D])[.)]\s+')
NEEDS_IMAGE = re.compile(
    r'(in the (?:given|above|following) (?:diagram|figure|image|picture)'
    r'|(?:diagram|figure|image|picture|photograph) (?:shown|given) (?:below|above)'
    r'|(?:diagram|figure|image|picture|photograph) (?:below|above)'
    r'|(?:wrongly|correctly) labell?ed'
    r'|identify the (?:marked )?structure'
    r'|marked [A-D] (?:in|on) the'
    r'|shown in the (?:image|figure|picture)'
    r'|in the (?:image|picture)'
    r'|given (?:image|figure|diagram))', re.I)

HELD = {
    'Anaesthesia (Full Notes)',
    'Forensic Medicine (Full Notes)',
    'Gynaecology & Obstetrics (Full Notes)',
    'Microbiology (Full Notes)',
    'Ophthalmology (Full Notes)',
    'Pathology (Full Notes)',
}
REASONS = (
    'no answer key in the source',
    'answer key does not match its option',
    'option boundaries ambiguous',
    'options are placeholders',
    'fewer than four options',
    'stem too short',
    'stem truncated across a page break',
    'question depends on an omitted figure',
    'text came from OCR',
    'duplicate of question',
)


def normalize(text):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', text.lower())).strip()


def heading_of(lines):
    if not lines:
        return ''
    line = BULLET.sub('', lines[0]).strip()
    if not line or len(line) > 90 or SKIP_HEAD.match(line) or line[-1] in '.?:;,)' or len(line.split()) > 12:
        return ''
    dense = line.replace(' ', '')
    if not dense or sum(c.isalpha() for c in line) < 0.55 * len(dense):
        return ''
    return line


def route_ranges():
    text = ROUTE.read_text()
    rows = re.findall(r"'([^']+)': \{ file: '([^']+\.txt)', pages: (\d+)", text)
    return [(subject, name, int(pages)) for subject, name, pages in rows]


def load_pages(name):
    text = (NOTES / name).read_text(errors='replace')
    marks = list(PAGE_RE.finditer(text))
    pages = []
    for index, mark in enumerate(marks):
        body = text[mark.end(): marks[index + 1].start() if index + 1 < len(marks) else len(text)]
        pages.append((int(mark.group(1)), body))
    return pages


def pyq_sections(pages):
    """Yield (title, [(page, lines)]) for sections whose heading names PYQs.

    A section runs from the page carrying the PYQ heading until the next page
    whose first line is a different heading; pages that begin with a question,
    an option, an answer or an explanation continue the section.
    """
    current = None
    for number, body in pages:
        raw = [line.strip() for line in body.splitlines() if line.strip()]
        heading = heading_of(raw)
        if heading and PYQ.search(heading):
            if current:
                yield current
            current = {'title': heading, 'pages': [(number, raw)]}
            continue
        if heading and not PYQ.search(heading):
            if current:
                yield current
            current = None
            continue
        if current:
            current['pages'].append((number, raw))
    if current:
        yield current


def split_options(lines, key_index):
    """Return {letter: text} for four options, or None when boundaries are unclear."""
    start = None
    for index, line in enumerate(lines[:key_index]):
        if re.match(r'^A[.)]\s+\S', line):
            start = index
            break
    region_lines = lines[start if start is not None else 0:key_index]
    region = ' '.join(region_lines)
    parts = OPTION_MARK.split(region)
    if len(parts) < 9:
        return None
    options = {}
    order = []
    for index in range(1, len(parts), 2):
        letter, text = parts[index], parts[index + 1].strip()
        if letter in options:
            return None
        options[letter] = text
        order.append(letter)
    if order != ['A', 'B', 'C', 'D']:
        return None
    if any(not text for text in options.values()):
        return None
    return options


def build_block(lines, qn, page):
    """lines start at the question line. Returns (question|None, reason|str, info|dict).

    Completeness is decided from the block itself, not its length: a stem that
    closes with '?' or ':' asks its own question, so the 40-character floor only
    applies to stems that do not close like a question.
    """
    stem_lines = []
    key_index = None
    for index, line in enumerate(lines):
        if KEY.search(line):
            key_index = index
            break
    option_start = None
    for index, line in enumerate(lines[:key_index if key_index is not None else len(lines)]):
        if re.match(r'^A[.)]\s+\S', line):
            option_start = index
            break
    stem_end = option_start if option_start is not None else (key_index if key_index is not None else len(lines))
    stem_lines = lines[:stem_end]
    stem = QSTART.sub('', stem_lines[0]).strip() if stem_lines else ''
    if len(stem_lines) > 1:
        stem = ' '.join([stem] + [line.strip() for line in stem_lines[1:]])
    stem = re.split(r'Explanation\s*:', stem)[0].strip()

    info = {
        'stem': stem,
        'under_40': len(stem) < 40,
        'closes_like_question': bool(stem) and stem.rstrip()[-1] in '?:',
    }

    if key_index is None:
        return None, 'no answer key in the source', info
    if info['under_40'] and not info['closes_like_question']:
        return None, 'stem too short', info
    if stem.rstrip()[-1] in ',;-–—':
        return None, 'stem truncated across a page break', info

    options = split_options([line.strip() for line in lines], key_index)
    if options is None:
        return None, 'option boundaries ambiguous', info
    if any(OPTION_MARK.search(text) for text in options.values()):
        return None, 'option boundaries ambiguous', info
    texts = [text.strip() for text in options.values()]
    if all(len(text) <= 1 for text in texts) or len({normalize(text) for text in texts}) == 1:
        return None, 'options are placeholders', info

    match = KEY.search(lines[key_index])
    letter = match.group(1)
    key_text = match.group(2)
    key_text = re.split(r'Explanation\s*:', key_text)[0].strip()
    if letter not in options:
        return None, 'answer key does not match its option', info
    if not key_text:
        return None, 'answer key does not match its option', info
    similarity = SequenceMatcher(None, normalize(key_text), normalize(options[letter])).ratio()
    if similarity < 0.85:
        return None, 'answer key does not match its option', info

    explanation = None
    joined = '\n'.join(lines)
    expl = re.search(r'Explanation\s*:\s*(.+?)(?:\n\s*Reference\s*:|\Z)', joined, re.S)
    if expl:
        text = re.sub(r'\s+', ' ', expl.group(1)).strip()
        # Some pages restate the key before the explanation: strip that repeated
        # prefix, which is the only edit made to the source wording.
        text = re.sub(r'^(?:Answer|Correct Answer|Correct Option)\s*:?\s*[A-D][).]?\s*[^:]{0,80}?Explanation\s*:\s*', '', text, flags=re.I)
        if len(text) > 20:
            explanation = text

    if NEEDS_IMAGE.search(stem):
        return None, 'question depends on an omitted figure', info

    return {
        'question': stem,
        'options': [{'id': L.lower(), 'text': options[L]} for L in 'ABCD'],
        'correct': letter.lower(),
        'answer_text': options[letter],
        'explanation': explanation,
    }, None, info


def extract_source(subject, name, pages_count, flags):
    pages = load_pages(name)
    found = []
    sections = 0
    for section in pyq_sections(pages):
        sections += 1
        flat = []
        for number, lines in section['pages']:
            for line in lines:
                flat.append((number, line.strip()))
        starts = [i for i, (_, line) in enumerate(flat) if QSTART.match(line)]
        for index, start in enumerate(starts):
            end = starts[index + 1] if index + 1 < len(starts) else len(flat)
            block = flat[start:end]
            page_numbers = sorted({number for number, _ in block})
            lines = [line for _, line in block]
            qn = int(QSTART.match(lines[0]).group(1))
            found.append({
                'question_number': qn,
                'page': page_numbers[0],
                'pages': page_numbers,
                'lines': lines,
                'title': section['title'],
            })

    emitted = []
    excluded = []
    for block in found:
        question, reason = build_block(block['lines'], block['question_number'], block['page'])
        if reason is None and any(flags[p - 1] != 'n' for p in block['pages']):
            reason = 'text came from OCR'
        if reason is None:
            key = normalize(question['question'])[:100]
            first = next((item for item in emitted if item['_key'] == key), None)
            if first is not None:
                reason = 'duplicate of question'
                question = None
            else:
                question['_key'] = key
        if reason is None:
            base = re.sub(r'\s*\(Full Notes\)$', '', block['title'].split('-')[0]).strip()
            question['_pages'] = block['pages']
            question.update({
                'source_pages': block['pages'],
                'id': f"{slug_of(subject)}-pyq-{block['page']}-{block['question_number']}",
                'subject': bank_name(subject),
                'topic': base or None,
                'exam': None,
                'source': subject,
                'source_page': block['page'],
                'difficulty': None,
            })
            emitted.append(question)
        else:
            excluded.append({
                'question_number': block['question_number'],
                'source_page': block['page'],
                'reason': reason,
            })

    for item in emitted:
        item.pop('_key', None)
    return {
        'subject': bank_name(subject),
        'source_file': name,
        'source_subject': subject,
        'pages': pages_count,
        'sections': sections,
        'blocks_found': len(found),
        'emitted': len(emitted),
        'excluded': len(excluded),
        'reasons': dict(Counter(row['reason'] for row in excluded)),
        'questions': emitted,
        'excluded_rows': excluded,
    }


def slug_of(subject):
    base = re.sub(r'\s*\(Full Notes\)$', '', subject)
    return re.sub(r'[^a-z0-9]+', '-', base.lower()).strip('-')


def bank_name(subject):
    base = re.sub(r'\s*\(Full Notes\)$', '', subject)
    return base + ' PYQ (Notes)'


def audit(bank, flags):
    """Verify 30 questions per bank against the source page text, deterministically."""
    questions = bank['questions']
    if not questions:
        return {'sampled': 0, 'failures': []}
    ordered = sorted(questions, key=lambda q: hashlib.sha1(q['id'].encode()).hexdigest())
    sample = ordered[:min(30, len(ordered))]
    pages = load_pages(bank['source_file'])
    text_by_page = {number: body for number, body in pages}
    failures = []
    for question in sample:
        pages_used = question.get('_pages') or [question['source_page']]
        source = normalize(' '.join(text_by_page.get(page, '') for page in pages_used))
        checks = {
            'stem': normalize(question['question']) in source,
            'answer': normalize(question['answer_text']) in source,
            'key': normalize(f"correct answer {question['correct']}") in source,
        }
        checks.update({f'option-{o["id"]}': normalize(o['text']) in source for o in question['options']})
        if question['explanation']:
            checks['explanation'] = normalize(question['explanation'])[:120] in source
        bad = [name for name, ok in checks.items() if not ok]
        if bad:
            failures.append({'id': question['id'], 'failed': bad})
    return {'sampled': len(sample), 'failures': failures}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()

    provenance = json.loads(PROVENANCE.read_text())
    manifest = []
    totals = Counter()
    for subject, name, pages_count in route_ranges():
        if subject in HELD:
            continue
        flags = provenance.get(subject)
        if not flags or len(flags) != pages_count:
            raise SystemExit(f'{subject}: provenance missing or wrong length')
        bank = extract_source(subject, name, pages_count, flags)
        if bank['blocks_found'] == 0:
            continue
        result = audit(bank, flags)
        bank['audit'] = result
        if result['failures']:
            raise SystemExit(f"{bank['subject']}: audit failed: {result['failures'][:3]}")

        totals['banks'] += 1
        totals['blocks'] += bank['blocks_found']
        totals['emitted'] += bank['emitted']
        totals['excluded'] += bank['excluded']
        totals['audited'] += result['sampled']
        for reason, count in bank['reasons'].items():
            totals[reason] += count
        if bank['blocks_found'] != bank['emitted'] + bank['excluded']:
            raise SystemExit(f"{bank['subject']}: reconciliation broken")

        manifest.append({k: v for k, v in bank.items() if k not in ('questions', 'excluded_rows')})
        print(f"{bank['source_file']:40s} sections={bank['sections']:3d} found={bank['blocks_found']:4d} "
              f"emitted={bank['emitted']:4d} excluded={bank['excluded']:4d} audit={result['sampled']}")

        if not args.dry_run:
            slug = slug_of(subject)
            clean = [{k: v for k, v in q.items() if not k.startswith('_')} for q in bank['questions']]
            (QBANK / f'{slug}-pyq-notes.json').write_text(
                json.dumps(clean, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
            (QBANK / f'{slug}-pyq-notes-excluded.json').write_text(
                json.dumps(bank['excluded_rows'], indent=2, ensure_ascii=False) + '\n', encoding='utf-8')

    if not args.dry_run:
        (QBANK / 'pyq-notes-manifest.json').write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print()
    print('banks', totals['banks'], '| found', totals['blocks'], '| emitted', totals['emitted'],
          '| excluded', totals['excluded'], '| audited', totals['audited'],
          '| reconciliation', 'ok' if totals['blocks'] == totals['emitted'] + totals['excluded'] else 'BROKEN')
    for reason in REASONS:
        if totals[reason]:
            print(f'  {totals[reason]:4d}  {reason}')
    if args.dry_run:
        print('dry run: nothing written')


if __name__ == '__main__':
    main()
