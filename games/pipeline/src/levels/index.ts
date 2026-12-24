import { registerLevel } from '../lib/game/levelManager'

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

const LEVEL_SOURCES: Array<[unknown, string]> = [
  [basics01, 'basics-01.json'],
  [basics02, 'basics-02.json'],
  [basics03, 'basics-03.json'],
  [basics04, 'basics-04.json'],
  [challenges01, 'challenges-01.json'],
  [challenges02, 'challenges-02.json'],
  [challenges03, 'challenges-03.json'],
  [challenges04, 'challenges-04.json'],
  [advanced01, 'advanced-01.json'],
  [advanced02, 'advanced-02.json'],
  [advanced03, 'advanced-03.json'],
  [advanced04, 'advanced-04.json'],
  [advanced05, 'advanced-05.json'],
  [advanced06, 'advanced-06.json'],
  [advanced07, 'advanced-07.json'],
  [advanced08, 'advanced-08.json'],
  [advanced09, 'advanced-09.json'],
]

export function registerAllLevels(): void {
  for (const [level, sourceLabel] of LEVEL_SOURCES) {
    registerLevel(level, sourceLabel)
  }
}
