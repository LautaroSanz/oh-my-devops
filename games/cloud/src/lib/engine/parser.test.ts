import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-cloud commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('helm install web nginx')).toBeNull()
  })

  it('rejects unknown resource nouns', () => {
    expect(parseCommand('cloud network create web')).toBeNull()
    expect(parseCommand('cloud database create web')).toBeNull()
  })

  it('rejects unknown actions for a known noun', () => {
    expect(parseCommand('cloud instance describe web')).toBeNull()
    expect(parseCommand('cloud instance delete web')).toBeNull()
  })

  it('rejects input with too few tokens', () => {
    expect(parseCommand('cloud')).toBeNull()
    expect(parseCommand('cloud instance')).toBeNull()
  })

  it('parses "cloud instance create" with a name and a zone', () => {
    expect(parseCommand('cloud instance create web us-east1')).toEqual({ verb: 'instance-create', name: 'web', zone: 'us-east1' })
  })

  it('parses "cloud instance create" with a missing zone, leaving it undefined', () => {
    expect(parseCommand('cloud instance create web')).toEqual({ verb: 'instance-create', name: 'web', zone: undefined })
  })

  it('parses "cloud instance stop" with a name', () => {
    expect(parseCommand('cloud instance stop web')).toEqual({ verb: 'instance-stop', name: 'web' })
  })

  it('parses "cloud instance list" with no arguments', () => {
    expect(parseCommand('cloud instance list')).toEqual({ verb: 'instance-list' })
  })

  it('parses "cloud storage create" with a name and a region', () => {
    expect(parseCommand('cloud storage create data us-east1')).toEqual({ verb: 'storage-create', name: 'data', region: 'us-east1' })
  })

  it('parses "cloud iam grant" with a principal and a role', () => {
    expect(parseCommand('cloud iam grant maria viewer')).toEqual({ verb: 'iam-grant', principal: 'maria', role: 'viewer' })
  })

  it('parses "cloud autoscale set" with a min and a max', () => {
    expect(parseCommand('cloud autoscale set 2 5')).toEqual({ verb: 'autoscale-set', min: 2, max: 5 })
  })

  it('parses "cloud autoscale set" with a non-numeric max as undefined', () => {
    expect(parseCommand('cloud autoscale set 2 abc')).toEqual({ verb: 'autoscale-set', min: 2, max: undefined })
  })

  it('handles quoted instance names', () => {
    expect(parseCommand('cloud instance stop "web prod"')).toEqual({ verb: 'instance-stop', name: 'web prod' })
  })

  it('parses "cloud storage set-class" with a name and a class', () => {
    expect(parseCommand('cloud storage set-class data archive')).toEqual({
      verb: 'storage-set-class', name: 'data', storageClass: 'archive',
    })
  })

  it('parses "cloud storage lifecycle" with a name, tick count and target class', () => {
    expect(parseCommand('cloud storage lifecycle data 3 archive')).toEqual({
      verb: 'storage-lifecycle', name: 'data', ticks: 3, storageClass: 'archive',
    })
  })

  it('parses "cloud storage lifecycle" with a non-numeric tick count as undefined', () => {
    expect(parseCommand('cloud storage lifecycle data soon archive')).toEqual({
      verb: 'storage-lifecycle', name: 'data', ticks: undefined, storageClass: 'archive',
    })
  })

  it('parses "cloud clock tick" with no arguments', () => {
    expect(parseCommand('cloud clock tick')).toEqual({ verb: 'clock-tick' })
  })

  it('parses "cloud instance resize" with a name and a size', () => {
    expect(parseCommand('cloud instance resize web medium')).toEqual({
      verb: 'instance-resize', name: 'web', size: 'medium',
    })
  })

  it('parses "cloud cost estimate" with no arguments', () => {
    expect(parseCommand('cloud cost estimate')).toEqual({ verb: 'cost-estimate' })
  })

  it('parses "cloud load set" with a value', () => {
    expect(parseCommand('cloud load set 75')).toEqual({ verb: 'load-set', load: 75 })
  })

  it('parses "cloud load set" with a non-numeric value as undefined', () => {
    expect(parseCommand('cloud load set high')).toEqual({ verb: 'load-set', load: undefined })
  })

  it('parses "cloud iam deny" with a principal and a role', () => {
    expect(parseCommand('cloud iam deny maria admin')).toEqual({ verb: 'iam-deny', principal: 'maria', role: 'admin' })
  })

  it('parses "cloud iam check" with a principal and an action', () => {
    expect(parseCommand('cloud iam check maria write')).toEqual({ verb: 'iam-check', principal: 'maria', action: 'write' })
  })

  it('parses "cloud instance tag" with a name, key and value', () => {
    expect(parseCommand('cloud instance tag web team payments')).toEqual({
      verb: 'instance-tag', name: 'web', key: 'team', value: 'payments',
    })
  })

  it('parses "cloud storage tag" with a name, key and value', () => {
    expect(parseCommand('cloud storage tag data team payments')).toEqual({
      verb: 'storage-tag', name: 'data', key: 'team', value: 'payments',
    })
  })
})
