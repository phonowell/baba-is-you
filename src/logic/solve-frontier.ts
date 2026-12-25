import { SPECIAL_NOUN_WORDS } from './types.js'

import type { GameState } from './types.js'

// `bfs` proves the shortest solution. `greedy`/`astar`/`wastar` rank by
// the wall-aware you→win distance and dive faster on open boards, but
// tele/swap jumps can beat any distance estimate — the heuristic is
// inadmissible, so their solutions are valid wins, not proven optima.
// `beam` caps each depth layer to `beamWidth` best-ranked nodes: fastest
// and deepest, but trades away both optimality and exhaustion proofs.
// `macro` switches granularity entirely — Sokoban-style pushes/pulls and
// walks-to-goal as single decisions, so a 60-cell corridor costs one
// node instead of sixty; every macro's outcome is still produced by the
// real step() pipeline, which keeps results exact.
export type SolveStrategy =
  | 'bfs'
  | 'greedy'
  | 'astar'
  | 'wastar'
  | 'beam'
  | 'macro'

// Guided distance: multi-source BFS from every `win` cell over the grid,
// treating `stop`-prop cells as walls, then the nearest you cell's depth.
// Falls back to a large penalty plus Manhattan when no win is reachable so
// the frontier still prefers closer boards. Boards without you or win rank
// 0, keeping FIFO order. One grid scan costs less than a step() call, so
// it pays for itself whenever the wall-aware ranking saves expansions.
export const winDistance = (state: GameState): number => {
  const { width, height } = state
  const cells = width * height
  const blocked = new Uint8Array(cells)
  const dist = new Int32Array(cells).fill(-1)
  const queue: number[] = []
  const wins: number[] = []
  for (const item of state.items) {
    const cell = item.y * width + item.x
    if (item.props.includes('win')) {
      dist[cell] = 0
      queue.push(cell)
      wins.push(cell)
    }
    if (item.props.includes('stop')) blocked[cell] = 1
  }
  // Rule-assembly fallback: with no live `win` prop, progress means
  // forming `X IS WIN` (and `X IS YOU` when nothing is controllable).
  // A rule needs three cards on one line — subject, `is`, object — so
  // the cost is a shared-`is` pairing: the cheapest (noun-text, is) +
  // (object-text, same is) Manhattan sum over every candidate noun that
  // has a unit or card on the board.
  const textItems = state.items.filter((item) => item.isText)
  const isCards = textItems.filter((item) => item.name === 'is')
  const nouns = new Set<string>()
  for (const item of state.items) {
    if (!item.isText) nouns.add(item.name)
  }
  // `text is …` rules are also formable — a text card can be the
  // subject — as can the special nouns (`empty is win`, `all is you`).
  if (textItems.length > 0) nouns.add('text')
  for (const word of SPECIAL_NOUN_WORDS) nouns.add(word)
  const assembleCost = (object: string): number => {
    const objects = textItems.filter((item) => item.name === object)
    if (!objects.length || !isCards.length)
      return Number.POSITIVE_INFINITY
    let best = Number.POSITIVE_INFINITY
    for (const is of isCards) {
      let nearestObject = Number.POSITIVE_INFINITY
      for (const o of objects) {
        const d = Math.abs(o.x - is.x) + Math.abs(o.y - is.y)
        if (d < nearestObject) nearestObject = d
      }
      let nearestSubject = Number.POSITIVE_INFINITY
      for (const s of textItems) {
        if (!nouns.has(s.name) || s.name === 'is') continue
        const d = Math.abs(s.x - is.x) + Math.abs(s.y - is.y)
        if (d < nearestSubject) nearestSubject = d
      }
      const cost = nearestObject + nearestSubject
      if (cost < best) best = cost
    }
    return best
  }
  if (queue.length === 0) {
    const hasYou = state.items.some((i) => i.props.includes('you'))
    const winCost = assembleCost('win')
    const youCost = hasYou ? 0 : assembleCost('you')
    return (
      (winCost === Number.POSITIVE_INFINITY ? cells : winCost) +
      (youCost === Number.POSITIVE_INFINITY ? cells : youCost)
    )
  }
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head] as number
    const x = cell % width
    const y = (cell / width) | 0
    const next = dist[cell] as number + 1
    const neighbors = [
      x > 0 ? cell - 1 : -1,
      x < width - 1 ? cell + 1 : -1,
      y > 0 ? cell - width : -1,
      y < height - 1 ? cell + width : -1,
    ]
    for (const n of neighbors) {
      if (n >= 0 && dist[n] === -1 && !blocked[n]) {
        dist[n] = next
        queue.push(n)
      }
    }
  }
  let best = Number.POSITIVE_INFINITY
  let nearestWin = Number.POSITIVE_INFINITY
  for (const item of state.items) {
    if (!item.props.includes('you')) continue
    const cell = item.y * width + item.x
    const d = dist[cell] ?? -1
    if (d >= 0) {
      if (d < best) best = d
      continue
    }
    for (const win of wins) {
      const manhattan =
        Math.abs(item.x - (win % width)) +
        Math.abs(item.y - ((win / width) | 0))
      if (manhattan < nearestWin) nearestWin = manhattan
    }
  }
  if (best < Number.POSITIVE_INFINITY) return best
  if (nearestWin < Number.POSITIVE_INFINITY) return cells + nearestWin
  return 0
}

// Search nodes carry parent links instead of input strings: appending the
// whole path to every queued node costs O(depth) per edge and scales
// badly past depth ~50. The path is rebuilt once, when a goal pops.
export type SearchNode = {
  state: GameState
  parent: SearchNode | null
  code: string
  depth: number
  score: number
}

export const rootNode = (state: GameState): SearchNode => ({
  state,
  parent: null,
  code: '',
  depth: 0,
  score: 0,
})

export const nodeInputs = (node: SearchNode): string => {
  const codes: string[] = []
  for (let n: SearchNode | null = node; n?.parent; n = n.parent)
    codes.push(n.code)
  return codes.reverse().join('')
}

type Frontier = {
  push: (node: SearchNode) => void
  pop: () => SearchNode | undefined
  readonly size: number
}

// BFS uses a plain index-advancing queue; greedy uses a binary min-heap
// on (score, insertion order) so equal ranks still come out FIFO.
export const createFrontier = (strategy: SolveStrategy): Frontier => {
  if (strategy === 'bfs') {
    const queue: SearchNode[] = []
    let head = 0
    return {
      push: (node) => {
        queue.push(node)
      },
      pop: () => {
        const node = queue[head]
        if (node !== undefined) head += 1
        return node
      },
      get size() {
        return queue.length - head
      },
    }
  }

  type Entry = { node: SearchNode; seq: number }
  const heap: Entry[] = []
  let seq = 0
  const less = (a: Entry, b: Entry): boolean =>
    a.node.score < b.node.score ||
    (a.node.score === b.node.score && a.seq < b.seq)
  const siftUp = (index: number): void => {
    while (index > 0) {
      const parent = (index - 1) >> 1
      const parentEntry = heap[parent]
      const entry = heap[index]
      if (!parentEntry || !entry || !less(entry, parentEntry)) return
      heap[parent] = entry
      heap[index] = parentEntry
      index = parent
    }
  }
  const siftDown = (index: number): void => {
    for (;;) {
      const left = index * 2 + 1
      const right = left + 1
      let smallest = index
      const leftEntry = heap[left]
      const rightEntry = heap[right]
      const smallestEntry = heap[smallest]
      if (leftEntry && smallestEntry && less(leftEntry, smallestEntry))
        smallest = left
      const currentSmallest = heap[smallest]
      if (rightEntry && currentSmallest && less(rightEntry, currentSmallest))
        smallest = right
      if (smallest === index) return
      const tmp = heap[index]
      const swap = heap[smallest]
      if (!tmp || !swap) return
      heap[index] = swap
      heap[smallest] = tmp
      index = smallest
    }
  }
  return {
    push: (node) => {
      heap.push({ node, seq })
      seq += 1
      siftUp(heap.length - 1)
    },
    pop: () => {
      const top = heap[0]
      if (top === undefined) return undefined
      const last = heap.pop()
      if (heap.length > 0 && last) {
        heap[0] = last
        siftDown(0)
      }
      return top.node
    },
    get size() {
      return heap.length
    },
  }
}

// Scores only matter to the ranked strategies — bfs pops FIFO, so asking
// for a heuristic there would burn a grid scan per successor for nothing.
export const scoreFor = (
  strategy: SolveStrategy,
  next: GameState,
  depth: number,
): number => {
  if (strategy === 'bfs') return 0
  const h = winDistance(next)
  if (strategy === 'greedy') return h
  if (strategy === 'wastar') return depth + 5 * h
  return depth + h
}
