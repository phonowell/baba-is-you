import { ruleOperatorForKind } from '../logic/types.js'

import type { Rule, RuleCondition } from '../logic/types.js'

// `x not on y` negates the whole condition (NOT ON ROCK); `x on not y`
// negates the object (ON NOT ROCK) — the prefixes land on opposite sides
// of the condition word and must not collapse into each other.
const renderCondition = (condition: RuleCondition): string => {
  const not = condition.negated ? 'NOT ' : ''
  if (condition.kind === 'and')
    return `${not}(${condition.conditions.map(renderCondition).join(' AND ')})`
  if ('direction' in condition)
    return `${not}FACING ${condition.direction.toUpperCase()}`
  if ('object' in condition)
    return `${not}${condition.kind.toUpperCase()} ${condition.objectNegated ? 'NOT ' : ''}${condition.object.toUpperCase()}`
  return `${not}${condition.kind.toUpperCase()}`
}

// Plain-text rule lines for the web reference dialog.
export const renderRules = (rules: Rule[]): string[] => {
  if (!rules.length) return ['(no rules)']

  return rules
    .map((rule) => {
      const subject =
        `${rule.subjectNegated ? 'NOT ' : ''}${rule.subject}`.toUpperCase()
      const condition = rule.condition
        ? ` ${renderCondition(rule.condition)}`
        : ''
      const verb = ruleOperatorForKind(rule.kind).toUpperCase()
      const object =
        `${rule.objectNegated ? 'NOT ' : ''}${rule.object}`.toUpperCase()
      return `${subject}${condition} ${verb} ${object}`
    })
    .sort()
}
