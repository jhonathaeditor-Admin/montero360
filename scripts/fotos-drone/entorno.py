#!/usr/bin/env python3
"""Entorno do lote pela reconstrução: volumes simples (contorno, altura) dos prédios vizinhos, coberturas brancas de
fora do lote e uso do solo em volta (gramados, terra exposta), no sistema do projeto. Só números derivados (nada de
imagem). O resultado é uma PROPOSTA: a lista que entra nos dados (achados privados → drone.entorno) é revisada à mão
no mapa dos pontos altos (torres vistas só de lado, copas e muros de beira de rua também viram "volumes").

  entorno.py <projeto-sfm> [--raio 260]   → <projeto>/entorno.json

• Prédios: pontos esparsos a mais de 4 m do chão, fora do lote (margem de 4 m), agrupados numa grade de 1 m;
  retângulo de área mínima por grupo; altura = p90 da altura dos pontos do grupo; cor = mediana da cor dos pontos das
  faces (2 m abaixo do topo até 3 m do chão) e do topo; copas (escuras ou verdes) descartadas.
• Coberturas brancas de fora do lote: na ortofoto do plano das coberturas (2,6 m; o recorte padrão e, se houver, a
  ortofoto ampla orto-2.6-amplo), pixels brancos (claros e pouco saturados) em faixas compridas e cheias.
• Uso do solo: na ortofoto ampla do chão (orto-0-amplo, critério do raio a prumo), verde = gramados e pastos,
  vermelho = terra roxa exposta; manchas grandes, contorno simplificado.
"""
import json, math, os, sys
import numpy as np
import cv2
import pycolmap

TRAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
proj = sys.argv[1]; args = sys.argv[2:]
RAIO = float(args[args.index('--raio') + 1]) if '--raio' in args else 260.0
al = json.load(open(os.path.join(proj, 'alinhamento.json')))
ref = json.load(open(os.path.join(TRAB, 'modelo-referencia.json')))
e = al['enu_para_projeto']; s = e['escala']; R2 = np.array(e['R']); t2 = np.array(e['t']); chao = al['chao_enu']
rec = pycolmap.Reconstruction(os.path.join(proj, 'georref', '0'))
pts = [p for p in rec.points3D.values() if p.error < 2.0 and p.track.length() >= 3]
P = np.array([p.xyz for p in pts]); C = np.array([p.color for p in pts])
q = (s * (R2 @ P[:, :2].T)).T + t2
X, Z, Y = q[:, 0], -q[:, 1], (P[:, 2] - chao) * s
lote = np.array(ref['lote'], np.float32)
def fora_do_lote(x, z, margem=4.0):
    d = np.array([cv2.pointPolygonTest(lote, (float(a), float(b)), True) for a, b in zip(x, z)])
    return d < -margem
cx, cz = 44.3, -60.0
perto = np.hypot(X - cx, Z - cz) < RAIO
sel = perto & (Y > 4.0)
sel[sel] = fora_do_lote(X[sel], Z[sel])
print('pontos', len(P), 'fora do lote e altos', int(sel.sum()))
# grade de 1 m
x0, z0 = X[sel].min() - 2, Z[sel].min() - 2
ix = np.floor(X[sel] - x0).astype(int); iz = np.floor(Z[sel] - z0).astype(int)
grade = np.zeros((iz.max() + 3, ix.max() + 3), np.uint8); grade[iz, ix] = 255
grade = cv2.morphologyEx(grade, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
n, rot, st, _ = cv2.connectedComponentsWithStats(grade, 8)
Xs, Zs, Ys, Cs = X[sel], Z[sel], Y[sel], C[sel]
predios = []
for k in range(1, n):
    if st[k, cv2.CC_STAT_AREA] < 25: continue
    m = rot[iz, ix] == k
    if m.sum() < 40: continue
    ret = cv2.minAreaRect(np.stack([Xs[m], Zs[m]], 1).astype(np.float32))
    (rx, rz) = ret[0]; cant = cv2.boxPoints(ret)
    e1, e2 = cant[1] - cant[0], cant[2] - cant[1]
    longo, curto = (e1, e2) if np.linalg.norm(e1) >= np.linalg.norm(e2) else (e2, e1)
    d = longo / np.linalg.norm(longo)
    alt = float(np.percentile(Ys[m], 90))
    topo = Ys[m] > alt - 1.5; face = (Ys[m] < alt - 2) & (Ys[m] > 3)
    cf = np.median(Cs[m][face], 0) if face.any() else np.median(Cs[m], 0)
    area = float(np.linalg.norm(longo) * np.linalg.norm(curto))
    vegetacao = cf.max() < 45 or (cf[1] > cf[0] * 1.15 and cf[1] > cf[2] * 1.15)   # copas: escuras ou verdes
    tipo = None if vegetacao else ('torre' if alt > 18 and np.linalg.norm(curto) > 8 else ('predio' if 3.5 < alt <= 18 and area > 60 else None))
    predios.append({'x': round(float(rx), 2), 'z': round(float(rz), 2), 'comp': round(float(np.linalg.norm(longo)), 2), 'larg': round(float(np.linalg.norm(curto)), 2),
                    'dir': [round(float(d[0]), 4), round(float(d[1]), 4)], 'altura': round(alt, 2), 'pontos': int(m.sum()), 'tipo': tipo,
                    'cor_face': '#%02x%02x%02x' % tuple(int(v) for v in cf),
                    'cor_topo': '#%02x%02x%02x' % tuple(int(v) for v in np.median(Cs[m][topo], 0)) if topo.any() else None})
predios.sort(key=lambda p: -p['pontos'])
print(len(predios), 'volumes;', [(p['tipo'], p['x'], p['z'], p['comp'], p['larg'], p['dir'], p['altura']) for p in predios[:16]])
# coberturas brancas fora do lote (ortofoto 2,6 m, mesma convenção de ortofoto.py)
X0, Z0, PX = -25.0, -140.0, None
cobs = []
arq = os.path.join(proj, 'orto-2.6.jpg')
if os.path.exists(arq):
    o = cv2.imread(arq); Hh, Ww = o.shape[:2]; PX = Ww / 140.0
    hsv = cv2.cvtColor(o, cv2.COLOR_BGR2HSV)
    b = ((hsv[:, :, 2] > 200) & (hsv[:, :, 1] < 40)).astype(np.uint8) * 255
    b = cv2.morphologyEx(b, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n2, rot2, st2, _ = cv2.connectedComponentsWithStats(b, 8)
    for k in range(1, n2):
        if st2[k, cv2.CC_STAT_AREA] < 15 * PX * PX: continue
        ys, xs = np.where(rot2 == k)
        Xc = X0 + xs / PX; Zc = Z0 + ys / PX
        if not fora_do_lote(np.array([Xc.mean()]), np.array([Zc.mean()]), 2.0)[0]: continue
        ret = cv2.minAreaRect(np.stack([Xc, Zc], 1).astype(np.float32)); cant = cv2.boxPoints(ret)
        e1, e2 = cant[1] - cant[0], cant[2] - cant[1]
        longo, curto = (e1, e2) if np.linalg.norm(e1) >= np.linalg.norm(e2) else (e2, e1)
        if np.linalg.norm(longo) < 3 * np.linalg.norm(curto): continue  # coberturas são faixas compridas
        d = longo / np.linalg.norm(longo)
        cobs.append({'x': round(float(ret[0][0]), 2), 'z': round(float(ret[0][1]), 2), 'comp': round(float(np.linalg.norm(longo)), 2), 'larg': round(float(np.linalg.norm(curto)), 2),
                     'dir': [round(float(d[0]), 4), round(float(d[1]), 4)]})
# coberturas do conjunto vizinho e além (ortofoto ampla no plano das coberturas, orto-2.6-amplo, se houver)
arq = os.path.join(proj, 'orto-2.6-amplo.jpg')
if os.path.exists(arq):
    q1 = json.load(open(arq[:-4] + '.json')); o = cv2.imread(arq); P3 = q1['px']
    hsv = cv2.cvtColor(o, cv2.COLOR_BGR2HSV)
    b = ((hsv[:, :, 2] > 195) & (hsv[:, :, 1] < 40)).astype(np.uint8) * 255
    b = cv2.morphologyEx(b, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n3, rot3, st3, _ = cv2.connectedComponentsWithStats(b, 8)
    for k in range(1, n3):
        if st3[k, cv2.CC_STAT_AREA] < 25 * P3 * P3: continue
        ys, xs = np.where(rot3 == k)
        Xc = q1['X0'] + xs / P3; Zc = q1['Z0'] + ys / P3
        if not fora_do_lote(np.array([Xc.mean()]), np.array([Zc.mean()]), 2.0)[0]: continue
        if any(abs(c['x'] - Xc.mean()) < 3 and abs(c['z'] - Zc.mean()) < 3 for c in cobs): continue
        ret = cv2.minAreaRect(np.stack([Xc, Zc], 1).astype(np.float32)); cant = cv2.boxPoints(ret)
        e1, e2 = cant[1] - cant[0], cant[2] - cant[1]
        longo, curto = (e1, e2) if np.linalg.norm(e1) >= np.linalg.norm(e2) else (e2, e1)
        L1, L2 = np.linalg.norm(longo), np.linalg.norm(curto)
        # faixa comprida e estreita, cheia (não telhado de torre nem laje): 2,5–7 m de largura, ≥ 3:1, ≥ 70% preenchida
        if L1 < 3 * L2 or not (2.5 <= L2 <= 7.5) or len(xs) / (P3 * P3) < 0.7 * L1 * L2: continue
        d = longo / L1
        cobs.append({'x': round(float(ret[0][0]), 2), 'z': round(float(ret[0][1]), 2), 'comp': round(float(L1), 2), 'larg': round(float(L2), 2),
                     'dir': [round(float(d[0]), 4), round(float(d[1]), 4)], 'fonte': 'orto-2.6-amplo'})
print(len(cobs), 'coberturas brancas fora do lote')
# uso do solo em volta (ortofoto ampla do chão, orto-0-amplo, critério do raio mais a prumo): gramados/pastos (verde)
# e terra exposta (vermelha — terra roxa), fora do lote; só manchas grandes; contorno simplificado (1,5 m).
# Telhados e prédios tombados na ortofoto não são verdes nem vermelhos: viram buracos, fechados pela morfologia.
uso = {'grama': [], 'terra': []}
arq = os.path.join(proj, 'orto-0-amplo.jpg')
if os.path.exists(arq):
    q0 = json.load(open(arq[:-4] + '.json')); o = cv2.imread(arq).astype(np.float32); P2 = q0['px']
    B, G, Rr = o[:, :, 0], o[:, :, 1], o[:, :, 2]; lum = (Rr + G + B) / 3; tem = o.sum(2) > 0
    clas = {'grama': tem & (G > Rr * 1.06) & (G > B * 1.12) & (lum > 35) & (lum < 200),
            'terra': tem & (Rr > G * 1.12) & (Rr > B * 1.25) & (lum > 45) & (lum < 175)}
    H2, W2 = o.shape[:2]
    gx = q0['X0'] + (np.arange(W2) + 0.5) / P2; gz = q0['Z0'] + (np.arange(H2) + 0.5) / P2
    fora_mask = np.ones((H2, W2), np.uint8)
    lote_px = np.array([[(x - q0['X0']) * P2, (z - q0['Z0']) * P2] for x, z in ref['lote']], np.int32)
    cv2.fillPoly(fora_mask, [lote_px], 0); fora_mask = cv2.erode(fora_mask, np.ones((int(3 * P2) | 1,) * 2, np.uint8))
    GX, GZ = np.meshgrid(gx, gz); perto2 = np.hypot(GX - cx, GZ - cz) < 230
    for k, m in clas.items():
        b_ = (m & perto2 & (fora_mask > 0)).astype(np.uint8) * 255
        b_ = cv2.morphologyEx(b_, cv2.MORPH_CLOSE, np.ones((int(3 * P2) | 1,) * 2, np.uint8))
        b_ = cv2.morphologyEx(b_, cv2.MORPH_OPEN, np.ones((int(2 * P2) | 1,) * 2, np.uint8))
        b_ &= (fora_mask * 255)
        cs, _ = cv2.findContours(b_, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(cs, key=cv2.contourArea, reverse=True):
            if cv2.contourArea(c) < (300 if k == 'grama' else 150) * P2 * P2: break
            c = cv2.approxPolyDP(c, 1.5 * P2, True)[:, 0, :]
            if len(c) < 3: continue
            pts = [[round(q0['X0'] + u / P2, 2), round(q0['Z0'] + v / P2, 2)] for u, v in c]
            uso[k].append({'contorno': pts, 'area': round(float(cv2.contourArea(c.astype(np.float32))) / P2 / P2, 1)})
    print('uso do solo:', {k: (len(v), round(sum(x['area'] for x in v))) for k, v in uso.items()})
json.dump({'predios': predios, 'coberturas': cobs, 'uso': uso, 'nota': 'volumes aproximados do entorno (DRN): contorno e altura pela reconstrução esparsa; coberturas pela ortofoto a 2,6 m'},
          open(os.path.join(proj, 'entorno.json'), 'w'), indent=1)
