import { Building2, Hash, Monitor, ShieldCheck, UserRound } from 'lucide-react'

export default function EmployeeAccountDetailPage({ account, onManage }) {
  return (
    <section className="account-detail-page">
      <header className="account-detail-head"><span><ShieldCheck size={18} /></span><div><h2>{account.name}</h2><p>员工账号 · @{account.account}</p></div><button type="button" onClick={onManage}>管理员工账号</button></header>
      <div className="account-detail-grid">
        <div className="account-detail-card"><UserRound size={20} /><span><small>员工姓名</small><b>{account.name}</b></span></div>
        <div className="account-detail-card"><Hash size={20} /><span><small>员工编号</small><b>{account.employeeNo || '未设置'}</b></span></div>
        <div className="account-detail-card"><Building2 size={20} /><span><small>所属部门</small><b>{account.departmentName || '未分组'}</b></span></div>
        <div className="account-detail-card"><Monitor size={20} /><span><small>当前电脑</small><b>{account.currentDeviceName || '尚未登录桌面端'}</b></span></div>
      </div>
      <div className="account-device-panel">
        <div className="account-device-head"><div><strong>当前电脑自动识别</strong><span>员工账号无需管理员预先绑定设备</span></div><em>{account.departmentName || '未分组'}</em></div>
        {account.currentDeviceName ? (
          <div className="account-device-row"><span><Monitor size={20} /></span><div><b>{account.currentDeviceName}</b><small>{account.os || '电脑信息待采集'}</small></div><em className={account.online ? 'is-online' : 'is-offline'}>{account.online ? '在线' : '离线'}</em><small>{account.ip || '暂无 IP'}</small></div>
        ) : (
          <div className="account-device-empty"><Monitor size={24} /><strong>登录桌面程序后自动获取</strong><span>员工登录后由本机 Agent 识别当前电脑并自动上报，账号本身不固定关联设备。</span></div>
        )}
      </div>
    </section>
  )
}
