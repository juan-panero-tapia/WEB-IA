"""Genera PDFs profesionales de los informes de ciclismo."""
import re
from fpdf import FPDF

class CyclingPDF(FPDF):
    def __init__(self, title_text):
        super().__init__()
        self.title_text = title_text
        self.set_auto_page_break(auto=True, margin=20)
    
    def header(self):
        self.set_font('Helvetica', 'B', 9)
        self.set_text_color(120, 120, 120)
        self.cell(0, 8, self.title_text, 0, 0, 'L')
        self.cell(0, 8, '28 Abril 2026', 0, 1, 'R')
        self.set_draw_color(0, 102, 204)
        self.set_line_width(0.5)
        self.line(10, 14, 200, 14)
        self.ln(4)
    
    def footer(self):
        self.set_y(-15)
        self.set_font('Helvetica', 'I', 8)
        self.set_text_color(150, 150, 150)
        self.cell(0, 10, f'Pagina {self.page_no()}/{{nb}}', 0, 0, 'C')
    
    def chapter_title(self, title):
        self.set_font('Helvetica', 'B', 14)
        self.set_text_color(0, 70, 140)
        self.cell(0, 10, sanitize(title), 0, 1, 'L')
        self.set_draw_color(0, 102, 204)
        self.line(10, self.get_y(), 200, self.get_y())
        self.ln(3)
    
    def section_title(self, title):
        self.set_font('Helvetica', 'B', 11)
        self.set_text_color(50, 50, 50)
        self.cell(0, 8, sanitize(title), 0, 1, 'L')
        self.ln(1)
    
    def body_text(self, text):
        self.set_font('Helvetica', '', 9)
        self.set_text_color(40, 40, 40)
        self.multi_cell(0, 5, sanitize(text))
        self.ln(2)
    
    def code_block(self, text):
        self.set_fill_color(245, 245, 245)
        self.set_font('Courier', '', 8)
        self.set_text_color(40, 40, 40)
        x = self.get_x()
        y = self.get_y()
        lines = text.strip().split('\n')
        for line in lines:
            if self.get_y() > 270:
                self.add_page()
            self.cell(190, 4.5, '  ' + sanitize(line[:110]), 0, 1, 'L', fill=True)
        self.ln(3)
    
    def add_table(self, headers, rows):
        # Calculate column widths
        n = len(headers)
        available = 190
        col_w = [available / n] * n
        
        # Header
        self.set_font('Helvetica', 'B', 8)
        self.set_fill_color(0, 70, 140)
        self.set_text_color(255, 255, 255)
        for i, h in enumerate(headers):
            self.cell(col_w[i], 6, sanitize(h.strip()), 1, 0, 'C', fill=True)
        self.ln()
        
        # Rows
        self.set_font('Helvetica', '', 8)
        self.set_text_color(40, 40, 40)
        fill = False
        for row in rows:
            if self.get_y() > 270:
                self.add_page()
            self.set_fill_color(240, 245, 255) if fill else self.set_fill_color(255, 255, 255)
            for i, cell in enumerate(row):
                self.cell(col_w[i], 5.5, sanitize(cell.strip()[:30]), 1, 0, 'C', fill=True)
            self.ln()
            fill = not fill
        self.ln(3)
    
    def highlight_box(self, text, color='blue'):
        if color == 'blue':
            self.set_fill_color(230, 240, 255)
            self.set_draw_color(0, 102, 204)
        elif color == 'green':
            self.set_fill_color(230, 255, 230)
            self.set_draw_color(0, 153, 0)
        elif color == 'orange':
            self.set_fill_color(255, 245, 230)
            self.set_draw_color(255, 153, 0)
        
        self.set_font('Helvetica', '', 9)
        self.set_text_color(40, 40, 40)
        x = self.get_x()
        y = self.get_y()
        self.rect(x, y, 190, 8, 'DF')
        self.cell(190, 8, '  ' + sanitize(text), 0, 1, 'L')
        self.ln(2)


def sanitize(text):
    """Replace Unicode chars unsupported by latin-1."""
    replacements = {
        '\u2191': '^', '\u2193': 'v', '\u2192': '->', '\u2190': '<-',
        '\u2713': 'OK', '\u2717': 'X', '\u2022': '-', '\u2026': '...',
        '\u2500': '-', '\u2502': '|', '\u2552': '=', '\u2550': '=',
        '\u2554': '+', '\u2557': '+', '\u255a': '+', '\u255d': '+',
        '\u2560': '+', '\u2563': '+', '\u2566': '+', '\u2569': '+',
        '\u256c': '+', '\u2551': '|',
        '\u2605': '*', '\u2606': '*',  # stars
        '\u2610': '[ ]', '\u2611': '[x]', '\u2612': '[x]',  # checkboxes
        '\u2714': 'OK', '\u2716': 'X',
        '\u25cf': '-', '\u25cb': 'o', '\u25a0': '#', '\u25a1': '[ ]',
        '\u2b06': '^', '\u2b07': 'v',
        '\u2794': '->', '\u279c': '->',
        '\u00e9': 'e', '\u00e1': 'a', '\u00ed': 'i', '\u00f3': 'o', '\u00fa': 'u',
        '\u00f1': 'n',
        '\u2264': '<=', '\u2265': '>=', '\u2260': '!=',
        '\u2014': '--', '\u2013': '-',
        '\u201c': '"', '\u201d': '"', '\u2018': "'", '\u2019': "'",
        '\u2666': '*',
        chr(9744): '[ ]', chr(9745): '[x]', chr(9733): '*',
        chr(8226): '-',
    }
    for k, v in replacements.items():
        text = text.replace(k, v)
    # Remove any remaining non-latin1 chars
    return text.encode('latin-1', errors='replace').decode('latin-1')


def parse_md_table(text):
    """Extract headers and rows from a markdown table string."""
    lines = [l.strip() for l in text.strip().split('\n') if l.strip()]
    if len(lines) < 2:
        return None, None
    headers = [c.strip() for c in lines[0].split('|') if c.strip()]
    rows = []
    for line in lines[2:]:  # skip separator
        cells = [c.strip() for c in line.split('|') if c.strip()]
        if cells:
            rows.append(cells)
    return headers, rows


def md_to_pdf(md_path, pdf_path, title):
    with open(md_path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    pdf = CyclingPDF(title)
    pdf.alias_nb_pages()
    pdf.add_page()
    
    # Title page
    pdf.set_font('Helvetica', 'B', 22)
    pdf.set_text_color(0, 70, 140)
    pdf.ln(30)
    pdf.cell(0, 15, title, 0, 1, 'C')
    pdf.set_font('Helvetica', '', 12)
    pdf.set_text_color(100, 100, 100)
    pdf.cell(0, 10, 'Atleta: Juan | 56 anos | 73kg | FTP ~210W', 0, 1, 'C')
    pdf.cell(0, 8, 'Evento objetivo: 6 de junio 2026 (5h, 3000+ kJ)', 0, 1, 'C')
    pdf.cell(0, 8, 'Generado: 28 abril 2026', 0, 1, 'C')
    pdf.ln(10)
    
    # Process content
    lines = content.split('\n')
    i = 0
    in_code = False
    code_buffer = []
    in_table = False
    table_buffer = []
    
    while i < len(lines):
        line = lines[i]
        
        # Code blocks
        if line.strip().startswith('```'):
            if in_code:
                pdf.code_block('\n'.join(code_buffer))
                code_buffer = []
                in_code = False
            else:
                # Flush table if pending
                if in_table and table_buffer:
                    h, r = parse_md_table('\n'.join(table_buffer))
                    if h and r:
                        pdf.add_table(h, r)
                    table_buffer = []
                    in_table = False
                in_code = True
            i += 1
            continue
        
        if in_code:
            code_buffer.append(line)
            i += 1
            continue
        
        # Tables
        if '|' in line and line.strip().startswith('|'):
            if not in_table:
                in_table = True
                table_buffer = []
            table_buffer.append(line)
            i += 1
            continue
        elif in_table:
            h, r = parse_md_table('\n'.join(table_buffer))
            if h and r:
                pdf.add_table(h, r)
            table_buffer = []
            in_table = False
        
        stripped = line.strip()
        
        # Skip YAML front matter
        if stripped == '---':
            i += 1
            continue
        
        # Headers
        if stripped.startswith('# ') and not stripped.startswith('## '):
            # Skip main title (already on cover)
            i += 1
            continue
        elif stripped.startswith('## '):
            if pdf.get_y() > 230:
                pdf.add_page()
            pdf.chapter_title(stripped[3:])
        elif stripped.startswith('### '):
            pdf.section_title(stripped[4:])
        elif stripped.startswith('#### '):
            pdf.set_font('Helvetica', 'BI', 10)
            pdf.set_text_color(60, 60, 60)
            pdf.cell(0, 7, sanitize(stripped[5:]), 0, 1, 'L')
            pdf.ln(1)
        # Bold lines (highlights)
        elif stripped.startswith('**') and stripped.endswith('**'):
            text = stripped.replace('**', '')
            pdf.set_font('Helvetica', 'B', 9)
            pdf.set_text_color(40, 40, 40)
            pdf.cell(0, 6, sanitize(text), 0, 1, 'L')
            pdf.ln(1)
        # Star highlights
        elif stripped.startswith(chr(9733)) or stripped.startswith('*'):
            clean = stripped.lstrip('*').lstrip(chr(9733)).strip().rstrip('*')
            if clean:
                pdf.set_font('Helvetica', 'I', 9)
                pdf.set_text_color(80, 80, 80)
                pdf.multi_cell(0, 5, sanitize(clean))
                pdf.ln(1)
        # Bullet points
        elif stripped.startswith('- ') or stripped.startswith('  -'):
            indent = len(line) - len(line.lstrip())
            text = stripped.lstrip('- ').strip()
            # Clean bold markers
            text = text.replace('**', '')
            pdf.set_font('Helvetica', '', 9)
            pdf.set_text_color(40, 40, 40)
            prefix = '    ' * (indent // 2) + '- '
            pdf.cell(5 + indent * 2, 5, '')
            pdf.multi_cell(180 - indent * 2, 5, sanitize(prefix + text))
            pdf.ln(0.5)
        # Numbered items
        elif len(stripped) > 2 and stripped[0].isdigit() and stripped[1] in '.':
            text = stripped[2:].strip().lstrip('.').strip()
            text = text.replace('**', '')
            pdf.set_font('Helvetica', '', 9)
            pdf.set_text_color(40, 40, 40)
            pdf.multi_cell(0, 5, sanitize(stripped[0] + '. ' + text))
            pdf.ln(1)
        # Checkbox items
        elif stripped.startswith(chr(9744)) or stripped.startswith(chr(9745)):
            pdf.set_font('Helvetica', '', 9)
            pdf.set_text_color(40, 40, 40)
            pdf.multi_cell(0, 5, '  ' + sanitize(stripped))
            pdf.ln(0.5)
        # Separator lines
        elif stripped.startswith(chr(9552)) or all(c == '=' for c in stripped):
            pass  # skip decorative lines
        # Regular text
        elif stripped and not stripped.startswith('title:') and not stripped.startswith('subtitle:') and not stripped.startswith('date:'):
            # Clean markdown formatting
            text = stripped.replace('**', '').replace('`', '').replace('> ', '')
            if text:
                pdf.body_text(text)
        
        i += 1
    
    # Flush remaining table
    if in_table and table_buffer:
        h, r = parse_md_table('\n'.join(table_buffer))
        if h and r:
            pdf.add_table(h, r)
    
    pdf.output(pdf_path)
    print(f"PDF generado: {pdf_path}")


if __name__ == '__main__':
    md_to_pdf(
        'docs/informe-estado-forma.md',
        'cycling-data/informes/informe-estado-forma.pdf',
        'Informe Estado de Forma'
    )
    md_to_pdf(
        'cycling-data/plan-2-semanas.md',
        'cycling-data/informes/plan-2-semanas.pdf',
        'Plan Entrenamiento 2 Semanas'
    )
    print("Ambos PDFs generados correctamente.")
