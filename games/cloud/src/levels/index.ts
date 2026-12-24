import { registerLevel } from '../lib/game/levelManager'
import { assertValidLevel } from '../lib/game/levelValidation'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges-01.json'
import challenges02 from './challenges-02.json'
import challenges03 from './challenges-03.json'
import challenges04 from './challenges-04.json'
import expert01 from './expert-01.json'
import expert02 from './expert-02.json'
import expert03 from './expert-03.json'
import expert04 from './expert-04.json'
import expert05 from './expert-05.json'
import expert06 from './expert-06.json'
import expert07 from './expert-07.json'
import expert08 from './expert-08.json'
import expert09 from './expert-09.json'

const RAW_LEVELS: unknown[] = [
  basics01,
  basics02,
  basics03,
  basics04,
  challenges01,
  challenges02,
  challenges03,
  challenges04,
  expert01,
  expert02,
  expert03,
  expert04,
  expert05,
  expert06,
  expert07,
  expert08,
  expert09,
]

const ALL_LEVELS: Level[] = RAW_LEVELS.map((raw) => assertValidLevel(raw))

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
