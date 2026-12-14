// ZZZ theme paint check.
//
// Run:  node tools/check-paint.mjs [client.js]
//
// Why this exists: every "my change did nothing" bug in this theme so far was the
// same shape - a component rule lost to a broader !important rule and nothing ever
// measured the result. Reading the CSS cannot answer "what does this element look
// like", so this harness builds one page per surface, drops the real stylesheet in,
// forces :hover / :focus-visible through equivalent class selectors, and asserts the
// computed background, label and radius of each key.
//
// Add a case whenever a new surface or key family appears. A case that fails here is
// exactly the bug class the theme keeps hitting, caught before a human sees it.

import { readFile } from 'node:fs/promises'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const target = process.argv[2] ?? path.join(here, '..', 'client.js')
const source = await readFile(target, 'utf8')

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p))

if (!CHROME) {
  console.log('paint check skipped: no Chrome found')
  process.exit(0)
}

// ---- palette: the CSS template interpolates ${tokenBlock(DARK)} -----------------
const darkStart = source.indexOf('const DARK = {')
const darkEnd = source.indexOf('\n    }', darkStart)
const DARK = Object.fromEntries(
  [...source.slice(darkStart, darkEnd).matchAll(/'([^']+)':\s*'([^']*)'/g)].map((m) => [m[1], m[2]]),
)

const cssStart = source.indexOf('const CSS = `') + 'const CSS = `'.length
const cssEnd = source.indexOf('`\n', cssStart)
let css = source.slice(cssStart, cssEnd)
if (cssEnd < 0) {
  console.error('paint check: css block not found')
  process.exit(1)
}
css = css.replace('${tokenBlock(DARK)}', '')
css = css.replace(/\$\{MARKER\}/g, 'data-dsh-theme-zzz')

const tokens = 'html[data-dsh-theme-zzz]{' +
  Object.entries(DARK).map(([k, v]) => `${k}:${v} !important;`).join('') + '}'

// ---- cases ---------------------------------------------------------------------
// [surface, keyClass, label, forcedState, expected]
// expected fields: bg (rgb string), fg (rgb string), and optionally radius.
const P = (r, g, b) => `rgb(${r}, ${g}, ${b})`
const INK = P(11, 11, 11)
const LABEL = P(247, 247, 247)
const DIMLABEL = P(220, 220, 220)
const YELLOW = P(252, 221, 0)
const ONYELLOW = P(16, 16, 16)
const RED = P(200, 24, 0)
const REDLABEL = P(255, 97, 82)
const QUIET = P(28, 28, 28)
const MUTED = P(43, 43, 43)
const FAINT = P(125, 125, 125)

const SURFACES = {
  dialog: '<div role="dialog" class="host">',
  glass: '<div role="dialog" class="host"><div class="glassRow" data-zzz-glass>',
  plugin: '<div data-dsh-plugin><div class="host">',
}

const CASES = [
  ['dialog', 'zGbnIq_primaryButton', 'rest', { bg: INK, fg: LABEL, radius: '8px' }],
  ['dialog', 'zGbnIq_primaryButton zzz-h', 'hover', { bg: YELLOW, fg: ONYELLOW }],
  ['dialog', 'zGbnIq_secondaryButton', 'rest', { bg: 'rgba(0, 0, 0, 0)', fg: P(234, 234, 234) }],
  ['dialog', 'zGbnIq_secondaryButton zzz-h', 'hover', { bg: QUIET, fg: LABEL }],
  ['dialog', 'zGbnIq_dangerButton', 'rest', { bg: 'rgba(0, 0, 0, 0)', fg: REDLABEL }],
  ['dialog', 'zGbnIq_dangerButton zzz-h', 'hover', { bg: RED, fg: LABEL }],
  ['dialog', 'zGbnIq_iconButtonDanger zzz-h', 'hover', { bg: RED, fg: LABEL }],
  ['dialog', 'zGbnIq_addButton', 'rest', { bg: 'rgba(0, 0, 0, 0)', fg: P(234, 234, 234), radius: '8px' }],
  ['dialog', 'zGbnIq_addButton zzz-h', 'hover', { bg: YELLOW, fg: ONYELLOW }],
  // the design-system confirm key: class carries both _button_ and _primary_, which the
  // generic _button recipe used to claim (dark plate + black text on hover)
  ['dialog', 'X_button_1ulci_2 X_primary_1ulci_36 X_md_1ulci_23 X_confirmAction_cjd8z_71', 'rest',
    { bg: INK, fg: LABEL, fill: LABEL }],
  ['dialog', 'X_button_1ulci_2 X_primary_1ulci_36 X_md_1ulci_23 X_confirmAction_cjd8z_71 zzz-h', 'hover',
    { bg: YELLOW, fg: ONYELLOW, fill: ONYELLOW }],
  ['dialog', 'X_button_1rv3m_2 X_sm_1rv3m_28', 'rest', { bg: INK, fg: DIMLABEL }],
  ['dialog', 'X_button_1rv3m_2 X_sm_1rv3m_28 zzz-h', 'hover', { bg: YELLOW, fg: ONYELLOW }],
  // the surface the editor lives on: a settings row tagged as glass
  ['glass', 'zGbnIq_primaryButton', 'rest', { bg: INK, fg: LABEL }],
  ['glass', 'zGbnIq_secondaryButton zzz-h', 'hover', { bg: QUIET, fg: LABEL }],
  ['glass', 'zGbnIq_dangerButton zzz-h', 'hover', { bg: RED, fg: LABEL }],
  ['glass', 'zGbnIq_addButton zzz-h', 'hover', { bg: YELLOW, fg: ONYELLOW }],
  ['glass', 'X_button_1rv3m_2 X_sm_1rv3m_28 zzz-h', 'hover', { bg: YELLOW, fg: ONYELLOW }],
  // plugin panels keep their own rows but the theme's keys must still read right
  ['plugin', 'zGbnIq_dangerButton zzz-h', 'hover', { bg: RED, fg: LABEL }],
]

// ---- floating surfaces ----------------------------------------------------------
// A popup that goes opaque loses the blur it asks for (that is how the menus ended up
// looking like solid plates while still declaring a backdrop-filter). Assert both: the
// fill keeps some transparency, and the blur is actually present.
const FLOATS = [
  // The real DOM puts role=tooltip ON the element that also carries a _bubble_ class,
  // and the preview card is portaled as body > span > div[role=button]. Both shapes are
  // reproduced here: the previous mocks put the role on a wrapper, which is why the
  // card recipe slipped through twice.
  ['tooltip', '<div id="f0" class="_bubble_44yfq_1" role="tooltip">提示</div>'],
  ['menu', '<div id="f1" role="menu"><div>菜单项</div></div>'],
  ['listbox', '<div id="f2" role="listbox"><div>选项</div></div>'],
  ['team panel', '<div id="f3" data-team-panel="true"><div>成员</div></div>'],
  ['third-party menu', '<div id="f4" class="dshwv-menu"><div>菜单</div></div>'],
  ['preview card', '<span id="f5"><div class="_card_44yfq_7" role="button">预览</div></span>'],
]

const forced = css
  .replace(/:hover/g, '.zzz-h')
  .replace(/:focus-visible/g, '.zzz-f')
  .replace(/:focus(?![-\w])/g, '.zzz-f')

const rows = []
for (const [surface, cls, label, expect] of CASES) {
  const open = SURFACES[surface]
  const depth = (open.match(/<div/g) ?? []).length
  const body =
    `${open}<div class="host"><button class="${cls}" type="button"><span>确定</span></button></div>` +
    '</div>'.repeat(depth) + '</div>'
  rows.push({ surface, cls, label, expect, body })
}

const markup = rows
  .map(
    (r, i) =>
      `<section id="s${i}">${r.body}</section>`,
  )
  .join('\n')

const probe = `
const out = []
for (const row of window.__rows) {
  const btn = document.querySelector('#s' + row.i + ' button')
  if (!btn) { out.push({ ...row, error: 'not found' }); continue }
  const cs = getComputedStyle(btn)
  out.push({
    i: row.i,
    surface: row.surface,
    cls: row.cls,
    label: row.label,
    expect: row.expect,
    got: { bg: cs.backgroundColor, fg: cs.color, radius: cs.borderRadius, fill: cs.webkitTextFillColor },
  })
}
document.documentElement.setAttribute('data-out', JSON.stringify(out))
const floatOut = window.__floats.map((name, i) => {
  const root = document.getElementById('f' + i)
  const semantic = '[role=tooltip],[role=menu],[role=listbox],[role=button],[data-team-panel],[class*=dshwv-menu]'
  const el = !root ? null
    : root.matches(semantic) ? root
    : (root.querySelector(semantic) || root.firstElementChild)
  if (!el) return { name, error: 'not found' }
  const cs = getComputedStyle(el)
  return {
    name,
    bg: cs.backgroundColor,
    blur: cs.backdropFilter || cs.webkitBackdropFilter || 'none',
    border: cs.borderTopWidth,
    radius: cs.borderRadius,
  }
})
document.documentElement.setAttribute('data-floats', JSON.stringify(floatOut))
const cb = (id) => document.getElementById(id)
const cbox = (el) => { const cs = getComputedStyle(el); return { bg: cs.backgroundColor, border: cs.borderTopWidth, radius: cs.borderRadius, width: el.getBoundingClientRect().width } }
document.documentElement.setAttribute('data-cb', JSON.stringify({
  rest: cbox(cb('cb-in')), on: cbox(cb('cb-in-on')),
  mark: getComputedStyle(cb('cb-mark')).color,
}))
`

const HOST_CSS = `
.CeB8Fa_checkbox{color:var(--dsw-alias-label-primary);cursor:pointer;align-items:center;gap:8px;font-size:14px;line-height:20px;display:inline-flex}
.CeB8Fa_control{flex:none;display:inline-flex;position:relative}
.CeB8Fa_checkbox input{appearance:none;box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-1);width:16px;height:16px;flex:none;margin:0}
.CeB8Fa_checkbox input:checked,.CeB8Fa_checkbox input:indeterminate{border-color:var(--dsw-alias-button-primary-fill);background:var(--dsw-alias-button-primary-fill)}
.CeB8Fa_mark{visibility:hidden;width:12px;height:12px;color:var(--dsw-alias-label-primary-foreground);margin:auto;display:flex;position:absolute;inset:0}
.CeB8Fa_checkbox input:checked:not(:indeterminate)+.CeB8Fa_mark{visibility:visible}
:root{--dsw-static-neutral-bluish-1000:#0f1115;--dsw-radius-xs:4px}
`

const page = `<!doctype html><html data-dsh-theme-zzz><head><meta charset="utf-8">
<style>${tokens}</style>
<style>${HOST_CSS}</style>
<style>${css}</style>
<style>${forced}</style>
<style>
  html[data-dsh-theme-zzz] body{margin:0;background:#131313;font:14px sans-serif}
  .host{padding:12px}
  .host button{margin:6px 0}
</style>
</head><body>
${markup}
${FLOATS.map(([, h]) => h).join('\n')}
<div role="dialog" class="host" id="cb-dialog">
  <label class="CeB8Fa_checkbox" id="cb1"><span class="CeB8Fa_control"><input type="checkbox" id="cb-in"><span class="CeB8Fa_mark" id="cb-mark"></span></span></label>
  <label class="CeB8Fa_checkbox"><span class="CeB8Fa_control"><input type="checkbox" id="cb-in-on" checked><span class="CeB8Fa_mark" id="cb-mark-on"></span></span></label>
</div>
<script>window.__floats = ${JSON.stringify(FLOATS.map(([name]) => name))}
window.__rows = ${JSON.stringify(rows.map((r, i) => ({ i, surface: r.surface, cls: r.cls, label: r.label, expect: r.expect })))}
${probe}</script>
</body></html>`

const dir = mkdtempSync(path.join(tmpdir(), 'zzz-paint-'))
const file = path.join(dir, 'paint.html')
writeFileSync(file, page, 'utf8')

let dump = ''
try {
  dump = execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--user-data-dir=${path.join(dir, 'profile')}`,
      '--virtual-time-budget=2500',
      '--dump-dom',
      'file:///' + file.replace(/\\/g, '/'),
    ],
    { encoding: 'utf8', timeout: 90_000 },
  )
} catch (error) {
  console.error('paint check: chrome failed to render', error.message)
  rmSync(dir, { recursive: true, force: true })
  process.exit(1)
}
rmSync(dir, { recursive: true, force: true })

const match = dump.match(/data-out="([^"]*)"/)
if (!match) {
  console.error('paint check: the page produced no measurement (stylesheets dropped?)')
  process.exit(1)
}
const decoded = match[1]
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')

const results = JSON.parse(decoded)
const problems = []
const pad = (s, n) => String(s).padEnd(n)
console.log(pad('surface', 9) + pad('key', 40) + pad('state', 7) + 'measured')
for (const r of results) {
  const got = r.got ?? {}
  const line = `${pad(r.surface, 9)}${pad(r.cls, 40)}${pad(r.label, 7)}${got.bg} / ${got.fg}`
  let bad = false
  if (r.error) {
    bad = true
  } else {
    for (const k of ['bg', 'fg', 'fill', 'radius']) {
      if (r.expect[k] !== undefined && got[k] !== r.expect[k]) bad = true
    }
  }
  console.log((bad ? 'x ' : '  ') + line)
  if (bad) {
    const want = Object.entries(r.expect)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ')
    problems.push(`${r.surface}/${r.cls}/${r.label} -> got bg=${got.bg} fg=${got.fg} fill=${got.fill} radius=${got.radius}; want ${want}`)
  }
}

// floats: translucent background (alpha < 1) + a real blur
const floatMatch = dump.match(/data-floats="([^"]*)"/)
if (!floatMatch) {
  problems.push('floats: no measurement')
} else {
  const decode = (v) =>
    v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  const floats = JSON.parse(decode(floatMatch[1]))
  console.log('')
  console.log(pad('float', 18) + pad('fill', 30) + 'blur')
  for (const f of floats) {
    const alphaMatch = /rgba\([^)]*,\s*([0-9.]+)\)/.exec(f.bg ?? '')
    const alpha = alphaMatch ? Number(alphaMatch[1]) : f.bg === 'transparent' ? 0 : 1
    const blurred = /blur\(/.test(f.blur ?? '')
    const bad = f.error || alpha >= 1 || !blurred || f.border !== '0px'
    console.log((bad ? 'x ' : '  ') + pad(f.name, 18) + pad(f.bg ?? '-', 30) + (f.blur ?? '-'))
    if (bad) {
      problems.push(
        `${f.name} -> bg=${f.bg} blur=${f.blur} border=${f.border}; want a translucent fill, a blur and no border`,
      )
    }
  }
}

{
  const m = dump.match(/data-cb="([^"]*)"/)
  if (!m) {
    problems.push('checkbox: no measurement')
  } else {
    const v = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    const cb = JSON.parse(v)
    console.log('')
    console.log(`checkbox rest: bg=${cb.rest.bg} border=${cb.rest.border} w=${cb.rest.width}; on: bg=${cb.on.bg}; mark=${cb.mark}`)
    const bad = (x) => x.bg === 'rgba(0, 0, 0, 0)' || parseFloat(x.border) <= 0 || x.width < 14
    if (bad(cb.rest)) problems.push('checkbox rest invisible: ' + JSON.stringify(cb.rest))
    if (bad(cb.on)) problems.push('checkbox checked invisible: ' + JSON.stringify(cb.on))
  }
}

if (problems.length) {
  console.log('')
  console.log('FAILED:')
  for (const p of problems) console.log('- ' + p)
  process.exit(1)
}
console.log('')
console.log(`paint: ${results.length} key/surface/state cases match the token layer`)
