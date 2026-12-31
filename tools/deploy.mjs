// Publishes the built site to the gh-pages branch of this repo's origin, along with the world everyone sees.
// The world carries on from where it is, unless --new asks for another. --seed 7 picks which.
// That branch is replaced each time; no other branch is touched.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const git = (args, cwd = '.') => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const stop = (why) => { console.error(why); process.exit(1) }
const seedAt = process.argv.indexOf('--seed')
const seed = seedAt > 0 ? Number(process.argv[seedAt + 1]) : Math.floor(Math.random() * 9000) + 1
if (!Number.isInteger(seed) || seed < 1) stop('A seed is a whole number, like --seed 7')
const fresh = process.argv.includes('--new') || seedAt > 0

if (!existsSync('dist/index.html') || !existsSync('dist/rules.mjs')) stop('Run npm run build first.')
let url
try { url = git(['remote', 'get-url', 'origin']) } catch { stop('Create an empty repo on GitHub, then: git remote add origin https://github.com/<you>/little-wall-world.git') }

const now = Date.now()
const rules = await import(pathToFileURL(join(process.cwd(), 'dist/rules.mjs')).href)

/** The world on the site, carried up to this moment by the rules it was published with. Null if there isn't one yet. */
async function carryOn() {
  let heads
  try { heads = git(['ls-remote', '--heads', url, 'gh-pages']) } catch (e) { stop(`Couldn't reach ${url}\n${e.stderr ?? e.message}`) }
  if (!heads) return null
  git(['fetch', '-q', '--depth', '1', url, 'gh-pages'])
  const files = git(['ls-tree', '--name-only', 'FETCH_HEAD']).split('\n')
  if (!files.includes('world.json') || !files.includes('rules.mjs')) return null
  const dir = mkdtempSync(join(tmpdir(), 'valley-'))
  try {
    writeFileSync(join(dir, 'rules.mjs'), git(['show', 'FETCH_HEAD:rules.mjs']))
    const old = await import(pathToFileURL(join(dir, 'rules.mjs')).href)
    const r = old.fromText(git(['show', 'FETCH_HEAD:world.json']))
    old.catchUp(r, now, () => false)
    return old.toText(r)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

let text = fresh ? null : await carryOn()
const carried = !!text
if (text) {
  // Before anyone sees it, make sure the new rules can take this world on through the next age.
  try {
    if (!rules.fits(rules.fromText(text).valley)) throw new Error('the ground would be laid out differently')
    rules.catchUp(rules.fromText(text), now + 40 * 86_400_000, () => false)
    // If the new rules run faster, this is where it jumps ahead, and not on every screen.
    const r = rules.fromText(text)
    rules.catchUp(r, now, () => false)
    text = rules.toText(r)
  } catch (e) {
    stop(`The new version can't carry this world on (${e.message}).\nNothing was published. To publish it with a new world: npm run restart`)
  }
} else text = rules.toText(rules.begin(seed, now))
const build = readFileSync('dist/build.txt', 'utf8').trim()
writeFileSync('dist/world.json', JSON.stringify({ id: now.toString(36), build, ...JSON.parse(text) }))

rmSync('dist/.git', { recursive: true, force: true })
writeFileSync('dist/.nojekyll', '')
git(['init', '-q', '-b', 'gh-pages'], 'dist')
git(['add', '-A'], 'dist')
git(['commit', '-q', '-m', 'Publish the world'], 'dist')
try { git(['push', '-q', '-f', url, 'gh-pages'], 'dist') } catch (e) { stop(`Couldn't publish.\n${e.stderr ?? e.message}`) } finally { rmSync('dist/.git', { recursive: true, force: true }) }

const { valley } = JSON.parse(text)
const people = valley.people.filter(Boolean).length
console.log(carried ? `Published. The world carries on: valley ${valley.seed}, ${people} people.` : `Published with a new world: valley ${valley.seed}. Two people are on their way.`)
const [, who, repo] = /github\.com[/:]([^/]+)\/(.+?)(?:\.git)?$/.exec(url) ?? []
if (who) console.log(`https://${who.toLowerCase()}.github.io/${repo}/ will have it in a minute or two, and open screens follow a few minutes later.`)
