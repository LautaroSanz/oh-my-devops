import { registerLevel } from '../lib/game/levelManager'
import { assertValidLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges/challenges-01.json'
import challenges02 from './challenges/challenges-02.json'
import challenges03 from './challenges/challenges-03.json'
import challenges04 from './challenges/challenges-04.json'

const RAW_LEVELS: unknown[] = [
  basics01,
  basics02,
  basics03,
  basics04,
  challenges01,
  challenges02,
  challenges03,
  challenges04,
]

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    assertValidLevel(raw)
    registerLevel(raw)
  }
}
