// FMGE question pool: the PYQ banks tagged exam "FMGE". Only this server
// module imports the banks, so answer keys stay server-side.
import pathology from '../data/extracted/qbank/pathology-pyq.json'
import microbiology from '../data/extracted/qbank/microbiology-pyq.json'
import ent from '../data/extracted/qbank/ent-pyq.json'
import { buildFmgePool } from './pool'

export const FMGE_POOL = buildFmgePool([pathology, microbiology, ent].flat())
export const FMGE_SUBJECTS = [...new Set(FMGE_POOL.map((item) => item.subject))]
