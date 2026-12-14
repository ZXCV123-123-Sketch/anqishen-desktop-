const normalizeHeader = (value) => String(value || '').trim().replace(/^\uFEFF/, '').toLowerCase()

const aliases = {
  departmentPath: ['部门路径', '部门', '部门名称', '组织路径', '组织架构'],
  clientName: ['客户端名称', '客户端名', '用户名称', '姓名', '员工姓名'],
  ip: ['ip地址', '本地ip地址', 'ip'],
  computerName: ['计算机名', '电脑名称', '主机名'],
  os: ['操作系统', '系统'],
}

function findColumn(headers, names) {
  return headers.findIndex((header) => names.includes(normalizeHeader(header)))
}

export function parseCsv(text) {
  const source = String(text || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"' && field.length === 0) {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      row.push(field)
      if (row.some((cell) => String(cell).trim())) rows.push(row)
      row = []
      field = ''
      if (char === '\r' && source[index + 1] === '\n') index += 1
    } else {
      field += char
    }
  }
  if (quoted) throw new Error('CSV 文件中存在未闭合的引号')
  row.push(field)
  if (row.some((cell) => String(cell).trim())) rows.push(row)
  return rows
}

export function parseOrganizationCsv(text) {
  const rows = parseCsv(text)
  if (rows.length < 2) throw new Error('CSV 文件没有可导入的数据')
  const headers = rows[0].map((header) => String(header).trim())
  const columns = {
    departmentPath: findColumn(headers, aliases.departmentPath),
    clientName: findColumn(headers, aliases.clientName),
    ip: findColumn(headers, aliases.ip),
    computerName: findColumn(headers, aliases.computerName),
    os: findColumn(headers, aliases.os),
  }
  if (columns.departmentPath < 0) throw new Error('CSV 缺少“部门路径”列')

  const parsed = rows.slice(1).map((cells, index) => ({
    line: index + 2,
    departmentPath: String(cells[columns.departmentPath] || '').trim(),
    clientName: columns.clientName >= 0 ? String(cells[columns.clientName] || '').trim() : '',
    ip: columns.ip >= 0 ? String(cells[columns.ip] || '').trim() : '',
    computerName: columns.computerName >= 0 ? String(cells[columns.computerName] || '').trim() : '',
    os: columns.os >= 0 ? String(cells[columns.os] || '').trim() : '',
  }))
  const firstInvalid = parsed.find((row) => !row.departmentPath)
  if (firstInvalid) throw new Error(`第 ${firstInvalid.line} 行缺少部门路径`)
  return parsed
}