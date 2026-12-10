import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { buildMarkdown, findCandidates, isEditList, type SavedEdit } from './src/textedit/format.ts'

/** Where the dev text editor's Save writes (README, Editing text on localhost): git-ignored, read by Claude. */
export const EDITS_DIR = '.text-edits'
export const ENDPOINT = '/__text-edits'

/** The sources an edited string is looked for in: site/src's .ts and .tsx, the editor's own left out. */
function sources(root: string): { path: string; text: string }[] {
  const src = path.join(root, 'src')
  return (readdirSync(src, { recursive: true }) as string[])
    .map((rel) => rel.replace(/\\/g, '/'))
    .filter((rel) => /\.tsx?$/.test(rel) && !rel.startsWith('textedit/'))
    .map((rel) => ({ path: `src/${rel}`, text: readFileSync(path.join(src, rel), 'utf8') }))
}

/** The dev server's one endpoint for the text editor (src/textedit/editor.ts): POST a list of edits to `ENDPOINT` and
 *  it writes .text-edits/edits.json and a readable edits.md, each edit with the source lines its old text may come
 *  from. On the dev server only (`apply: 'serve'`): the build has neither the endpoint nor the editor. */
export function textEdits(): Plugin {
  return {
    name: 'figurant-text-edits',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(ENDPOINT, (req, res, next) => {
        if (req.method !== 'POST') return next()
        let body = ''
        req.setEncoding('utf8')
        req.on('data', (chunk: string) => (body += chunk))
        req.on('end', () => {
          const reply = (status: number, data: object) => {
            res.statusCode = status
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(data))
          }
          try {
            const edits: unknown = JSON.parse(body || '[]')
            if (!isEditList(edits)) return reply(400, { ok: false, error: 'not a list of edits' })
            const root = server.config.root
            const files = sources(root)
            const saved: SavedEdit[] = edits.map((e) => ({ ...e, candidates: findCandidates(e.original, files) }))
            const now = new Date()
            const dir = path.join(root, EDITS_DIR)
            mkdirSync(dir, { recursive: true })
            writeFileSync(path.join(dir, 'edits.json'), JSON.stringify({ saved: now.toISOString(), count: saved.length, edits: saved }, null, 2) + '\n')
            writeFileSync(path.join(dir, 'edits.md'), buildMarkdown(saved, now))
            server.config.logger.info(`[text-edits] ${saved.length} edit${saved.length === 1 ? '' : 's'} saved to site/${EDITS_DIR}/edits.md`, {
              timestamp: true,
            })
            reply(200, { ok: true, count: saved.length, file: `site/${EDITS_DIR}/edits.md` })
          } catch (err) {
            reply(500, { ok: false, error: String(err) })
          }
        })
      })
    },
  }
}
