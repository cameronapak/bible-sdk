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
  const digest = await crypto.subtle.digest('SHA-256', hashes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}
