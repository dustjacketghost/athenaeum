#!/usr/bin/env node
// Fork-only: turns the drawings named in choices.json into icons.json, the copy apply.mjs draws
// from, so a build never downloads anything. Run it by hand after changing choices.json:
//
//   npm pack @iconify/json   (then unpack it)
//   node client/fork-icons/make-icons.mjs <unpacked folder>/json
//   npx prettier --write client/fork-icons

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const WEIGHT = 1.5
// Drawings made for the fork itself (drawn.json), such as a filled icon Hads picked, redrawn as a line.
const DRAWN_PREFIX = 'athenaeum'
const HERE_DIR = dirname(fileURLToPath(import.meta.url))
// Families already drawn at the fork's line weight. Others are thinned to it.
const NATIVE_FAMILIES = new Set(['hugeicons', 'solar', 'iconoven', DRAWN_PREFIX])
const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon'])
const INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule']
const GEOMETRY = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points']
const TAG = /<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g
const ATTRIBUTE = /([\w:-]+)="([^"]*)"/g

/**
 * One drawing as flat Lucide nodes. Lines in the text colour carry no colour or weight of their
 * own, so they follow the <svg> the website renders: a filled star still fills, and a place that
 * asks for a bolder icon still gets one.
 */
export function toNodes(id, body) {
  const family = id.split(':')[0]
  const nodes = []
  const stack = [{}]
  let rest = body
  for (const [whole, closing, tag, rawAttributes, selfClosing] of body.matchAll(TAG)) {
    rest = rest.replace(whole, '')
    if (closing) {
      stack.pop()
      continue
    }
    const own = Object.fromEntries([...rawAttributes.matchAll(ATTRIBUTE)].map(([, name, value]) => [name, value]))
    const unknown = Object.keys(own).filter((name) => !INHERITED.includes(name) && !GEOMETRY.includes(name))
    if (unknown.length) throw new Error(`${id}: cannot convert attribute ${unknown.join(', ')}`)
    const inherited = { ...stack.at(-1), ...Object.fromEntries(INHERITED.filter((name) => name in own).map((name) => [name, own[name]])) }
    if (tag === 'g') {
      if (!selfClosing) stack.push(inherited)
      continue
    }
    if (!SHAPES.has(tag)) throw new Error(`${id}: cannot convert <${tag}>`)
    nodes.push([tag, shapeAttributes(id, family, own, inherited)])
  }
  if (rest.trim() || stack.length !== 1) throw new Error(`${id}: could not read the drawing`)
  return nodes
}

function shapeAttributes(id, family, own, inherited) {
  const out = Object.fromEntries(GEOMETRY.filter((name) => name in own).map((name) => [name, own[name]]))
  const fill = inherited.fill ?? 'currentColor'
  const stroke = inherited.stroke ?? 'none'
  for (const [name, value] of [
    ['fill', fill],
    ['stroke', stroke],
  ]) {
    if (value !== 'none' && value !== 'currentColor') throw new Error(`${id}: ${name}="${value}" is not the text colour`)
  }
  if (fill === 'currentColor') out.fill = 'currentColor'
  if (stroke === 'none') {
    out.stroke = 'none'
  } else {
    let weight = Number(inherited['stroke-width'] ?? 1)
    if (!NATIVE_FAMILIES.has(family) && weight >= 1.7 && weight <= 2.3) weight = WEIGHT
    if (weight !== WEIGHT) out['stroke-width'] = weight
    for (const [name, initial] of [
      ['stroke-linecap', 'butt'],
      ['stroke-linejoin', 'miter'],
    ]) {
      const value = inherited[name] ?? initial
      if (value !== 'round') out[name] = value
    }
  }
  for (const name of ['fill-rule', 'clip-rule']) if (inherited[name]) out[name] = inherited[name]
  return out
}

function readDrawing(jsonDir, sets, id) {
  const [family, name] = id.split(':')
  const file = family === DRAWN_PREFIX ? join(HERE_DIR, 'drawn.json') : join(jsonDir, `${family}.json`)
  if (!sets.has(family)) sets.set(family, JSON.parse(readFileSync(file, 'utf8')))
  const set = sets.get(family)
  const alias = set.aliases?.[name]
  if (alias && Object.keys(alias).some((key) => key !== 'parent')) throw new Error(`${id}: is a flipped or rotated copy`)
  const icon = set.icons[alias ? alias.parent : name]
  if (!icon) throw new Error(`${id}: no such drawing`)
  const size = [icon.width ?? set.width, icon.height ?? set.height, icon.left ?? 0, icon.top ?? 0]
  if (size.join() !== '24,24,0,0') throw new Error(`${id}: is not drawn on a 24 grid`)
  return icon.body
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = dirname(fileURLToPath(import.meta.url))
  const jsonDir = process.argv[2]
  if (!jsonDir) {
    console.error('usage: node make-icons.mjs <@iconify/json folder>/json')
    process.exit(1)
  }
  const choices = JSON.parse(readFileSync(join(here, 'choices.json'), 'utf8'))
  const ids = [...new Set([choices.icons, choices.extra, choices.solid].flatMap(Object.values))].sort()
  const sets = new Map()
  const icons = Object.fromEntries(ids.map((id) => [id, toNodes(id, readDrawing(jsonDir, sets, id))]))
  writeFileSync(join(here, 'icons.json'), `${JSON.stringify(icons, null, 2)}\n`)
  console.log(`[fork.icons.make] [end] drawings=${ids.length} - wrote icons.json`)
}
