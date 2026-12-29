// Browser-local profile & backup storage for WebAK980v2.

import type { ProfileState } from '../protocol/codecs.ts'

const STORAGE_KEY = 'webak980v2.profiles.v1'
const BACKUP_KEY = 'webak980v2.backups.v1'

export function defaultProfile(name: string): ProfileState {
  if (name === 'Gaming') {
    return {
      name,
      lighting: { effect: 15, rgb: [255, 92, 56], colorful: false, brightness: 5, speed: 4, direction: 0 },
      perKey: {
        39: [255, 80, 60], // W
        56: [255, 80, 60], // A
        57: [255, 80, 60], // S
        58: [255, 80, 60], // D
        1: [255, 190, 60], // Esc
        94: [70, 180, 255], // Space
      },
      keymapTop: {},
      keymapFn: {},
      macros: [],
      system: { sleep: 3, level: 1, fnToggle: false },
      theme: 'black',
    }
  }
  if (name === 'Coding') {
    return {
      name,
      lighting: { effect: 7, rgb: [91, 232, 174], colorful: false, brightness: 4, speed: 2, direction: 0 },
      perKey: {},
      keymapTop: {},
      keymapFn: {},
      macros: [],
      system: { sleep: 2, level: 2, fnToggle: false },
      theme: 'studio',
    }
  }
  return {
    name,
    lighting: { effect: 11, rgb: [255, 184, 90], colorful: true, brightness: 4, speed: 3, direction: 0 },
    perKey: {},
    keymapTop: {},
    keymapFn: {},
    macros: [],
    system: { sleep: 2, level: 2, fnToggle: false },
    theme: 'studio',
  }
}

export function loadProfiles(): Record<string, ProfileState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, ProfileState>
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        return parsed
      }
    }
  } catch {
    // fallback to defaults
  }
  return {
    Default: defaultProfile('Default'),
    Gaming: defaultProfile('Gaming'),
    Coding: defaultProfile('Coding'),
  }
}

export function saveProfiles(profiles: Record<string, ProfileState>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles))
  } catch {
    // ignore storage quota errors
  }
}

export type BackupRecord = {
  id: string
  at: string
  note: string
  profile: ProfileState
}

export function loadBackups(): BackupRecord[] {
  try {
    const raw = localStorage.getItem(BACKUP_KEY)
    return raw ? (JSON.parse(raw) as BackupRecord[]) : []
  } catch {
    return []
  }
}

export function addBackup(profile: ProfileState, note: string): BackupRecord {
  const list = loadBackups()
  const rec: BackupRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    note,
    profile: structuredClone(profile),
  }
  list.unshift(rec)
  const trimmed = list.slice(0, 20)
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(trimmed))
  } catch {
    // ignore
  }
  return rec
}

export function deleteBackup(id: string): BackupRecord[] {
  const next = loadBackups().filter(b => b.id !== id)
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
  return next
}
