import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { panel } from './panel.mjs'

const dist = process.env.ACID_PAL_DIST || 'dist'
mkdirSync(dist, { recursive: true })
await panel('studio.ts', 'ACID PAL Studio', join(dist, 'Studio.html'), {}, ['panel.css', 'studio.css'], true)
