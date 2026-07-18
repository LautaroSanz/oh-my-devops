import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { DockerState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['docker run --name web -d nginx'],
  'basics-02': ['docker run --name web -d nginx'],
  'basics-03': ['docker stop web', 'docker rm web'],
  'basics-04': ['docker logs web'],
  'challenges-01': ['docker build -t miapp:1.0 .', 'docker run --name app -d miapp:1.0'],
  'challenges-02': ['docker compose up'],
  'challenges-03': ['docker stop web', 'docker rm web'],
  'challenges-04': [
    'docker build -t db-custom:1.0 .',
    'docker volume create db-data',
    'docker run --name db -d db-custom:1.0',
  ],
  'advanced-01': ['docker network create red-app'],
  'advanced-02': ['docker network connect red-datos web', 'docker network connect red-datos db'],
  'advanced-03': ['docker run --name db -e POSTGRES_PASSWORD=secreta -d postgres:16'],
  'advanced-04': ['docker run --name db -v db-data:/var/lib/postgresql/data -d postgres:16'],
  'advanced-05': ['docker run --name web -p 8080:80 -d nginx'],
  'advanced-06': ['docker exec app ls'],
  'advanced-07': ['docker stop legacy', 'docker rm legacy', 'docker rmi old-app:1.0'],
  'advanced-08': ['docker pull redis:7', 'docker run --name cache -d redis:7'],
  'advanced-09': ['docker inspect app'],
  'advanced-10': [
    'docker network create red-app',
    'docker run --name gateway -e ENV=production -d nginx',
    'docker network connect red-app gateway',
    'docker network connect red-app cache',
    'docker compose up',
    'docker compose down',
  ],
}

describe('level content', () => {
  it('registers exactly 18 levels', () => {
    expect(getAllLevels().length).toBe(18)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  it('has 4 basics, 4 challenges, and 10 advanced', () => {
    const levels = getAllLevels()
    expect(levels.filter((l) => l.category === 'basics')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'challenges')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'advanced')).toHaveLength(10)
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: DockerState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd, level.composeServices ?? [])
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})
