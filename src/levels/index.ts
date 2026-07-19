import { registerLevel } from '../lib/game/levelManager'
import { validateLevel } from '../lib/game/levelValidation'
import type { Level } from '../lib/game/objectives'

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

interface LevelSource {
  data: unknown
  source: string
}

const ALL_LEVEL_SOURCES: LevelSource[] = [
  { data: basics01, source: 'basics-01.json' },
  { data: basics02, source: 'basics-02.json' },
  { data: basics03, source: 'basics-03.json' },
  { data: basics04, source: 'basics-04.json' },
  { data: challenges01, source: 'challenges-01.json' },
  { data: challenges02, source: 'challenges-02.json' },
  { data: challenges03, source: 'challenges-03.json' },
  { data: challenges04, source: 'challenges-04.json' },
  { data: advanced01, source: 'advanced-01.json' },
  { data: advanced02, source: 'advanced-02.json' },
  { data: advanced03, source: 'advanced-03.json' },
  { data: advanced04, source: 'advanced-04.json' },
  { data: advanced05, source: 'advanced-05.json' },
  { data: advanced06, source: 'advanced-06.json' },
  { data: advanced07, source: 'advanced-07.json' },
  { data: advanced08, source: 'advanced-08.json' },
  { data: advanced09, source: 'advanced-09.json' },
]

export function registerAllLevels(): void {
  for (const { data, source } of ALL_LEVEL_SOURCES) {
    const level: Level = validateLevel(data, source)
    registerLevel(level)
  }
}
