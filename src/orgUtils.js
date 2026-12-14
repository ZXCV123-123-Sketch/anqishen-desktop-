export function buildOrganizationIndex(tree = []) {
  const nodeIndex = {}
  const parentIndex = {}

  const walk = (nodes, parent = null) => {
    nodes.forEach((node) => {
      nodeIndex[node.id] = node
      parentIndex[node.id] = parent
      if (node.children?.length) walk(node.children, node)
    })
  }

  walk(tree)
  return { nodeIndex, parentIndex }
}

export function resolveDepartment(node, nodeIndex, parentIndex, rootNode) {
  if (!node) return rootNode
  let current = node
  while (current && current.kind !== 'department' && current.kind !== 'company') {
    current = parentIndex[current.id]
  }
  return current || rootNode
}

export function collectMembers(node) {
  if (!node) return []
  if (node.kind === 'employee' || node.kind === 'device') return [node]
  return (node.children || []).flatMap(collectMembers)
}

export function findFirstTerminal(tree = []) {
  for (const node of tree) {
    if (node.kind === 'employee' || node.kind === 'device') return node
    const nested = findFirstTerminal(node.children || [])
    if (nested) return nested
  }
  return null
}
export function collectTerminalNodes(node) {
  if (!node) return []
  if (node.kind === 'account') {
    return node.currentDeviceId ? [{
      id: node.currentDeviceId,
      name: node.currentDeviceName || node.name,
      employeeName: node.name,
      departmentName: node.departmentName || null,
      ip: node.ip || null,
      online: Boolean(node.online),
      os: node.os || null,
      kind: 'device',
    }] : []
  }
  if (node.kind === 'employee' || node.kind === 'device') return [node]
  return (node.children || []).flatMap(collectTerminalNodes)
}
