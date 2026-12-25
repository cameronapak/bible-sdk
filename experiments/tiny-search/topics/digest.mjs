// The ZIP identifies the weights but not the vocabulary that selects their rows.
export function readerId({ sha256, model }) {
  return digest(new TextEncoder().encode([sha256, model.weights.hash, model.vocabulary.hash].join()))
}

// Bind the ordered 256 KiB blocks, including the final partial block, without
// needing an ArrayBuffer the size of the Bible in the renderer.
export async function releaseId(file) {
  const size = 256 * 1024
  const hashes = new Uint8Array(Math.ceil(file.size / size) * 32)
  for (let i = 0; i * size < file.size; i++) {
    const block = await file.slice(i * size, (i + 1) * size).arrayBuffer()
    hashes.set(new Uint8Array(await crypto.subtle.digest('SHA-256', block)), i * 32)
    block.transfer?.(0)
  }
  return digest(hashes)
}

export async function digest(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}
