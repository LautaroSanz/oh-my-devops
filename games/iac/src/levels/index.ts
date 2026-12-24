import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'
import { assertValidLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges-01.json'
import challenges02 from './challenges-02.json'
import challenges03 from './challenges-03.json'
import challenges04 from './challenges-04.json'
import advanced01 from './advanced-01.json'
import advanced02 from './advanced-02.json'
import advanced03 from './advanced-03.json'
import advanced04 from './advanced-04.json'
import advanced05 from './advanced-05.json'
import advanced06 from './advanced-06.json'
import advanced07 from './advanced-07.json'
import advanced08 from './advanced-08.json'
import advanced09 from './advanced-09.json'

const RAW_LEVELS: unknown[] = [
  basics01,
  basics02,
  basics03,
  basics04,
  challenges01,
  challenges02,
  challenges03,
  challenges04,
  advanced01,
  advanced02,
  advanced03,
  advanced04,
  advanced05,
  advanced06,
  advanced07,
  advanced08,
  advanced09,
]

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
