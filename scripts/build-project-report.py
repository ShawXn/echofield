from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent.parent
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
DELIVERY_DATE = "2026 年 12 月 18 日"
OUTPUT = ROOT / "deliverables"
ASSETS = OUTPUT / "assets"
OUTPUT.mkdir(exist_ok=True)
ASSETS.mkdir(exist_ok=True)

FONT = "Microsoft YaHei"
BLACK = RGBColor(0, 0, 0)
INK = RGBColor(32, 39, 48)
GRAY = RGBColor(90, 98, 108)
LIGHT_GRAY = RGBColor(235, 238, 241)
ACCENT = "D9AB55"
HEADER_FILL = "1F2937"
BODY_ALT_FILL = "F5F7F9"


def pil_font(size: int, bold: bool = False):
    path = "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc"
    return ImageFont.truetype(path, size)


def rounded_box(draw, xy, fill, outline="#D9DEE5", radius=24):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=3)


def draw_arrow(draw, start, end, color="#667085"):
    draw.line([start, end], fill=color, width=5)
    x1, y1 = start
    x2, y2 = end
    if abs(x2 - x1) >= abs(y2 - y1):
        direction = 1 if x2 > x1 else -1
        points = [(x2, y2), (x2 - direction * 18, y2 - 11), (x2 - direction * 18, y2 + 11)]
    else:
        direction = 1 if y2 > y1 else -1
        points = [(x2, y2), (x2 - 11, y2 - direction * 18), (x2 + 11, y2 - direction * 18)]
    draw.polygon(points, fill=color)


def draw_box(draw, xy, title, lines, fill="#FFFFFF", title_color="#111827"):
    rounded_box(draw, xy, fill)
    x1, y1, x2, y2 = xy
    draw.text((x1 + 22, y1 + 18), title, font=pil_font(30, True), fill=title_color)
    y = y1 + 64
    for line in lines:
        draw.text((x1 + 22, y), line, font=pil_font(22), fill="#475467")
        y += 34


def build_diagrams():
    architecture = Image.new("RGB", (1600, 620), "#FFFFFF")
    draw = ImageDraw.Draw(architecture)
    boxes = [
        ((35, 155, 350, 455), "React 界面", ["AI 策展 / 搜索", "播放 / 歌单 / 歌词"]),
        ((400, 155, 700, 455), "Preload 白名单", ["原生 API 桥", "Context Isolation"]),
        ((750, 155, 1120, 455), "Electron 主进程", ["窗口 / 通知 / 导出", "本地服务与 IPC"]),
        ((1170, 30, 1560, 270), "SQLite + AI 策展", ["6 张业务表", "本地分类 / DeepSeek", "JSON 校验与回退"]),
        ((1170, 350, 1560, 590), "网易云本地 API", ["搜索 / 歌词 / 音频", "独立会话 Cookie"]),
    ]
    for xy, title, lines in boxes:
        draw_box(draw, xy, title, lines, "#F8FAFC" if xy[0] < 1120 else "#FFF9EB")
    draw_arrow(draw, (350, 305), (400, 305))
    draw_arrow(draw, (700, 305), (750, 305))
    draw_arrow(draw, (1120, 230), (1170, 150))
    draw_arrow(draw, (1120, 380), (1170, 470))
    architecture.save(ASSETS / "architecture.png")

    flow = Image.new("RGB", (1600, 820), "#FFFFFF")
    draw = ImageDraw.Draw(flow)
    top = [
        ((30, 80, 350, 300), "用户场景输入", ["一句自然语言", "通勤 / 专注 / 睡前 / 运动"]),
        ((390, 80, 730, 300), "候选组织", ["在线搜索与推荐", "歌曲元数据写入缓存"]),
        ((770, 80, 1110, 300), "AI 分类与排序", ["默认本地朴素贝叶斯", "可选 DeepSeek 严格 JSON"]),
        ((1150, 80, 1570, 300), "严格 JSON 输出", ["trackId / position", "reason / confidence"]),
    ]
    for xy, title, lines in top:
        draw_box(draw, xy, title, lines, "#F8FAFC")
    for x in (350, 730, 1110):
        draw_arrow(draw, (x, 190), (x + 40, 190))

    bottom = [
        ((1150, 500, 1570, 720), "保存与反馈", ["SQLite 歌单与推荐理由", "合适 / 不合适"]),
        ((770, 500, 1110, 720), "播放与导出", ["重新打开本地歌单", "JSON / 数据库导出"]),
        ((390, 500, 730, 720), "程序校验", ["ID 必须真实存在", "顺序与理由完整性"]),
        ((30, 500, 350, 720), "失败回退", ["接口异常提示", "本地缓存候选"]),
    ]
    for xy, title, lines in bottom:
        draw_box(draw, xy, title, lines, "#FFF9EB")
    draw_arrow(draw, (1360, 300), (1360, 500))
    draw_arrow(draw, (1150, 610), (1110, 610))
    draw_arrow(draw, (770, 610), (730, 610))
    draw_arrow(draw, (390, 610), (350, 610))
    draw.line([(190, 500), (190, 420), (1450, 420), (1450, 500)], fill="#D9AB55", width=5)
    draw.polygon([(1450, 500), (1439, 480), (1461, 480)], fill="#D9AB55")
    draw.text((675, 390), "下一次策展使用反馈", font=pil_font(24, True), fill="#9A6D1E")
    flow.save(ASSETS / "ai-flow.png")


def set_cell_shading(cell, fill: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_cell_margins(cell, top=90, start=110, bottom=90, end=110):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin}"))
        if node is None:
            node = OxmlElement(f"w:{margin}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_borders(table):
    tbl = table._tbl
    tbl_pr = tbl.tblPr
    borders = tbl_pr.first_child_found_in("w:tblBorders")
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tag = qn(f"w:{edge}")
        node = borders.find(tag)
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), "4")
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), "D9D9D9")


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def prevent_row_split(row):
    tr_pr = row._tr.get_or_add_trPr()
    cant_split = OxmlElement("w:cantSplit")
    cant_split.set(qn("w:val"), "true")
    tr_pr.append(cant_split)


def set_run_font(run, size=10.5, bold=False, color=INK):
    run.font.name = FONT
    run._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color


def style_document(doc: Document):
    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = INK
    normal.paragraph_format.line_spacing = 1.35
    normal.paragraph_format.space_after = Pt(6)

    for name, size, before, after in (
        ("Title", 26, 0, 8),
        ("Subtitle", 13, 0, 12),
        ("Heading 1", 17, 14, 8),
        ("Heading 2", 12.5, 10, 5),
    ):
        style = doc.styles[name]
        style.font.name = FONT
        style._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
        style.font.size = Pt(size)
        style.font.color.rgb = BLACK
        style.font.bold = name != "Subtitle"
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
        paragraph_properties = style._element.get_or_add_pPr()
        border = paragraph_properties.find(qn("w:pBdr"))
        if border is not None:
            paragraph_properties.remove(border)


def remove_paragraph_border(paragraph):
    paragraph_properties = paragraph._p.get_or_add_pPr()
    border = paragraph_properties.find(qn("w:pBdr"))
    if border is not None:
        paragraph_properties.remove(border)


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = "PAGE"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instruction)
    run._r.append(end)
    set_run_font(run, 8.5, color=GRAY)


def add_heading(doc, text, level=1):
    paragraph = doc.add_heading(level=level)
    run = paragraph.add_run(text)
    set_run_font(run, 17 if level == 1 else 12.5, True, BLACK)
    return paragraph


def add_body(doc, text, bold_lead=None, after=6, keep_with_next=False):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(after)
    paragraph.paragraph_format.keep_with_next = keep_with_next
    if bold_lead and text.startswith(bold_lead):
        lead = paragraph.add_run(bold_lead)
        set_run_font(lead, 10.5, True)
        rest = paragraph.add_run(text[len(bold_lead) :])
        set_run_font(rest, 10.5)
    else:
        run = paragraph.add_run(text)
        set_run_font(run, 10.5)
    return paragraph


def add_bullets(doc, items):
    for item in items:
        paragraph = doc.add_paragraph(style="List Bullet")
        paragraph.paragraph_format.space_after = Pt(3)
        run = paragraph.add_run(item)
        set_run_font(run, 10.2)


def add_table(doc, headers, rows, widths=None, font_size=8.8, caption=None):
    if caption:
        cap = doc.add_paragraph()
        cap.paragraph_format.keep_with_next = True
        cap.paragraph_format.space_after = Pt(4)
        run = cap.add_run(caption)
        set_run_font(run, 8.5, True, GRAY)
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)
    set_repeat_table_header(table.rows[0])
    prevent_row_split(table.rows[0])
    if widths:
        for index, width in enumerate(widths):
            table.columns[index].width = Inches(width)
    for index, header in enumerate(headers):
        cell = table.rows[0].cells[index]
        cell.width = Inches(widths[index]) if widths else cell.width
        set_cell_shading(cell, HEADER_FILL)
        set_cell_margins(cell)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        paragraph = cell.paragraphs[0]
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = paragraph.add_run(header)
        set_run_font(run, font_size, True, RGBColor(255, 255, 255))
    for row_index, row in enumerate(rows):
        table_row = table.add_row()
        prevent_row_split(table_row)
        cells = table_row.cells
        for column_index, value in enumerate(row):
            cell = cells[column_index]
            if widths:
                cell.width = Inches(widths[column_index])
            if row_index % 2 == 1:
                set_cell_shading(cell, BODY_ALT_FILL)
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            paragraph = cell.paragraphs[0]
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.alignment = (
                WD_ALIGN_PARAGRAPH.CENTER if column_index == 0 and len(str(value)) <= 12 else WD_ALIGN_PARAGRAPH.LEFT
            )
            run = paragraph.add_run(str(value))
            set_run_font(run, font_size, False, INK)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return table


def add_image(doc, path, width, caption):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(5)
    paragraph.paragraph_format.space_after = Pt(3)
    run = paragraph.add_run()
    run.add_picture(str(path), width=Inches(width))
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_after = Pt(8)
    cap_run = cap.add_run(caption)
    set_run_font(cap_run, 8.3, False, GRAY)


def build_report():
    build_diagrams()
    doc = Document()
    style_document(doc)
    section = doc.sections[0]
    section.top_margin = Inches(0.72)
    section.bottom_margin = Inches(0.68)
    section.left_margin = Inches(0.82)
    section.right_margin = Inches(0.82)
    add_page_number(section.footer.paragraphs[0])

    cover_logo = doc.add_paragraph()
    cover_logo.alignment = WD_ALIGN_PARAGRAPH.LEFT
    cover_logo.add_run().add_picture(str(ROOT / "build" / "icon.png"), width=Inches(0.78))

    eyebrow = doc.add_paragraph()
    eyebrow.paragraph_format.space_before = Pt(26)
    eyebrow.paragraph_format.space_after = Pt(8)
    run = eyebrow.add_run("《数智编程技术基础及应用》个人标志性成果")
    set_run_font(run, 10.5, True, GRAY)

    title = doc.add_paragraph(style="Title")
    remove_paragraph_border(title)
    run = title.add_run("Echofield 声场")
    set_run_font(run, 28, True, BLACK)

    subtitle = doc.add_paragraph(style="Subtitle")
    run = subtitle.add_run("AI 音乐日记与场景歌单策展桌面应用")
    set_run_font(run, 14, False, GRAY)

    summary = doc.add_paragraph()
    summary.paragraph_format.space_before = Pt(16)
    summary.paragraph_format.space_after = Pt(18)
    summary.paragraph_format.line_spacing = 1.5
    run = summary.add_run(
        "本文档说明 Echofield 如何把一句场景描述转化为可保存、可播放、可反馈的 AI 歌单，"
        f"并记录设计、实现、安装验证、AI 使用和十二轮迭代过程。当前交付版本为 Windows 桌面应用 {VERSION}。"
    )
    set_run_font(run, 11, False, INK)

    add_table(
        doc,
        ["项目", "内容"],
        [
            ["作者", "XinNing Xiao"],
            ["交付形态", "Windows 10/11 x64 桌面应用与 NSIS 安装程序"],
            ["技术栈", "Electron、React、TypeScript、SQLite、Natural、DeepSeek API、Three.js"],
            ["核心 AI", "本地朴素贝叶斯分类，可选 DeepSeek 策展，严格 JSON 与 ID 回验"],
            ["本地数据库", "SQLite，6 张业务表，支持歌单增删改查与持久化"],
            ["源码仓库", "https://github.com/ShawXn/echofield"],
            ["完成日期", DELIVERY_DATE],
        ],
        widths=[1.35, 5.45],
        font_size=9.3,
    )

    doc.add_page_break()
    add_heading(doc, "1 项目结论", 1)
    add_body(
        doc,
        "结论：Echofield 已经从网页音乐播放器升级为可安装的桌面产品，并形成“场景输入、候选缓存、AI 分类排序、"
        "结构化结果校验、SQLite 保存、播放与反馈”的核心闭环。AI 不再是装饰功能，去掉后按场景筛选、解释和重排歌曲的主流程无法成立。",
    )
    add_body(
        doc,
        "当前版本满足课程对桌面形态、本地数据库、至少三轮 Git 迭代、AI 核心能力、异常处理和安装运行的主要要求。"
        "安装到进入主流程的时间低于 1 分钟；接口不可用时，缓存策展路径仍可工作，并会给出明确状态提示。",
    )
    add_table(
        doc,
        ["硬要求", "当前结果", "证据"],
        [
            ["可安装桌面应用", "已完成", f"Echofield Setup {VERSION}.exe"],
            ["AI 是核心能力", "已完成", "本地分类 / DeepSeek 策展、排序、理由、JSON 校验"],
            ["本地数据库至少 3 张表", "已完成", "SQLite 6 张业务表，歌单增删改查通过持久化测试"],
            ["至少三轮 Git 迭代", "已完成", "GitHub 保留基线后十二轮可追溯提交"],
            ["异常与空状态", "已完成", "接口失败、缓存回退、模型回退、搜索空态、播放失败"],
            ["安装与稳定运行", "已完成", f"{VERSION} 开发态、未打包版、安装包启动验证"],
        ],
        widths=[1.85, 1.2, 3.75],
    )

    add_heading(doc, "2 问题与用户（设计项 1：需求说明）", 1)
    add_body(
        doc,
        "目标用户是经常在不同场景切换音乐的大学生，例如每周要交多份课程作业、通勤时间长、"
        "又在宿舍戴耳机学习的大二或大三学生。他们并不缺少音乐，而是缺少“把当前情境快速变成一份合适歌单”的工具。",
    )
    add_body(
        doc,
        "现有平台的推荐通常围绕长期画像运行，用户临时说“今晚想听安静但有一点节奏的歌”时，只能自己搜索、试听和拖动排序。"
        "搜索结果还会混入直播、翻唱或与语境无关的内容；即使挑出了歌曲，理由和当时场景也很难保留下来。",
    )
    add_body(
        doc,
        "需求不是“再做一个音乐播放器”，而是把一句临时场景变成可解释、可修改、可再次打开的本地歌单。"
        "主流程必须在一次操作内完成输入、候选处理、AI 选择、用户确认和保存；用户无需配置模型也能运行，愿意提供 Key 时可切换到理解能力更强的 DeepSeek。",
    )
    add_table(
        doc,
        ["用户故事", "当前凑合方式", "Echofield 的改进"],
        [
            ["早上坐地铁时想听轻快但不太吵的歌", "打开推荐页不断跳过不合适的歌曲", "一句话生成通勤歌单并保存"],
            ["写代码时需要不打断思路的音乐", "反复搜索纯音乐并手动建立歌单", "专注场景分类、歌词上下文和历史加权"],
            ["失眠时想听慢一点、温柔一点的歌", "在不同平台之间切换，听完就找不到", "保存推荐理由，支持反馈和再次打开"],
        ],
        widths=[2.15, 2.3, 2.35],
    )

    add_heading(doc, "3 设计内容", 1)
    add_heading(doc, "3.1 范围界定（设计项 2）", 2)
    add_table(
        doc,
        ["本次做", "本次不做"],
        [
            ["单用户桌面应用、本地 AI 与可选 DeepSeek 策展", "多人社交、评论、公开分享广场"],
            ["网易云搜索、歌词、推荐、扫码登录和在线播放", "绕过 VIP、版权或付费限制"],
            ["本地歌单增删改查、缓存、反馈、导出和数据迁移", "训练基础模型、自建云端推理集群"],
            ["Windows 安装包、自动化测试与可复现文档", "移动端 APK、macOS 与商店上架"],
        ],
        widths=[3.35, 3.35],
    )
    add_body(
        doc,
        "范围选择围绕“可完整演示”而不是功能数量。音乐发现、播放和视觉体验保留原有优势；新增能力集中在 AI 策展、"
        "本地数据的完整增删改查、失败回退和可安装交付上。默认无需 API Key 也能运行；DeepSeek 是显式启用的增强路径，不是唯一运行前提。",
    )

    add_heading(doc, "3.2 功能结构（设计项 3）", 2)
    add_table(
        doc,
        ["模块", "输入", "处理", "结果"],
        [
            ["AI 策展", "自然语言场景、数量与偏好", "候选合并、缓存、本地分类或 DeepSeek、JSON 校验", "可解释的场景歌单"],
            ["本地音乐库", "歌单 / 编辑内容 / 反馈 / 收藏", "SQLite 增删改查、事务与统计", "持久化歌单与历史"],
            ["音乐发现", "关键词、推荐请求", "统一歌曲数据、按专辑聚合", "搜索结果 / 推荐 / 专辑架"],
            ["播放体验", "歌曲与队列", "直链刷新、试听处理、频谱与歌词", "歌词舞台与播放控制"],
            ["桌面工具", "导出或通知操作", "系统文件对话框、通知、本地目录", "导出文件 / 系统反馈"],
        ],
        widths=[1.25, 1.55, 2.55, 1.45],
    )
    add_image(doc, ASSETS / "architecture.png", 6.7, "图 1  Echofield 功能与技术结构")

    add_heading(doc, "3.3 界面与导航（设计项 4）", 2)
    add_body(
        doc,
        "应用使用单窗口导航，顶部固定入口为“我的歌单、发现、搜索、AI 策展”，底部固定播放器。"
        "AI 策展页分为场景输入、结果歌单和本地歌单栏三块，用户不用离开当前页面就能生成、播放、反馈、编辑和删除。"
        "编辑窗口在更改曲序或移除歌曲时实时显示结果，并阻止重复曲目、空歌单和过短理由。",
    )
    add_table(
        doc,
        ["界面", "正常状态", "空状态", "错误或回退"],
        [
            ["我的歌单", "登录账号与个人歌单", "提示扫码登录", "会话失效时重新登录"],
            ["搜索", "歌曲、歌手、专辑结果", "没有找到相关内容", "接口离线提示并保留输入"],
            ["AI 策展", "场景标签、歌曲理由、模型来源", "等待一次场景描述", "接口失败用 LOCAL CACHE；模型失败切回 LOCAL FALLBACK"],
            ["本地歌单", "列表、详情、播放、编辑", "还没有保存的 AI 歌单", "删除确认、保存校验和反馈保存失败提示"],
        ],
        widths=[1.25, 2.0, 1.75, 1.8],
    )
    add_image(
        doc,
        ROOT / "refs" / "curator-main-024.png",
        6.55,
        "图 2  AI 策展界面原型：顶部导航、场景输入、本地歌单栏与固定播放器",
    )
    add_body(
        doc,
        "视觉规范沿用现有声场界面，并用表格固定为可复用约束；控件状态、反馈颜色与模型来源均使用同一语义。",
    )
    add_table(
        doc,
        ["设计项", "规范"],
        [
            ["颜色", "背景 #07090C；正文 #F4F1EA；冷青强调色 #7FB8C9；暖金 #F1C883；成功 #76C696；错误 #DF9B91"],
            ["字体", "Segoe UI、Microsoft YaHei UI、PingFang SC、system-ui；中文标题 620 字重，正文 400，状态数字使用等宽数字"],
            ["字号与节奏", "页面标题 48px；区块标题 21-28px；正文 12-13px；元信息 9-10px；间距 4/8/12/22px"],
            ["形状与状态", "面板 6-8px 圆角，胶囊仅用于分段反馈；每个请求包含加载、成功或失败文案；空列表提供下一步提示"],
        ],
        widths=[1.2, 5.6],
        font_size=8.6,
    )

    doc.add_page_break()
    add_heading(doc, "3.4 数据设计（设计项 5）", 2)
    add_table(
        doc,
        ["表", "主要字段", "用途"],
        [
            ["tracks", "id、name、artists、album、cover、duration、is_favorite", "歌曲缓存与收藏"],
            ["playlists", "id、name、query、scene、kind、created_at、updated_at", "AI 歌单主记录与修改时间"],
            ["playlist_items", "playlist_id、track_id、position、reason", "曲目顺序与推荐理由"],
            ["listening_sessions", "track_id、started_at、ended_at、played_seconds、context", "收听历史和场景统计"],
            ["ai_curations", "id、query、scene、model、confidence、feedback、feedback_at", "模型结果、来源与反馈"],
            ["settings", "key、value", "播放器、模型和加密后的 DeepSeek Key"],
        ],
        widths=[1.45, 3.3, 1.95],
    )
    add_body(
        doc,
        "表关系是：`tracks` 一对多关联 `playlist_items` 与 `listening_sessions`；`playlists` 一对多关联 `playlist_items`，"
        "并通过相同主键与 `ai_curations` 一对一关联；`settings` 保存键值型应用状态。外键开启级联删除，"
        "保存和编辑歌单都使用事务与 `playlist_id + track_id` 复合主键保证顺序和去重。",
    )
    add_body(
        doc,
        "数据读写覆盖新增、读取、修改和删除：生成后写入歌单与推荐理由；重启后从 SQLite 恢复列表；编辑窗口可改名、"
        "修改理由、调整顺序或移除单曲，保存后清除不再适用的旧反馈；删除歌单会级联清理曲目关系。旧数据库启动时自动补列，不直接丢弃。",
    )

    add_heading(doc, "3.5 AI 流程设计（设计项 6）", 2)
    add_body(
        doc,
        "应用提供两条受同一业务契约约束的 AI 路径。默认路径使用 `natural` 训练本地朴素贝叶斯分类器，"
        "根据场景原句、歌名、歌手、专辑、歌词摘录、关键词和历史听歌计算场景概率与候选分数；不需要联网模型或 API Key。"
        "用户在设置中验证并保存 DeepSeek Key 后，切换到 `deepseek-chat` 或 `deepseek-reasoner`，由云端模型在真实候选集合内策展。",
    )
    add_image(doc, ASSETS / "ai-flow.png", 6.7, "图 3  AI 策展流程、程序控制边界与反馈闭环")
    add_body(
        doc,
        "DeepSeek 路径的提示词采用“角色与边界 + 结构化上下文 + 程序回验”。系统提示要求模型理解活动、时间、情绪、能量、"
        "节奏、人声、语言和否定偏好；只能选择候选中的真实 `trackId`；默认按质量选 4-15 首，用户明确数量时必须服从；"
        "每首歌给出具体理由，只输出 JSON。用户消息携带 `userScene`、`requestedCount` 和候选上下文，"
        "包含歌名、歌手、专辑、时长、最多 320 字歌词摘录及是否最近播放。请求温度设为 0.35，并由 `response_format` 约束为 JSON 对象。",
    )
    add_body(
        doc,
        "程序不信任模型返回的歌名或顺序：DeepSeek 结果会校验 ID 来自候选、去重、理由至少 4 字，并按用户指定数量或默认上限截断；"
        "本地路径先生成版本化 JSON，再校验 `version、scene、sceneLabel、confidence、model、items[]`、连续 `position` 和 ID 合法性。"
        "两条路径最终都归一化为同一歌单结构后落库。用户反馈写入 `ai_curations`；本地模型在下一次同场景策展时据此降低置信度，"
        "收听历史同时作为两条路径的上下文。",
    )
    add_table(
        doc,
        ["控制环节", "由谁决定", "具体规则"],
        [
            ["候选来源与缓存", "程序", "并行请求、去重、缓存写入、离线回退与空候选提示由代码执行"],
            ["场景类别与排序", "模型", "本地概率模型或 DeepSeek 只在候选集合中分类、选择与排序"],
            ["隐私与密钥", "用户 + 程序", "仅用户主动配置 Key 才发送场景与候选上下文；Key 校验后经系统安全存储加密保存"],
            ["失败与回退", "程序", "接口不足读缓存并标 LOCAL CACHE；DeepSeek 失败切本地模型并标 LOCAL FALLBACK"],
            ["歌曲是否合法", "程序", "只接受候选真实 ID、无重复、理由有效；非法结果不会保存"],
            ["流程何时结束", "程序", "校验通过后保存；无候选或校验失败则显示错误并保留输入"],
        ],
        widths=[1.45, 1.15, 4.1],
        font_size=8.5,
    )

    add_heading(doc, "3.6 技术选型（设计项 7）", 2)
    add_table(
        doc,
        ["工具或技术", "用途", "选择理由", "备选"],
        [
            ["Electron", "桌面窗口、IPC、通知、文件对话框", "复用已完成的 React 播放器并接入本地能力", "Tauri"],
            ["React + TypeScript", "多界面与状态管理", "组件化、类型约束、现有代码基础", "Vue"],
            ["sql.js + SQLite", "本地业务数据", "无需原生编译，安装包内可稳定运行", "better-sqlite3"],
            ["Natural", "本地文本分类", "轻量、离线、可解释，适合短文本场景", "Transformers.js"],
            ["DeepSeek API", "可选场景理解与严格 JSON 策展", "中文语义和否定偏好理解更强；失败可回退本地模型", "仅本地模型"],
            ["Three.js + GSAP", "3D 专辑架与界面过渡", "保留视觉辨识度并复用现有实现", "CSS 3D"],
            ["Vite", "开发与生产构建", "启动快，配置少", "Webpack"],
            ["Git + GitHub", "版本历史和交付", "能直接展示每轮真实改动", "本地 ZIP 归档"],
        ],
        widths=[1.25, 2.0, 2.45, 1.1],
        font_size=8.1,
    )

    add_heading(doc, "3.7 迭代计划（设计项 8）", 2)
    add_table(
        doc,
        ["轮次", "目标", "计划结果"],
        [
            ["第 1 轮", "把 Web 播放器升级为可安装桌面应用", "Electron、SQLite、本地 AI 雏形"],
            ["第 2 轮", "让 AI 和反馈形成可验证闭环", "严格 JSON、缓存回退、反馈写入"],
            ["第 3 轮", "修复正式包、登录和发布证据", "图标、EPIPE、扫码会话、安装验证"],
            ["第 4-5 轮", "补齐说明文档和演示交付", "Word/PDF、AI 使用说明、自动旁白草稿"],
            ["第 6-8 轮", "解决真实登录环境与轮询问题", "Cookie 捕获、避免重复查询、固定公网出口"],
            ["第 9-11 轮", "增强 AI、动态长度与性能", "DeepSeek、Key 验证、可变曲目数与渲染降耗"],
            ["第 12 轮", "补齐本地歌单编辑并统一交付版本", "改名/理由/曲序/移除、CRUD 测试、当前版本材料"],
        ],
        widths=[1.05, 3.0, 2.65],
    )
    add_body(
        doc,
        "架构上把“界面展示”和“业务控制”分开：React 只负责状态和交互，Electron 主进程负责窗口、数据库、AI、通知和文件，"
        "网易云接口则在本地服务中运行。这样安装版不会依赖额外的云端壳，也能在正式包中定位数据库与登录会话。",
    )
    add_body(
        doc,
        "计划最初三轮按风险排序：先解决一票否决的安装形态，再补 AI 与数据闭环，随后处理正式包与登录缺陷；"
        "之后根据真实运行证据继续增加 9 轮，覆盖会话轮询、公网身份、DeepSeek、性能和 CRUD 编辑。"
        "每一轮都有提交、测试或截图，避免把“写了代码”当成“功能完成”。",
    )

    add_heading(doc, "4 最终方案与功能", 1)
    add_heading(doc, "4.1 AI 场景策展主流程", 2)
    add_body(
        doc,
        "用户输入场景后，应用并行获取搜索结果、个性化新歌和每日推荐，合并去重并把候选元数据写入 SQLite。"
        "歌词只取前 24 首候选，在单首歌词失败时继续处理其他歌曲，不会因单点异常终止整个歌单。"
        "结果数量不再写死为 12 首，用户可在自然语言中指定数量；未指定时由模型按匹配质量在默认范围内决定。",
    )
    add_image(
        doc,
        ROOT / "refs" / "curator-result-024.png",
        6.65,
        "图 4  保存后的 DeepSeek 歌单详情：模型来源、真实候选、推荐理由与本地列表同步",
    )
    add_body(
        doc,
        "结果页标出候选来源、在线或缓存状态，以及 DeepSeek、本地模型或本地回退的实际执行路径。用户可以直接播放全部、"
        "编辑、导出 JSON、删除歌单或提交反馈。反馈通过 IPC 更新 `ai_curations.feedback` 和 `feedback_at`，"
        "并在本地歌单栏显示“已认可”或“待调整”。",
    )

    add_heading(doc, "4.2 播放器与本地音乐库", 2)
    add_body(
        doc,
        "播放模块继续支持网易云搜索、歌单、每日推荐、歌词、MV 和失败重试。收藏与最近播放写入本地数据库；"
        "播放会话记录场景、开始时间、结束时间和播放秒数，为用户打开应用时恢复状态提供数据基础。",
    )
    add_table(
        doc,
        ["本地能力", "用户可见结果", "数据去向"],
        [
            ["候选缓存", "接口失败后显示 LOCAL CACHE", "tracks"],
            ["AI 歌单保存", "右侧本地歌单列表", "playlists、playlist_items、ai_curations"],
            ["本地歌单编辑", "改名、改理由、上移下移、移除单曲", "playlists、playlist_items、ai_curations.feedback"],
            ["收藏", "收藏图标和本地收藏列表", "tracks.is_favorite"],
            ["收听记录", "历史曲目与分钟统计", "listening_sessions"],
            ["数据导出", "JSON 歌单与 SQLite 文件", "系统保存对话框"],
        ],
        widths=[1.6, 2.65, 2.45],
    )
    add_body(
        doc,
        "“编辑”补齐本地数据的修改路径：名称长度、推荐理由长度、歌曲是否存在和是否重复都由主进程再次校验，"
        "而不是只依赖界面禁用按钮。保存使用事务写入歌单与曲目关系，并将旧的人工反馈清空；关闭应用后重新打开，修改后的名称、顺序、"
        "理由和保留曲目仍然存在。数据库自动化测试覆盖了编辑、非法重复输入和重启恢复。",
    )
    add_image(
        doc,
        ROOT / "refs" / "curator-editor-check.png",
        6.65,
        "图 5  本地歌单编辑窗口：改名、推荐理由、曲序调整与移除单曲",
    )

    add_heading(doc, "4.3 异常与离线回退", 2)
    add_body(
        doc,
        "在线搜索、个性化推荐和每日推荐会分别捕获失败。在线候选不足时，应用从本地 `tracks` 表读取缓存，"
        "继续执行场景分类和排序，并在结果标题中明确显示 `LOCAL CACHE`。缓存也不足时，界面保留用户输入并提示联网后再试。",
    )
    add_image(
        doc,
        ROOT / "refs" / "curator-offline-cache-check.png",
        6.65,
        "图 6  模拟网易云接口失败时的本地缓存策展结果",
    )
    add_body(
        doc,
        "应用还覆盖第二层异常：已配置的 DeepSeek 请求失败或返回非法结构时，主进程捕获错误并切换到本地分类模型，"
        "在结果区显示 `LOCAL FALLBACK` 和具体原因，不会丢失场景输入。回退只解决“场景组织”问题，不伪装在线播放能力；"
        "断网时用户可以继续生成和查看缓存歌单，播放则按实际网络状态提示失败。",
    )

    add_heading(doc, "5 安装与运行", 1)
    add_body(
        doc,
        f"交付安装文件为 `Echofield Setup {VERSION}.exe`，支持 Windows 10/11 x64。安装向导允许选择当前用户或所有用户，"
        "并提供桌面快捷方式和开始菜单入口。当前安装包未配置商业代码签名，SmartScreen 可能显示未知发布者。",
    )
    add_image(
        doc,
        ROOT / "refs" / "installer-window-024.png",
        4.6,
        "图 7  Echofield 0.2.4 Windows 安装向导与应用图标",
    )
    add_table(
        doc,
        ["步骤", "操作", "验收结果"],
        [
            ["1", "双击安装程序，选择安装用户", "向导正常显示，图标正确"],
            ["2", "选择安装目录并完成安装", "文件完整写入，快捷方式创建"],
            ["3", "从安装目录启动 Echofield", "主窗口、WebGL、SQLite 与原生桥正常"],
            ["4", "进入 AI 策展并生成歌单", "默认本地模型可运行；按指定数量或质量生成并可播放"],
            ["5", "编辑本地歌单并保存", "名称、理由、顺序与移除结果写回 SQLite"],
            ["6", "关闭再打开应用", "本地歌单、修改、反馈和会话 ID 保留"],
        ],
        widths=[0.55, 3.25, 2.9],
    )
    add_body(
        doc,
        "本地数据默认位于 `%APPDATA%\\echofield\\echofield.sqlite`。无网络时仍可打开历史歌单和缓存候选；"
        "VIP、版权受限歌曲仍受网易云账号权限约束，应用不包含绕过限制的逻辑。",
    )

    add_heading(doc, "6 源码与演示视频", 1)
    add_body(
        doc,
        "源码仓库：https://github.com/ShawXn/echofield 。仓库保留从 Web 播放器基线到桌面化、AI 闭环、扫码稳定性、"
        "DeepSeek、性能优化和本地歌单编辑的十二轮真实提交；每轮提交标题对应本说明的迭代过程与验证记录。",
    )
    add_body(
        doc,
        "演示视频控制在 3 分钟以内，镜头顺序为真实安装、首次启动、AI 场景输入、生成与回验、播放与反馈、本地歌单编辑、"
        "重启持久化和断网缓存回退。已制作约 2 分 46 秒的真实桌面录屏成片，烧录旁白字幕并附独立 SRT 与逐句配音稿；"
        "课程要求正式视频由本人出声，因此最终版由作者在成片上完成配音后上传，并在此处填写可访问的视频链接。",
    )

    add_heading(doc, "7 工具说明", 1)
    add_table(
        doc,
        ["工具", "具体用途", "为什么使用"],
        [
            ["Electron", "桌面窗口、Preload IPC、通知、文件导出", "复用现有前端并满足可安装桌面形态"],
            ["React、TypeScript、Vite", "界面、状态、类型检查与生产构建", "开发反馈快，现有组件可继续使用"],
            ["sql.js / SQLite", "歌单、曲目、历史、反馈和设置", "满足本地数据库要求，安装包无需原生编译"],
            ["Natural", "场景文本分类", "完全离线、可解释、依赖轻"],
            ["DeepSeek API", "可选中文场景策展与严格 JSON 生成", "理解复杂偏好；密钥加密保存，失败回退本地模型"],
            ["Three.js、GSAP、Web Audio", "3D 专辑架、转场、频谱与歌词舞台", "保留音乐产品视觉辨识度"],
            ["网易云 API Enhanced", "搜索、歌词、登录、歌单和音频直链", "提供真实音乐数据和完整播放流程"],
            ["Git、GitHub", "版本管理与过程证据", "提交记录可直接对应每轮目标"],
            ["Codex", "代码草拟、缺陷定位、测试和文档构建", "提高实现与验收效率，所有结果由本人检查和运行"],
            ["Pillow、python-docx", "流程图、报告与 PDF 生成", "保证交付文档可重复生成和渲染检查"],
        ],
        widths=[1.35, 2.75, 2.6],
        font_size=8.5,
    )

    add_heading(doc, "8 AI 使用说明", 1)
    add_body(
        doc,
        "本项目把 AI 分成两类使用并分别说明。第一类是产品内 AI：默认由本地朴素贝叶斯模型完成场景分类、候选排序和推荐理由生成；"
        "用户可显式配置 DeepSeek，把场景与候选上下文发送给模型，并要求其输出可校验 JSON；调用失败时自动回退本地模型。"
        "第二类是开发过程 AI：使用 Codex 辅助梳理要求、检查项目、编写代码、定位缺陷、补充测试和生成交付物。",
    )
    add_table(
        doc,
        ["AI 参与部分", "使用的输入或策略", "本人判断与修改"],
        [
            ["需求差距分析", "附课程要求文档，要求逐条对照现状和硬门槛", "确认音乐播放器方向，选择场景策展作为核心"],
            ["Electron 与数据库", "要求保留现有 UI，优先桌面安装、本地能力和可回滚实现", "确认 SQLite、本地数据路径和导出范围"],
            ["AI 策展实现", "要求模型输出 JSON、校验真实 ID、提供失败回退", "保留本地默认模型，确认 DeepSeek 为显式可选路径"],
            ["DeepSeek 提示词", "系统提示限定角色、候选边界、数量与理由；上下文使用结构化 JSON", "增加 Key 验证、系统加密存储、超时与本地回退"],
            ["登录缺陷修复", "提供扫码后未登录截图，要求追踪轮询、Cookie 和会话", "确认显式会话 ID 方案并执行安装版复测"],
            ["CRUD 与交付", "对照指南识别只缺修改路径，要求补编辑、测试、文档和版本", "确认事务保存、反馈重置规则，统一版本与交付物"],
        ],
        widths=[1.45, 2.75, 2.5],
        font_size=8.6,
    )
    add_body(
        doc,
        "AI 生成代码没有直接视为正确结果。项目通过 TypeScript、AI 两种路径契约、DeepSeek Key/结果校验、SQLite CRUD 持久化、"
        "扫码会话恢复、Vite 构建、未打包版和安装版启动进行验收；发现 `EPIPE`、扫码会话被替换或模型幻觉歌曲时，"
        "均回到代码、提示词边界和测试中修复。",
    )

    add_heading(doc, "9 迭代过程", 1)
    add_table(
        doc,
        ["阶段", "改了什么", "为什么改", "效果"],
        [
            ["基线", "保留原有 Web 播放器、3D 专辑与歌词体验", "明确原有优势", "避免从零重写界面"],
            ["第 1 轮", "Electron、SQLite、AI 策展页面与本地 IPC", "解决网页形态和无本地数据问题", "形成桌面 AI 主线"],
            ["第 2 轮", "严格 JSON、ID 回验、缓存、反馈和数据库测试", "让 AI 与本地数据成为闭环", "接口失败仍可缓存策展"],
            ["第 3 轮", "正式图标、EPIPE 修复、README 和安装证据", "修复只在正式包出现的问题", "安装版首次稳定启动"],
            ["第 4 轮", "显式桌面会话 ID 与扫码恢复测试", "扫码后 Cookie 未落到同一会话", "803 后账号可读且重启保留"],
            ["第 5-6 轮", "说明文档、演示草稿、扫码轮询与 Cookie 捕获加固", "补齐交付并修复真实扫码链路", "扫码状态和进程重启更稳定"],
            ["第 7-8 轮", "避免重复轮询；固定桌面出口公网 IP", "消除 400 查询与登录环境异常", "真实网络下登录成功率提升"],
            ["第 9-10 轮", "DeepSeek 可选策展、动态曲目数、Key 在线校验", "提升复杂场景理解并限制幻觉", "本地与云端双路径可用"],
            ["第 11 轮", "内容页暂停背景渲染、减少粒子与模糊计算", "长内容页持续动画占用较高", "AI/搜索页交互更流畅"],
            ["第 12 轮", "本地歌单编辑、事务校验、CRUD 测试与版本同步", "补齐“列表、详情、编辑、删除”闭环与交付偏差", "当前版本材料与成品一致"],
        ],
        widths=[1.25, 2.45, 1.8, 1.2],
        font_size=8.3,
    )
    add_body(
        doc,
        "设计与成品的差异有三处，原因都来自验证反馈：一是把最初固定 12 首改为按用户数量和匹配质量决定；"
        "二是增加显式可选的 DeepSeek，同时保留本地模型作为默认与失败回退，避免应用依赖单一外部服务；"
        "三是补齐歌单编辑与反馈重置，使本地数据库不只“存得下”，也能完整修改和再次使用。",
    )

    add_heading(doc, "10 完成度对照表", 1)
    add_table(
        doc,
        ["模块", "功能", "状态", "说明"],
        [
            ["AI 策展", "场景输入与预设", "已完成", "自然语言输入，空输入有校验"],
            ["AI 策展", "本地分类与排序", "已完成", "场景、歌词、历史与关键词参与"],
            ["AI 策展", "DeepSeek 可选策展", "已完成", "Key 验证并加密保存；模型失败自动回退本地模型"],
            ["AI 策展", "动态曲目数量", "已完成", "支持显式数量，默认按质量决定 4-15 首"],
            ["AI 策展", "严格 JSON 与 ID 回验", "已完成", "不存在的歌曲 ID 会被拒绝"],
            ["AI 策展", "离线缓存回退", "已完成", "显示 LOCAL CACHE"],
            ["本地数据", "歌单保存、读取、删除", "已完成", "SQLite 持久化"],
            ["本地数据", "歌单编辑", "已完成", "改名、理由、曲序、移除单曲；事务保存并重启保留"],
            ["本地数据", "反馈修改", "已完成", "合适/不合适可重复更新；手工编辑后清除旧反馈"],
            ["本地数据", "收藏与收听历史", "已完成", "播放结束写入会话"],
            ["播放器", "搜索、播放、队列", "已完成", "原播放器能力保留"],
            ["播放器", "失败与试听提示", "已完成", "直链失败重试，版权限制提示"],
            ["桌面", "Windows 安装包", "已完成", f"NSIS {VERSION} 构建与本机独立目录验证"],
            ["桌面", "图标、通知与导出", "已完成", "原生能力经 IPC 调用"],
            ["登录", "扫码登录与重启恢复", "已完成", "会话与 Cookie 测试通过，并保留真实登录截图"],
            ["工程", "三轮以上 Git 记录", "已完成", "GitHub 保留基线后十二轮提交"],
            ["工程", "自动化与桌面验收", "已完成", "AI、数据库、会话、DeepSeek 与构建测试通过"],
            ["交付", "正式演示视频", "待本人完成", "2:46 真实录屏、字幕与逐句配音稿已备；本人加人声并上传后填链接"],
            ["交付", "第二台电脑实机安装", "待外部验证", "本机独立目录已验证；课程自检要求在另一台电脑复核"],
            ["进阶", "不少于三位真实用户试用", "未开始", "属于加分方向，不伪造反馈；提交后可按试用记录继续"],
        ],
        widths=[1.05, 2.55, 1.05, 2.1],
        font_size=8.3,
    )

    doc.add_page_break()
    add_heading(doc, "11 验证记录", 1)
    add_table(
        doc,
        ["验证项", "命令或方法", "结果"],
        [
            ["TypeScript 与生产构建", "pnpm check", "通过"],
            ["AI JSON 契约", "pnpm test:ai", "通过，本地分类、顺序、理由与候选 ID 校验"],
            ["SQLite 建表与持久化", "pnpm test:database", "通过，6 张业务表；编辑、非法重复、反馈与重启恢复"],
            ["扫码 Cookie 与会话恢复", "pnpm test:session", "通过，803 后账号读取和重启恢复"],
            ["DeepSeek 提示词与输出契约", "pnpm test:deepseek", "通过，数量、Key、非法 ID 与回退接口测试"],
            ["开发态桌面启动", "Electron + CDP 检查", "WebGL 正常，控制台无异常"],
            ["正式包验收", "win-unpacked 与独立目录安装版", "主窗口、SQLite、AI 策展与本地数据正常"],
            ["离线回退", "拦截搜索、推荐和歌词接口", "LOCAL CACHE 使用缓存候选继续策展"],
        ],
        widths=[1.9, 2.7, 2.1],
        font_size=8.6,
    )

    add_heading(doc, "12 复盘", 1)
    add_body(
        doc,
        "这次升级最大的变化不是增加页面，而是把“能不能作为个人产品交付”拆成了可验证条件：安装、AI、数据、异常、迭代和解释。"
        "播放器原有视觉能力得以保留，但真正决定作品边界的是场景策展与反馈闭环。",
    )
    add_body(
        doc,
        "仍需继续提升的地方有三点。第一，本地分类器对隐喻和极短输入仍可能误判，DeepSeek 也需要用户自备 Key；"
        "第二，推荐质量依赖网易云候选集合，未来可把手动编辑理由作为可解释的偏好数据；第三，安装包未签名，正式公开分发前应补代码签名和自动更新。",
    )
    add_body(
        doc,
        "下一步先在另一台电脑完成冷安装，再由作者按脚本录制正式视频；之后邀请三位真实用户试用，"
        "记录他们如何描述场景、是否需要编辑、哪些理由最有帮助，再调整提示词与排序。继续扩展时优先做可解释性和本地隐私，"
        "而不是增加孤立功能。",
    )

    output = OUTPUT / f"Echofield_作品说明文档_v{VERSION}.docx"
    doc.save(output)
    print(output)


if __name__ == "__main__":
    build_report()
