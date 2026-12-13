const REQUIRED_COLUMNS = ['question', 'option_a', 'option_b', 'correct_answer']
const OPTIONAL_COLUMNS = ['option_c', 'option_d', 'option_e', 'explanation', 'exam', 'year', 'topic', 'source']
const MAX_ROWS = 500
const MAX_CELL_LENGTH = 12000

function parseRows(csv) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  let closedQuote = false

  for (let i = 0; i < csv.length; i += 1) {
    const char = csv[i]
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (char === '"') {
        quoted = false
        closedQuote = true
      } else {
        field += char
      }
    } else if (closedQuote) {
      if (char === ',') {
        row.push(field)
        field = ''
        closedQuote = false
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && csv[i + 1] === '\n') i += 1
        row.push(field)
        if (row.some(value => value.trim())) rows.push(row)
        row = []
        field = ''
        closedQuote = false
      } else {
        return { rows: [], error: 'CSV has characters after a quoted field.' }
      }
    } else if (char === '"') {
      if (field.length !== 0) return { rows: [], error: 'CSV has a quote inside an unquoted field.' }
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && csv[i + 1] === '\n') i += 1
      row.push(field)
      if (row.some(value => value.trim())) rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }

  if (quoted) return { rows: [], error: 'CSV has an unclosed quoted field.' }
  row.push(field)
  if (row.some(value => value.trim())) rows.push(row)
  return { rows, error: '' }
}

function clean(value) {
  return String(value ?? '').replace(/\u0000/g, '').trim()
}

export function parseQuestionCsv(input) {
  if (typeof input !== 'string' || !input.trim()) {
    return { questions: [], errors: ['The CSV file is empty.'] }
  }

  const parsed = parseRows(input.replace(/^\uFEFF/, ''))
  if (parsed.error) return { questions: [], errors: [parsed.error] }
  if (parsed.rows.length < 2) return { questions: [], errors: ['Add a header row and at least one question.'] }

  const headers = parsed.rows[0].map(header => clean(header).toLowerCase())
  const duplicateHeaders = headers.filter((header, index) => header && headers.indexOf(header) !== index)
  if (duplicateHeaders.length) return { questions: [], errors: [`Duplicate column name: ${duplicateHeaders[0]}.`] }

  const missingColumns = REQUIRED_COLUMNS.filter(column => !headers.includes(column))
  if (missingColumns.length) {
    return { questions: [], errors: [`Missing required column${missingColumns.length > 1 ? 's' : ''}: ${missingColumns.join(', ')}.`] }
  }

  const rowCount = parsed.rows.length - 1
  if (rowCount > MAX_ROWS) return { questions: [], errors: [`This file has ${rowCount} questions. Import up to ${MAX_ROWS} questions per CSV.`] }

  const unknownColumn = headers.find(header => !header || (!REQUIRED_COLUMNS.includes(header) && !OPTIONAL_COLUMNS.includes(header)))
  if (unknownColumn !== undefined) {
    return { questions: [], errors: [`Header "${unknownColumn}" is not supported. Use the documented question, option, answer and metadata columns.`] }
  }

  const questions = []
  const errors = []
  for (let index = 1; index < parsed.rows.length; index += 1) {
    const line = index + 1
    const cells = parsed.rows[index]
    if (cells.length !== headers.length) {
      errors.push(`Row ${line}: expected ${headers.length} values but found ${cells.length}.`)
      continue
    }
    const record = Object.fromEntries(headers.map((header, cellIndex) => [header, clean(cells[cellIndex])]))
    const longColumn = headers.find(header => (record[header] || '').length > MAX_CELL_LENGTH)
    if (longColumn) {
      errors.push(`Row ${line}: ${longColumn} is too long (maximum ${MAX_CELL_LENGTH} characters).`)
      continue
    }
    const stem = record.question
    const answerOptions = ['a', 'b', 'c', 'd', 'e']
      .map(letter => ({ id: letter, text: record[`option_${letter}`] || '' }))
      .filter(option => option.text)
    if (!stem) {
      errors.push(`Row ${line}: question is required.`)
      continue
    }
    if (answerOptions.length < 2) {
      errors.push(`Row ${line}: provide at least option_a and option_b.`)
      continue
    }

    const suppliedAnswer = record.correct_answer
    const correctLetter = suppliedAnswer.toLowerCase().replace(/^(option\s*)?\(?([a-e])\)?[.)]?$/, '$2')
    const matchingOption = answerOptions.find(option => option.id === correctLetter)
      || answerOptions.find(option => option.text.toLowerCase() === suppliedAnswer.toLowerCase())
    if (!matchingOption) {
      errors.push(`Row ${line}: correct_answer must be a, b, c, d, e, or exactly match an option.`)
      continue
    }

    const year = record.year || null
    if (year && (!/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > 2200)) {
      errors.push(`Row ${line}: year must be a four-digit year.`)
      continue
    }

    questions.push({
      question_stem: stem,
      lead_in: 'Select the best answer.',
      options: answerOptions.map(option => ({ ...option, is_correct: option.id === matchingOption.id })),
      correct_option_id: matchingOption.id,
      explanation_brief: record.explanation || null,
      explanation_detailed: record.explanation || null,
      exam: record.exam || null,
      year: year ? Number(year) : null,
      topic: record.topic || null,
      source: record.source || null,
    })
  }

  if (errors.length) return { questions: [], errors }
  if (!questions.length) return { questions: [], errors: ['No valid questions were found.'] }
  return { questions, errors: [] }
}

export const QUESTION_CSV_COLUMNS = ['question', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'correct_answer', 'explanation', 'exam', 'year', 'topic', 'source']

export const QUESTION_CSV_TEMPLATE = `${QUESTION_CSV_COLUMNS.join(',')}\n"Sample question?","Option A","Option B","Option C","Option D","Option E","a","Explanation (optional)","NEET PG","2024","Cardiology","Your source"`
