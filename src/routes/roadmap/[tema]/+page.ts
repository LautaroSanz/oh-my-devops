import { error } from '@sveltejs/kit'
import { getNodeById, getSortedNodes } from '$lib/content/roadmap'
import type { PageLoad } from './$types'

export function entries() {
  return getSortedNodes().map((node) => ({ tema: node.id }))
}

export const load: PageLoad = ({ params }) => {
  const node = getNodeById(params.tema)
  if (!node) error(404, 'Tema no encontrado')

  return {
    node,
    title: `${node.title} — oh-my-devops`,
    description: `Aprendé ${node.title} paso a paso: resumen curado y simulador interactivo.`,
  }
}
