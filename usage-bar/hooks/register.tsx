import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit, Limits } from '../types'

const limits = atom({ plugin: 'usage-bar', key: 'limits' } as const, [] as Limits)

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

const svgBar = (percent: number, x = 0, y = 0) => {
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

  return `<svg x="${x}" y="${y}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    defs +
    `<rect x="0" y="0" width="${W}" height="${H}" rx="${r}" fill="url(#bezel)"/>` +
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${r - 0.5}" fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="0.6"/>` +
    `<g clip-path="url(#tube)">` +
    `<rect x="${ix}" y="${ix}" width="${iw}" height="${ih}" fill="url(#groove)"/>` +
    liquid +
    `<rect x="${ix + 1}" y="${ix + 0.6}" width="${iw - 2}" height="${(ih * 0.42).toFixed(2)}" rx="${(ih * 0.21).toFixed(2)}" fill="url(#gloss)"/>` +
    '</g></svg>'
}

// VS Code's smallest Text size is caption, so the row's words are drawn in the image.
const FONT_SIZE = 14
const ROW_HEIGHT = 18
const LABEL_WIDTH = 58
const PCT_WIDTH = 40
const RESET_WIDTH = 92
const ROW_WIDTH = LABEL_WIDTH + BAR_WIDTH + PCT_WIDTH + RESET_WIDTH

const svgRow = (label: string, percent: number, reset: string) => {
  const y = ROW_HEIGHT / 2
  const text = (x: number, anchor: string, weight: number, body: string) =>
    `<text x="${x}" y="${y}" dominant-baseline="central" text-anchor="${anchor}" font-weight="${weight}">${body}</text>`
  const pctEnd = LABEL_WIDTH + BAR_WIDTH + PCT_WIDTH - 2

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ROW_WIDTH}" height="${ROW_HEIGHT}" viewBox="0 0 ${ROW_WIDTH} ${ROW_HEIGHT}">` +
    `<g font-family="-apple-system, 'Segoe UI', sans-serif" font-size="${FONT_SIZE}" fill="#8a8a8a">` +
    text(0, 'start', 400, label) +
    text(pctEnd, 'end', 600, `${Math.round(percent)}%`) +
    (reset ? text(pctEnd + 4, 'start', 400, reset) : '') +
    '</g>' +
    svgBar(percent, LABEL_WIDTH, (ROW_HEIGHT - BAR_HEIGHT) / 2) +
    '</svg>'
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const { rateLimits } = await $.session.usage()
    await update($, limits, () => rateLimits.map(toLimit))

    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await update($, limits, () => e.rateLimits.map(toLimit))
    }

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

    const usageRow = (w: (typeof shown)[number]) => {
      const percent = w.limit!.percentUsed
      const reset = untilReset(w.limit!.resetsAt, now)

      if (Svg !== undefined) {
        return (
          <Svg key={w.kind} source={svgRow(w.label, percent, reset)} alt={`${w.label} ${Math.round(percent)}%`} width={ROW_WIDTH} height={ROW_HEIGHT} />
        )
      }

      return (
        <Box key={w.kind} flexDirection="row" gap={1} alignItems="center">
          <Box width={7}><Text size="caption" dimColor>{w.label}</Text></Box>
          <Text color={colorFor(percent)}>{bar(percent)}</Text>
          <Text size="caption" tabular>{Math.round(percent)}%</Text>
          {reset ? <Text size="caption" dimColor>{reset}</Text> : null}
        </Box>
      )
    }

    return <Box flexDirection="column">{shown.map(usageRow)}</Box>
  })
}
