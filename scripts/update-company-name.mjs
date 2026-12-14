import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync('server/data/anqishen.db')
db.prepare('UPDATE tenants SET name = ? WHERE id = ?').run('深圳市恪尽职守科技有限公司', 'company')
const tenant = db.prepare('SELECT id, name FROM tenants WHERE id = ?').get('company')
console.log(tenant)
db.close()
