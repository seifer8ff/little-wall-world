// Pushes only the built site to the gh-pages branch of this repo's origin.
// That branch is replaced each time; no other branch is touched.
import { execFileSync } from 'node:child_process'
import { existsSync, rmSync, writeFileSync } from 'node:fs'

const git = (args, cwd = '.') => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
if (!existsSync('dist/index.html')) throw new Error('Run npm run build first.')
let url
try { url = git(['remote', 'get-url', 'origin']) } catch {
  console.error('Create an empty repo on GitHub, then: git remote add origin https://github.com/<you>/living-valley.git')
  process.exit(1)
}
rmSync('dist/.git', { recursive: true, force: true })
writeFileSync('dist/.nojekyll', '')
git(['init', '-q', '-b', 'gh-pages'], 'dist')
git(['add', '-A'], 'dist')
git(['commit', '-q', '-m', 'Publish the valley'], 'dist')
git(['push', '-f', url, 'gh-pages'], 'dist')
rmSync('dist/.git', { recursive: true, force: true })
const [, who, repo] = /github\.com[/:]([^/]+)\/(.+?)(?:\.git)?$/.exec(url) ?? []
console.log('Published to the gh-pages branch.' + (who ? ` It will be at https://${who.toLowerCase()}.github.io/${repo}/ in a minute or two.` : ''))
