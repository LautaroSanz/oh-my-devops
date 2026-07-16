import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'
import { assertValidLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const RAW_LEVELS: unknown[] = [basics01, basics02, basics03, basics04]

function labelFor(raw: unknown): string {
  if (typeof raw === 'object' && raw !== null && 'id' in raw && typeof (raw as { id: unknown }).id === 'string') {
    return (raw as { id: string }).id
  }
  return 'unknown'
}

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    const level: Level = assertValidLevel(raw, labelFor(raw))
    registerLevel(level)
  }
}
