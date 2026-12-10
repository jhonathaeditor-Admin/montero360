#!/usr/bin/env python3
"""Mapa de cobertura do ensaio: o que as fotos confirmam, o que viram pouco e o que fica só na planta.
Usa só a reconstrução esparsa (pontos 3D e em que fotos cada um aparece) — nenhuma imagem entra no resultado.

  cobertura.py <projeto-sfm>   → <projeto>/cobertura.json e <projeto>/cobertura-mapa.png

Para cada elemento do modelo de referência (faces e telhado de cada bloco, áreas comuns, fileiras de cobertura das
vagas, piso do lote) conta os pontos reconstruídos dentro dele, as fotos e as sequências que os viram:
  confirmado  ≥ 30 pontos, vistos de ≥ 2 sequências e ≥ 6 fotos (várias direções)
  visto       ≥ 5 pontos (poucas fotos ou uma só direção)
  sem foto    menos que isso: fica como está na planta (inferido)
O mapa (grade de 1 m no lote, vista de cima) tem três níveis:
  reconstruído  ≥ 3 pontos 3D na célula, de ≥ 2 sequências e ≥ 6 fotos (geometria conferida pelas fotos)
  visto         a superfície da célula (chão, topo da cobertura ou telhado, pela planta) cai dentro de ≥ 3 fotos
                registradas, mas não virou ponto 3D (superfície lisa: asfalto, telha, água) — cor e contorno pela foto
  oculto        nenhuma foto a vê: fica a planta
O mapa é só geometria derivada (sem pixel de foto) e pode ir para a documentação.
"""
import json, os, sys
import numpy as np
import cv2
import pycolmap

TRAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
proj = sys.argv[1]
al = json.load(open(os.path.join(proj, 'alinhamento.json')))
ref = json.load(open(os.path.join(TRAB, 'modelo-referencia.json')))
seqs = json.load(open(os.path.join(TRAB, 'inventario', 'sequencias.json')))
seq_de = {}
for i, sq in enumerate(seqs):
    for f in sq['fotos']: seq_de[f.rsplit('.', 1)[0] + '.jpg'] = i
e = al['enu_para_projeto']; s = e['escala']; R2 = np.array(e['R']); t2 = np.array(e['t']); chao = al['chao_enu']
rec = pycolmap.Reconstruction(os.path.join(proj, 'georref', '0'))
img_seq = {iid: seq_de.get(im.name, -1) for iid, im in rec.images.items()}
pts = [p for p in rec.points3D.values() if p.error < 2.0 and p.track.length() >= 2]
P = np.array([p.xyz for p in pts])
q = (s * (R2 @ P[:, :2].T)).T + t2
X, Z, Y = q[:, 0], -q[:, 1], (P[:, 2] - chao) * s
imgs = [sorted({el.image_id for el in p.track.elements}) for p in pts]
print('pontos', len(pts), 'fotos registradas', rec.num_reg_images())

def nivel(m):
    idx = np.where(m)[0]
    fotos = set(); sq = set()
    for i in idx:
        fotos.update(imgs[i]); sq.update(img_seq[k] for k in imgs[i])
    sq.discard(-1)
    n = len(idx)
    st = 'confirmado' if n >= 30 and len(sq) >= 2 and len(fotos) >= 6 else ('visto' if n >= 5 else 'sem foto')
    return {'pontos': int(n), 'fotos': len(fotos), 'sequencias': sorted(seqs[k]['id'] for k in sq), 'status': st}

def caixa(x0, x1, z0, z1, y0, y1):
    return (X >= x0) & (X <= x1) & (Z >= z0) & (Z <= z1) & (Y >= y0) & (Y <= y1)

el = []
for tw in ref['torres']:
    x0, x1 = tw['x'] - tw['lx'] / 2, tw['x'] + tw['lx'] / 2; z0, z1 = tw['z'] - tw['lz'] / 2, tw['z'] + tw['lz'] / 2
    topo = 20.5
    faces = {'face −Z (alto da prancha)': caixa(x0, x1, z0 - 2.5, z0 + 1.5, 1, topo),
             'face +Z (pé da prancha)': caixa(x0, x1, z1 - 1.5, z1 + 2.5, 1, topo),
             'face −X (esquerda)': caixa(x0 - 2.5, x0 + 1.5, z0, z1, 1, topo),
             'face +X (direita)': caixa(x1 - 1.5, x1 + 2.5, z0, z1, 1, topo),
             'telhado': caixa(x0 - 1, x1 + 1, z0 - 1, z1 + 1, topo, 30)}
    for nome, m in faces.items(): el.append({'id': tw['id'] + ' ' + nome, 'grupo': 'blocos', **nivel(m)})
for a in ref['areas']:
    m = caixa(a['x'] - a['lx'] / 2, a['x'] + a['lx'] / 2, a['z'] - a['lz'] / 2, a['z'] + a['lz'] / 2, -1, 9)
    el.append({'id': a['id'], 'nome': a.get('nome'), 'grupo': 'areas', **nivel(m)})
for f in ref['fileiras']:
    el.append({'id': f['id'] + ' cobertura', 'grupo': 'coberturas', **nivel(caixa(f['x0'], f['x1'], f['z0'], f['z1'], 1.6, 4.0))})
    el.append({'id': f['id'] + ' piso sob a cobertura', 'grupo': 'pisos sob coberturas', **nivel(caixa(f['x0'], f['x1'], f['z0'], f['z1'], -1, 1.0))})
lote = np.array(ref['lote'], np.float32)
dentro = np.array([cv2.pointPolygonTest(lote, (float(a), float(b)), False) >= 0 for a, b in zip(X, Z)])
el.append({'id': 'piso do lote (até 1 m)', 'grupo': 'piso', **nivel(dentro & (Y < 1.0))})

# mapa 1 m (vista de cima)
X0, X1, Z0, Z1, PX = -10.0, 100.0, -130.0, 10.0, 6
NX, NZ = int(X1 - X0), int(Z1 - Z0)
W, H = NX * PX, NZ * PX
mapa = np.full((H + 80, W, 3), 255, np.uint8)   # faixa de legenda embaixo
cel = {}
for i in np.where(dentro | (np.hypot(X - 44, Z + 60) < 90))[0]:
    k = (int(np.floor(X[i] - X0)), int(np.floor(Z[i] - Z0)))
    if k[0] < 0 or k[1] < 0 or k[0] >= NX or k[1] >= NZ: continue
    c = cel.setdefault(k, [0, set(), set()]); c[0] += 1; c[1].update(imgs[i]); c[2].update(img_seq[j] for j in imgs[i])
uu, vv = np.meshgrid(np.arange(NX), np.arange(NZ)); cx = X0 + uu.ravel() + 0.5; cz = Z0 + vv.ravel() + 0.5
alt = np.zeros(len(cx))
for f in ref['fileiras']: alt[(cx >= f['x0']) & (cx <= f['x1']) & (cz >= f['z0']) & (cz <= f['z1'])] = 2.6
for tw in ref['torres']: alt[(np.abs(cx - tw['x']) <= tw['lx'] / 2) & (np.abs(cz - tw['z']) <= tw['lz'] / 2)] = 22.3
q2 = np.stack([cx, -cz], 1); EN = ((q2 - t2) / s) @ R2
PW = np.concatenate([EN, (chao + alt / s)[:, None], np.ones((len(cx), 1))], 1)
nvis = np.zeros(len(cx), int)
for im in rec.images.values():
    cam = rec.cameras[im.camera_id]
    Pc = (im.cam_from_world().matrix() @ PW.T).T
    fr = Pc[:, 2] > 1; uv = np.full((len(cx), 2), -1.0); uv[fr] = cam.img_from_cam(Pc[fr])
    nvis += fr & (uv[:, 0] >= 0) & (uv[:, 0] < cam.width) & (uv[:, 1] >= 0) & (uv[:, 1] < cam.height)
cores = {'reconstruído': (90, 170, 60), 'visto': (60, 200, 235), 'oculto': (150, 150, 150)}
conta = {k: 0 for k in cores}
for j in range(len(cx)):
    u, v = int(uu.ravel()[j]), int(vv.ravel()[j])
    no_lote = cv2.pointPolygonTest(lote, (float(cx[j]), float(cz[j])), False) >= 0
    c = cel.get((u, v))
    if c and c[0] >= 3 and len(c[2] - {-1}) >= 2 and len(c[1]) >= 6: st = 'reconstruído'
    elif nvis[j] >= 3: st = 'visto'
    else: st = 'oculto'
    cor = cores[st] if no_lote else tuple(int(0.35 * k + 0.65 * 245) for k in cores[st])
    cv2.rectangle(mapa, (u * PX, v * PX), ((u + 1) * PX - 1, (v + 1) * PX - 1), cor, -1)
    if no_lote: conta[st] += 1
px = lambda x, z: (int((x - X0) * PX), int((z - Z0) * PX))
def poli(c, cor, e=2): cv2.polylines(mapa, [np.array([px(*p) for p in c], np.int32)], True, cor, e)
poli(ref['lote'], (0, 0, 0), 3)
for tw in ref['torres']:
    r = [[tw['x'] - tw['lx'] / 2, tw['z'] - tw['lz'] / 2], [tw['x'] + tw['lx'] / 2, tw['z'] - tw['lz'] / 2],
         [tw['x'] + tw['lx'] / 2, tw['z'] + tw['lz'] / 2], [tw['x'] - tw['lx'] / 2, tw['z'] + tw['lz'] / 2]]
    poli(r, (40, 40, 40), 2); cv2.putText(mapa, tw['id'], px(tw['x'] - 3, tw['z']), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)
for f in ref['fileiras']:
    poli([[f['x0'], f['z0']], [f['x1'], f['z0']], [f['x1'], f['z1']], [f['x0'], f['z1']]], (120, 120, 120), 1)
leg = [('reconstruido (pontos 3D de varias fotos e direcoes)', cores['reconstruído']),
       ('visto nas fotos (superficie lisa, sem ponto 3D)', cores['visto']), ('nao visto: fica a planta', cores['oculto'])]
for i, (t, c) in enumerate(leg):
    cv2.rectangle(mapa, (10, H + 10 + 22 * i), (26, H + 26 + 22 * i), c, -1)
    cv2.putText(mapa, t, (32, H + 24 + 22 * i), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
cv2.imwrite(os.path.join(proj, 'cobertura-mapa.png'), mapa)
tot = sum(conta.values())
res = {'regra': 'elementos — confirmado: >=30 pontos de >=2 sequências e >=6 fotos; visto: >=5 pontos; sem foto: fica a planta. Mapa (células de 1 m) — reconstruído: >=3 pontos de >=2 sequências e >=6 fotos; visto: a superfície cai em >=3 fotos; oculto: nenhuma',
       'lote_celulas_1m': {k: {'celulas': v, 'fracao': round(v / tot, 3)} for k, v in conta.items()},
       'elementos': el}
json.dump(res, open(os.path.join(proj, 'cobertura.json'), 'w'), ensure_ascii=False, indent=1)
print('lote:', {k: round(v / tot, 3) for k, v in conta.items()})
from collections import Counter
for g in sorted({x['grupo'] for x in el}):
    print(g, Counter(x['status'] for x in el if x['grupo'] == g))
