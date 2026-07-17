import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics/basics-01.json'
import basics02 from './basics/basics-02.json'
import basics03 from './basics/basics-03.json'
import basics04 from './basics/basics-04.json'
import basics05 from './basics/basics-05.json'

import workloads01 from './workloads/workloads-01.json'
import workloads02 from './workloads/workloads-02.json'
import workloads03 from './workloads/workloads-03.json'
import workloads04 from './workloads/workloads-04.json'
import workloads05 from './workloads/workloads-05.json'
import workloads06 from './workloads/workloads-06.json'
import workloads07 from './workloads/workloads-07.json'

import config01 from './config/config-01.json'
import config02 from './config/config-02.json'
import config03 from './config/config-03.json'
import config04 from './config/config-04.json'
import config05 from './config/config-05.json'
import config06 from './config/config-06.json'

import debugging01 from './debugging/debugging-01.json'
import debugging02 from './debugging/debugging-02.json'
import debugging03 from './debugging/debugging-03.json'
import debugging04 from './debugging/debugging-04.json'
import debugging05 from './debugging/debugging-05.json'
import debugging06 from './debugging/debugging-06.json'

import challenges01 from './challenges/challenges-01.json'
import challenges02 from './challenges/challenges-02.json'
import challenges03 from './challenges/challenges-03.json'
import challenges04 from './challenges/challenges-04.json'
import challenges05 from './challenges/challenges-05.json'
import challenges06 from './challenges/challenges-06.json'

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

const ALL_LEVELS: Level[] = [
  basics01 as unknown as Level,
  basics02 as unknown as Level,
  basics03 as unknown as Level,
  basics04 as unknown as Level,
  basics05 as unknown as Level,
  workloads01 as unknown as Level,
  workloads02 as unknown as Level,
  workloads03 as unknown as Level,
  workloads04 as unknown as Level,
  workloads05 as unknown as Level,
  workloads06 as unknown as Level,
  workloads07 as unknown as Level,
  config01 as unknown as Level,
  config02 as unknown as Level,
  config03 as unknown as Level,
  config04 as unknown as Level,
  config05 as unknown as Level,
  config06 as unknown as Level,
  debugging01 as unknown as Level,
  debugging02 as unknown as Level,
  debugging03 as unknown as Level,
  debugging04 as unknown as Level,
  debugging05 as unknown as Level,
  debugging06 as unknown as Level,
  challenges01 as unknown as Level,
  challenges02 as unknown as Level,
  challenges03 as unknown as Level,
  challenges04 as unknown as Level,
  challenges05 as unknown as Level,
  challenges06 as unknown as Level,
  advanced01 as unknown as Level,
  advanced02 as unknown as Level,
  advanced03 as unknown as Level,
  advanced04 as unknown as Level,
  advanced05 as unknown as Level,
  advanced06 as unknown as Level,
  advanced07 as unknown as Level,
  advanced08 as unknown as Level,
  advanced09 as unknown as Level,
  advanced10 as unknown as Level,
]

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
