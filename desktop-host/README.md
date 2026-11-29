# Windows现场一键版
用户无需安装Node、Docker或PostgreSQL。解压后双击启动系统.cmd，首次只在本机设置超级管理员；裁判连接同一个局域网并访问主机显示的网址。停止系统.cmd先生成退出快照再关数据库。
- 自带Node.js24与PostgreSQL17.12原生Windows二进制，运行服务与V2后端共用一个核心。
- Data目录保存账号、赛事、秘密配置、数据库、日志和备份；构建器从不复制测试数据、从不覆盖Data。
- 中文路径通过运行期间的SUBST盘符转换避免原生数据库路径编码错误；数据库仍落在原目录。停止后卸载本进程创建的映射。
- 数据库只绑定127.0.0.1，赛事网页监听局域网；停止控制端口仅本机+随机令牌。首次管理员设置限制本机socket、Host和Origin，并加事务锁，之后关闭。
- 手机局域网HTTP使用安全随机UUID兼容层，SHA256备份校验支持非HTTPS浏览器。
- 配套“允许裁判连接”脚本可由用户主动运行，需Windows提权，只放行本程序的赛事端口与LocalSubnet；不开放数据库，不关闭防火墙，不自动执行。
- 不自动上传旧云端数据；通过JSON导入。备份校验检测损坏，不是数字签名。
- 不依赖互联网，但主机必须持续供电；校园Wi-Fi客户端隔离必须现场测试。当前测试是这台Windows电脑通过自身LAN地址模拟手机访问，不代表已验证所有真实手机或路由器。
开发构建：先在desktop-host中npm ci，再在项目根目录运行npm run package:windows。可用QI_NODE_RUNTIME指定包含node.exe的运行时目录。运行包输出output/desktop/QiArena-Windows。
完整演练：node --import tsx desktop-host/rehearsal.mjs。使用QI_QA_DIR将所有演练数据放在output/专用目录，绝不能指向真实Data。

验收记录：原生PostgreSQL 17.12下150并发请求对应15场唯一成绩，零错误；通过LAN HTTP模拟手机完成裁判权限、非HTTPS随机数与备份下载验证；安全停止、再次启动、连续双击CMD入口均已验证。现场真实路由器/手机与音箱仍需活动前试用。
