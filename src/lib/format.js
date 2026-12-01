const number = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 })

export const php = (n) => `₱${number.format(n)}`
