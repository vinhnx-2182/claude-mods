import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Limit, Limits } from '../types'

const EFFORT_ON = '#7aa2ff'

const PANE = 'usage-bar-controls'

const limits = atom({ plugin: 'usage-bar', key: 'limits' } as const, [] as Limits)
const model = atom({ plugin: 'usage-bar', key: 'model' } as const, '')
const effort = atom({ plugin: 'usage-bar', key: 'effort' } as const, null as string | null)

const MODELS = [
  { id: 'sonnet', label: 'Sonnet' },
  { id: 'opus', label: 'Opus' },
] as const

const EFFORTS_LIST = ['low', 'medium', 'high', 'xhigh', 'max'] as const

const modelOptions = MODELS.map(m => ({ value: m.id, label: m.label }))
const effortOptions = EFFORTS_LIST.map(level => ({ value: level, label: level }))


const WINDOWS = [
  { kind: 'five_hour', label: 'session' },
  { kind: 'seven_day', label: 'weekly' },
] as const

const CELLS = 10
const BAR_WIDTH = 80
const BAR_HEIGHT = 12

// Skeuomorphism: a brushed-metal bezel holding a glass tube of glowing liquid.
const FILL = {
  success: ['#8ff0b0', '#2fbf6a', '#17803f'],
  warning: ['#ffe08a', '#f0b232', '#a86f0c'],
  error: ['#ffb0a8', '#ec4f45', '#9c1f18'],
} as const

const svgBar = (percent: number) => {
  const W = BAR_WIDTH
  const H = BAR_HEIGHT
  const r = H / 2
  const ix = 1.5
  const iw = W - 3
  const ih = H - 3
  const ir = ih / 2
  const w = (Math.max(0, Math.min(100, percent)) / 100) * iw
  const [hi, mid, lo] = FILL[colorFor(percent)]

  const defs =
    '<defs>' +
    '<linearGradient id="bezel" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#e9ecef"/><stop offset="0.45" stop-color="#9aa1a9"/>' +
    '<stop offset="0.55" stop-color="#7d848c"/><stop offset="1" stop-color="#cfd4d9"/></linearGradient>' +
    '<linearGradient id="groove" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#0b0c0e"/><stop offset="1" stop-color="#2b2f35"/></linearGradient>' +
    `<linearGradient id="liquid" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${hi}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient>` +
    '<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
    `<clipPath id="tube"><rect x="${ix}" y="${ix}" width="${iw}" height="${ih}" rx="${ir}"/></clipPath>` +
    '</defs>'

  const liquid = w > 0
    ? `<rect x="${ix}" y="${ix}" width="${w.toFixed(1)}" height="${ih}" fill="url(#liquid)"/>` +
      `<rect x="${(ix + w - 1).toFixed(1)}" y="${ix}" width="1" height="${ih}" fill="#fff" fill-opacity="0.35"/>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    defs +
    `<rect x="0" y="0" width="${W}" height="${H}" rx="${r}" fill="url(#bezel)"/>` +
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${r - 0.5}" fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="0.6"/>` +
    `<g clip-path="url(#tube)">` +
    `<rect x="${ix}" y="${ix}" width="${iw}" height="${ih}" fill="url(#groove)"/>` +
    liquid +
    `<rect x="${ix + 1}" y="${ix + 0.6}" width="${iw - 2}" height="${(ih * 0.42).toFixed(2)}" rx="${(ih * 0.21).toFixed(2)}" fill="url(#gloss)"/>` +
    '</g></svg>'
}

const toLimit = ({ kind, percentUsed, resetsAt }: Limit): Limit =>
  resetsAt === undefined ? { kind, percentUsed } : { kind, percentUsed, resetsAt }

const colorFor = (percent: number) =>
  percent >= 90 ? 'error' : percent >= 70 ? 'warning' : 'success'

const bar = (percent: number) => {
  const filled = Math.max(0, Math.min(CELLS, Math.round((percent / 100) * CELLS)))

  return '█'.repeat(filled) + '░'.repeat(CELLS - filled)
}

const untilReset = (resetsAt: string | undefined, now: number) => {
  if (!resetsAt) {
    return ''
  }

  const ms = Date.parse(resetsAt) - now

  if (!Number.isFinite(ms) || ms <= 0) {
    return ''
  }

  const minutes = Math.round(ms / 60000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60

  if (days > 0) {
    return `reset ${days}d${hours}h`
  }

  return hours > 0 ? `reset ${hours}h${String(mins).padStart(2, '0')}m` : `reset ${mins}m`
}

async function refresh($: EngineInterface) {
  try {
    const name = await $.session.model()
    await update($, model, () => name)
  } catch {}

  try {
    const row = (await $.config.list()).find(r => /effort/i.test(r.key))

    if (row && typeof row.value === 'string') {
      const value = row.value
      await update($, effort, () => value)
    }
  } catch {}
}

async function run($: EngineInterface, command: string, args: string) {
  try {
    await $.command.run({ command, args })
  } catch {}

  if (command === 'effort') {
    await update($, effort, () => args)
  }

  await refresh($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    void $.ui.close({ id: PANE }).catch(() => {})
    const { rateLimits } = await $.session.usage()
    await update($, limits, () => rateLimits.map(toLimit))
    await refresh($)

    return result
  })

  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const result = await next(e)
    const level = e.args.trim().toLowerCase()

    if ((EFFORTS_LIST as readonly string[]).includes(level)) {
      await update($, effort, () => level)
    }

    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await update($, limits, () => e.rateLimits.map(toLimit))
    }

    await refresh($)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const current = await read($, limits)
    const shown = WINDOWS.map(w => ({
      ...w,
      limit: current.find((l: Limit) => l.kind === w.kind),
    })).filter(w => w.limit !== undefined)

    if (shown.length === 0) {
      return next(e)
    }

    const now = await $.clock.now()
    const elements = $.ui.resolve(e)
    const { Box, Text } = elements
    const Svg = 'Svg' in elements ? elements.Svg : undefined
    const { Button } = elements
    const currentEffort = await read($, effort)

    const usageRow = (w: (typeof shown)[number]) => {
      const percent = w.limit!.percentUsed
      const reset = untilReset(w.limit!.resetsAt, now)

      return (
        <Box key={w.kind} flexDirection="row" gap={1} alignItems="center">
          <Box width={7}><Text size="caption" dimColor>{w.label}</Text></Box>
          {Svg === undefined ? (
            <Text color={colorFor(percent)}>{bar(percent)}</Text>
          ) : (
            <Svg source={svgBar(percent)} alt={`${w.label} ${Math.round(percent)}%`} width={BAR_WIDTH} height={BAR_HEIGHT} />
          )}
          <Text size="caption" tabular>{Math.round(percent)}%</Text>
          {reset ? <Text size="caption" dimColor>{reset}</Text> : null}
        </Box>
      )
    }
    const [first, ...rest] = shown

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" flexWrap="nowrap" justifyContent="space-between" alignItems="center">
          {first ? usageRow(first) : <Box />}
          <Box flexDirection="row" flexShrink={0} alignItems="center" gap={1}>
            <Text size="caption" dimColor>effort</Text>
            <Box flexDirection="row">
              {EFFORTS_LIST.map((level, i) => (
                <Button
                  key={`effort-${level}`}
                  variant={level === currentEffort ? 'primary' : 'secondary'}
                  onPress={() => run($, 'effort', level)}
                >
                  <Text size="caption" mono>{level === currentEffort ? '●' : '○'}</Text>
                </Button>
              ))}
            </Box>
          </Box>
        </Box>
        {rest.map(usageRow)}
      </Box>
    )
  })
}
