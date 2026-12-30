// Runs Vitest from the path's true spelling. Windows terminals, VS Code's included, may open
// in "c:\" instead of "C:\". Vitest then loads itself twice and fails with "Cannot read
// properties of undefined (reading 'config')".
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'

const cwd = realpathSync.native(process.cwd())
const vitest = join(cwd, 'node_modules/vitest/vitest.mjs')
process.exit(spawnSync(process.execPath, [vitest, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' }).status ?? 1)
