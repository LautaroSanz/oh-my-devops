import { registerLevel } from '../lib/game/levelManager'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const LEVEL_SOURCES: Array<[unknown, string]> = [
  [basics01, 'basics-01.json'],
  [basics02, 'basics-02.json'],
  [basics03, 'basics-03.json'],
  [basics04, 'basics-04.json'],
]

export function registerAllLevels(): void {
  for (const [level, sourceLabel] of LEVEL_SOURCES) {
    registerLevel(level, sourceLabel)
  }
}
