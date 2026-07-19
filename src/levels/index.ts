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
import advanced01 from './advanced/advanced-01.json'
import advanced02 from './advanced/advanced-02.json'
import advanced03 from './advanced/advanced-03.json'
import advanced04 from './advanced/advanced-04.json'
import advanced05 from './advanced/advanced-05.json'
import advanced06 from './advanced/advanced-06.json'
import advanced07 from './advanced/advanced-07.json'
import advanced08 from './advanced/advanced-08.json'
import advanced09 from './advanced/advanced-09.json'
import advanced10 from './advanced/advanced-10.json'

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
  advanced10,
]

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    assertValidLevel(raw)
    registerLevel(raw)
  }
}
