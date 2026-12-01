import { Flower2, Leaf, Snowflake, Sprout, Sun, TreePine, Waves, Flame } from 'lucide-react'
import { FAMILIES, SEASONS } from '../../shared/constants.js'

export const FILTER_ICON = {
  Woody: TreePine, Floral: Flower2, Fresh: Waves, 'Amber/Gourmand': Flame,
  Spring: Sprout, Summer: Sun, Fall: Leaf, Winter: Snowflake,
}

// Filters live in the address, so every shortcut is a plain link.
export function filterUrl(filters = {}) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  return `/${params ? `?${params}` : ''}#catalog`
}

// Only the families and seasons that have something in the catalog.
export const usedFamilies = (list) => FAMILIES.filter((x) => list.some((f) => f.family === x))
export const usedSeasons = (list) => SEASONS.filter((x) => list.some((f) => f.seasons.includes(x)))
