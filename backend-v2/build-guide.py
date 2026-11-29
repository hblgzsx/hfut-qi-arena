from pathlib import Path
from xml.sax.saxutils import escape
import re,textwrap
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,PageBreak,Image,Table,TableStyle,KeepTogether,Preformatted
from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
from reportlab.lib.colors import HexColor,white
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.lib.enums import TA_LEFT
from PIL import Image as PILImage
pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
root=Path(__file__).resolve().parent.parent
out=root/'output/pdf';out.mkdir(parents=True,exist_ok=True)
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='CN',fontName='STSong-Light',fontSize=10,leading=16,spaceAfter=6,wordWrap='CJK',textColor=HexColor('#213c52')))
styles.add(ParagraphStyle(name='CNL',parent=styles['CN'],leftIndent=10,spaceAfter=6))
styles.add(ParagraphStyle(name='CNH1',parent=styles['CN'],fontSize=24,leading=32,spaceBefore=10,spaceAfter=18,textColor=HexColor('#123d50')))
styles.add(ParagraphStyle(name='CNH2',parent=styles['CN'],fontSize=15,leading=21,spaceBefore=14,spaceAfter=9,textColor=HexColor('#17766f'),keepWithNext=True))
styles.add(ParagraphStyle(name='CNH3',parent=styles['CN'],fontSize=12,leading=17,spaceBefore=10,spaceAfter=7,keepWithNext=True))
styles.add(ParagraphStyle(name='CNCode',fontName='STSong-Light',fontSize=8,leading=11,backColor=HexColor('#eef3f6'),borderPadding=7,spaceBefore=6,spaceAfter=8))
styles.add(ParagraphStyle(name='CaptionCN',parent=styles['CN'],fontSize=8.5,leading=13,textColor=HexColor('#69818f')))
story=[]
def para(text,style='CN'):
    story.append(Paragraph(escape(text).replace('\n','<br/>'),styles[style]))
def picture(name,caption):
    p=root/'output/v2'/name
    if not p.exists():return
    im=PILImage.open(p)
    if im.height>1300:im=im.crop((0,0,im.width,min(1050,im.height)))
    target=root/'tmp/v2'/('guide-'+p.name);target.parent.mkdir(parents=True,exist_ok=True);im.save(target)
    w=500;h=w*im.height/im.width
    story.append(KeepTogether([Spacer(1,9),Image(str(target),width=w,height=h),Paragraph(escape(caption),styles['CaptionCN']),Spacer(1,7)]))
para('弈境赛事 V2','CNH1')
para('使用、调度、播报与应急操作说明','CNH2')
para('独立服务器运行版本 | 2026-11-29')
para('交付状态：代码与隔离演练；生产服务器尚未部署。正式切换前需完成真实 PostgreSQL、网络和中文音箱验收。')
para('本说明中的截图和示例PDF均为虚拟演练数据，不是真实赛事成绩。')
diagram=Table([[Paragraph('裁判 / 管理员<br/>独立登录与棋盘权限',styles['CN']),Paragraph('Fastify 常驻服务<br/>录分、短事务调度、单通道播报',styles['CN']),Paragraph('PostgreSQL<br/>成绩、占桌、回执与备份分表',styles['CN'])]],colWidths=[150,190,160])
diagram.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),HexColor('#e7f2f0')),('BOX',(0,0),(-1,-1),.6,HexColor('#91b7b0')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),10),('RIGHTPADDING',(0,0),(-1,-1),10),('TOPPADDING',(0,0),(-1,-1),12),('BOTTOMPADDING',(0,0),(-1,-1),12)]))
story.extend([Spacer(1,12),diagram,Spacer(1,12)])
picture('00-15桌一屏.png','图 1：15 桌宽屏总览。每桌展示双方、场次、状态及开赛/记分入口。')
story.append(PageBreak())
for filename in ['README.md','DEPLOYMENT.md']:
    if filename=='DEPLOYMENT.md':story.append(PageBreak());para('部署、验收与切换','CNH1')
    lines=(root/'backend-v2'/filename).read_text(encoding='utf-8').splitlines()
    code=[];in_code=False
    for line in lines:
        if line.startswith('```'):
            if in_code:
                wrapped='\n'.join('\n'.join(textwrap.wrap(x,105,replace_whitespace=False,drop_whitespace=False) or ['']) for x in code)
                story.append(Preformatted(escape(wrapped),styles['CNCode']));code=[]
            in_code=not in_code;continue
        if in_code:code.append(line);continue
        if not line.strip():continue
        if line.startswith('# '):continue
        if line.startswith('## '):
            title=line[3:];
            if title.startswith('播报规则') or title.startswith('断网、'):story.append(PageBreak())
            para(title,'CNH2')
            if title.startswith('播报规则'):picture('02-播报控制台.png','图 2：成绩与叫号在同一界面设置；旧记录保留供手动选择，不在开启时补播。')
            if title.startswith('断网、'):picture('04-完全断网工作台.png','图 3：独立 HTML 在断网状态下导入备份、安排棋盘并记分。')
        elif line.startswith('### '):para(line[4:],'CNH3')
        else:para(line.replace('`',''),'CNL' if line.startswith('- ') or re.match(r'^\d+\.',line) else 'CN')
def page(c,doc):
    c.saveState();w,h=doc.pagesize;c.setStrokeColor(HexColor('#c7d7df'));c.line(45,h-33,w-45,h-33);c.setFont('STSong-Light',8);c.setFillColor(HexColor('#668090'));c.drawString(45,h-25,'QI ARENA / V2 使用与部署说明');c.drawRightString(w-45,25,str(doc.page));c.drawString(45,25,'2026-11-29 | 待目标服务器验收');c.restoreState()
doc=SimpleDocTemplate(str(out/'新版运行与应急操作说明.pdf'),pagesize=(595.28,841.89),rightMargin=45,leftMargin=45,topMargin=48,bottomMargin=45,title='弈境赛事 V2 使用与部署说明',author='弈境赛事系统')
doc.build(story,onFirstPage=page,onLaterPages=page)
print(out/'新版运行与应急操作说明.pdf')
