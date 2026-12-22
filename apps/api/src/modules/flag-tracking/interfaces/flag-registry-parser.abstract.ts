import type { IRegistryPatchFile, IRegistryFlagChanges } from './flag-tracking.interfaces'

export abstract class IFlagRegistryParser {
  abstract parseRegistry(content: string): Set<string>
  abstract parsePullRequestFiles(files: IRegistryPatchFile[], registryPath: string): IRegistryFlagChanges
}
