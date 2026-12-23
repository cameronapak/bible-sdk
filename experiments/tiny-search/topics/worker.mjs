import { prepare } from '../tiny.mjs'
import { createRetriever } from './retrieve.mjs'
import { decodeModel } from './model.mjs'
import { compactIndex } from './compact.mjs'

// Keep verse postings separate from title vectors. The model never sees verse text.
self.onmessage = async ({ data: { wasm, text, titles, vocabulary, weights, bits, index } }) => {
  try {
    const module = await WebAssembly.compile(wasm)
    function kernel() {
      const api = new WebAssembly.Instance(module).exports
      api.__wasm_call_ctors()
      return api
    }
    const start = performance.now()
    const words = index ? compactIndex(index) : prepare(kernel(), text)
    const middle = performance.now()
    let model
    const topics = weights && { semanticScores(query) {
      model ??= prepare(kernel(), titles, vocabulary, decodeModel(new Uint8Array(weights), bits), index?.vectors)
      return model.semanticScores(query)
    } }
    if (!index && weights) topics.semanticScores('')
    const end = performance.now()
    const search = createRetriever(text, words, topics)
    self.onmessage = ({ data: { id, query } }) => {
      self.postMessage({ id, ...search(query) })
    }
    self.postMessage({ lexicalMs: Math.round(performance.now() - start - (end - middle)), topicMs: Math.round(end - middle) })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
