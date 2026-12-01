import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isUnreadableText } from '../src/lib/textQuality.ts'

test('rechaza texto de teclado y repeticiones sin palabras legibles', () => {
  for (const text of ['ajlaslkwefjk', 'ASDFGHJK', 'qwertyuiop', 'zzzzzzzz', 'asdfghjkl qwertyuiop']) {
    assert.equal(isUnreadableText(text), true, text)
  }
})

test('acepta respuestas cortas, nombres locales, siglas y texto ambiental', () => {
  for (const text of ['sí', 'OK', 'Gracias', '30', '👍', 'jajajaja', 'Ixmiquilpan', 'Tlahuelilpan', 'SEMARNAT', 'Transcontinental', 'Reforestación en el parque', 'El lote QWERTY necesita agua']) {
    assert.equal(isUnreadableText(text), false, text)
  }
})
