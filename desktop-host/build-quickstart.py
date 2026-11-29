# -*- coding: utf-8 -*-
from pathlib import Path
from xml.sax.saxutils import escape
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,PageBreak,Image,Table,TableStyle,KeepTogether
from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from PIL import Image as PILImage
import json
pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
root=Path(__file__).resolve().parent.parent
out=root/'output/pdf';out.mkdir(exist_ok=True,parents=True)
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='CN',fontName='STSong-Light',fontSize=11,leading=18,spaceAfter=9,wordWrap='CJK',textColor=HexColor('#1e3b50')))
styles.add(ParagraphStyle(name='TitleCN',parent=styles['CN'],fontSize=26,leading=34,spaceAfter=16,textColor=HexColor('#123b4b')))
styles.add(ParagraphStyle(name='HeadCN',parent=styles['CN'],fontSize=16,leading=23,spaceBefore=12,spaceAfter=10,textColor=HexColor('#197568'),keepWithNext=True))
styles.add(ParagraphStyle(name='SmallCN',parent=styles['CN'],fontSize=9,leading=14,textColor=HexColor('#627e8d')))
story=[]
def p(s,style='CN'):story.append(Paragraph(escape(s).replace('\n','<br/>'),styles[style]))
def pic(file,caption,crop=0):
 path=root/file
 if not path.exists():return
 im=PILImage.open(path)
 if crop:im=im.crop((0,0,im.width,min(crop,im.height)))
 target=root/'output/v2'/('quick-'+path.name);im.save(target);w=500;h=min(340,500*im.height/im.width);w=h*im.width/im.height
 story.append(KeepTogether([Image(str(target),width=w,height=h),Paragraph(escape(caption),styles['SmallCN']),Spacer(1,8)]))
p('弈境赛事 · 现场电脑一键版','TitleCN')
p('不安装开发工具，不配置云服务器。解压后双击启动。','HeadCN')
p('适用 Windows 10/11 64位。系统和数据库运行在管理员电脑；裁判手机连接同一局域网后，通过网页录分。外网中断不影响本地主机继续工作。')
table=Table([[Paragraph('管理员电脑\n运行系统与数据库',styles['CN']),Paragraph('现场路由器 / 局域网\n只需设备互通',styles['CN']),Paragraph('裁判手机 / 大屏\n通过网址或二维码进入',styles['CN'])]],colWidths=[165,170,165])
table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),HexColor('#e8f3f0')),('BOX',(0,0),(-1,-1),.6,HexColor('#89b4aa')),('VALIGN',(0,0),(-1,-1),'TOP'),('TOPPADDING',(0,0),(-1,-1),12),('BOTTOMPADDING',(0,0),(-1,-1),12)]));story.extend([table,Spacer(1,16)])
p('第一次使用','HeadCN')
for s in ['1. 完整解压现场版 ZIP 文件。不要在压缩包内运行。','2. 双击“启动系统.cmd”。首次建库可能需要一至两分钟，进度页会自动进入系统。','3. 在主机本机地址设置超级管理员姓名、邮箱和至少12位密码。这是本机首次设置，不是公开注册。','4. 登录后创建裁判账号，再新建或导入赛事。没有预设密码，也没有演练数据。','5. 系统运行时不要让主机休眠；接通电源。关闭浏览器不会停止系统。']:p(s)
p('包内自带 Node.js 与原生 PostgreSQL。真实数据从首次启动后写入 Data 文件夹；升级或移动程序必须保留 Data。','SmallCN')
story.append(PageBreak())
p('裁判怎样连接','TitleCN')
for s in ['1. 管理员电脑和裁判手机连接同一个可信的现场网络。','2. 登录主机，展开“现场连接地址 · 裁判扫码或输入网址”。把二维码或网址给裁判。','3. 裁判用管理员创建的账号登录，选择赛事，输入赛事密码。默认只展示自己绑定棋盘的对局。','4. 同桌可安排多个裁判，但一名裁判不能同时负责多个棋盘。','5. 如果手机打不开，先看主机是否仍运行、网址端口是否一致；可按需运行“允许裁判连接.cmd”，在Windows权限提示中确认。']:p(s)
pic('output/v2/06-赛事总览.png','图：赛事总览恢复棋盘和侧栏。连接二维码可在赛事中心或现场调度页面展开。',900)
p('校园Wi-Fi可能禁止设备互相访问；相同Wi-Fi名称不代表可互通。赛前必须拿一部真实手机试连，必要时使用独立现场路由器。此系统不要求路由器连接互联网。','SmallCN')
p('连接辅助脚本只放行本程序赛事端口到本地子网，不关闭防火墙，不开放数据库。不要把系统端口映射到公网。','SmallCN')
story.append(PageBreak())
p('比赛当天操作顺序','TitleCN')
for s in ['1. 裁判管理：搜索、分页创建裁判；选择需要导出的人员和字段。本次创建或重置的密码可以导出，旧密码无法读取。','2. 新建赛事：填写时间地点、赛事密码，导入报名xlsx或旧JSON，设置10张五子棋/5张军棋棋盘或实际数量，并为每桌配置裁判。创建中添加裁判会返回原草稿。','3. 候场与抽签：选择优先选手后抽签锁定。优先只影响首轮上桌顺序，不改变对手和轮空；未到场选手保留签位，由裁判记录弃权。','4. 资料与应急：导出第一轮参赛顺序PDF，核对后发群。实际桌号跟随空桌、兼项、休息动态分配；不是固定开赛时刻。导出裁判安排PDF，含账号密码的文件只给对应裁判。','5. 左侧进入现场调度，启动自动补台：空桌安排符合条件且比赛次数较少的对局。默认休息3分钟，可中途修改。需要时管理员在候场指定对局与棋盘，或暂停/恢复某桌。','6. 双方到桌后点击开赛，点击 A 方胜、和棋或 B 方胜逐局记录，弃权单独记录。裁判只可提交自己负责桌号；部分比分继续占桌，整场结束后补台。','7. 管理员修改完成后才在确认页填写赛事密码和原因。网络结果不确定时用原请求重试确认，不能重新重复录一遍。','8. 播报：主机手动启用“本机负责播放”，集中管理叫号与成绩开关。叫号只读“张三、李四，五子棋 3号桌”。赛制和轮次显示在界面中。','9. 自动成绩只播本次开启之后确认的新三局两胜赛果，关闭再开启不补播旧记录；历史可手动点一条。播放失败或失联暂停自动；成绩播完再按设置间隔叫号。','10. 冠亚季军确定后，录入具体奖品并导出带学号、姓名、奖品和空白签字列的签收PDF，用于归档。']:p(s)
p('现场大屏可在棋盘总览、竞赛总榜和晋级树之间切换。播放器在播报控制台集中设置。','SmallCN')
p('语音仍使用主机安装的中文声音；比赛前试听真实音箱。其他裁判电脑和手机无需开启播报。','SmallCN')
story.append(PageBreak())
p('备份、停止与故障接管','TitleCN')
p('正式比赛前','HeadCN')
p('“自动备份”默认关闭；创建时或“资料与应急 > 赛事资料与自动备份设置”可随时开启，默认10分钟。程序会保存数据库快照和 Data/backups 中的压缩JSON。历史备份可在页面选择下载。')
p('同时下载完整JSON、应急人工记分PDF和独立 emergency-workbench.html 到U盘。PDF保留已赛/待赛、比分、胜者、学号、原桌号和人工签字栏。')
p('主机出故障时','HeadCN')
p('先停止多头录入，指定一名管理员接管。用提前保存的离线HTML导入JSON；保留原对手、轮空与已确认成绩，继续手动安排和记分。每次修改后下载新的JSON，并用纸质表补记。')
p('主机恢复后先对照版本和逐场日志核对，不自动把旧备份覆盖当前数据库。最后一次备份之后尚未保存的操作，需要根据裁判记录补录。')
p('结束时','HeadCN')
p('双击“停止系统.cmd”。系统先生成退出快照，再安全关闭数据库；等待停止完成后再关机或复制整个文件夹。程序不会清空赛事。不要直接删除Data，也不要在数据库运行时复制Data/database作为唯一备份。')
p('本机验证范围','HeadCN')
report=root/'output/v2/windows-host-rehearsal.json'
if report.exists():
 r=json.loads(report.read_text(encoding='utf-8'));p('已用原生Windows PostgreSQL验证：15场不同成绩、150个并发请求，零错误、最终仅15条成绩；重启后成绩及赛程保留，退出生成备份。')
p('已通过Windows浏览器使用真实局域网HTTP地址模拟手机录分和下载备份；尚需在实际路由器和真实裁判手机上完成试连。模拟语音回调测试不能代替现场中文声音和音箱试听。','SmallCN')
p('所有截图与样例均为虚拟演练；交付压缩包不包含演练账号、测试数据库或个人数据。','SmallCN')
def page(c,doc):
 c.saveState();w,h=doc.pagesize;c.setStrokeColor(HexColor('#c9d9e0'));c.line(45,h-33,w-45,h-33);c.setFont('STSong-Light',8);c.setFillColor(HexColor('#627e8d'));c.drawString(45,h-25,'QI ARENA / Windows 现场一键版');c.drawString(45,25,'2026-11-29 | 程序与数据在现场主机');c.drawRightString(w-45,25,str(doc.page));c.restoreState()
SimpleDocTemplate(str(out/'现场一键版 2.2 使用说明.pdf'),pagesize=(595.28,841.89),leftMargin=45,rightMargin=45,topMargin=48,bottomMargin=45,title='弈境赛事现场电脑一键版使用说明').build(story,onFirstPage=page,onLaterPages=page)
print(out/'现场一键版 2.2 使用说明.pdf')
