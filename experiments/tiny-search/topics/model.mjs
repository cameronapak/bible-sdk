// The Q3 file stores one scale per row followed by 64 MSB-first values per row.
// Recenter from 3 to 8 so the existing Blood nibble reader can pool either table.
export function decodeModel(bytes, bits) {
  if (bits === 4) return bytes
  if (bits !== 3 || !bytes.length || bytes.length % 25) throw Error('Invalid model format')
  const rows = bytes.length / 25
  const table = new Uint8Array(rows * 33)
  let offset = rows, dest = 0
  for (let row = 0; row < rows; row++) {
    table[dest++] = bytes[row]
    for (let i = 0; i < 8; i++) {
      const block = bytes[offset++] << 16 | bytes[offset++] << 8 | bytes[offset++]
      for (let shift = 18; shift >= 0; shift -= 6) {
        const pair = block >>> shift
        table[dest++] = ((pair >>> 3 & 7) + 5) | ((pair & 7) + 5) << 4
      }
    }
  }
  return table
}
