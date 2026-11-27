"""캐릭터 선택창 · HUD 초상화용 에셋 만들기.

원본 두 사람 일러스트(tmp/heroart/male_full.png · female_full.png, 흰 배경을 투명하게 만든 상태)에서
- 캐릭터 선택 카드용 그림 (select-*.png) — 머리 크기·위치를 남녀가 같게 맞춘 560×740 프레임
- 체력바 HUD 원형 프레임용 얼굴 중심 상반신 크롭 (face-*.png)
을 뽑아 public/assets/hero/ 에 저장합니다.
"""
import os
from PIL import Image
import numpy as np

SRC = '/workspace/tmp/heroart'
DST = '/workspace/projects/web-sword-academy/public/assets/hero'

CANVAS = (560, 740)
HEAD_PX = 175          # 카드 프레임 안에서 머리(정수리~턱)가 차지할 높이
HEAD_TOP = 34          # 정수리 y

JOBS = {
    # head: (정수리 y, 턱 y) — 원본 픽셀 기준 / face: HUD 초상화 크롭 상자
    'male': {'head': (8, 235), 'face': (296, 22, 596, 322)},
    'female': {'head': (0, 250), 'face': (226, 35, 526, 335)},
}

os.makedirs(DST, exist_ok=True)


def edge_fade(im_, px=18):
    arr = np.asarray(im_).astype(np.float32)
    w, h = im_.size
    xs = np.arange(w)[None, :]
    t = np.clip(np.minimum(xs, w - 1 - xs) / px, 0, 1)
    arr[:, :, 3] *= t
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')


for gender, cfg in JOBS.items():
    full = Image.open(os.path.join(SRC, f'{gender}_full.png')).convert('RGBA')

    top, chin = cfg['head']
    scale = HEAD_PX / (chin - top)
    art = full.resize((round(full.width * scale), round(full.height * scale)), Image.LANCZOS)

    canvas = Image.new('RGBA', CANVAS, (0, 0, 0, 0))
    # 얼굴 가운데를 프레임 가운데에 두고 붙입니다 (남자는 망토가 넓어 좌우가 조금 잘립니다)
    a = np.asarray(full)
    face_x = None
    r, g, b = a[:, :, 0].astype(int), a[:, :, 1].astype(int), a[:, :, 2].astype(int)
    skin = (r > 150) & (r - g > 12) & (g - b > 2) & (a[:, :, 3] > 200)
    ys, xs = np.where(skin[: int(chin * 1.2)])
    if len(xs):
        face_x = (xs.min() + xs.max()) / 2 * scale

    x = int(round((CANVAS[0] / 2) - face_x)) if face_x else (CANVAS[0] - art.width) // 2
    y = int(round(HEAD_TOP - top * scale))
    canvas.paste(art, (x, y), art)
    canvas = edge_fade(canvas)
    canvas.save(os.path.join(DST, f'select-{gender}.png'), optimize=True)
    print(gender, 'select', canvas.size, 'scale', round(scale, 3), 'x', x, 'y', y)

    face = full.crop(cfg['face']).resize((300, 300), Image.LANCZOS)
    face.save(os.path.join(DST, f'face-{gender}.png'), optimize=True)

for f in sorted(os.listdir(DST)):
    if f.startswith(('select', 'face')):
        p = os.path.join(DST, f)
        print(f, round(os.path.getsize(p) / 1024, 1), 'KB')
