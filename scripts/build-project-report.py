from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent.parent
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
        ((1170, 30, 1560, 270), "SQLite + 本地 AI", ["7 张业务表", "分类 / JSON 校验"]),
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
        ((770, 80, 1110, 300), "本地分类排序", ["朴素贝叶斯 + 歌词", "历史与场景关键词"]),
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
        "并记录设计、实现、安装验证、AI 使用和五轮迭代过程。当前交付版本为 Windows 桌面应用 0.1.1。"
    )
    set_run_font(run, 11, False, INK)

    add_table(
        doc,
        ["项目", "内容"],
        [
            ["作者", "XinNing Xiao"],
            ["交付形态", "Windows 10/11 x64 桌面应用与 NSIS 安装程序"],
            ["技术栈", "Electron、React、TypeScript、SQLite、Natural、Three.js"],
            ["核心 AI", "本地朴素贝叶斯场景分类与严格 JSON 歌单契约"],
            ["本地数据库", "SQLite，7 张业务表"],
            ["源码仓库", "https://github.com/ShawXn/echofield"],
            ["完成日期", "2026 年 12 月 7 日"],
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
            ["可安装桌面应用", "已完成", "Echofield Setup 0.1.1.exe"],
            ["AI 是核心能力", "已完成", "场景分类、排序、理由、JSON 校验"],
            ["本地数据库至少 3 张表", "已完成", "SQLite 7 张表并通过持久化测试"],
            ["至少三轮 Git 迭代", "已完成", "GitHub 上保留基线后五轮提交"],
            ["异常与空状态", "已完成", "接口失败、缓存回退、搜索空态、播放失败"],
            ["安装与稳定运行", "已完成", "开发态、未打包版、安装版均启动验证"],
        ],
        widths=[1.85, 1.2, 3.75],
    )

    add_heading(doc, "2 问题与用户", 1)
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
    add_heading(doc, "3.1 范围界定", 2)
    add_table(
        doc,
        ["本次做", "本次不做"],
        [
            ["单用户本地桌面应用与 AI 场景歌单", "多人社交、评论、公开分享广场"],
            ["网易云搜索、歌词、推荐和在线播放", "绕过 VIP、版权或付费限制"],
            ["本地缓存、反馈、歌单导出和数据库导出", "训练大规模神经网络或部署云端模型"],
            ["Windows 安装包与可复现测试", "移动端 APK 和跨平台商店上架"],
        ],
        widths=[3.35, 3.35],
    )
    add_body(
        doc,
        "范围选择围绕“可完整演示”而不是功能数量。音乐发现、播放和视觉体验保留原有优势；新增能力集中在 AI 策展、本地数据和可安装交付上。",
    )

    add_heading(doc, "3.2 功能结构", 2)
    add_table(
        doc,
        ["模块", "输入", "处理", "结果"],
        [
            ["AI 策展", "自然语言场景", "候选合并、缓存、分类、排序、JSON 校验", "可播放的 AI 歌单"],
            ["本地音乐库", "歌单 / 反馈 / 收藏 / 历史", "SQLite 增删改查与统计", "持久化歌单与历史"],
            ["音乐发现", "关键词、推荐请求", "统一歌曲数据、按专辑聚合", "搜索结果 / 推荐 / 专辑架"],
            ["播放体验", "歌曲与队列", "直链刷新、试听处理、频谱与歌词", "歌词舞台与播放控制"],
            ["桌面工具", "导出或通知操作", "系统文件对话框、通知、本地目录", "导出文件 / 系统反馈"],
        ],
        widths=[1.25, 1.55, 2.55, 1.45],
    )
    add_image(doc, ASSETS / "architecture.png", 6.7, "图 1  Echofield 功能与技术结构")

    add_heading(doc, "3.3 界面与导航", 2)
    add_body(
        doc,
        "应用使用单窗口导航，顶部固定入口为“我的歌单、发现、搜索、AI 策展”，底部固定播放器。"
        "AI 策展页分为场景输入、结果歌单和本地歌单栏三块，用户不用离开当前页面就能生成、播放、反馈和删除。",
    )
    add_table(
        doc,
        ["界面", "正常状态", "空状态", "错误或回退"],
        [
            ["我的歌单", "登录账号与个人歌单", "提示扫码登录", "会话失效时重新登录"],
            ["搜索", "歌曲、歌手、专辑结果", "没有找到相关内容", "接口离线提示并保留输入"],
            ["AI 策展", "场景标签、歌曲理由、反馈", "等待一次场景描述", "在线失败时使用 LOCAL CACHE"],
            ["本地歌单", "列表、详情、播放", "还没有保存的 AI 歌单", "删除确认和反馈保存失败提示"],
        ],
        widths=[1.25, 2.0, 1.75, 1.8],
    )
    add_body(
        doc,
        "视觉规范采用深色声场背景、暖白正文、低饱和灰绿和金色状态点。标题、按钮、卡片和状态提示共用同一色彩与圆角体系；"
        "加载中、成功和失败均有独立文案，不使用点了无响应的占位按钮。",
    )

    doc.add_page_break()
    add_heading(doc, "3.4 数据设计", 2)
    add_table(
        doc,
        ["表", "主要字段", "用途"],
        [
            ["tracks", "id、name、artists、album、cover、duration、is_favorite", "歌曲缓存与收藏"],
            ["playlists", "id、name、query、scene、kind、created_at", "AI 歌单主记录"],
            ["playlist_items", "playlist_id、track_id、position、reason", "曲目顺序与推荐理由"],
            ["listening_sessions", "track_id、started_at、ended_at、played_seconds、context", "收听历史和场景统计"],
            ["ai_curations", "id、query、scene、model、confidence、feedback", "模型结果与用户反馈"],
            ["settings", "key、value", "播放器和模型设置"],
        ],
        widths=[1.45, 3.3, 1.95],
    )
    add_body(
        doc,
        "数据库启用外键，并通过 `playlist_id + track_id`、时间索引和事务保证歌单保存的一致性。"
        "应用启动时会自动检查 `ai_curations` 的反馈字段并做向后兼容迁移，旧数据库不会被直接丢弃。",
    )

    add_heading(doc, "3.5 AI 流程与控制权", 2)
    add_body(
        doc,
        "AI 环节使用 `natural` 的朴素贝叶斯分类器。输入上下文包含场景原句、歌名、歌手、专辑、歌词摘录、关键词和最近常听歌曲。"
        "代码决定候选来源、缓存策略、ID 合法性、顺序约束和数据落库；模型决定场景类别与歌曲排序。",
    )
    add_image(doc, ASSETS / "ai-flow.png", 6.7, "图 2  AI 策展流程、程序控制边界与反馈闭环")
    add_body(
        doc,
        "模型输出先写成版本化 JSON：`version、scene、sceneLabel、confidence、model、items[]`，每首歌包含 `trackId、position、reason`。"
        "解析层会拒绝不存在的歌曲 ID、重复 ID、断开的顺序和过短理由。这样即使未来换成本地语言模型，业务层仍能阻止幻觉歌曲进入歌单。",
    )
    add_body(
        doc,
        "英文提示词不是当前本地分类器的直接输入，但自然语言场景句、预设示例和歌词上下文承担了上下文工程的作用。"
        "当用户标记“不合适”时，反馈写入 `ai_curations`；下一次同场景策展会降低置信度，并重新计算排序。",
    )
    add_table(
        doc,
        ["控制环节", "由谁决定", "具体规则"],
        [
            ["候选来源与缓存", "程序", "并行请求、去重、缓存写入和离线回退由代码执行"],
            ["场景类别与排序", "模型", "根据场景文本、歌词、关键词和历史计算概率"],
            ["歌曲是否合法", "程序", "只接受候选集合中真实存在的 ID，不信任模型自造信息"],
            ["流程何时结束", "程序", "校验通过后保存；无候选或校验失败则显示错误并保留输入"],
        ],
        widths=[1.45, 1.15, 4.1],
        font_size=8.5,
    )

    doc.add_page_break()
    add_heading(doc, "3.6 技术选型", 2)
    add_table(
        doc,
        ["工具或技术", "用途", "选择理由", "备选"],
        [
            ["Electron", "桌面窗口、IPC、通知、文件对话框", "复用已完成的 React 播放器并接入本地能力", "Tauri"],
            ["React + TypeScript", "多界面与状态管理", "组件化、类型约束、现有代码基础", "Vue"],
            ["sql.js + SQLite", "本地业务数据", "无需原生编译，安装包内可稳定运行", "better-sqlite3"],
            ["Natural", "本地文本分类", "轻量、离线、可解释，适合短文本场景", "Transformers.js"],
            ["Three.js + GSAP", "3D 专辑架与界面过渡", "保留视觉辨识度并复用现有实现", "CSS 3D"],
            ["Vite", "开发与生产构建", "启动快，配置少", "Webpack"],
            ["Git + GitHub", "版本历史和交付", "能直接展示每轮真实改动", "本地 ZIP 归档"],
        ],
        widths=[1.25, 2.0, 2.45, 1.1],
        font_size=8.1,
    )

    add_heading(doc, "3.7 迭代计划", 2)
    add_table(
        doc,
        ["轮次", "目标", "计划结果"],
        [
            ["第 1 轮", "把 Web 播放器升级为可安装桌面应用", "Electron、SQLite、本地 AI 雏形"],
            ["第 2 轮", "让 AI 和反馈形成可验证闭环", "严格 JSON、缓存回退、反馈写入"],
            ["第 3 轮", "修复正式包并补齐发布证据", "图标、EPIPE 修复、安装验证"],
            ["第 4 轮", "提高登录与持久化稳定性", "显式会话 ID、扫码 Cookie 与重启恢复"],
            ["第 5 轮", "补齐说明文档和演示交付", "Word/PDF、AI 使用说明、视频草稿"],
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
        "五轮计划按风险排序：先解决一票否决的安装形态，再补 AI 与数据闭环，随后处理正式包缺陷、登录稳定性和交付文档。"
        "每一轮都有可复现测试或截图，避免把“写了代码”当成“功能完成”。",
    )

    doc.add_page_break()
    add_heading(doc, "4 最终方案与功能", 1)
    add_heading(doc, "4.1 AI 场景策展主流程", 2)
    add_body(
        doc,
        "用户输入场景后，应用并行获取搜索结果、个性化新歌和每日推荐，合并去重并把候选元数据写入 SQLite。"
        "歌词只取前 24 首候选，在单首歌词失败时继续处理其他歌曲，不会因单点异常终止整个歌单。",
    )
    add_image(
        doc,
        ROOT / "refs" / "curator-feedback-check.png",
        6.65,
        "图 3  生成完成后的场景歌单、推荐理由和“合适/不合适”反馈",
    )
    add_body(
        doc,
        "结果页保留场景、置信度、推荐理由和歌曲顺序。用户可以直接播放全部、导出 JSON、删除歌单，或对结果进行反馈。"
        "反馈不是装饰按钮，它通过 IPC 更新 `ai_curations.feedback` 和 `feedback_at`，并在本地歌单栏显示“已认可”或“待调整”。",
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
            ["收藏", "收藏图标和本地收藏列表", "tracks.is_favorite"],
            ["收听记录", "历史曲目与分钟统计", "listening_sessions"],
            ["数据导出", "JSON 歌单与 SQLite 文件", "系统保存对话框"],
        ],
        widths=[1.6, 2.65, 2.45],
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
        "图 4  模拟网易云接口失败时的本地缓存策展结果",
    )
    add_body(
        doc,
        "这种回退只解决“场景组织”问题，不伪装在线播放能力。断网时用户可以继续生成和查看缓存歌单，但播放仍会按实际网络状态提示失败。",
    )

    add_heading(doc, "5 安装与运行", 1)
    add_body(
        doc,
        "交付安装文件为 `Echofield Setup 0.1.1.exe`，支持 Windows 10/11 x64。安装向导允许选择当前用户或所有用户，"
        "并提供桌面快捷方式和开始菜单入口。当前安装包未配置商业代码签名，SmartScreen 可能显示未知发布者。",
    )
    add_image(
        doc,
        ROOT / "refs" / "installer-window.png",
        4.6,
        "图 5  Windows 安装向导与 Echofield 应用图标",
    )
    add_table(
        doc,
        ["步骤", "操作", "验收结果"],
        [
            ["1", "双击安装程序，选择安装用户", "向导正常显示，图标正确"],
            ["2", "选择安装目录并完成安装", "文件完整写入，快捷方式创建"],
            ["3", "从安装目录启动 Echofield", "主窗口、WebGL 与原生桥正常"],
            ["4", "进入 AI 策展并生成歌单", "12 首候选写入 SQLite 并可播放"],
            ["5", "关闭再打开应用", "本地歌单、反馈和会话 ID 保留"],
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
        "源码仓库：https://github.com/ShawXn/echofield 。仓库保留 Web 播放器基线、桌面化、AI 闭环、正式包修复和扫码登录修复的真实提交；"
        "安装包和演示视频作为独立大文件提交，不放入 Git 历史。",
    )
    add_body(
        doc,
        "演示视频按 3 分钟以内设计，镜头顺序为安装向导、首次启动、AI 场景输入、歌单播放、反馈写入、断网缓存回退和本地数据导出。"
        "课程要求视频由本人出声讲解；自动化录屏与分镜脚本用于降低录制成本，最终提交前需使用本人声音完成旁白。",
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
        "本项目把 AI 分成两类使用并分别说明。第一类是产品内 AI：本地朴素贝叶斯模型完成场景分类、候选排序和推荐理由生成；"
        "第二类是开发过程 AI：使用 Codex 辅助梳理要求、检查现有项目、编写 Electron/SQLite 代码、定位扫码登录缺陷和生成文档。",
    )
    add_table(
        doc,
        ["AI 参与部分", "使用的输入或策略", "本人判断与修改"],
        [
            ["需求差距分析", "附课程要求文档，要求逐条对照现状和硬门槛", "确认音乐播放器方向，选择场景策展作为核心"],
            ["Electron 与数据库", "要求保留现有 UI，优先桌面安装、本地能力和可回滚实现", "确认 SQLite、本地数据路径和导出范围"],
            ["AI 策展实现", "要求模型输出 JSON、校验真实 ID、提供失败回退", "保留本地模型，拒绝只做聊天框式的伪 AI"],
            ["登录缺陷修复", "提供扫码后未登录截图，要求追踪轮询、Cookie 和会话", "确认显式会话 ID 方案并执行安装版复测"],
            ["测试与文档", "要求运行类型检查、数据库测试、安装版启动验证", "核对截图、完成度表与真实限制，不隐瞒未完成项"],
        ],
        widths=[1.45, 2.75, 2.5],
        font_size=8.6,
    )
    add_body(
        doc,
        "AI 生成代码没有直接视为正确结果。项目通过 TypeScript 检查、SQLite 持久化测试、会话恢复测试、Vite 构建、"
        "未打包桌面运行和独立目录安装运行进行验收；发现正式包 `EPIPE` 和扫码会话被替换时，均回到代码和测试中修复。",
    )

    add_heading(doc, "9 迭代过程", 1)
    add_table(
        doc,
        ["阶段", "改了什么", "为什么改", "效果"],
        [
            ["基线 0804c5a", "保留原有 Web 播放器、3D 专辑与歌词体验", "明确原有优势", "避免从零重写界面"],
            ["第 1 轮 b6f8eb7", "Electron、SQLite、AI 策展页面与本地 IPC", "解决网页形态和无本地数据问题", "形成桌面 AI 主线"],
            ["第 2 轮 7686875", "严格 JSON、ID 回验、缓存、反馈和数据库测试", "让 AI 和本地数据成为闭环", "接口失败仍可缓存策展"],
            ["第 3 轮 685382c", "正式图标、EPIPE 修复、README 和安装证据", "修复只在正式包出现的问题", "安装版首次稳定启动"],
            ["第 4 轮 ef51740", "显式桌面会话 ID 与扫码恢复测试", "扫码后 Cookie 未落到同一会话", "803 成功后可读账号并重启恢复"],
            ["第 5 轮 ba41fe2", "作品说明、AI 使用说明和演示视频草稿", "补齐课程要求的交付物", "形成可提交的文档与录屏素材"],
        ],
        widths=[1.25, 2.45, 1.8, 1.2],
        font_size=8.3,
    )
    add_body(
        doc,
        "设计与成品的差异主要来自交付形态。原设计重点是沉浸式播放，迭代后把 AI 场景组织提升为主线，"
        "播放和视觉成为结果承接层；界面保留深色声场语言，但新增了更密集的数据和反馈操作。",
    )

    add_heading(doc, "10 完成度对照表", 1)
    add_table(
        doc,
        ["模块", "功能", "状态", "说明"],
        [
            ["AI 策展", "场景输入与预设", "已完成", "自然语言输入，空输入有校验"],
            ["AI 策展", "本地分类与排序", "已完成", "场景、歌词、历史与关键词参与"],
            ["AI 策展", "严格 JSON 与 ID 回验", "已完成", "不存在的歌曲 ID 会被拒绝"],
            ["AI 策展", "离线缓存回退", "已完成", "显示 LOCAL CACHE"],
            ["本地数据", "歌单保存、读取、删除", "已完成", "SQLite 持久化"],
            ["本地数据", "反馈修改", "已完成", "合适/不合适可重复更新"],
            ["本地数据", "收藏与收听历史", "已完成", "播放结束写入会话"],
            ["播放器", "搜索、播放、队列", "已完成", "原播放器能力保留"],
            ["播放器", "失败与试听提示", "已完成", "直链失败重试，版权限制提示"],
            ["桌面", "Windows 安装包", "已完成", "NSIS 安装与独立目录验证"],
            ["桌面", "图标、通知与导出", "已完成", "原生能力经 IPC 调用"],
            ["登录", "扫码登录与重启恢复", "已完成", "会话测试和 0.1.1 打包验证"],
            ["工程", "三轮以上 Git 记录", "已完成", "GitHub 保留五轮升级提交"],
            ["工程", "自动化与桌面验收", "已完成", "AI、数据库、会话测试均通过"],
            ["交付", "演示视频", "待本人配音", "分镜与自动录屏素材完成，需本人声音"],
        ],
        widths=[1.05, 2.55, 1.05, 2.1],
        font_size=8.3,
    )

    add_heading(doc, "11 验证记录", 1)
    add_table(
        doc,
        ["验证项", "命令或方法", "结果"],
        [
            ["TypeScript 与生产构建", "pnpm check", "通过"],
            ["AI JSON 契约", "pnpm test:ai", "通过，4 首测试候选"],
            ["SQLite 建表与持久化", "pnpm test:database", "通过，7 张表，反馈重启保留"],
            ["扫码 Cookie 与会话恢复", "pnpm test:session", "通过，803 后账号读取和重启恢复"],
            ["开发态桌面启动", "Electron + CDP 检查", "WebGL 正常，控制台无异常"],
            ["未打包正式版", "release/win-unpacked/Echofield.exe", "AI 生成 12 首，原生桥正常"],
            ["安装版", "安装到独立目录后启动", "主窗口和 AI 策展正常"],
            ["离线回退", "拦截搜索、推荐和歌词接口", "LOCAL CACHE 生成 12 首"],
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
        "仍需继续提升的地方有三点。第一，本地分类器对隐喻和极短输入仍可能误判，后续可尝试量化后的本地小语言模型；"
        "第二，当前推荐质量依赖网易云候选集合，未来可加入用户手动替换曲目的训练数据；第三，安装包未签名，正式公开分发前应补代码签名和自动更新。",
    )
    add_body(
        doc,
        "下一步先在三位真实用户中试用，记录他们如何描述场景、哪些推荐理由最有帮助，再调整标签和排序。"
        "继续扩展时优先做可解释性和本地隐私，而不是增加孤立功能。",
    )

    output = OUTPUT / "Echofield_作品说明文档_v0.1.1.docx"
    doc.save(output)
    print(output)


if __name__ == "__main__":
    build_report()
