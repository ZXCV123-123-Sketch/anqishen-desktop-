const escapeCsv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`

export function downloadCsv(filename, headers, rows) {
  const content = '\uFEFF' + [
    headers.map(escapeCsv).join(','),
    ...rows.map((row) => row.map(escapeCsv).join(',')),
  ].join('\r\n')
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportClientRows(name, clients) {
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
  downloadCsv(`${name}-客户端信息-${timestamp}.csv`, ['客户端名', '所在部门', '本地IP地址', '接入IP', 'MAC地址', '操作系统', '客户端版本', '状态'], clients.map((row) => [
    row.clientName, row.department, row.localIp, row.accessIp, row.mac, row.os, row.version, row.status,
  ]))
}

export function exportDepartmentTree(tree) {
  const rows = []
  const walk = (node, depth = 0) => {
    if (node.kind === 'department') rows.push([node.name, node.count || '', depth === 0 ? '顶级岗位' : '下级岗位'])
    ;(node.children || []).forEach((child) => {
      if (child.kind === 'department') walk(child, depth + 1)
    })
  }
  tree.forEach((node) => walk(node, 0))
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
  downloadCsv(`组织架构-${timestamp}.csv`, ['岗位名称', '在线/总数', '层级'], rows)
}
