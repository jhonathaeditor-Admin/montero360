#!/usr/bin/env python3
"""Cores medidas nas ortofotos (revelação única da série: um balanço de branco, exposição normalizada).

  cores.py <projeto-sfm>   → <projeto>/cores.json  (mediana sRGB e percentis 25/75 por região; luminância relativa)

Regiões em coordenadas do projeto (metros), cada uma na ortofoto da altura certa (chão 0, coberturas 2,6, telhados
22,3), recuadas das bordas para não pegar sombra, beiral nem vizinho. A luz da manhã era difusa (nublado): a cor medida
é próxima da cor do material sob céu encoberto, sem sombra marcada. As ortofotos são as do recorte padrão de
ortofoto.py (140 m de largura; a escala em px/m sai do tamanho da imagem).
"""
import json, os, sys
import numpy as np
import cv2

proj = sys.argv[1]
X0, Z0 = -25.0, -140.0
def img(h): return cv2.imread(os.path.join(proj, 'orto-%g.jpg' % h))[:, :, ::-1]
O = {0: img(0), 2.6: img(2.6), 22.3: img(22.3)}
PX = O[0].shape[1] / 140.0   # a moldura padrão de ortofoto.py tem 140 m de largura
def amostra(h, x0, x1, z0, z1):
    a = O[h][int((min(z0, z1) - Z0) * PX):int((max(z0, z1) - Z0) * PX), int((min(x0, x1) - X0) * PX):int((max(x0, x1) - X0) * PX)].reshape(-1, 3)
    a = a[a.sum(1) > 15]  # fora das fotos (preto)
    return a
REG = {
    'cobertura_vagas_topo': [(2.6, 39.5, 42.0, -95, -66), (2.6, 44.0, 46.5, -95, -66), (2.6, 54.5, 57.0, -92, -64), (2.6, 57.0, 59.4, -50, -14), (2.6, 0.8, 3.8, -100, -64)],
    'telhado_fibrocimento': [(22.3, 16.0, 19.5, -86, -72), (22.3, 21.5, 25.0, -86, -72), (22.3, 43.5, 47.0, -50, -40), (22.3, 49.0, 52.5, -28, -18), (22.3, 72.5, 76.0, -28, -18)],
    'placas_solares': [(22.3, 16.5, 22.5, -99, -93), (22.3, 71.0, 77.0, -44, -36)],
    'asfalto_circulacao': [(0, 48.5, 52.5, -95, -70), (0, 34.0, 37.0, -95, -70)],
    'grama_lazer': [(0, 84.5, 87.5, -95, -72)],
    'agua_piscina': [(0, 78.0, 81.0, -88, -78)],
    'deck_piscina': [(0, 74.6, 76.0, -90, -73)],
    'terra_fundos': [(0, 10, 80, 8, 25)],
    'asfalto_avenida_lateral': [(0, 96, 104, -90, -40)],
}
out = {}
for nome, regs in REG.items():
    a = np.concatenate([amostra(*r) for r in regs])
    med = np.median(a, 0); p25 = np.percentile(a, 25, 0); p75 = np.percentile(a, 75, 0)
    lin = lambda c: np.where(c / 255 <= 0.04045, c / 255 / 12.92, ((c / 255 + 0.055) / 1.055) ** 2.4)
    Y = float((lin(med) * [0.2126, 0.7152, 0.0722]).sum())
    out[nome] = {'srgb_mediana': [int(v) for v in med], 'hex': '#%02x%02x%02x' % tuple(int(v) for v in med), 'p25': [int(v) for v in p25], 'p75': [int(v) for v in p75],
                 'luminancia_linear': round(Y, 4), 'pixels': int(len(a))}
    print('%-26s %s  Y=%.3f  n=%d' % (nome, out[nome]['hex'], Y, len(a)))
json.dump(out, open(os.path.join(proj, 'cores.json'), 'w'), indent=1, ensure_ascii=False)
