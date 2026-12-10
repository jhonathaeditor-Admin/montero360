#!/usr/bin/env python3
"""Ortofoto no plano de uma altura do projeto, a partir das fotos de cima registradas (privada: fica na área de trabalho).

  ortofoto.py <projeto-sfm> [--altura 0] [--px 10] [--seq S13,S12] [--modelo 0] [--sem-planta] [--quadro X0,X1,Z0,Z1] [--criterio centro|vertical]
    → <projeto>/orto-<altura>[-amplo].jpg (+ .json com a moldura; -planta.jpg com os contornos da planta por cima)

Cada ponto (X, Y=altura, Z) do sistema do projeto vira ENU pela transformação de alinhar.py, é projetado em cada foto
das sequências pedidas (câmera recuperada) e recebe a cor da foto escolhida pelo critério: 'centro' = a foto em que cai
mais perto do centro (menos distorção da lente; serve com só fotos a prumo) ou 'vertical' = a foto cujo raio até o ponto
é o mais a prumo (menos tombamento dos prédios; necessário quando entram fotos oblíquas, como na reconstrução completa).
Só o que está naquela altura fica no lugar certo (telhados e copas se deslocam): é um mapa para conferir contornos de
chão (altura 0: pisos, piscina, passeios), de coberturas das vagas (~2,6 m) ou de telhados (~22,3 m).
"""
import json, os, sys
import numpy as np
import cv2
import pycolmap

TRAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
proj = sys.argv[1]; args = sys.argv[2:]
opc = lambda n, p: args[args.index('--' + n) + 1] if '--' + n in args else p
Y0 = float(opc('altura', '0')); PX = float(opc('px', '10')); SEQ = opc('seq', 'S13,S12').split(','); M = opc('modelo', '0')
al = json.load(open(os.path.join(proj, 'alinhamento.json')))
ref = json.load(open(os.path.join(TRAB, 'modelo-referencia.json')))
seqs = {s['id']: set(f.rsplit('.', 1)[0] + '.jpg' for f in s['fotos']) for s in json.load(open(os.path.join(TRAB, 'inventario', 'sequencias.json')))}
quer = set().union(*[seqs[s] for s in SEQ])
rec = pycolmap.Reconstruction(os.path.join(proj, 'georref', M))
e = al['enu_para_projeto']; s = e['escala']; R = np.array(e['R']); t = np.array(e['t']); chao = al['chao_enu']
X0, X1, Z0, Z1 = [float(v) for v in opc('quadro', '-25,115,-140,30').split(',')]   # --quadro X0,X1,Z0,Z1 (m)
SUF = '-amplo' if '--quadro' in args else ''
CRIT = opc('criterio', 'centro')   # --criterio centro|vertical
W, H = int((X1 - X0) * PX), int((Z1 - Z0) * PX)
xs = X0 + (np.arange(W) + 0.5) / PX; zs = Z0 + (np.arange(H) + 0.5) / PX
XX, ZZ = np.meshgrid(xs, zs)
q = np.stack([XX.ravel(), -ZZ.ravel()], 1)                     # (X, −Z) = s·R·[E,N] + t
EN = ((q - t) / s) @ R                                           # R ortonormal: inversa = transposta
U = chao + (Y0 - (580.0 - 580.0)) / s                            # cota do chão da planta = 580,00
P = np.concatenate([EN, np.full((len(EN), 1), U)], 1)
melhor = np.full(len(P), np.inf); cor = np.zeros((len(P), 3), np.uint8)
usadas = 0
for im in rec.images.values():
    if im.name not in quer: continue
    cam = rec.cameras[im.camera_id]
    Pc = (im.cam_from_world().matrix() @ np.concatenate([P, np.ones((len(P), 1))], 1).T).T
    frente = Pc[:, 2] > 1
    uv = np.full((len(P), 2), -1.0)
    uv[frente] = cam.img_from_cam(Pc[frente])
    dentro = frente & (uv[:, 0] >= 0) & (uv[:, 0] < cam.width - 1) & (uv[:, 1] >= 0) & (uv[:, 1] < cam.height - 1)
    if CRIT == 'vertical':                       # raio mais a prumo (menos tombamento dos prédios; bom para o entorno)
        Mw = im.cam_from_world().matrix(); Cc = -Mw[:, :3].T @ Mw[:, 3]
        V = Cc[None, :] - P; d = -(V[:, 2] / np.linalg.norm(V, axis=1))
    else:                                         # mais perto do centro da foto (menos distorção da lente)
        d = np.hypot(uv[:, 0] - cam.width / 2, uv[:, 1] - cam.height / 2)
    troca = dentro & (d < melhor)
    if not troca.any(): continue
    img = cv2.imread(os.path.join(TRAB, 'reveladas', im.name))
    mx = uv[:, 0].astype(np.float32).reshape(H, W); my = uv[:, 1].astype(np.float32).reshape(H, W)  # grade inteira (limite do remap)
    amostra = cv2.remap(img, mx, my, cv2.INTER_LINEAR).reshape(-1, 3)
    cor[troca] = amostra[troca]
    melhor[troca] = d[troca]; usadas += 1
orto = cor.reshape(H, W, 3)
nome = os.path.join(proj, 'orto-%g' % Y0 + SUF)
cv2.imwrite(nome + '.jpg', orto, [cv2.IMWRITE_JPEG_QUALITY, 88])
json.dump({'X0': X0, 'X1': X1, 'Z0': Z0, 'Z1': Z1, 'px': PX, 'altura': Y0, 'seq': SEQ}, open(nome + '.json', 'w'))
if '--sem-planta' not in args:
    def px(x, z): return int((x - X0) * PX), int((z - Z0) * PX)
    def poli(pts, c, e=2): cv2.polylines(orto, [np.array([px(*p) for p in pts], np.int32)], True, c, e)
    def ret(x, z, lx, lz): return [[x - lx / 2, z - lz / 2], [x + lx / 2, z - lz / 2], [x + lx / 2, z + lz / 2], [x - lx / 2, z + lz / 2]]
    poli(ref['lote'], (0, 0, 0), 3)
    for tw in ref['torres']: poli(ret(tw['x'], tw['z'], tw['lx'], tw['lz']), (255, 0, 0), 2)
    for a in ref['areas']: poli(ret(a['x'], a['z'], a['lx'], a['lz']), (0, 200, 0), 2)
    for f in ref['fileiras']:
        poli([[f['x0'], f['z0']], [f['x1'], f['z0']], [f['x1'], f['z1']], [f['x0'], f['z1']]], (0, 140, 255), 2)
        cv2.putText(orto, f['id'], px(f['x0'] + 0.3, (f['z0'] + f['z1']) / 2), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 140, 255), 1)
    for x in range(int(X0) // 10 * 10 + 10, int(X1), 10):
        cv2.putText(orto, str(x), px(x, Z1 - 1), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    for z in range(int(Z0) // 10 * 10 + 10, int(Z1), 10):
        cv2.putText(orto, str(z), px(X0 + 0.5, z), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    cv2.imwrite(nome + '-planta.jpg', orto, [cv2.IMWRITE_JPEG_QUALITY, 88])
print('ortofoto', W, 'x', H, 'px a', PX, 'px/m; altura', Y0, 'm; fotos usadas', usadas)
