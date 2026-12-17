const routesByIndex = new Map<number, string>()

export function recordRoute(index: number, path: string, action: 'PUSH' | 'POP' | 'REPLACE') {
  if (action === 'PUSH') {
    for (const previousIndex of routesByIndex.keys()) {
      if (previousIndex >= index) routesByIndex.delete(previousIndex)
    }
  }
  if (action === 'REPLACE') routesByIndex.delete(index)
  routesByIndex.set(index, path)
}

export function previousNonEventOverviewIndex(index: number): number | null {
  for (let previousIndex = index - 1; previousIndex >= 0; previousIndex -= 1) {
    const path = routesByIndex.get(previousIndex)?.split(/[?#]/, 1)[0]
    if (path && !/^\/events\/(?!new(?:\/|$))[^/]+\/?$/.test(path)) return previousIndex
  }
  return null
}

export function previousNonEventWorkflowIndex(index: number, eventId: string): number | null {
  const eventPath = `/events/${eventId}`
  for (let previousIndex = index - 1; previousIndex >= 0; previousIndex -= 1) {
    const path = routesByIndex.get(previousIndex)?.split(/[?#]/, 1)[0]
    if (path && path !== eventPath && !path.startsWith(`${eventPath}/`)) return previousIndex
  }
  return null
}
