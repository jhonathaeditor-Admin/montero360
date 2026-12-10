#!/usr/bin/env python3
"""Alinha a reconstrução georreferenciada (metros ENU do GPS da DJI) ao sistema do projeto (metros da prancha F01).

  alinhar.py <projeto-sfm> [modelo=0] [--inicial <alinhamento.json>]   → <projeto>/alinhamento.json, alinhamento-topo.png

1. Pontos esparsos da reconstrução georreferenciada; chão = percentil 8 da altura dos pontos do lote.
2. Pontos altos (> 15 m sobre o chão): os blocos. Sem --inicial: células de 1 m, os 4 maiores grupos conexos.
   Com --inicial (um alinhamento anterior no mesmo referencial ENU, ex.: o do piloto): os pontos altos dentro da pegada
   de cada torre da planta + 4 m — necessário quando há muitas fotos do entorno (as torres vizinhas encostam nas nossas).
3. Ajuste: semelhança 2D (Umeyama) ENU(E,N) → folha(X, −Z) pelos centros dos 4 blocos; com --inicial, também pelos
   centros dos telhados dos 4 prédios das áreas comuns (salão, apoios, caixa d'água, guarita) = 8 pontos estáveis.
4. Conferência FORA do ajuste: as quatro divisas do lote (pontos dos muros) e, sem --inicial, os prédios das áreas
   comuns; resíduo por canto dos blocos (inflado por varandas e beirais).
5. Vertical: Y_projeto = (z_ENU − chão) · escala, com a cota do chão da planta (580,00, mediana dos níveis).
Saída: matriz ENU→projeto, resíduos e o desenho de conferência (pontos coloridos por altura + contornos da planta).
modelo-referencia.json (lote, torres, áreas, fileiras) é derivado dos dados do condomínio e fica na área de trabalho.
"""
import json, math, os, sys
import numpy as np
import pycolmap
import cv2

TRAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
proj = sys.argv[1]; m = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith('--') else '0'
ref = json.load(open(os.path.join(TRAB, 'modelo-referencia.json')))
rec = pycolmap.Reconstruction(os.path.join(proj, 'georref', m))
P = np.array([p.xyz for p in rec.points3D.values()]); C = np.array([p.color for p in rec.points3D.values()])
erro = np.array([p.error for p in rec.points3D.values()]); trilha = np.array([p.track.length() for p in rec.points3D.values()])
ok = (erro < 2.0) & (trilha >= 3)
P, C = P[ok], C[ok]
INI = sys.argv[sys.argv.index('--inicial') + 1] if '--inicial' in sys.argv else None
if INI:
    # Com muitas fotos do entorno (órbita alta, vistas do outro lado da avenida) a mediana dos pontos já não cai no
    # lote e as torres vizinhas encostam nas nossas: parte do alinhamento anterior (mesmo referencial ENU do GPS) e
    # procura cada bloco dentro da pegada da sua torre na planta (+4 m).
    a0 = json.load(open(INI)); e0 = a0['enu_para_projeto']
    s0, R0, t0 = e0['escala'], np.array(e0['R']), np.array(e0['t'])
    q0 = (s0 * (R0 @ P[:, :2].T)).T + t0; X0_, Z0_ = q0[:, 0], -q0[:, 1]
    lote0 = np.array(ref['lote'], np.float32)
    no_lote = np.array([cv2.pointPolygonTest(lote0, (float(x), float(z)), False) >= 0 for x, z in zip(X0_, Z0_)])
    chao = float(np.percentile(P[no_lote, 2], 8))
    perto = no_lote
else:
    centro = np.median(P[:, :2], axis=0)
    perto = np.linalg.norm(P[:, :2] - centro, axis=1) < 90
    chao = float(np.percentile(P[perto, 2], 8))
alto = (P[:, 2] - chao > 15) & (perto if not INI else True)
print('pontos', len(P), 'chão ENU', round(chao, 2), 'altos', int(alto.sum()))

def modos(h):
    hist, bordas = np.histogram(h, bins=np.arange(15, 35, 0.25))
    picos = [(int(hist[i]), float((bordas[i] + bordas[i + 1]) / 2)) for i in range(1, len(hist) - 1) if hist[i] >= hist[i - 1] and hist[i] >= hist[i + 1] and hist[i] > 0.04 * hist.max()]
    return [round(c, 2) for _, c in sorted(picos, reverse=True)[:3]]
# grupos dos blocos: grade de 1 m, componentes conexos
blocos = []
if INI:
    for tw in ref['torres']:
        dentro_t = alto & (np.abs(X0_ - tw['x']) <= tw['lx'] / 2 + 4) & (np.abs(Z0_ - tw['z']) <= tw['lz'] / 2 + 4)
        pts = P[dentro_t]
        (cx, cy), (w, h), ang = cv2.minAreaRect(pts[:, :2].astype(np.float32))
        if w < h: w, h, ang = h, w, ang + 90
        blocos.append({'centro': [float(cx), float(cy)], 'comp': float(w), 'larg': float(h), 'ang_eixo_longo': float(ang % 180),
                       'telhado_sobre_chao': float(np.percentile(pts[:, 2] - chao, 95)), 'pontos': int(dentro_t.sum()), 'alturas': modos(pts[:, 2] - chao),
                       'cantos': cv2.boxPoints(((cx, cy), (w, h), ang)).tolist()})
A = P[alto]
mn = A[:, :2].min(0) - 2
idx = np.floor((A[:, :2] - mn) / 1.0).astype(int)
H, W = idx[:, 1].max() + 3, idx[:, 0].max() + 3
grade = np.zeros((H, W), np.uint8); grade[idx[:, 1], idx[:, 0]] = 255
grade = cv2.morphologyEx(grade, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
n, rot, stats, _ = cv2.connectedComponentsWithStats(grade, 8)
ordem = np.argsort(-stats[1:, cv2.CC_STAT_AREA])[:4] + 1
for k in (ordem if not INI else []):
    sel = rot[idx[:, 1], idx[:, 0]] == k
    pts = A[sel]
    (cx, cy), (w, h), ang = cv2.minAreaRect(pts[:, :2].astype(np.float32))
    if w < h: w, h, ang = h, w, ang + 90
    blocos.append({'centro': [float(cx), float(cy)], 'comp': float(w), 'larg': float(h), 'ang_eixo_longo': float(ang % 180),
                   'telhado_sobre_chao': float(np.percentile(pts[:, 2] - chao, 95)), 'pontos': int(sel.sum()), 'alturas': modos(pts[:, 2] - chao),
                   'cantos': cv2.boxPoints(((cx, cy), (w, h), ang)).tolist()})
print('blocos achados', [(round(b['comp'], 1), round(b['larg'], 1), round(b['telhado_sobre_chao'], 1)) for b in blocos])

# planta: centros das torres e eixo longo (as torres têm lz = 40,77 no eixo Z da prancha)
az = math.radians(ref['sistema']['azimute_cima_folha'])
cima = np.array([math.sin(az), math.cos(az)]); direita = np.array([math.cos(az), -math.sin(az)])
def enu_para_folha_aprox(p, o):  # só para associar: rotação documentada, origem o
    d = np.asarray(p) - o
    return np.array([d @ direita, -(d @ cima)])
torres = ref['torres']
T = np.array([[t['x'], t['z']] for t in torres])
# origem aproximada: alinha o centroide dos blocos ao das torres
cb = np.mean([b['centro'] for b in blocos], axis=0)
ct = T.mean(0)
o = cb - (ct[0] * direita + (-ct[1]) * cima)
F = np.array([enu_para_folha_aprox(b['centro'], o) for b in blocos])
assoc = list(range(4)) if INI else [int(np.argmin(np.linalg.norm(T - f, axis=1))) for f in F]
print('associação blocos→torres', [torres[a]['id'] for a in assoc])

# semelhança 2D (Umeyama) ENU(E,N) → folha(X, −Z); os cantos casados (o mais próximo após a aproximação) só medem resíduo
def cantos_torre(t):
    hx, hz = t['lx'] / 2, t['lz'] / 2
    return np.array([[t['x'] - hx, t['z'] - hz], [t['x'] + hx, t['z'] - hz], [t['x'] + hx, t['z'] + hz], [t['x'] - hx, t['z'] + hz]])
src, dst = [], []
for b, a in zip(blocos, assoc):
    ct_ = cantos_torre(torres[a])
    for c in b['cantos']:
        f = enu_para_folha_aprox(c, o)
        j = int(np.argmin(np.linalg.norm(ct_ - f, axis=1)))
        src.append(c); dst.append([ct_[j][0], -ct_[j][1]])
    src.append(b['centro']); dst.append([torres[a]['x'], -torres[a]['z']])
src, dst = np.array(src), np.array(dst)
def umeyama(s, d):
    ms, md = s.mean(0), d.mean(0); S, D = s - ms, d - md
    U, sig, Vt = np.linalg.svd(D.T @ S / len(s))
    Rm = U @ np.diag([1, np.sign(np.linalg.det(U @ Vt))]) @ Vt
    esc = sig.sum() / (S ** 2).sum() * len(s)
    return esc, Rm, md - esc * Rm @ ms
centros_src = np.array([b['centro'] for b in blocos]); centros_dst = np.array([[torres[a]['x'], -torres[a]['z']] for a in assoc])
PREDIOS_AJUSTE = []
if INI:
    # pontos estáveis a mais no ajuste: os 4 prédios das áreas comuns (telhados de 2,2 a 14 m), centro em ENU
    Y0_ = (P[:, 2] - chao) * s0
    for ar in ref['areas']:
        if ar['tipo'] != 'predio': continue
        m_ = (np.abs(X0_ - ar['x']) <= ar['lx'] / 2 + 2) & (np.abs(Z0_ - ar['z']) <= ar['lz'] / 2 + 2) & (Y0_ > 2.2) & (Y0_ < 14)
        if m_.sum() < 20: continue
        (ce, cn), _, _ = cv2.minAreaRect(P[m_][:, :2].astype(np.float32))
        centros_src = np.vstack([centros_src, [ce, cn]]); centros_dst = np.vstack([centros_dst, [ar['x'], -ar['z']]]); PREDIOS_AJUSTE.append(ar['id'])
    print('ajuste com', len(centros_src), 'pontos estáveis: 4 blocos +', PREDIOS_AJUSTE)
esc, Rm, t = umeyama(centros_src, centros_dst)
res = np.linalg.norm((esc * (Rm @ src.T)).T + t - dst, axis=1)
ang = math.degrees(math.atan2(Rm[1, 0], Rm[0, 0]))
print('escala', round(esc, 4), 'rotação', round(ang, 2), 'resíduo cantos m: mediana', round(float(np.median(res)), 2), 'max', round(float(res.max()), 2))
def para_folha(p):
    q = (esc * (Rm @ np.asarray(p)[..., :2].T)).T + t
    return np.stack([q[:, 0], -q[:, 1]], 1)  # X, Z da prancha

# vertical: cota do chão da planta na região (média dos níveis) − 580
cota_chao = float(ref.get('cota_chao_mediana', 580.0))  # mediana dos 47 níveis da planta: 580,00
dy = (cota_chao - 580.0) - chao * 1.0
saida = {'enu_para_projeto': {'escala': esc, 'rotacao_graus': ang, 'R': Rm.tolist(), 't': t.tolist(), 'nota': 'q = escala·R·[E,N] + t; X = q0; Z = −q1; Y = z_ENU·escala + dy'},
         'dy': dy * 1.0, 'chao_enu': chao, 'cota_chao_planta': cota_chao, 'residuo_cantos_m': {'mediana': float(np.median(res)), 'max': float(res.max())},
         'blocos': []}
for b, a in zip(blocos, assoc):
    tw = torres[a]
    c = para_folha(np.array([b['centro']]))[0]
    saida['blocos'].append({'torre': tw['id'], 'centro_folha': c.tolist(), 'centro_planta': [tw['x'], tw['z']], 'desvio_centro_m': float(np.hypot(c[0] - tw['x'], c[1] - tw['z'])),
                            'comp_m': b['comp'] * esc, 'larg_m': b['larg'] * esc, 'planta_comp_larg': [tw['lz'], tw['lx']],
                            'telhado_sobre_chao_m': b['telhado_sobre_chao'] * esc, 'alturas_modais_m': [round(h * esc, 2) for h in b['alturas']], 'pontos': b['pontos']})
# Conferência:
#  • prédios das áreas comuns (salão, apoios, caixa d'água, guarita): centro do retângulo dos pontos do telhado
#    (2,2 a 14 m sobre o chão) dentro da pegada da planta + 2 m × centro da planta (no ajuste quando há --inicial);
#  • divisas do lote (sempre fora do ajuste): pontos dos muros (0,4 a 3,2 m) a até 1,5 m de cada lado da planta;
#    desvio = mediana da distância assinada (positiva para fora do lote).
Qf = para_folha(P); Yf = (P[:, 2] - chao) * esc
conf = {'predios': [], 'divisas': []}
for ar in ref['areas']:
    if ar['tipo'] != 'predio': continue
    m_ = (np.abs(Qf[:, 0] - ar['x']) <= ar['lx'] / 2 + 2) & (np.abs(Qf[:, 1] - ar['z']) <= ar['lz'] / 2 + 2) & (Yf > 2.2) & (Yf < 14)
    if m_.sum() < 20: conf['predios'].append({'id': ar['id'], 'pontos': int(m_.sum()), 'desvio_m': None}); continue
    (cx_, cz_), (w_, h_), _ = cv2.minAreaRect(Qf[m_].astype(np.float32))
    conf['predios'].append({'id': ar['id'], 'pontos': int(m_.sum()), 'centro_foto': [round(float(cx_), 2), round(float(cz_), 2)],
                            'centro_planta': [ar['x'], ar['z']], 'desvio_m': round(float(np.hypot(cx_ - ar['x'], cz_ - ar['z'])), 2),
                            'lados_foto_m': sorted([round(float(w_), 2), round(float(h_), 2)]), 'lados_planta_m': sorted([ar['lx'], ar['lz']])})
L = ref['lote']
for i in range(len(L)):
    a_, b_ = np.array(L[i]), np.array(L[(i + 1) % len(L)]); u = (b_ - a_) / np.linalg.norm(b_ - a_); n_ = np.array([u[1], -u[0]])
    # normal para fora: o centro do lote fica do lado negativo
    if (np.mean(L, 0) - a_) @ n_ > 0: n_ = -n_
    rel = Qf - a_; ao_longo = rel @ u; dist = rel @ n_
    m_ = (ao_longo > 3) & (ao_longo < np.linalg.norm(b_ - a_) - 3) & (np.abs(dist) < 1.5) & (Yf > 0.4) & (Yf < 3.2)
    conf['divisas'].append({'lado': i, 'de': L[i], 'ate': L[(i + 1) % len(L)], 'pontos': int(m_.sum()),
                            'desvio_m': round(float(np.median(dist[m_])), 2) if m_.sum() >= 20 else None})
for c_ in conf['predios']: c_['no_ajuste'] = c_['id'] in PREDIOS_AJUSTE
saida['ajuste'] = {'pontos': ['centro dos blocos T01–T04'] + ['centro do telhado: ' + k for k in PREDIOS_AJUSTE],
                   'fora_do_ajuste': ['divisas do lote (muros)'] + [c_['id'] for c_ in conf['predios'] if not c_['no_ajuste']]}
saida['conferencia_fora_do_ajuste'] = conf
print('conferência:', [(c['id'], c['desvio_m']) for c in conf['predios']], [(c['lado'], c['pontos'], c['desvio_m']) for c in conf['divisas']])
json.dump(saida, open(os.path.join(proj, 'alinhamento.json'), 'w'), indent=1, ensure_ascii=False)

# desenho de conferência: pontos no sistema do projeto, cor = altura; contornos da planta por cima
Q = para_folha(P); Y = (P[:, 2] - chao) * esc
esc_px = 8; X0, Z0 = -25, -140
img = np.full((int(170 * esc_px), int(140 * esc_px), 3), 255, np.uint8)
def px(x, z): return int((x - X0) * esc_px), int((z - Z0) * esc_px)
for (x, z), y, cor in zip(Q, Y, C):
    u, v = px(x, z)
    if 0 <= u < img.shape[1] and 0 <= v < img.shape[0]:
        img[v, u] = (cor[::-1] * 0.5 + np.array([0, 0, 255]) * min(1, max(0, y / 30)) * 0.5).astype(np.uint8) if y > 1 else cor[::-1]
def poli(pts, cor, esp=2):
    cv2.polylines(img, [np.array([px(*p) for p in pts], np.int32)], True, cor, esp)
poli(ref['lote'], (0, 0, 0))
for tw in torres: poli(cantos_torre(tw), (255, 0, 0))
for ar in ref['areas']:
    hx, hz = ar['lx'] / 2, ar['lz'] / 2
    poli([[ar['x'] - hx, ar['z'] - hz], [ar['x'] + hx, ar['z'] - hz], [ar['x'] + hx, ar['z'] + hz], [ar['x'] - hx, ar['z'] + hz]], (0, 160, 0), 1)
for f in ref['fileiras']:
    poli([[f['x0'], f['z0']], [f['x1'], f['z0']], [f['x1'], f['z1']], [f['x0'], f['z1']]], (200, 120, 0), 1)
cv2.imwrite(os.path.join(proj, 'alinhamento-topo.png'), img)
print(json.dumps(saida['blocos'], ensure_ascii=False, indent=0)[:2000])
