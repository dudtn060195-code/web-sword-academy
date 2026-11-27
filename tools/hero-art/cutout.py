import os
import numpy as np
from PIL import Image
from scipy import ndimage

SRC = '/workspace/attachments/2026-11-28/EAB8EBFE-645C-40FC-B18E-7B327502AD5B-a6202622040740f19b0fd6840e23c947.jpg'
OUT = '/workspace/tmp/heroart'
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(np.int16)
h, w, _ = a.shape
mn = a.min(axis=2)
sat = a.max(axis=2) - mn
warm = a[:, :, 0] - a[:, :, 2]        # skin is warm (r>b); paper / crest is cool (b>=r)

# ── 1. paper background + faint crest ──
bg_like = (mn >= 222) & (sat <= 22)
lab, n = ndimage.label(bg_like, structure=np.ones((3, 3)))
border = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]])))
border.discard(0)
bg = np.isin(lab, list(border))
punched = 0
for i in range(1, n + 1):
    if i in border:
        continue
    m = lab == i
    # bright pockets = paper showing between hair strands (pale warm skin is not paper)
    cool = float((a[:, :, 2] - a[:, :, 0])[m].mean())
    if m.sum() >= 40 and mn[m].mean() >= 236 and abs(cool) <= 8:
        bg |= m
        punched += 1
print('pockets punched', punched)

fg = ~bg

# ── 2. drop ghost line-art fragments (separate from the character) ──
lab2, n2 = ndimage.label(fg, structure=np.ones((3, 3)))
sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
main = int(np.argmax(sizes)) + 1
keep = np.zeros(n2 + 1, bool)
for i in range(1, n2 + 1):
    if i == main:
        keep[i] = True
    elif sizes[i - 1] >= 1500 and mn[lab2 == i].mean() < 190:
        keep[i] = True
fg = keep[lab2]

# ── 3. alpha: keep the solid character, fade the gray crest ghost that hugs it ──
core = (sat >= 26) | (mn <= 175) | (warm >= 8)
core_d = ndimage.binary_dilation(core, ndimage.generate_binary_structure(2, 2), iterations=7)
alpha = fg.astype(np.float32)
soft = np.clip((225.0 - mn) / 30.0, 0, 1).astype(np.float32)
loose = fg & ~core_d
alpha[loose] = alpha[loose] * soft[loose]

# defringe the white-blend rim of the solid part
edge = fg & ~ndimage.binary_erosion(fg, np.ones((3, 3)), iterations=1)
fade = np.clip((212.0 - mn) / 60.0, 0, 1).astype(np.float32)
alpha[edge] = np.minimum(alpha[edge], 0.45 + 0.55 * fade[edge])

# pale skin highlight on her forearm reads like paper — keep it solid
for (x0, y0, x1, y1) in [(982, 738, 1058, 828)]:
    keep_box = np.zeros_like(fg)
    keep_box[y0:y1, x0:x1] = True
    alpha[keep_box & fg] = 1.0

alpha = ndimage.gaussian_filter(alpha, 0.5)
alpha = np.clip((alpha - 0.05) / 0.95, 0, 1)

rgba = np.dstack([a.astype(np.uint8), (alpha * 255).astype(np.uint8)])
img = Image.fromarray(rgba, 'RGBA')

SPLIT = 780


def bbox(mask, pad=4):
    ys, xs = np.where(mask)
    return (max(0, xs.min() - pad), max(0, ys.min() - pad),
            min(mask.shape[1], xs.max() + 1 + pad), min(mask.shape[0], ys.max() + 1 + pad))


bl = bbox(fg[:, :SPLIT])
br = bbox(fg[:, SPLIT:])
br = (br[0] + SPLIT, br[1], br[2] + SPLIT, br[3])
male = img.crop(bl)
female = img.crop(br)


def fade_edge(im_, side, width=34):
    arr = np.asarray(im_).astype(np.float32)
    ww = im_.width
    i = np.arange(ww)[None, :]
    t = np.clip((ww - 1 - i) / width, 0, 1) if side == 'right' else np.clip(i / width, 0, 1)
    arr[:, :, 3] *= t
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')


male = fade_edge(male, 'right')
female = fade_edge(female, 'left')
male.save(os.path.join(OUT, 'male_full.png'))
female.save(os.path.join(OUT, 'female_full.png'))
print('male', male.size, 'female', female.size, 'bboxes', bl, br)


def composite(im_, bgc=(13, 20, 17)):
    c = Image.new('RGB', im_.size, bgc)
    c.paste(im_, (0, 0), im_)
    return c


for name, im_ in (('male', male), ('female', female)):
    composite(im_).save(os.path.join(OUT, f'dark_{name}.png'))
    composite(im_).resize((200, int(im_.height * 200 / im_.width)), Image.LANCZOS).save(
        os.path.join(OUT, f'dark_{name}_200.png'))
print('ok')
