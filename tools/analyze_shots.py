# 星蚀虫潮 · 截图像素体检（无法用眼睛看，用统计量判断画面是否真的渲染出来）
import sys, os, json
from PIL import Image

def analyze(path):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    px = im.load()
    step = 2
    total = 0
    nonblack = 0
    bright = 0
    colors = set()
    red_text = 0
    cyan_hud = 0
    green_hud = 0
    center_colorful = 0
    left_top_bg = 0
    lum_sum = 0
    maxlum = 0
    for y in range(0, h, step):
        for x in range(0, w, step):
            r, g, b = px[x, y]
            total += 1
            lum = (r * 299 + g * 587 + b * 114) // 1000
            lum_sum += lum
            maxlum = max(maxlum, lum)
            if lum > 6:
                nonblack += 1
            if lum > 40:
                bright += 1
            if len(colors) < 30000:
                colors.add((r // 8, g // 8, b // 8))
            # 顶部中央 HUD 区域（时间/经验条）
            if 0.40 * w < x < 0.60 * w and 0.03 * h < y < 0.12 * h:
                if b > 150 and g > 130 and r < 160:
                    cyan_hud += 1
            if 0.20 * w < x < 0.80 * w and 0.11 * h < y < 0.18 * h:
                if g > 140 and b < 160 and r < 160:
                    green_hud += 1
            # 战斗区中心：彩色像素（敌机/子弹/粒子）
            if 0.30 * w < x < 0.70 * w and 0.30 * h < y < 0.70 * h:
                mx, mn = max(r, g, b), min(r, g, b)
                if mx > 90 and (mx - mn) > 40:
                    center_colorful += 1
            # 启动错误浮层检测：左上角红色文字（#ff6b7a）
            if x < 0.6 * w and y < 0.25 * h:
                if r > 180 and g < 130 and b < 140:
                    red_text += 1
    area = (w // step) * (h // step)
    return {
        'file': os.path.basename(path),
        'size': [w, h],
        'mean_lum': round(lum_sum / total, 1),
        'max_lum': maxlum,
        'nonblack_ratio': round(nonblack / area, 3),
        'bright_ratio': round(bright / area, 3),
        'unique_colors': len(colors),
        'red_error_px': red_text,
        'cyan_hud_px': cyan_hud,
        'green_xpbar_px': green_hud,
        'center_colorful_px': center_colorful,
    }

if __name__ == '__main__':
    out = []
    for p in sys.argv[1:]:
        if not os.path.exists(p):
            out.append({'file': p, 'error': 'missing'})
            continue
        try:
            out.append(analyze(p))
        except Exception as e:
            out.append({'file': p, 'error': str(e)})
    print(json.dumps(out, ensure_ascii=False, indent=2))