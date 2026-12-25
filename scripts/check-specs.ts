import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { sep } from 'node:path'

const domains = { rules: 'RULE', step: 'STEP', web: 'WEB', levels: 'LEVEL' }
const ids = new Set<string>()
const errors: string[] = []

// Match the test command's src/**/*.test.ts paths exactly, including case.
const tests = new Set(
  readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.test.ts'))
    .map((name) => 'src/' + name.split(sep).join('/'))
    .filter((file) => statSync(file).isFile()),
)

for (const [domain, prefix] of Object.entries(domains)) {
  const file = `specs/${domain}.md`
  if (!existsSync(file)) {
    errors.push(`${file}:缺少规格文件`)
    continue
  }
  const sections = readFileSync(file, 'utf8').split(/^###(?!#)/m).slice(1)
  if (!sections.length) errors.push(`${file}:缺少规格条目`)

  for (const section of sections) {
    const [heading = '', ...body] = section.split(/\r?\n/)
    const id = heading.trim().split(/\s+/)[0] ?? ''
    const location = `${file} ${id || '(空标题)'}`
    if (!/^ [A-Z]+-\d{3}\s+\S/.test(heading) || !id.startsWith(prefix + '-')) {
      errors.push(`${location}:标题应为 ### ${prefix}-001 标题`)
    }
    if (ids.has(id)) errors.push(`${location}:重复 ID`)
    ids.add(id)

    const acceptance = body.filter((line) => line.startsWith('验收：'))
    if (!acceptance.length) errors.push(`${location}:缺少验收行`)
    for (const line of acceptance) {
      const paths = [...line.matchAll(/`([^`]+)`/g)]
      if (!paths.length || line.split('`').length !== 2 * paths.length + 1)
        errors.push(`${location}:验收行需要反引号包裹的测试路径`)
      for (const [, path] of paths) {
        if (!path || !tests.has(path)) errors.push(`${location}:无效测试路径 ${path}`)
      }
    }
  }
}

if (errors.length) {
  for (const error of errors) console.error(`✗ ${error}`)
  process.exitCode = 1
} else {
  console.log(`规格校验通过，共 ${ids.size} 条`)
}
