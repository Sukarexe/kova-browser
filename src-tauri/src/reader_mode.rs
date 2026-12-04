use crate::models::ReaderStyle;

pub fn build_toggle_reader_script(style: &ReaderStyle) -> String {
    let theme_json = serde_json::to_string(&style.theme).unwrap_or_else(|_| "\"white\"".to_string());
    let font_json =
        serde_json::to_string(&style.font_family).unwrap_or_else(|_| "\"san-francisco\"".to_string());
    let size = style.font_size.clamp(14, 28);

    format!(
        r#"(() => {{
  const existing = document.getElementById('sequoia-reader-overlay');
  if (existing) {{
    existing.remove();
    document.documentElement.style.overflow = document.documentElement.dataset.sequoiaPrevOverflow || '';
    document.body.style.overflow = document.body.dataset.sequoiaPrevOverflow || '';
    delete window.__sequoiaUpdateReaderStyle;
    return;
  }}

  const THEMES = {{
    white: {{ bg: '#FFFFFF', text: '#1D1D1F', muted: '#6E6E73', surface: '#F5F5F7', border: 'rgba(0,0,0,0.08)' }},
    sepia: {{ bg: '#F8F1E3', text: '#4F321C', muted: '#8A6D53', surface: '#EFE5D1', border: 'rgba(79,50,28,0.12)' }},
    gray:  {{ bg: '#5A5A5C', text: '#E5E5EA', muted: '#C7C7CC', surface: '#48484A', border: 'rgba(255,255,255,0.14)' }},
    night: {{ bg: '#121212', text: '#B0B0B0', muted: '#7A7A7A', surface: '#1E1E1E', border: 'rgba(255,255,255,0.10)' }},
  }};

  const FONTS = {{
    'san-francisco': '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif',
    'new-york': '"New York", Georgia, "Times New Roman", serif',
    'athelas': 'Athelas, Cambria, Georgia, serif',
    'charter': 'Charter, "Bitstream Charter", Georgia, serif',
  }};

  const scoreElement = (el) => {{
    if (!el || el.id === 'sequoia-reader-overlay') return 0;
    const paragraphs = el.querySelectorAll('p');
    let textLen = 0;
    for (const p of paragraphs) {{
      textLen += (p.innerText || '').trim().length;
    }}
    if (textLen < 80) return 0;
    let linkLen = 0;
    for (const a of el.querySelectorAll('a')) {{
      linkLen += (a.innerText || '').trim().length;
    }}
    const linkDensity = Math.min(0.9, linkLen / Math.max(1, textLen));
    let bonus = 1.0;
    const tag = el.tagName.toLowerCase();
    if (tag === 'article') bonus = 1.6;
    else if (tag === 'main' || el.getAttribute('role') === 'main') bonus = 1.35;
    return textLen * (1.0 - linkDensity) * bonus;
  }};

  const candidates = Array.from(document.querySelectorAll('article, main, [role="main"], section, div'));
  let best = null;
  let bestScore = 0;
  for (const el of candidates) {{
    const s = scoreElement(el);
    if (s > bestScore) {{
      bestScore = s;
      best = el;
    }}
  }}

  const sourceNode = best || document.body;
  const clone = sourceNode.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, nav, aside, iframe, form, footer, [class*="ad-"], [class*="advert"], [class*="promo"], [id*="ad-"]').forEach((n) => n.remove());

  document.documentElement.dataset.sequoiaPrevOverflow = document.documentElement.style.overflow || '';
  document.body.dataset.sequoiaPrevOverflow = document.body.style.overflow || '';
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';

  const overlay = document.createElement('div');
  overlay.id = 'sequoia-reader-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow-y:auto;padding:48px 24px 96px;transition:background-color 180ms ease,color 180ms ease;';

  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;top:16px;right:20px;z-index:2147483647;display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;backdrop-filter:blur(16px);box-shadow:0 8px 24px rgba(0,0,0,0.18);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:12px;';

  const container = document.createElement('article');
  container.style.cssText = 'max-width:680px;margin:0 auto;line-height:1.72;';

  const domainLine = document.createElement('div');
  domainLine.textContent = location.hostname.replace(/^www\./, '');
  domainLine.style.cssText = 'font-size:12px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:10px;';

  const titleEl = document.createElement('h1');
  const pageH1 = document.querySelector('h1');
  titleEl.textContent = (pageH1 && pageH1.innerText.trim()) || document.title || location.hostname;
  titleEl.style.cssText = 'font-size:2em;line-height:1.22;font-weight:700;margin:0 0 24px 0;';

  const contentWrap = document.createElement('div');
  contentWrap.appendChild(clone);
  contentWrap.querySelectorAll('img').forEach((img) => {{
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
    img.style.borderRadius = '8px';
    img.style.margin = '16px 0';
  }});
  contentWrap.querySelectorAll('pre, code').forEach((code) => {{
    code.style.overflowX = 'auto';
    code.style.borderRadius = '6px';
  }});

  container.appendChild(domainLine);
  container.appendChild(titleEl);
  container.appendChild(contentWrap);

  let currentTheme = {theme_json};
  let currentFont = {font_json};
  let currentSize = {size};

  const applyStyle = (theme, fontFamily, fontSize) => {{
    currentTheme = THEMES[theme] ? theme : 'white';
    currentFont = FONTS[fontFamily] ? fontFamily : 'san-francisco';
    currentSize = Math.max(14, Math.min(28, Number(fontSize) || 18));
    const palette = THEMES[currentTheme];
    overlay.style.backgroundColor = palette.bg;
    overlay.style.color = palette.text;
    container.style.fontFamily = FONTS[currentFont];
    container.style.fontSize = currentSize + 'px';
    domainLine.style.color = palette.muted;
    bar.style.backgroundColor = palette.surface;
    bar.style.color = palette.text;
    bar.style.border = '1px solid ' + palette.border;
    contentWrap.querySelectorAll('a').forEach((a) => {{ a.style.color = currentTheme === 'night' || currentTheme === 'gray' ? '#0A84FF' : '#007AFF'; }});
  }};

  const makeBtn = (label, onClick) => {{
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.style.cssText = 'border:none;background:transparent;color:inherit;cursor:pointer;padding:4px 7px;border-radius:6px;font-weight:600;font-size:12px;';
    btn.onmouseenter = () => {{ btn.style.background = 'rgba(128,128,128,0.18)'; }};
    btn.onmouseleave = () => {{ btn.style.background = 'transparent'; }};
    btn.onclick = onClick;
    return btn;
  }};

  const swatchColors = {{ white: '#FFFFFF', sepia: '#F8F1E3', gray: '#5A5A5C', night: '#121212' }};
  Object.keys(swatchColors).forEach((t) => {{
    const sw = document.createElement('button');
    sw.title = t;
    sw.style.cssText = 'width:16px;height:16px;border-radius:50%;border:1px solid rgba(128,128,128,0.45);cursor:pointer;background:' + swatchColors[t] + ';';
    sw.onclick = () => applyStyle(t, currentFont, currentSize);
    bar.appendChild(sw);
  }});

  const fontSel = document.createElement('select');
  fontSel.style.cssText = 'background:transparent;color:inherit;border:1px solid rgba(128,128,128,0.28);border-radius:6px;padding:2px 6px;font-size:12px;cursor:pointer;';
  [['san-francisco', 'San Francisco'], ['new-york', 'New York'], ['athelas', 'Athelas'], ['charter', 'Charter']].forEach(([val, label]) => {{
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    opt.style.color = '#1D1D1F';
    fontSel.appendChild(opt);
  }});
  fontSel.value = currentFont;
  fontSel.onchange = () => applyStyle(currentTheme, fontSel.value, currentSize);
  bar.appendChild(fontSel);

  bar.appendChild(makeBtn('A-', () => applyStyle(currentTheme, currentFont, currentSize - 2)));
  bar.appendChild(makeBtn('A+', () => applyStyle(currentTheme, currentFont, currentSize + 2)));
  bar.appendChild(makeBtn('Close', () => {{
    overlay.remove();
    document.documentElement.style.overflow = document.documentElement.dataset.sequoiaPrevOverflow || '';
    document.body.style.overflow = document.body.dataset.sequoiaPrevOverflow || '';
    delete window.__sequoiaUpdateReaderStyle;
  }}));

  overlay.appendChild(bar);
  overlay.appendChild(container);
  document.documentElement.appendChild(overlay);
  applyStyle(currentTheme, currentFont, currentSize);

  window.__sequoiaUpdateReaderStyle = applyStyle;
}})();"#
    )
}

pub fn build_update_reader_style_script(style: &ReaderStyle) -> String {
    let theme_json = serde_json::to_string(&style.theme).unwrap_or_else(|_| "\"white\"".to_string());
    let font_json =
        serde_json::to_string(&style.font_family).unwrap_or_else(|_| "\"san-francisco\"".to_string());
    let size = style.font_size.clamp(14, 28);

    format!(
        "if (typeof window.__sequoiaUpdateReaderStyle === 'function') {{ window.__sequoiaUpdateReaderStyle({theme_json}, {font_json}, {size}); }}"
    )
}
