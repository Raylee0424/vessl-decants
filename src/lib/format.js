import { BOTTLE_COLOR_LABELS } from '../../shared/constants.js'

const number = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 })

export const php = (n) => `₱${number.format(n)}`

export const sizeLabel = (size, color) => (color ? `${size} ml, ${BOTTLE_COLOR_LABELS[color] ?? color}` : `${size} ml`)
