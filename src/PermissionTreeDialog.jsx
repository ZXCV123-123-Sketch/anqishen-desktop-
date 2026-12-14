import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { primaryNav } from './data'
import { moduleMenus } from './navigationData'
import { DialogShell } from './ManagementDialogs'

function TreeCheckbox({ checked, indeterminate = false, onChange, label, className = '' }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = indeterminate }, [indeterminate])
  return (
    <label className={`permission-tree-row ${className}`}>
      <input ref={ref} type="checkbox" checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  )
}

export default function PermissionTreeDialog({ allMenus: initialAllMenus = true, value = [], onSave, onClose }) {
  const groups = useMemo(() => primaryNav
    .map((primary) => ({
      id: primary.id,
      label: primary.label,
      items: [...new Set((moduleMenus[primary.id] || []).flatMap((group) => group.items))],
    }))
    .filter((group) => group.items.length), [])
  const allKeys = useMemo(() => groups.flatMap((group) => group.items.map((item) => `${group.id}:${item}`)), [groups])
  const [allMenus, setAllMenus] = useState(initialAllMenus)
  const [selected, setSelected] = useState(() => new Set(initialAllMenus ? allKeys : value))
  const [expanded, setExpanded] = useState(() => new Set(groups[0] ? [groups[0].id] : []))

  const toggleAll = (checked) => {
    setAllMenus(checked)
    setSelected(new Set(checked ? allKeys : []))
  }

  const toggleGroup = (group, checked) => {
    setAllMenus(false)
    setSelected((current) => {
      const next = new Set(current)
      group.items.forEach((item) => {
        const key = `${group.id}:${item}`
        if (checked) next.add(key)
        else next.delete(key)
      })
      return next
    })
  }

  const toggleItem = (key, checked) => {
    setAllMenus(false)
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const toggleExpanded = (groupId) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  return (
    <DialogShell className="permission-tree-modal" title="配置所拥有的功能权限" description="按菜单树配置该管理员可见的功能" onClose={onClose}>
      <div className="permission-tree-body">
        <div className="permission-tree-list">
          {groups.map((group) => {
            const selectedCount = group.items.filter((item) => selected.has(`${group.id}:${item}`)).length
            const isExpanded = expanded.has(group.id)
            return (
              <section className={`permission-tree-group${isExpanded ? ' is-expanded' : ''}`} key={group.id}>
                <div className="permission-tree-parent-row">
                  <button type="button" className="permission-tree-expander" aria-label={`${isExpanded ? '收起' : '展开'}${group.label}`} aria-expanded={isExpanded} onClick={() => toggleExpanded(group.id)}>
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                  <TreeCheckbox
                    className="is-group"
                    label={group.label}
                    checked={allMenus || selectedCount === group.items.length}
                    indeterminate={!allMenus && selectedCount > 0 && selectedCount < group.items.length}
                    onChange={(event) => toggleGroup(group, event.target.checked)}
                  />
                </div>
                {isExpanded && (
                  <div className="permission-tree-children">
                    {group.items.map((item) => {
                      const key = `${group.id}:${item}`
                      return <TreeCheckbox key={key} label={item} checked={allMenus || selected.has(key)} onChange={(event) => toggleItem(key, event.target.checked)} />
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
        <label className="permission-tree-all">
          <input type="checkbox" checked={allMenus} onChange={(event) => toggleAll(event.target.checked)} />
          允许使用所有功能
        </label>
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="primary" onClick={() => onSave({ allMenus, menuPermissions: allMenus ? [] : [...selected] })}>确定</button>
        </div>
      </div>
    </DialogShell>
  )
}