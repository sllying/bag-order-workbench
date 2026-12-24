# 只读数据接入约定

订单操作在飞书完成，序单按账号展示已授权的进度。这里定义工作台读取的本地文件格式。仓库只提供虚构样例，未连接任何组织、消息系统或生产表。真实接入前须确认授权应用、字段、人员范围、同步时效和撤权处理。

## 选择一种数据来源

- 独立模式由服务端 SQLite 保存客户、订单、节点、操作记录和幂等请求。客户 ID 不随名称变化。独立库不向外同步，不在外部主表已启用写入时另开一份可写副本。
- 快照模式只读。优先使用当前状态文件（版本 2）。有完整历史事件时也可使用版本 1。工作台只读本机文件，不调用第三方、不写回订单，也不代发提醒。
- 两版文件都按服务端权限返回已发布订单。管理层最多看到待核对总数。未发布单据不会出现在详情、搜索、打印、导出或简报中。旧版独立库和演示模式仍可按原工作流操作。

## 版本 2 · 当前状态文件

[虚构样例](../examples/records.json) 包含五张已发布订单，覆盖七种岗位。运行 `node --test test/records.test.js` 可在内存中验证样例，无须连接飞书。

本地浏览器验收时，先在应用目录外准备独立测试目录与测试账号文件，账号格式见[运行说明](runtime.md)。将样例复制到仓库外的测试目录，给 `DATA_DIR`、`USERS_FILE`、`SNAPSHOT_FILE` 分别设置目录、账号文件和样例副本的绝对路径。使用 `APP_MODE=local` 和本机回环地址，不设置 `APP_ORIGIN`，移除 `ALLOW_WRITES`。运行 `npm start` 后用各自的测试账号登录。示例用到 `director`、`admin`、`planner`、`buyer`、`buyer2`、`sales`、`sales2`、`sample`、`workshop`，后缀 2 表示同岗位的第二人。不要复用演示数据库。

### 发布和范围

| 字段 | 约定 |
|---|---|
| `version`、`orders` | 版本固定为数字 2。订单数组可为空。每条记录须有唯一的本地映射键 `id`，不用单号或客户代号做主键。订单、任务和批次各自的键只用 1 至 100 个英文字母、数字、点、冒号、下划线或连字符。 |
| `syncedAt` | 来源实际更新时间，UTC 毫秒时间戳字符串，如 `2026-03-01T04:30:00.000Z`。未知可省略或填 `null`。网页读取时间不能代替来源时间。 |
| `pendingCount` | 上游明确统计的未确认发布总数，含文件中所有待核对行。未知时省略或填 `null`，只有明确为零才填 0。仅 `director`、`planner`、`admin` 收到此字段。优先在上游汇总，不传待核对行。 |
| `status`、`publicationRef` | 只有状态为 `published` 且提供有效发布依据键的记录进入看板。授权适配程序须核实人工确认，再提供与记录匹配的内部依据键。序单只校验格式，无法代替上游核实。依据键不返回浏览器。 |
| `publishedDay` | 明确发布的北京时间日期，未知时省略。不能以首次同步、建单、拆料或交付时间替代。 |

### 订单与经办人

- 正式单必填 `kind`（`sample` 或 `bulk`）。可提供 `no`、`title`、`style`、`category`、`qty`、`customerCode`、`customerName`、`color`、`material`、`size`、`logoRequest`、`note`、`delivery`、`splitDue`。业务日期按北京时间使用 `YYYY-MM-DD`。缺少数量和日期可省略，不以零或今日代填。
- `salesId`、`buyerId`、`plannerId` 引用本机名册中岗位一致的账号。业务、采购只见本人归属或获派订单，打版仅见样品，车间仅见大货，管理层看全部已发布单。未知或岗位不符的人员不参与个人分派，不能按姓名猜配。
- 客户全名、订单备注、尾款方式 `payment`、分批计划数量、数量差异提醒及分批尾款只给管理层和本单业务，工艺外协仅给管理层。大货累计产量 `producedQty` 可为零，未知时省略，仅供管理层、本单业务和车间查看。样品轮次 `round` 为已知正整数。没有来源依据就不生成历史或日报。
- 可选 `sourceUrl` 为原件链接，`sourceReaders` 为上游已确认可访问原件的本地账号 ID 数组。只有可见本单且被明确列出的用户才收到链接。仅接受 `https://<单一子域>.feishu.cn` 的 `/docx/<键>`、`/wiki/<键>`、`/file/<键>` 或 `/base/<键>` 单记录地址。单记录须含 `table` 和 `record` 参数，可另含 `view`。未授权、整表地址、额外参数或含凭据的链接均不显示。目标访问权限仍由来源系统校验。

### 节点与批次

1. `tasks` 按原单排列，每项含唯一 `id`，可提供 `ownerId`、`due`、`problem`、`active`、`doneAt`。只有明确 `active: true` 的节点参与当前待办。缺日期不算延期，缺负责人不指派。只有 `ship.doneAt` 明确时才视为已寄样或已发货。没有当前节点和交付证据的单据标为进度待核对。
2. 固定节点为 `split` 拆料、`logo` 工艺（可填 `vendor`）、`line` 打版或上线、`photo` 样品拍照、`pack` 包装、`inspect` 第三方验货、`ship` 寄样或发货。样品每日和大货隔日跟进仅从真实 `split.doneAt` 起算，页面提供人工跟进提示。
3. 物料节点用 `m` 加本地明细键，必填 `label`、规格数组 `specs` 和自办标记 `self`。同一物料多规格共用截止日。用 `boughtAt`、`arrivedAt`、`doneAt` 分别记录采购、到料、确认接收时间，格式同 `syncedAt`。到料前经办人为本单采购或自办排期人，到料后 `ownerId` 须对应打版或车间接收人，原采购可填 `procuredBy`。不能把到料当作接收。
4. 大货 `split: true` 时按批次顺序提供 `batchDetails` 数组。每批有唯一 `id`，可填计划日期 `date`、计划数量 `qty` 和 `paymentStatus`。同日多批仍分别显示。计划日已过、当日交货、早于计划上线或包装、末批与客户交期不符、已填全的数量合计不符均可提示核对。计划不能证明实发数量、剩余件数、尾款放行或逾期未发。

更新时由授权适配程序先校验临时文件，再在同一卷原子替换。重复记录键、无效日期或数量、节点同时进行和完成等结构错误会使整份文件不可用。此时健康检查和登录后的状态接口均返回 503，应核对映射并恢复上次有效文件。读到文件不证明数据实时，授权撤销后须停止访问、撤销账号并重新生成授权范围内的文件。

## 版本 1 · 完整事件文件

参照 [虚构样例](../examples/snapshot.json)。示例中的人员 ID 为 `sales`、`planner`、`buyer`、`sample`。生产需私下配置各自的真实授权映射，禁止把示例当作生产数据。可在不连任何外部系统的情况下运行 `node --test test/board.test.js` 检查样例。

1. 传入 UTF-8 JSON，根对象有 `version: 1`、`syncedAt` 和完整 `events` 数组。时间使用标准 UTC 毫秒字符串，如 `2026-03-01T04:30:00.000Z`。业务日按北京时间。
2. 每条记录包含 `eventId`、`actorId`、`at`、`action`。按发生时间升序排列，时间不得晚于同步时间。事件键使用 1 到 100 个英文字母、数字、点、冒号、下划线或连字符。建议将来源消息和动作转换为稳定的本地业务键，两个入口处理同一动作时必须相同。避免传入原始消息、外部标识和权限凭据。
3. 用户由 `actorId` 映射，按实际执行人记账。只参与业务的人员可设为禁登。创建客户或订单时其事件键即实体 ID，编辑必须引用已有 ID 和当前整数 `version`。每次创建从 1 开始，每次成功修改增加 1。同键同操作者同内容只处理一次，同键冲突或任一条校验失败时整份文件不可用。无最后写入覆盖。
4. 授权方先在同一持久卷生成完整临时文件，检查后原子替换 `SNAPSHOT_FILE`。失败保留最后有效版本并在源端告警。前端每分钟尝试刷新本机视图，后台标签、操作面板或筛选编辑中暂停。页面展示文件中的最近同步时间，读取失败时显示失败并停止导出，已打开页面可能暂留上次数据。文件陈旧但仍可解析时由同步方按批准的时效监控，不假定已实时更新。
5. 每次读取都会从头重放事件，仅适用于小规模试运行。验证失败时 `healthz` 与已登录的 `api/state` 返回 503。恢复上一次已知有效的快照或修正映射后重新请求。授权撤销时先停止访问，清理相应账号并重启，重新生成裁剪后的快照。

### 事件与独立模式的动作

下表为本地 `action` 的字段。手工提交 `POST api/action` 采用同样字段并附独立的 `requestId`。快照模式禁止该写接口。时间、操作者、身份由服务端会话确定。HTTP 新建对象由服务端分配 ID。

| type | 主要参数 |
|---|---|
| customer | name，code 和 note 可选，管理者新建需指定 salesId。编辑加 id、version |
| draft | no、kind（sample 或 bulk）、title、qty、customerId、plannerId、delivery、splitDue。选填 category（包袋品类，留空按名称自动归类）、style、note。大货复核前须补 color、material、size、logoRequest、payment（先付后发、先发后付、待定）、split 布尔值，分批时 batches 为 2 至 30 个升序交期，末批等于 delivery，可选附 batchDetails（含 date、qty、paymentStatus）。样品转大货另传 sampleId 及 approved、ordered 均为 true |
| review、publish | id、version、confirm 为 true。依次进行。return 可将已复核退回草稿 |
| plan | id、version、buyerId、producerId、materials、lineDue、packDue、shipDue。materials 每项含 name、specs 字符串数组、due、self 布尔值。工艺选填 logo、vendor、logoDue。需要验货时提供 inspectDue |
| advance | id、version、taskId、step。物料节点 m0、m1 等依次 buy、arrive、finish。其余节点 logo、line、photo、pack、inspect、ship 使用 finish，验货还需 passed 为 true |
| issue | id、version、taskId、message。当前经办人可登记异常，空消息解除 |
| inspect_fail | id、version、message。仅第三方验货节点的当前经办人可调用，登记不合格返工原因并累计返工次数，不顺延最晚发货日 |
| daily_log | id、version、date（默认当日）、qty、note（选填）。仅大货生产上线节点经办人可登记每日车间产量 |
| revise | id、version、reason、delivery、splitDue。仅已完成寄样的样品单由业务或管理调用，递增打样轮次、归档历史意见并重新进入拆料排期 |
| remind | id、version、taskId、ownerId、due、message。只记录未发送文案，无外部副作用 |
| vendor | craft、name，选填 contact、leadDays、note；编辑加 id、version。仅管理角色可见与维护 |
| memo | title，选填 dueDate、dueTime、orderId、note；编辑加 id。按登录本人严格隔离 |
| memo_toggle、memo_delete | id（memo_toggle 可选 done 布尔值）。仅备忘本人可操作 |
| suggest | category、content。任意已登录角色可提交流程改进建议 |
| suggest_decide | id、status（approved 或 rejected）、decisionNote（选填）。仅 director 角色可审批 |

本版排期约束为到料不晚于工艺，工艺不晚于上线或打版，随后包装、可选验货、发货和交货。日期用 `YYYY-MM-DD`。拆料节点固定为 `split`。材料可并行，全部交接后进入后续串行节点。已到待交接时接收人为当前负责人，沿用物料截止日。
