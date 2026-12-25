import type { LevelItem } from './types.js'

export const createItem = (
  id: number,
  name: string,
  x: number,
  y: number,
  isText: boolean,
  dir?: LevelItem['dir'],
): LevelItem => ({
  id,
  name,
  x,
  y,
  isText,
  ...(dir ? { dir } : {}),
})

export const findObject = (
  state: { items: LevelItem[] },
  name: string,
): LevelItem | undefined =>
  state.items.find((item) => !item.isText && item.name === name)

export const ruleRow = (
  startId: number,
  y: number,
  words: string[],
  xOffset = 0,
): LevelItem[] =>
  words.map((word, index) =>
    createItem(startId + index, word, index + xOffset, y, true),
  )
