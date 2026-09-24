// Shared CLI plumbing for the repo's tsx entry tools and scripts:
// `--flag value` lookup, a numeric variant, recursive file listing and
// the direct-run guard that keeps imports side-effect free.
import { readdirSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const argValue = (flag: string): string | undefined => {
  const index = process.argv.indexOf(`--${flag}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

export const numArg = (flag: string, fallback: number): number => {
  const raw = argValue(flag)
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new Error(`--${flag} expects a number`)
  return value
}

// Directory symlinks are followed (the tools this replaced used statSync)
// but a cyclic link would recurse forever — dedupe on realpaths so a
// self-referential tree walks once. A dangling link stats as nothing and
// lands in the file list like any entry.
export const walkFiles = (dir: string, seen?: Set<string>): string[] => {
  const visited = seen ?? new Set<string>()
  let real = dir
  try {
    real = realpathSync(dir)
  } catch {
    // Unreadable root — list it anyway; the readdirSync below decides.
  }
  if (visited.has(real)) return []
  visited.add(real)
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    let isDir = entry.isDirectory()
    if (!isDir && entry.isSymbolicLink()) {
      try {
        isDir = statSync(full).isDirectory()
      } catch {
        isDir = false
      }
    }
    return isDir ? walkFiles(full, visited) : [full]
  })
}

// Runs `main` only when the module was invoked directly (not imported by
// a test or another tool), exiting non-zero on failure.
export const runCliMain = (
  metaUrl: string,
  main: () => Promise<void>,
): void => {
  const argvEntry = process.argv[1]
  if (!argvEntry) return
  if (pathToFileURL(path.resolve(argvEntry)).href !== metaUrl) return
  main().catch((error: unknown) => {
    console.error(error)
    process.exit(1)
  })
}
