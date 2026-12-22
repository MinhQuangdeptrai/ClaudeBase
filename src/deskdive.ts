import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'

// Windows x64 executable from the pinned 0.4.2 release archive.
export async function verifyDeskDive(path: string) {
  const file = await stat(path)
  if (
    !file.isFile() ||
    file.size !== 15596544 ||
    createHash('sha256')
      .update(await readFile(path))
      .digest('hex') !== '6f9f7020538253a05368073ffdc0c824f06a67348df6f9bbb1ab80fb03f1879e'
  )
    throw new Error('DeskDive integrity check failed. Extract a clean copy of ClaudeBase.')
}
