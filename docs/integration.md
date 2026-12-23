# 只读数据接入约定

这是本应用定义的本地文件约定。它不代表外部表格、助手或消息系统已经提供相应接口。集成前须先确定授权应用、字段、人员范围、主写方、允许延迟及撤权处理。

## 选择一种数据来源

- 独立模式由服务端 SQLite 保存客户、订单、节点、操作记录和幂等请求。客户 ID 不随名称变化。独立库不向外同步，不在外部主表已启用写入时另开一份可写副本。
- 快照模式只读。授权的私有适配程序从现有主表及已确认的拆料、派单结果生成规范化事件文件。工作台只读本机文件，不调用第三方。无法取得事件历史、客户唯一标识、审核证据或人员映射时，先解决映射，不可伪造确认事件。不能无损映射的单据应由源端负责人核对。
- 应用没有外部写入或自动重试队列。后续若要回写，需另行选择唯一写入方、稳定业务键、回执和对账策略。未接通前不把提醒记为已发送。禁止把测试资料写入生产数据源。

## 文件格式

参照 [虚构样例](../examples/snapshot.json)。示例中的人员 ID 为 `sales`、`planner`、`buyer`、`sample`。生产需私下配置各自的真实授权映射，禁止把示例当作生产数据。可在不连任何外部系统的情况下运行 `node --test test/board.test.js` 检查样例。

1. 传入 UTF-8 JSON，根对象有 `version: 1`、`syncedAt` 和完整 `events` 数组。时间使用标准 UTC 毫秒字符串，如 `2026-03-01T04:30:00.000Z`。业务日按北京时间。
2. 每条记录包含 `eventId`、`actorId`、`at`、`action`。按发生时间升序排列，时间不得晚于同步时间。事件键使用 1 到 100 个英文字母、数字、点、冒号、下划线或连字符。建议将来源消息和动作转换为稳定的本地业务键，两个入口处理同一动作时必须相同。避免传入原始消息、外部标识和权限凭据。
3. 用户由 `actorId` 映射，按实际执行人记账。只参与业务的人员可设为禁登。创建客户或订单时其事件键即实体 ID，编辑必须引用已有 ID 和当前整数 `version`。每次创建从 1 开始，每次成功修改增加 1。同键同操作者同内容只处理一次，同键冲突或任一条校验失败时整份文件不可用。无最后写入覆盖。
4. 授权方先在同一持久卷生成完整临时文件，检查后原子替换 `SNAPSHOT_FILE`。失败保留最后有效版本并在源端告警。前端每分钟尝试刷新本机视图，后台标签、操作面板或筛选编辑中暂停。页面展示文件中的最近同步时间，读取失败时显示失败并停止导出，已打开页面可能暂留上次数据。文件陈旧但仍可解析时由同步方按批准的时效监控，不假定已实时更新。
5. 每次读取都会从头重放事件，仅适用于小规模试运行。验证失败时 `healthz` 与已登录的 `api/state` 返回 503。恢复上一次已知有效的快照或修正映射后重新请求。授权撤销时先停止访问，清理相应账号并重启，重新生成裁剪后的快照。

## 动作

下表为本地 `action` 的字段。手工提交 `POST api/action` 采用同样字段并附独立的 `requestId`。快照模式禁止该写接口。时间、操作者、身份由服务端会话确定。HTTP 新建对象由服务端分配 ID。

| type | 主要参数 |
|---|---|
| customer | name，code 和 note 可选，管理者新建需指定 salesId。编辑加 id、version |
| draft | no、kind（sample 或 bulk）、title、qty、customerId、plannerId、delivery、splitDue。选填 style、note。大货复核前须补 color、material、size、logoRequest、payment（先付后发、先发后付、待定）、split 布尔值，分批时 batches 为 2 至 30 个升序交期，末批等于 delivery。样品转大货另传 sampleId 及 approved、ordered 均为 true |
| review、publish | id、version、confirm 为 true。依次进行。return 可将已复核退回草稿 |
| plan | id、version、buyerId、producerId、materials、lineDue、packDue、shipDue。materials 每项含 name、specs 字符串数组、due、self 布尔值。工艺选填 logo、vendor、logoDue。需要验货时提供 inspectDue |
| advance | id、version、taskId、step。物料节点 m0、m1 等依次 buy、arrive、finish。其余节点 logo、line、photo、pack、inspect、ship 使用 finish，验货还需 passed 为 true |
| issue | id、version、taskId、message。当前经办人可登记异常，空消息解除 |
| remind | id、version、taskId、ownerId、due、message。只记录未发送文案，无外部副作用 |

本版排期约束为到料不晚于工艺，工艺不晚于上线或打版，随后包装、可选验货、发货和交货。日期用 `YYYY-MM-DD`。拆料节点固定为 `split`。材料可并行，全部交接后进入后续串行节点。已到待交接时接收人为当前负责人，沿用物料截止日。
