export function splitRegistryPath(registryPath: string): string[] {
  return registryPath
    .split(',')
    .map((path) => path.trim())
    .filter((path) => path.length > 0)
}

export function isRegistryFile(filename: string, registryPath: string): boolean {
  return splitRegistryPath(registryPath).some((path) =>
    path.endsWith('/') ? filename.startsWith(path) : filename === path,
  )
}
