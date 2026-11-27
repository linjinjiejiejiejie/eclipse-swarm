# 星蚀虫潮 · 画面锐度体检：对比两张截图的边缘能量 / 拉普拉斯方差（越大越锐利）
import sys, json
import numpy as np
from PIL import Image


def lap_var(gray):
    # 4 邻域拉普拉斯
    lap = (
        -4.0 * gray[1:-1, 1:-1]
        + gray[:-2, 1:-1] + gray[2:, 1:-1]
        + gray[1:-1, :-2] + gray[1:-1, 2:]
    )
    return float(lap.var())


def grad_energy(gray):
    gx = np.abs(np.diff(gray, axis=1)).mean()
    gy = np.abs(np.diff(gray, axis=0)).mean()
    return float(gx + gy)


def stats(path, cx, cy, half):
    im = Image.open(path).convert('L')
    a = np.asarray(im, dtype=np.float32)
    h, w = a.shape
    x0, x1 = max(0, cx - half), min(w, cx + half)
    y0, y1 = max(0, cy - half), min(h, cy + half)
    crop = a[y0:y1, x0:x1]
    return {
        'file': path.split('\\')[-1],
        'crop': [int(x0), int(y0), int(x1), int(y1)],
        'lap_var_crop': round(lap_var(crop), 1),
        'grad_energy_crop': round(grad_energy(crop), 3),
        'lap_var_full': round(lap_var(a), 1),
        'grad_energy_full': round(grad_energy(a), 3),
        'mean_lum_crop': round(float(crop.mean()), 1),
    }


if __name__ == '__main__':
    # 玩家在 1600x900 画面中心 (800,450)；再取一块"敌群区"做参考
    out = {
        'player_region': [
            stats('screenshots/_before.png', 800, 450, 70),
            stats('screenshots/_after.png', 800, 450, 70),
        ],
        'left_swarm_region': [
            stats('screenshots/_before.png', 520, 450, 90),
            stats('screenshots/_after.png', 520, 450, 90),
        ],
        'full_frame': [
            stats('screenshots/_before.png', 800, 450, 450),
            stats('screenshots/_after.png', 800, 450, 450),
        ],
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))