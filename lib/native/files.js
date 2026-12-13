'use client'
import { isNativePlatform } from './platform'

const STUDY_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
]

async function fileFromPicked(picked) {
  const type = picked.mimeType || 'application/octet-stream'
  let blob = picked.blob
  if (!blob && picked.webPath) {
    try { blob = await (await fetch(picked.webPath)).blob() } catch {}
  }
  if (!blob && picked.data) {
    try { blob = await (await fetch(`data:${type};base64,${picked.data}`)).blob() } catch {}
  }
  if (!blob) return null
  return new File([blob], picked.name || 'study-material', { type })
}

export async function pickStudyFiles() {
  if (!isNativePlatform()) return null
  const { FilePicker } = await import('@capawesome/capacitor-file-picker')
  const result = await FilePicker.pickFiles({
    types: STUDY_MIME_TYPES,
    multiple: true,
    limit: 10,
    readData: true,
  })
  const files = []
  for (const picked of result.files || []) {
    const file = await fileFromPicked(picked)
    if (file) files.push(file)
  }
  return files
}
