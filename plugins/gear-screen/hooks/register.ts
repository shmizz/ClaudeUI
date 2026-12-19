import type { Register, ThemeMessageRule, ThemeSetArgs, ThemeSound, ThemeStyle } from 'claude-code'

import { makeColors } from './make-colors.js'

// Gear screen: dark gear panel by night, burnt khaki paper by day.
// Colors come from the approved mockup (Desktop.dc.html).
const { theme, problems } = makeColors({
  label: 'Gear screen',
  roles: { accent: '#6f8545', danger: '#a8322a', success: '#4e7d3a', warning: '#a86f14', pro: '#7a5a3a' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#d9cfb0',
        'surface-1': '#e6e3d8',
        'surface-2': '#ecebe4',
        'text-primary': '#1a1912',
        'text-secondary': '#433e35',
        'text-muted': '#5a554a',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#1c1d18',
        'surface-1': '#24211c',
        'surface-2': '#2a2722',
        'surface-3': '#2e2b25',
        'text-primary': '#ecebe4',
        'text-secondary': '#c9c7bd',
        'text-muted': '#a5a296',
      },
    },
  },
})

// Message colors per mode: the person's notes are khaki paper, Claude's are the whitish sheet.
const colors = {
  ...theme,
  inputs: {
    light: {
      ...theme.inputs.light,
      'bg-user-message': '#cdbf94',
      'text-user-message': '#1a1912',
      'bg-assistant-message': '#f1ece0',
      'text-assistant-message': '#1a1912',
    },
    dark: {
      ...theme.inputs.dark,
      'bg-user-message': '#d9cfb0',
      'text-user-message': '#1a1912',
      'bg-assistant-message': '#ecebe4',
      'text-assistant-message': '#1a1912',
    },
  },
} as ThemeSetArgs['colors']

// A paper note with its bottom right corner folded.
const note = (bg: 'bg-user-message' | 'bg-assistant-message', fg: 'text-user-message' | 'text-assistant-message'): ThemeMessageRule => ({
  color: fg,
  backgroundColor: bg,
  padding: 12,
  shadow: { y: 2, blur: 4, color: '#00000080' },
  fill: {
    vector: {
      viewBox: 48,
      slice: 12,
      paths: [
        { d: 'M0 0H48V38L38 48H0Z', color: bg },
        { d: 'M38 48V38H48Z', color: '#0000002e' },
        { d: 'M0.5 0.5H47.5V37.8L37.8 47.5H0.5Z', strokeWidth: 1, color: '#00000038' },
      ],
    },
  },
})

const STYLE: ThemeStyle = {
  Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 23 },
  Heading: { fontFamily: ['sans'], fontWeight: 'semibold', letterSpacing: 0.5 },
  UserMessage: [
    { ...note('bg-user-message', 'text-user-message'), rotate: -0.6 },
    { ...note('bg-user-message', 'text-user-message'), rotate: 0.5 },
  ],
  AssistantMessage: note('bg-assistant-message', 'text-assistant-message'),
  // Tool rows look like the dark square < > list buttons.
  ToolUse: {
    color: '#ecebe4',
    backgroundColor: '#34302a',
    borderColor: '#000000',
    borderWidth: 1,
    radius: 2,
    paddingX: 8,
    paddingY: 4,
    shadow: { y: 1, blur: 0, color: '#ffffff14' },
  },
}

// Soft typewriter: a key tap for tools, a tap and a little bell on send and done.
const SOUND: ThemeSound = {
  cues: {
    tool: { layers: [{ wave: 'crackle', gain: 0.18, attack: 0.002, release: 0.03, filter: { type: 'bandpass', hz: 2400 } }] },
    send: {
      layers: [
        { wave: 'white', gain: 0.22, attack: 0.002, release: 0.04, filter: { type: 'bandpass', hz: 1800 } },
        { wave: 'bell', notes: ['C6'], gain: 0.12, attack: 0.002, release: 0.6 },
      ],
    },
    done: {
      layers: [
        { wave: 'brown', gain: 0.2, attack: 0.01, release: 0.18, filter: { type: 'lowpass', hz: 900, to: 300 } },
        { wave: 'bell', notes: ['G5', 'C6'], step: 0.12, gain: 0.1, attack: 0.002, release: 0.5 },
      ],
    },
    ask: { layers: [{ wave: 'bell', notes: ['E5', 'E5'], step: 0.18, gain: 0.1, attack: 0.002, release: 0.35 }] },
    error: { layers: [{ wave: 'triangle', notes: ['D3', 'A2'], step: 0.12, gain: 0.14, attack: 0.005, release: 0.25 }] },
  },
}

const BASE: ThemeSetArgs = { colors }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }

    let set
    try {
      set = await $.theme.set({ ...BASE, style: STYLE, sound: SOUND })
    } catch (error) {
      $.ui.log(`gear-screen: full look refused, setting colors only: ${String(error)}`)
      set = await $.theme.set(BASE)
    }

    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }

    return next(e)
  })
}
