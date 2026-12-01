/** True when giving service `key` these dependencies would make a loop (A needs B needs A). */
export function createsCycle(services: { key: string; depends_on: string[] }[], key: string, dependsOn: string[]): boolean {
  const graph = new Map(services.map((s) => [s.key, s.depends_on]));
  graph.set(key, dependsOn);
  const seen = new Set<string>();
  const stack = [...dependsOn];
  while (stack.length) {
    const next = stack.pop()!;
    if (next === key) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    stack.push(...(graph.get(next) ?? []));
  }
  return false;
}
