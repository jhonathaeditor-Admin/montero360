#!/usr/bin/env python3
"""Cor das fachadas por câmera casada: projeta as faces dos blocos (pegada da planta, de 3 a 20 m de altura, recuadas
1 m nas pontas) numa imagem — a foto sem distorção (privada, no Mac) ou o render da mesma câmera — e mede cada face
voltada para a câmera: mediana e percentis 25/75 em sRGB. Só números saem daqui.

  faces.py <imagem> <cameras.json> <id> <referencia.json>   → JSON no stdout

A mesma conta roda dos dois lados (foto e render) e a comparação é feita com os números: razão foto/render por face.
referencia.json: as torres (x, z, lx, lz) no sistema do projeto (modelo-referencia.json ou os dados do condomínio).
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw

img_arq, cams_arq, ident, ref_arq = sys.argv[1:5]
cam = next(c for c in json.load(open(cams_arq)) if c['id'] == ident)
ref = json.load(open(ref_arq))
torres = ref['torres']
im = np.asarray(Image.open(img_arq).convert('RGB')).astype(np.float32)
H, W = im.shape[:2]
pos = np.array(cam['pos']); fr = np.array(cam['alvo']) - pos; fr /= np.linalg.norm(fr)
up = np.array(cam['cima']); up = up - fr * (up @ fr); up /= np.linalg.norm(up)
dir_ = np.cross(fr, up)
f = (H / 2) / np.tan(np.radians(cam['fov']) / 2)

def proj(p):
    d = np.asarray(p) - pos; z = d @ fr
    return (W / 2 + f * (d @ dir_) / z, H / 2 - f * (d @ up) / z, z)

out = []
for tw in torres:
    x0, x1 = tw['x'] - tw['lx'] / 2, tw['x'] + tw['lx'] / 2
    z0, z1 = tw['z'] - tw['lz'] / 2, tw['z'] + tw['lz'] / 2
    faces = {'-Z': ([x0 + 1, z0], [x1 - 1, z0], [0, 0, -1]), '+Z': ([x1 - 1, z1], [x0 + 1, z1], [0, 0, 1]),
             '-X': ([x0, z1 - 1], [x0, z0 + 1], [-1, 0, 0]), '+X': ([x1, z0 + 1], [x1, z1 - 1], [1, 0, 0])}
    for nome, (a, b, n) in faces.items():
        centro = np.array([(a[0] + b[0]) / 2, 11.5, (a[1] + b[1]) / 2])
        if (pos - centro) @ np.array(n) <= 0: continue           # de costas para a câmera
        cantos = [[a[0], 3, a[1]], [b[0], 3, b[1]], [b[0], 20, b[1]], [a[0], 20, a[1]]]
        P = [proj(c) for c in cantos]
        if any(p[2] <= 1 for p in P): continue
        mask = Image.new('L', (W, H), 0); ImageDraw.Draw(mask).polygon([(p[0], p[1]) for p in P], fill=255)
        m = np.asarray(mask) > 0
        if m.sum() < 400: continue
        px = im[m]
        lum = px @ [0.2126, 0.7152, 0.0722]
        out.append({'face': tw['id'] + ' ' + nome, 'pixels_frac': round(float(m.sum()) / (W * H), 5),
                    'mediana': [round(float(v), 1) for v in np.median(px, 0)],
                    'p25': [round(float(v), 1) for v in np.percentile(px, 25, 0)], 'p75': [round(float(v), 1) for v in np.percentile(px, 75, 0)],
                    'lum_p50': round(float(np.median(lum)), 1), 'lum_p75': round(float(np.percentile(lum, 75)), 1)})
print(json.dumps({'id': ident, 'faces': out}))
