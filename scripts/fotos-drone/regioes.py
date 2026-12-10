#!/usr/bin/env python3
"""Cor por material numa câmera casada: as mesmas regiões da calibração pela ortofoto (cores.py — retângulos no plano
do chão, das coberturas ou dos telhados, em metros do projeto) projetadas na foto sem distorção (privada, no Mac) ou no
render da mesma câmera. Mediana sRGB e luminância linear por região; só números saem daqui.

  regioes.py <imagem> <cameras.json> <id>   → JSON no stdout
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw

REG = {
    'cobertura_vagas_topo': [(2.6, 39.5, 42.0, -95, -66), (2.6, 44.0, 46.5, -95, -66), (2.6, 54.5, 57.0, -92, -64), (2.6, 57.0, 59.4, -50, -14), (2.6, 0.8, 3.8, -100, -64)],
    'telhado_fibrocimento': [(22.3, 16.0, 19.5, -86, -72), (22.3, 21.5, 25.0, -86, -72), (22.3, 43.5, 47.0, -50, -40), (22.3, 49.0, 52.5, -28, -18), (22.3, 72.5, 76.0, -28, -18)],
    'asfalto_circulacao': [(0, 48.5, 52.5, -95, -70), (0, 34.0, 37.0, -95, -70)],
    'grama_lazer': [(0, 84.5, 87.5, -95, -72)],
    'agua_piscina': [(0, 78.0, 81.0, -88, -78)],
    'asfalto_avenida_lateral': [(0, 96, 104, -90, -40)],
    'asfalto_avenida_frente': [(0, 10, 60, -128, -122)],
}
img_arq, cams_arq, ident = sys.argv[1:4]
cam = next(c for c in json.load(open(cams_arq)) if c['id'] == ident)
im = np.asarray(Image.open(img_arq).convert('RGB')).astype(np.float32); H, W = im.shape[:2]
pos = np.array(cam['pos']); fr = np.array(cam['alvo']) - pos; fr /= np.linalg.norm(fr)
up = np.array(cam['cima']); up = up - fr * (up @ fr); up /= np.linalg.norm(up); dr = np.cross(fr, up)
f = (H / 2) / np.tan(np.radians(cam['fov']) / 2)
def proj(p):
    d = np.asarray(p, float) - pos; z = d @ fr
    return (W / 2 + f * (d @ dr) / z, H / 2 - f * (d @ up) / z, z)
lin = lambda c: np.where(c / 255 <= 0.04045, c / 255 / 12.92, ((c / 255 + 0.055) / 1.055) ** 2.4)
out = {}
for nome, regs in REG.items():
    mask = Image.new('L', (W, H), 0); d = ImageDraw.Draw(mask); ok = False
    for y, x0, x1, z0, z1 in regs:
        # a avenida da frente corre inclinada: o retângulo do chão é aproximado (dentro da pista)
        P = [proj([x0, y, z0]), proj([x1, y, z0]), proj([x1, y, z1]), proj([x0, y, z1])]
        if any(p[2] <= 1 for p in P): continue
        d.polygon([(p[0], p[1]) for p in P], fill=255); ok = True
    m = np.asarray(mask) > 0
    if not ok or m.sum() < 200: continue
    px = im[m]; med = np.median(px, 0)
    out[nome] = {'mediana': [round(float(v), 1) for v in med], 'Y': round(float((lin(med) * [0.2126, 0.7152, 0.0722]).sum()), 4), 'pixels': int(m.sum())}
print(json.dumps({'id': ident, 'regioes': out}))
