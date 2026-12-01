export function includeCurrentReferences(options, currentIds = []) {
  const currentIdSet = new Set(currentIds.filter(Boolean))
  return options.filter((option) => option.active || currentIdSet.has(option.id))
}

export function relationshipLabel(label, active) {
  return active ? label : `${label} (Inactive)`
}
