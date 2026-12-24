import { describe, it, expect } from 'vitest'
import { get } from 'svelte/store'
import { clusterState, resetCluster } from './cluster'
import type { ClusterState } from '../engine/resources'
import basics01 from '../../levels/basics/basics-01.json'

describe('resetCluster', () => {
  it('fills resource kinds missing from older level JSON so views never see undefined', () => {
    resetCluster(basics01.initialState as unknown as ClusterState)

    const ns = get(clusterState).namespaces['default']
    expect(ns.statefulsets).toEqual({})
    expect(ns.networkpolicies).toEqual({})
    expect(ns.jobs).toEqual({})
  })

  it('keeps the resources the level does define', () => {
    const initial = {
      namespaces: { default: { pods: { web: { name: 'web' } } } },
      currentNamespace: 'default',
      time: 0,
    } as unknown as ClusterState

    resetCluster(initial)

    expect(get(clusterState).namespaces['default'].pods).toEqual({ web: { name: 'web' } })
  })
})
