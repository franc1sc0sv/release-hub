import { Injectable } from '@nestjs/common'
import { IFlagRegistryParser } from '../interfaces/flag-registry-parser.abstract'
import type { IRegistryPatchFile, IRegistryFlagChanges } from '../interfaces/flag-tracking.interfaces'
import { isRegistryFile } from './registry-paths'

const FLAG_PATTERN = /(?:^|(?<![=!])=|[:,[{|])\s*(['"])([A-Za-z][\w-]{2,127})\1/gm

function extractKeys(text: string): Set<string> {
  const keys = new Set<string>()
  for (const match of text.matchAll(FLAG_PATTERN)) {
    const key = match[2]
    if (key) keys.add(key)
  }
  return keys
}

@Injectable()
export class FlagRegistryParser extends IFlagRegistryParser {
  parseRegistry(content: string): Set<string> {
    return extractKeys(content)
  }

  parsePullRequestFiles(files: IRegistryPatchFile[], registryPath: string): IRegistryFlagChanges {
    const added = new Map<string, string>()
    const removed = new Map<string, string>()

    for (const { filename, patch } of files) {
      if (patch === null || !isRegistryFile(filename, registryPath)) continue

      for (const line of patch.split('\n')) {
        const target = line.startsWith('+') ? added : line.startsWith('-') ? removed : null
        if (!target) continue
        for (const key of extractKeys(line.slice(1))) target.set(key, filename)
      }
    }

    for (const key of [...added.keys()]) {
      if (removed.delete(key)) added.delete(key)
    }

    return { added, removed }
  }
}
