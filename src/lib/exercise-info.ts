// Target muscles are not stored on the exercise catalogue yet, so they are
// inferred from the movement name. Heuristic only — refine when the catalogue
// carries real muscle data.

export function targetMusclesOf(name: string): string[] {
  const n = name.toLowerCase()
  if (n.includes('press') || n.includes('push')) return ['Chest', 'Shoulders', 'Triceps']
  if (n.includes('row') || n.includes('pull') || n.includes('swim'))
    return ['Upper back', 'Lats', 'Biceps']
  if (n.includes('squat')) return ['Quads', 'Glutes', 'Core']
  if (n.includes('bridge') || n.includes('dead') || n.includes('hinge'))
    return ['Glutes', 'Hamstrings', 'Lower back']
  if (n.includes('rotation') || n.includes('open book') || n.includes('thread'))
    return ['Thoracic spine', 'Obliques']
  if (n.includes('core') || n.includes('bird') || n.includes('plank')) return ['Core', 'Lower back']
  if (n.includes('swing') || n.includes('bound') || n.includes('pop-up'))
    return ['Glutes', 'Hamstrings', 'Shoulders']
  return ['Full body']
}
