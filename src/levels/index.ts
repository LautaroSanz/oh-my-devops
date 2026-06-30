import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics/basics-01.json'
import basics02 from './basics/basics-02.json'
import basics03 from './basics/basics-03.json'
import basics04 from './basics/basics-04.json'
import basics05 from './basics/basics-05.json'

const ALL_LEVELS: Level[] = [
  basics01 as unknown as Level,
  basics02 as unknown as Level,
  basics03 as unknown as Level,
  basics04 as unknown as Level,
  basics05 as unknown as Level,
]

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
