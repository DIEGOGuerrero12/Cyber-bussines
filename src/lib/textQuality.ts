export const readableTextHint = 'Escribe palabras claras para que otras personas entiendan tu mensaje.'

const keyboardRows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

/** Detecta ruido evidente sin exigir un diccionario ni una longitud minima de mensaje. */
export function isUnreadableText(text: string): boolean {
  const normalized = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const words = normalized.match(/\p{L}+/gu)
  if (!words?.length) return false

  return words.every(word => {
    if (/^([a-z])\1{5,}$/.test(word)) return true
    if (word.length >= 6 && keyboardRows.some(row => row.includes(word) || [...row].reverse().join('').includes(word))) return true
    if (!/^[a-z]{8,}$/.test(word)) return false
    const vowels = word.match(/[aeiou]/g)?.length ?? 0
    if (vowels === 0) return true
    const clusters = word.match(/[bcdfghjklmnpqrstvwxyz]{3,}/g) ?? []
    return word.length >= 11 && vowels / word.length <= .3 &&
      clusters.length >= 2 && clusters.some(cluster => cluster.length >= 4) && /[kw]/.test(word)
  })
}
