// Poll only the selected project's MCP output. Never touch the audio cursor.
import { bundleLimit } from './song-history.ts'

type Folder = {
  getDirectoryHandle(name: string): Promise<Folder>
  getFileHandle(name: string): Promise<{ getFile(): Promise<File> }>
  keys(): AsyncIterable<string>
}
export function chooseProject() {
  const picker = window as Window & { showDirectoryPicker?: () => Promise<Folder> }
  if (!picker.showDirectoryPicker)
    throw Error('Folder access unavailable. Use Load Replies with a new MCP history.')
  return picker.showDirectoryPicker()
}
async function generation(root: Folder) {
  try {
    const f = await (await root.getFileHandle('.mcp-control')).getFile()
    if (!f.size || (await f.slice(-1).text()) !== 'R') throw Error('MCP control is off.')
    return f.size
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotFoundError') return 0
    throw e
  }
}
async function scan(root: Folder) {
  const names: string[] = []
  try {
    const out = await root.getDirectoryHandle('agent-output')
    for await (const name of out.keys())
      if (/^jam\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.history\.json$/.test(name)) names.push(name)
    return { out, names: names.sort() }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotFoundError') return { out: root, names }
    throw e
  }
}
export async function connect(root: Folder) {
  const epoch = await generation(root)
  const seen = new Set((await scan(root)).names)
  const check = async () => {
    if ((await generation(root)) !== epoch) throw Error('MCP control changed. Link stopped.')
  }
  return async (idle: boolean) => {
    await check()
    if (!idle) return
    const { out, names } = await scan(root)
    const name = names.find((n) => !seen.has(n))
    if (!name) return
    const file = await (await out.getFileHandle(name)).getFile()
    if (!file.size || file.size > bundleLimit) throw Error('Invalid live handoff size.')
    const bytes = new Uint8Array(await file.arrayBuffer())
    await check()
    seen.add(name)
    return bytes
  }
}
