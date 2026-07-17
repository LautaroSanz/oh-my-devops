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
]

export function registerAllLevels(): void {
  for (const { data, source } of ALL_LEVEL_SOURCES) {
    const level: Level = validateLevel(data, source)
    registerLevel(level)
  }
}
